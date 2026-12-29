import { icon, webviewStyles } from '../../webview';
import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs/promises';
import { GitCliService } from '../../core/gitCliService';
import { Diff3Region } from '../../core/types';
import { CommitProScmProvider } from '../changelist/scmProvider';
import { explainConflictWithAi } from '../commit/messageDraft';
import { RepositoryManager } from '../repository/repositoryManager';
import { Diff3Engine } from './diff3Engine';

/**
 * 3-Pane Visual Conflict Resolution Engine.
 * Displays a Conflicted Files switcher sidebar, Left (Yours / Local), Center (Editable Result initialized from Base revision),
 * and Right (Theirs / Incoming) with synchronized scrolling, "Magic Wand" (Apply All Non-Conflicting Changes),
 * "Resolve Simple Conflicts", Prev/Next conflict navigation, Reset to Base, AI Conflict Explainer, and per-block arrows.
 */
export class ThreeWayMergePanel {
	public constructor(
		private readonly gitCli: GitCliService,
		private readonly repoManager: RepositoryManager,
		private readonly scmProvider: CommitProScmProvider
	) {}

	public async openForFile(resourceUri?: vscode.Uri): Promise<void> {
		let targetUri = resourceUri ?? vscode.window.activeTextEditor?.document.uri;
		const repo = targetUri
			? this.repoManager.getRepositoryForUri(targetUri)
			: this.repoManager.getActiveRepository();

		if (!repo) {
			return;
		}

		if (!targetUri || targetUri.scheme !== 'file' ||
			!await this.gitCli.conflictIndex(repo.rootPath, path.relative(repo.rootPath, targetUri.fsPath).split(path.sep).join('/'))) {
			const conflicts = this.scmProvider.getLatestChanges(repo.rootPath).filter(c => c.isConflicted);
			if (conflicts.length === 0) {
				vscode.window.showInformationMessage('No conflicted files detected in the repository.');
				return;
			}
			const picked = await vscode.window.showQuickPick(
				conflicts.map(c => ({ label: c.relativePath, uri: c.uri })),
				{ placeHolder: 'Select conflicted file to open in 3-Pane Merge Editor' }
			);
			if (!picked) {
				return;
			}
			targetUri = picked.uri;
		}

		let currentUri = targetUri;
		let relPath = path.relative(repo.rootPath, currentUri.fsPath).replace(/\\/g, '/');
		let indexState = '';
		let baseContent = '';
		let yoursContent = '';
		let theirsContent = '';
		let initialRegions: Diff3Region[] = [];
		let regions: Diff3Region[] = [];

		const loadFile = async (fileUri: vscode.Uri): Promise<boolean> => {
			const nextPath = path.relative(repo.rootPath, fileUri.fsPath).split(path.sep).join('/');
			const state = await this.gitCli.conflictIndex(repo.rootPath, nextPath);
			if (!state) {
				vscode.window.showWarningMessage('This file is no longer conflicted.');
				return false;
			}
			const stages = await this.gitCli.getConflictStages(repo.rootPath, nextPath);
			indexState = state;
			currentUri = fileUri;
			relPath = nextPath;
			baseContent = stages.baseContent;
			yoursContent = stages.yoursContent;
			theirsContent = stages.theirsContent;
			initialRegions = Diff3Engine.computeRegions(baseContent, yoursContent, theirsContent);
			regions = initialRegions.map(r => ({ ...r, resolvedLines: [...r.resolvedLines] }));
			return true;
		};

		if (!await loadFile(currentUri)) { return; }

		const panel = vscode.window.createWebviewPanel(
			'commitPro3WayMerge',
			`Merge Revisions: ${path.basename(relPath)}`,
			vscode.ViewColumn.Active,
			{ enableScripts: true, retainContextWhenHidden: true }
		);

		const sendState = () => {
			const conflictedFiles = this.scmProvider
				.getLatestChanges(repo.rootPath)
				.filter(c => c.isConflicted)
				.map(c => c.relativePath);
			if (!conflictedFiles.includes(relPath)) {
				conflictedFiles.unshift(relPath);
			}
			panel.title = `Merge Revisions: ${path.basename(relPath)}`;
			panel.webview.postMessage({
				type: 'state',
				relativePath: relPath,
				conflictedFiles,
				baseContent,
				yoursContent,
				theirsContent,
				regions,
				mergedText: Diff3Engine.buildMergedContent(regions)
			});
		};

		panel.webview.html = this.getHtml(panel.webview, relPath);

		const advanceOrDispose = async (statusMsg: string) => {
			await this.scmProvider.refreshRepository(repo.rootPath);
			const remaining = this.scmProvider
				.getLatestChanges(repo.rootPath)
				.filter(c => c.isConflicted && c.relativePath !== relPath);
			if (remaining.length > 0) {
				vscode.window.setStatusBarMessage(`$(check) ${statusMsg} — loading next conflict`, 4000);
				await loadFile(remaining[0].uri);
				sendState();
			} else {
				vscode.window.setStatusBarMessage(`$(check) ${statusMsg}`, 4000);
				panel.dispose();
			}
		};

		let saving = false;
		const save = async (content: string, message: string) => {
			if (saving) { return; }
			saving = true;
			try {
				const file = currentUri;
				const expected = indexState;
				if (await this.gitCli.conflictIndex(repo.rootPath, relPath) !== expected || file !== currentUri) {
					vscode.window.showWarningMessage('Conflict changed. Reopen the merge editor before saving.');
					return;
				}
				await fs.writeFile(file.fsPath, content, 'utf8');
				await this.gitCli.stageFiles(repo.rootPath, [relPath]);
				await advanceOrDispose(message);
			} finally {
				saving = false;
			}
		};

		panel.webview.onDidReceiveMessage(async msg => {
			if (saving) { return; }
			switch (msg.type) {
				case 'ready':
					sendState();
					break;

				case 'switchFile': {
					const nextRel = String(msg.relativePath || '');
					if (!nextRel || nextRel === relPath) {
						break;
					}
					await loadFile(vscode.Uri.file(path.join(repo.rootPath, nextRel)));
					sendState();
					break;
				}

				case 'resetToBase':
					regions = initialRegions.map(r => ({ ...r, resolvedLines: [...r.resolvedLines] }));
					sendState();
					break;

				case 'magicWand':
					regions = Diff3Engine.applyNonConflictingChanges(regions);
					sendState();
					break;

				case 'resolveSimple':
					regions = Diff3Engine.resolveSimpleWhitespaceConflicts(regions);
					sendState();
					break;

				case 'explainConflict': {
					const regionId = Number(msg.regionId);
					const target = regions.find(r => r.id === regionId);
					if (!target) {
						break;
					}
					try {
						const explanation = await explainConflictWithAi(
							relPath,
							target.baseLines,
							target.yoursLines,
							target.theirsLines
						);
						panel.webview.postMessage({
							type: 'conflictExplanation',
							regionId,
							explanation: explanation || 'AI explanation unavailable or cancelled.'
						});
					} catch (err) {
						panel.webview.postMessage({
							type: 'conflictExplanation',
							regionId,
							explanation: `Could not explain conflict: ${err instanceof Error ? err.message : String(err)}`
						});
					}
					break;
				}

				case 'acceptAllYours':
					await save(yoursContent, `Accepted Yours for ${relPath}`);
					break;

				case 'acceptAllTheirs':
					await save(theirsContent, `Accepted Theirs for ${relPath}`);
					break;

				case 'resolveRegion': {
					const regionId = Number(msg.regionId);
					const side = msg.side as 'yours' | 'theirs' | 'both' | 'ignore';
					regions = regions.map(r => {
						if (r.id !== regionId) {
							return r;
						}
						if (side === 'yours') {
							return { ...r, resolvedLines: [...r.yoursLines], isResolved: true };
						}
						if (side === 'theirs') {
							return { ...r, resolvedLines: [...r.theirsLines], isResolved: true };
						}
						if (side === 'both') {
							return { ...r, resolvedLines: [...r.yoursLines, ...r.theirsLines], isResolved: true };
						}
						return { ...r, resolvedLines: [], isResolved: true };
					});
					sendState();
					break;
				}

				case 'applyResult': {
					const finalContent = typeof msg.mergedText === 'string'
						? msg.mergedText
						: Diff3Engine.buildMergedContent(regions);
					await save(finalContent, 'Merge result saved and staged');
					break;
				}
			}
		});
	}

	private getHtml(webview: vscode.Webview, relPath: string): string {
		const nonce = String(Date.now());
		relPath = relPath.replace(/&/g, '&amp;').replace(/</g, '&lt;');
		return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>
	${webviewStyles}
	.toolbar { max-height: 36vh; overflow: auto; flex: none; }
	#fileTitle { overflow-wrap: anywhere; font-weight: 500; }
	#conflictCounter { margin-left: auto; }
	.toolbar-group { display: flex; gap: 6px; flex-wrap: wrap; padding: 10px var(--pad); border-bottom: 1px solid var(--line); }
	#resetBaseBtn { margin-left: auto; }
	#magicWandBtn { background: var(--wash); color: var(--accent); }
	#magicWandBtn:hover { border-color: var(--accent); }
	.workspace-shell {
		display: flex;
		flex: 1;
		min-height: 0;
		overflow: hidden;
	}
	.conflicts-sidebar {
		width: clamp(150px, 16vw, 245px);
		border-right: 1px solid var(--vscode-panel-border, #333);
		background: var(--surface);
		display: none;
		flex-direction: column;
		overflow-y: auto;
		flex-shrink: 0;
	}
	.conflicts-sidebar.visible { display: flex; }
	.conflicts-sidebar-title {
		padding: 6px 10px;
		font-size: 11px;
		font-weight: 700;
		text-transform: uppercase;
		opacity: 0.75;
		border-bottom: 1px solid var(--vscode-panel-border, #333);
	}
	.conflict-file-item {
		display: block;
		width: 100%;
		border: none;
		text-align: left;
		padding: 6px 10px;
		font-size: 12px;
		cursor: pointer;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		border-bottom: 1px solid rgba(128, 128, 128, 0.1);
	}
	.conflict-file-item:hover { background: var(--vscode-list-hoverBackground); }
	.conflict-file-item.active {
		background: var(--vscode-list-activeSelectionBackground);
		color: var(--vscode-list-activeSelectionForeground);
		box-shadow: inset 3px 0 var(--accent);
		font-weight: 600;
	}
	.merge-content {
		flex: 1;
		display: flex;
		flex-direction: column;
		min-width: 0;
		overflow: hidden;
	}
	.ai-explain-box {
		max-height: 26vh;
		overflow: auto;
		display: none;
		padding: 8px 12px;
		background: var(--vscode-textCodeBlock-background, rgba(56, 139, 253, 0.12));
		border-bottom: 1px solid var(--vscode-focusBorder, #388bfd);
		font-size: 12px;
		line-height: 1.45;
		white-space: pre-wrap;
	}
	.ai-explain-box.visible { display: block; }
	.panes-header {
		display: grid;
		grid-template-columns: 1fr 1.25fr 1fr;
		background: var(--surface);
		border-bottom: 1px solid var(--vscode-panel-border, #333);
		font-size: 12px;
		font-weight: 600;
	}
	.panes-header label {
		padding: 11px 12px;
		border-right: 1px solid var(--vscode-panel-border, #333);
	}
	.main-split {
		display: grid;
		grid-template-columns: 1fr 1.25fr 1fr;
		flex: 1;
		overflow: hidden;
	}
	.pane {
		overflow: auto;
		border-right: 1px solid var(--vscode-panel-border, #333);
		font-family: var(--vscode-editor-font-family, monospace);
		font-size: 12.5px;
		padding: 10px;
	}
	textarea#centerEditor {
		width: 100%;
		height: 100%;
		box-sizing: border-box;
		background: var(--vscode-editor-background);
		color: var(--vscode-editor-foreground);
		border: none;
		padding: 12px;
		font-family: var(--vscode-editor-font-family, monospace);
		font-size: 12.5px;
		resize: none;
		line-height: 1.45;
	}
	.region-card {
		border: 1px solid var(--vscode-panel-border, #444);
		border-radius: 8px;
		margin-bottom: 9px;
		padding: 10px;
		overflow-wrap: anywhere;
		white-space: pre-wrap;
		line-height: 1.4;
	}
	.region-conflict {
		border-color: var(--vscode-editorWarning-foreground, #e5534b);
		background: rgba(229, 83, 75, 0.12);
	}
	.region-delta {
		border-color: #388bfd;
		background: rgba(56, 139, 253, 0.12);
	}
	.region-resolved {
		border-color: #2ea043;
		background: rgba(46, 160, 67, 0.10);
	}
	.region-focused {
		box-shadow: 0 0 0 2px var(--vscode-focusBorder, #388bfd);
	}
	.region-actions {
		flex-wrap: wrap;
		font-family: var(--vscode-font-family);
		white-space: normal;
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: 4px;
		font-size: 11px;
		gap: 4px;
	}
	.mini-btn { padding: 4px 7px; font-size: 12px; }
	.mini-btn:not(.secondary) { color: var(--accent); background: var(--wash); }
	.mini-btn:hover { border-color: var(--accent); }
	.panes-header input { display: none; }
	.panes-header span { font-weight: 400; color: var(--muted); margin-left: 6px; }
	#centerPane { display: flex; padding: 0; }
	#centerEditor:focus { outline-offset: -2px; }
	@media (max-width: 880px) {
		.workspace-shell { flex-direction: column; }
		.conflicts-sidebar { width: 100%; max-height: 12vh; }
		#conflictsList { display: flex; overflow: auto; }
		.conflict-file-item { flex: none; width: auto; max-width: 75vw; }
		.conflicts-sidebar-title, .panes-header span { display: none; }
		.panes-header input { display: inline; accent-color: var(--accent); margin: 0 6px 0 0; }
		.panes-header label { cursor: pointer; text-align: center; padding: 9px 2px; }
		.panes-header label:has(:checked) { background: var(--wash); color: var(--accent); }
		.main-split { grid-template-columns: 1fr; }
		.merge-content:not(:has(#left:checked)) #leftPane,
		.merge-content:not(:has(#center:checked)) #centerPane,
		.merge-content:not(:has(#right:checked)) #rightPane { display: none; }
		#resetBaseBtn { margin-left: 0; }
		#conflictCounter { margin-left: 0; }
	}
</style>
</head>
<body>
	<div class="toolbar">
		<header class="page-bar">
			<h1 class="page-title">${icon('merge')} Resolve conflicts</h1>
			<strong id="fileTitle">${relPath}</strong>
			<span class="pill" id="conflictCounter" role="status"></span>
		</header>
		<div class="toolbar-group">
			<button id="prevConflictBtn" title="Previous unresolved conflict">↑ Previous</button>
			<button id="nextConflictBtn" title="Next unresolved conflict">↓ Next</button>
			<button id="magicWandBtn" title="Apply all non-conflicting changes from both sides">${icon('checks')} Apply non-conflicting changes</button>
			<button id="simpleResolveBtn" title="Auto-resolve whitespace-only conflicts">Resolve whitespace</button>
			<button id="resetBaseBtn" title="Reset merge output to base">${icon('refresh')} Reset base</button>
		</div>
	</div>

	<div class="workspace-shell">
		<aside class="conflicts-sidebar" id="conflictsSidebar">
			<div class="conflicts-sidebar-title" id="sidebarTitle">Conflicted Files</div>
			<div id="conflictsList"></div>
		</aside>

		<div class="merge-content">
			<div class="ai-explain-box" id="aiExplainBox"></div>
			<div class="panes-header">
				<label><input type="radio" name="pane" id="left">Yours<span>Local · Read only</span></label>
				<label><input type="radio" name="pane" id="center" checked>Result<span>Editable</span></label>
				<label><input type="radio" name="pane" id="right">Theirs<span>Incoming · Read only</span></label>
			</div>

			<div class="main-split">
				<div class="pane" id="leftPane"></div>
				<div class="pane" id="centerPane">
					<textarea id="centerEditor" aria-label="Merged result" spellcheck="false"></textarea>
				</div>
				<div class="pane" id="rightPane"></div>
			</div>
		</div>
	</div>

	<footer class="action-bar">
		<button id="acceptYoursBtn">Accept all yours</button>
		<button id="acceptTheirsBtn">Accept all theirs</button>
		<button class="primary" id="applyBtn">${icon('check')} Apply &amp; mark resolved</button>
	</footer>
	<script nonce="${nonce}">
		const vscode = acquireVsCodeApi();
		const leftPane = document.getElementById('leftPane');
		const centerEditor = document.getElementById('centerEditor');
		const rightPane = document.getElementById('rightPane');
		const conflictCounter = document.getElementById('conflictCounter');
		const aiExplainBox = document.getElementById('aiExplainBox');

		let isSyncingScroll = false;
		let conflictCursor = -1;
		const apply = document.getElementById('applyBtn');
		apply.disabled = true;

		centerEditor.addEventListener('input', () => {
			apply.disabled = false;
			conflictCounter.textContent = 'Manual result · Review the full file before applying';
			for (const button of document.querySelectorAll('[data-side], #magicWandBtn, #simpleResolveBtn')) {
				button.disabled = true;
				button.title = 'Manual edits are active. Click Reset Base to restore region controls.';
			}
		});

		function syncScroll(source, targets) {
			source.addEventListener('scroll', () => {
				if (isSyncingScroll) return;
				isSyncingScroll = true;
				const ratio = source.scrollTop / Math.max(1, source.scrollHeight - source.clientHeight);
				targets.forEach(t => {
					t.scrollTop = ratio * Math.max(0, t.scrollHeight - t.clientHeight);
				});
				requestAnimationFrame(() => { isSyncingScroll = false; });
			});
		}
		syncScroll(leftPane, [centerEditor, rightPane]);
		syncScroll(centerEditor, [leftPane, rightPane]);
		syncScroll(rightPane, [leftPane, centerEditor]);

		function jumpConflict(delta) {
			const cards = Array.from(leftPane.querySelectorAll('.region-conflict'));
			if (!cards.length) return;
			cards.forEach(c => c.classList.remove('region-focused'));
			document.getElementById('left').checked = true;
			conflictCursor = conflictCursor < 0 ? (delta > 0 ? 0 : cards.length - 1) : (conflictCursor + delta + cards.length) % cards.length;
			const target = cards[conflictCursor];
			target.classList.add('region-focused');
			target.scrollIntoView({ block: 'center', behavior: 'smooth' });
		}

		document.getElementById('prevConflictBtn').addEventListener('click', () => jumpConflict(-1));
		document.getElementById('nextConflictBtn').addEventListener('click', () => jumpConflict(1));
		document.getElementById('resetBaseBtn').addEventListener('click', () => {
			aiExplainBox.classList.remove('visible');
			document.getElementById('magicWandBtn').disabled = false;
			document.getElementById('simpleResolveBtn').disabled = false;
			vscode.postMessage({ type: 'resetToBase' });
		});
		document.getElementById('magicWandBtn').addEventListener('click', () => {
			vscode.postMessage({ type: 'magicWand' });
		});
		document.getElementById('simpleResolveBtn').addEventListener('click', () => {
			vscode.postMessage({ type: 'resolveSimple' });
		});
		document.getElementById('acceptYoursBtn').addEventListener('click', () => {
			vscode.postMessage({ type: 'acceptAllYours' });
		});
		document.getElementById('acceptTheirsBtn').addEventListener('click', () => {
			vscode.postMessage({ type: 'acceptAllTheirs' });
		});
		document.getElementById('applyBtn').addEventListener('click', () => {
			vscode.postMessage({ type: 'applyResult', mergedText: centerEditor.value });
		});

		function renderSidebar(files, activePath) {
			const sidebar = document.getElementById('conflictsSidebar');
			const listEl = document.getElementById('conflictsList');
			if (!files || files.length <= 1) {
				sidebar.classList.remove('visible');
				return;
			}
			sidebar.classList.add('visible');
			document.getElementById('sidebarTitle').textContent = 'Conflicted Files (' + files.length + ')';
			listEl.replaceChildren();
			for (const file of files) {
				const item = document.createElement('button');
				item.className = 'conflict-file-item' + (file === activePath ? ' active' : '');
				item.textContent = file;
				item.title = file;
				item.onclick = () => vscode.postMessage({ type: 'switchFile', relativePath: file });
				listEl.appendChild(item);
			}
		}

		function renderRegions(regions) {
			leftPane.innerHTML = '';
			rightPane.innerHTML = '';
			conflictCursor = -1;
			let unresolvedConflicts = 0;
			let pendingNonConflicting = 0;

			regions.forEach(r => {
				if (r.type === 'conflict' && !r.isResolved) unresolvedConflicts++;
				if (r.type === 'clean' && !r.isResolved) pendingNonConflicting++;

				const cls = r.isResolved
					? (r.changeSource === 'unchanged' ? '' : 'region-resolved')
					: (r.type === 'conflict' ? 'region-conflict' : 'region-delta');

				const leftCard = document.createElement('div');
				leftCard.className = 'region-card ' + cls;
				if (r.changeSource !== 'unchanged') {
					const bar = document.createElement('div');
					bar.className = 'region-actions';
					const aiBtn = r.type === 'conflict' && !r.isResolved
						? '<button class="mini-btn secondary" data-explain="' + r.id + '" title="Explain this conflict with a VS Code Language Model">✦ Explain</button> '
						: '';
					bar.innerHTML = '<span>#' + r.id + ' (' + (r.type === 'conflict' ? 'Conflict' : 'Delta') + ')</span>' +
						'<div>' + aiBtn + '<button class="mini-btn" data-id="' + r.id + '" data-side="yours">Accept yours</button> ' +
						'<button class="mini-btn secondary" data-id="' + r.id + '" data-side="ignore" title="Remove this region from the result">Remove both</button></div>';
					leftCard.appendChild(bar);
				}
				const leftCode = document.createElement('div');
				leftCode.textContent = r.yoursLines.join('\\n');
				leftCard.appendChild(leftCode);
				leftPane.appendChild(leftCard);

				const rightCard = document.createElement('div');
				rightCard.className = 'region-card ' + cls;
				if (r.changeSource !== 'unchanged') {
					const bar = document.createElement('div');
					bar.className = 'region-actions';
					bar.innerHTML = '<div><button class="mini-btn" data-id="' + r.id + '" data-side="theirs">Accept theirs</button> ' +
						'<button class="mini-btn secondary" data-id="' + r.id + '" data-side="both">Both</button></div>' +
						'<span>#' + r.id + '</span>';
					rightCard.appendChild(bar);
				}
				const rightCode = document.createElement('div');
				rightCode.textContent = r.theirsLines.join('\\n');
				rightCard.appendChild(rightCode);
				rightPane.appendChild(rightCard);
			});

			document.querySelectorAll('button[data-id]').forEach(btn => {
				btn.addEventListener('click', () => {
					vscode.postMessage({
						type: 'resolveRegion',
						regionId: btn.getAttribute('data-id'),
						side: btn.getAttribute('data-side')
					});
				});
			});

			document.querySelectorAll('button[data-explain]').forEach(btn => {
				btn.addEventListener('click', () => {
					aiExplainBox.textContent = 'Analyzing conflict #' + btn.getAttribute('data-explain') + '…';
					aiExplainBox.classList.add('visible');
					vscode.postMessage({
						type: 'explainConflict',
						regionId: btn.getAttribute('data-explain')
					});
				});
			});

			document.getElementById('magicWandBtn').disabled = false;
			document.getElementById('simpleResolveBtn').disabled = false;
			apply.disabled = unresolvedConflicts > 0 || pendingNonConflicting > 0;
			apply.title = apply.disabled ? 'Resolve pending changes or edit the result first' : '';
			conflictCounter.textContent =
				unresolvedConflicts + ' unresolved · ' + pendingNonConflicting + ' non-conflicting changes pending';
		}

		window.addEventListener('message', event => {
			const msg = event.data;
			if (msg.type === 'state') {
				document.getElementById('fileTitle').textContent = msg.relativePath;
				renderSidebar(msg.conflictedFiles, msg.relativePath);
				centerEditor.value = msg.mergedText;
				renderRegions(msg.regions);
			} else if (msg.type === 'conflictExplanation') {
				aiExplainBox.textContent = '✦ Conflict #' + msg.regionId + ' Explanation:\\n' + msg.explanation;
				aiExplainBox.classList.add('visible');
			}
		});

		vscode.postMessage({ type: 'ready' });
	</script>
</body>
</html>`;
	}
}
