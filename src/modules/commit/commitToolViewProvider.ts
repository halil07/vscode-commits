import { icon } from '../../webview';
import { commitToolStyles } from './commitToolPresentation';
import { generateDraft } from './messageDraft';
import * as vscode from 'vscode';
import * as path from 'path';
import { GitCliService } from '../../core/gitCliService';
import { CommitOptions, GitOperationState } from '../../core/types';
import { ChangelistStore } from '../changelist/changelistStore';
import { CommitProScmProvider } from '../changelist/scmProvider';
import { RepositoryManager } from '../repository/repositoryManager';
import { CommitWorkflowService, emptyCommitPrefix } from './commitWorkflowService';

/**
 * Non-Modal Commit Tool Window (Alt+0) (`commitPro.commitToolView`).
 * Provides Changelist selector, Tree/Flat view toggle, per-file context menu,
 * In-Progress Operation Banner (Merge/Rebase/Cherry-Pick/Revert), Repo Switcher,
 * Conventional Commits chips, Message History & Template loader, 72-char subject bar,
 * Amend / Sign-off / GPG / Author options, Pre-Commit Quality Gates (incl. Secret Scanner),
 * and WebviewPanelSerializer support for seamless VS Code reload persistence.
 */
export class CommitToolViewProvider implements vscode.WebviewPanelSerializer, vscode.Disposable {
	public static readonly viewType = 'commitPro.commitToolView';
	private view?: vscode.WebviewPanel;
	private readonly subscriptions: vscode.Disposable[] = [];
	private readonly lastOperationStates = new Map<string, GitOperationState>();

	constructor(
		private readonly gitCli: GitCliService,
		private readonly repoManager: RepositoryManager,
		private readonly changelistStore: ChangelistStore,
		private readonly scmProvider: CommitProScmProvider,
		private readonly commitService: CommitWorkflowService
	) {
		this.subscriptions.push(
			vscode.window.onDidChangeActiveTextEditor(() => this.postStateToWebview()),
			this.repoManager.onDidChangeRepositories(() => this.postStateToWebview()),
			this.scmProvider.onDidUpdateStatus(() => this.postStateToWebview()),
			this.changelistStore.onDidChangeChangelists(() => this.postStateToWebview())
		);
	}

	public async deserializeWebviewPanel(panel: vscode.WebviewPanel, _state: unknown): Promise<void> {
		this.attachPanel(panel);
		this.postStateToWebview();
	}

	private openEditor(): void {
		if (this.view) {
			this.view.reveal(this.view.viewColumn);
			return;
		}
		const panel = vscode.window.createWebviewPanel(
			CommitToolViewProvider.viewType, 'Commit', vscode.ViewColumn.Active,
			{ enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] }
		);
		this.attachPanel(panel);
	}

	private attachPanel(panel: vscode.WebviewPanel): void {
		this.view = panel;
		panel.onDidDispose(() => {
			if (this.view === panel) {
				this.view = undefined;
			}
		});
		const reply = (message: unknown) => this.view === panel ? panel.webview.postMessage(message) : undefined;
		panel.webview.onDidReceiveMessage(async msg => {
			if (msg.type === 'setActiveRepo' && typeof msg.repoRoot === 'string') {
				this.repoManager.setActiveRepository(msg.repoRoot);
				this.postStateToWebview();
				return;
			}

			const repo = this.repoManager.getActiveRepository();
			if (!repo || (msg.repoRoot && msg.repoRoot !== repo.rootPath)) {
				this.postStateToWebview();
				if (msg.type === 'draft') {
					await reply({ type: 'suggestion' });
				}
				if (msg.type === 'commit') {
					await reply({ type: 'commitFailed' });
				}
				return;
			}

			switch (msg.type) {
				case 'ready':
				case 'refresh':
					await this.scmProvider.refreshRepository(repo.rootPath);
					await this.refreshOperationState(repo.rootPath, false);
					this.postStateToWebview();
					break;

				case 'setActiveChangelist':
					await this.changelistStore.setActiveChangelist(repo.rootPath, msg.changelistId);
					break;

				case 'history':
					await vscode.commands.executeCommand('commitPro.focusLogWindow');
					break;
				case 'commands':
					await vscode.commands.executeCommand('commitPro.gitCommands');
					break;
				case 'mode':
					await vscode.commands.executeCommand('commitPro.toggleStagingMode');
					break;
				case 'newChangelist':
					await vscode.commands.executeCommand('commitPro.newChangelist');
					break;

				case 'openDiff':
					await this.openFileDiffForMode(repo.rootPath, msg.relativePath);
					break;

				case 'fileAction': {
					const relPath = String(msg.relativePath || '');
					if (!relPath) {
						break;
					}
					const uri = vscode.Uri.file(path.join(repo.rootPath, relPath));
					if (msg.action === 'diff') {
						await this.openFileDiffForMode(repo.rootPath, relPath);
					} else if (msg.action === 'stage') {
						await this.gitCli.stageFiles(repo.rootPath, [relPath]);
						await this.scmProvider.refreshRepository(repo.rootPath);
					} else if (msg.action === 'unstage') {
						const change = this.scmProvider.getLatestChanges(repo.rootPath).find(c => c.relativePath === relPath);
						const paths = change?.indexStatus === 'R' && change.originalRelativePath
							? [relPath, change.originalRelativePath] : [relPath];
						await this.gitCli.unstageFiles(repo.rootPath, paths);
						await this.scmProvider.refreshRepository(repo.rootPath);
					} else if (msg.action === 'moveChangelist') {
						await vscode.commands.executeCommand('commitPro.moveToChangelist', { resourceUri: uri });
					} else if (msg.action === 'shelve') {
						await vscode.commands.executeCommand('commitPro.shelveChanges', { resourceUri: uri });
					} else if (msg.action === 'ignore') {
						await vscode.commands.executeCommand('commitPro.addToGitignore', { resourceUri: uri });
					} else if (msg.action === 'rollback') {
						const confirm = await vscode.window.showWarningMessage(
							`Discard all local changes in "${relPath}"?`,
							{ modal: true },
							'Rollback File',
							'Cancel'
						);
						if (confirm === 'Rollback File') {
							const found = this.scmProvider.getLatestChanges(repo.rootPath).find(c => c.relativePath === relPath);
							await this.gitCli.discardFileChanges(
								repo.rootPath,
								found?.isUntracked ? [] : [relPath],
								found?.isUntracked ? [relPath] : []
							);
							await this.scmProvider.refreshRepository(repo.rootPath);
						}
					}
					break;
				}

				case 'operationAction': {
					const opState = this.lastOperationStates.get(repo.rootPath) ?? await this.safeGetOperationState(repo.rootPath);
					if (msg.action === 'merge') {
						await vscode.commands.executeCommand('commitPro.openThreeWayMerge');
						break;
					}
					if (opState.kind === 'none') {
						break;
					}
					let res;
					if (msg.action === 'continue') {
						res = await this.gitCli.continueOperation(repo.rootPath, opState.kind);
					} else if (msg.action === 'skip') {
						res = await this.gitCli.skipOperation(repo.rootPath, opState.kind);
					} else if (msg.action === 'abort') {
						res = await this.gitCli.abortOperation(repo.rootPath, opState.kind);
					}
					if (res && res.exitCode !== 0) {
						vscode.window.showErrorMessage(`Git ${opState.kind} ${msg.action} failed: ${res.stderr || res.stdout}`);
					} else if (res) {
						vscode.window.setStatusBarMessage(`$(check) CommitLoom · ${opState.kind} ${msg.action} completed`, 4000);
					}
					await this.repoManager.discoverRepositories();
					await this.scmProvider.refreshRepository(repo.rootPath);
					await this.refreshOperationState(repo.rootPath, false);
					this.postStateToWebview();
					break;
				}

				case 'draft': {
					let message: string | undefined;
					try {
						const mode = this.scmProvider.getStagingMode();
						if (mode === msg.mode && Array.isArray(msg.files)) {
							message = await generateDraft(this.gitCli, repo.rootPath, mode, msg.files);
						}
					} catch (error) {
						vscode.window.showWarningMessage('Draft unavailable. ' +
							(error instanceof Error ? error.message : String(error)));
					} finally {
						await reply({ type: 'suggestion', repoRoot: repo.rootPath, message });
					}
					break;
				}

				case 'loadLastMessage': {
					const lastMsg = await this.gitCli.getLastCommitMessage(repo.rootPath);
					await reply({ type: 'setCommitMessage', repoRoot: repo.rootPath, message: lastMsg });
					break;
				}

				case 'loadTemplate': {
					const tpl = await this.gitCli.getCommitTemplate(repo.rootPath);
					const activeList = this.changelistStore.getActiveChangelist(repo.rootPath);
					const message = tpl || activeList.comment || '';
					if (!message) {
						vscode.window.showInformationMessage('No commit.template or Changelist comment configured for this repository.');
					} else {
						await reply({ type: 'setCommitMessage', repoRoot: repo.rootPath, message });
					}
					break;
				}

				case 'commit': {
					const options: CommitOptions = {
						message: msg.message || '',
						amend: Boolean(msg.amend),
						signOff: Boolean(msg.signOff),
						gpgSign: Boolean(msg.gpgSign),
						author: msg.author || undefined,
						runGitHooks: msg.runGitHooks !== false,
						reformatCode: Boolean(msg.reformatCode),
						optimizeImports: Boolean(msg.optimizeImports),
						analyzeCode: Boolean(msg.analyzeCode),
						checkTodo: Boolean(msg.checkTodo),
						checkSecrets: msg.checkSecrets !== undefined ? Boolean(msg.checkSecrets) : undefined,
						pushAfterCommit: Boolean(msg.pushAfterCommit)
					};
					let ok = false;
					try {
						if (msg.stagingMode === this.scmProvider.getStagingMode() && Array.isArray(msg.selectedFiles)) {
							ok = await this.commitService.executeCommit(repo.rootPath, options, msg.selectedFiles);
						} else {
							this.postStateToWebview();
						}
					} catch (error) {
						vscode.window.showErrorMessage(String(error));
					} finally {
						await reply({
							type: ok ? 'commitSucceeded' : 'commitFailed', repoRoot: repo.rootPath
						});
					}
					break;
				}
			}
		});

		panel.webview.html = this.getHtml(panel.webview);
	}

	private async openFileDiffForMode(repoRoot: string, relativePath: string): Promise<void> {
		const uri = vscode.Uri.file(path.join(repoRoot, relativePath));
		if (this.scmProvider.getStagingMode() === 'index') {
			const change = this.scmProvider.getLatestChanges(repoRoot)
				.find(c => c.relativePath === relativePath);
			if (change?.isStaged) {
				const before = this.scmProvider.createRevisionUri(repoRoot,
					change.originalRelativePath ?? change.relativePath, 'HEAD');
				const after = this.scmProvider.createRevisionUri(repoRoot, change.relativePath, ':0');
				await vscode.commands.executeCommand('vscode.diff', before, after,
					path.basename(change.relativePath) + ' (HEAD ↔ Index)', { preview: false });
				return;
			}
		}
		await this.scmProvider.openFileDiff(uri, { preview: false });
	}

	private async safeGetOperationState(repoRoot: string): Promise<GitOperationState> {
		const conflictCount = this.scmProvider.getLatestChanges(repoRoot).filter(c => c.isConflicted).length;
		try {
			return await this.gitCli.getOperationState(repoRoot, conflictCount);
		} catch {
			return { kind: 'none', conflictCount, label: '' };
		}
	}

	private async refreshOperationState(repoRoot: string, notifyIfChanged: boolean): Promise<void> {
		const prev = this.lastOperationStates.get(repoRoot);
		const next = await this.safeGetOperationState(repoRoot);
		this.lastOperationStates.set(repoRoot, next);
		if (notifyIfChanged && this.view && (prev?.kind !== next.kind || prev?.label !== next.label || prev?.conflictCount !== next.conflictCount)) {
			this.view.webview.postMessage({ type: 'operationState', repoRoot, operationState: next });
		}
	}

	public focus(): void {
		this.openEditor();
		this.postStateToWebview();
	}

	private postStateToWebview(): void {
		if (!this.view) {
			return;
		}
		const repo = this.repoManager.getActiveRepository();
		if (!repo) {
			this.view.webview.postMessage({ type: 'empty' });
			return;
		}

		const changelists = this.changelistStore.getChangelists(repo.rootPath);
		const allChanges = this.scmProvider.getLatestChanges(repo.rootPath);
		const untracked = allChanges.filter(c => c.isUntracked).map(c => c.relativePath);
		const conflicts = allChanges.filter(c => c.isConflicted).length;
		const config = vscode.workspace.getConfiguration('commitPro.qualityGates');
		const repositories = this.repoManager.getRepositories().map(r => ({
			rootPath: r.rootPath,
			name: r.name,
			branch: r.currentBranch,
			ahead: r.ahead,
			behind: r.behind
		}));
		const cachedOp = this.lastOperationStates.get(repo.rootPath) ?? { kind: 'none', conflictCount: conflicts, label: '' };

		this.view.webview.postMessage({
			type: 'state',
			repoName: repo.name,
			repoRoot: repo.rootPath,
			repositories,
			staged: allChanges.filter(c => c.isStaged).map(c => c.relativePath),
			conflicts,
			branch: repo.currentBranch,
			stagingMode: this.scmProvider.getStagingMode(),
			changelists,
			untracked,
			recentMessages: [...this.commitService.getRecentCommitMessages()],
			operationState: cachedOp,
			qualityGates: {
				reformatCode: config.get<boolean>('reformatCode', false),
				optimizeImports: config.get<boolean>('optimizeImports', false),
				analyzeCode: config.get<boolean>('analyzeCode', true),
				checkTodo: config.get<boolean>('checkTodo', true),
				checkSecrets: config.get<boolean>('checkSecrets', true)
			}
		});

		void this.refreshOperationState(repo.rootPath, true);
	}

	private getHtml(webview: vscode.Webview): string {
		const nonce = String(Date.now());
		return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>${commitToolStyles}</style>
</head>
<body>
	<div class="header">
		<div class="identity">
			${icon('repo')}<span id="repoLabel">Commit Tool Window</span>
			<span class="branch" id="branchBadge" hidden>${icon('branch')}<span id="branch"></span></span>
		</div>
		<select id="repoSelect" title="Switch Active Repository" hidden></select>
		<button class="secondary" id="history">${icon('commits')} Commits</button>
		<button class="secondary" id="commands">${icon('terminal')} Git commands</button>
		<button class="secondary" id="refreshBtn" aria-label="Refresh status" title="Refresh status">${icon('refresh')}</button>
	</div>

	<div class="op-banner" id="opBanner" hidden role="alert">
		<strong id="opBannerLabel">Git operation in progress</strong>
		<button id="opMergeBtn" hidden>Open 3-Pane Merge</button>
		<button id="opContinueBtn">Continue</button>
		<button class="secondary" id="opSkipBtn">Skip</button>
		<button class="secondary" id="opAbortBtn">Abort</button>
	</div>

	<main>
	<section class="changes">
		<div class="section-heading">
			<h2>${icon('files')} Changes</h2>
			<button class="secondary" id="viewToggle" title="Toggle Flat or Tree file layout">Flat</button>
			<button class="secondary" id="mode" title="Switch between changelists and Git index">Changelist ⇄</button>
		</div>
	<div class="changelist-bar">
		<select id="changelistSelect" title="Active Changelist"></select>
		<button class="secondary" id="newListBtn" title="New Changelist">+ New list</button>
	</div>

	<label id="selection"><input type="checkbox" id="allFiles"> <span id="count"></span></label>
	<div class="files-box" id="filesContainer"></div>

	<div class="empty" id="emptyList" hidden>
		${icon('empty')}
		<strong id="emptyTitle"></strong>
		<span class="hint" id="emptyHint"></span>
	</div>
	<p class="hint" id="fileHint" hidden>Select a file name to open its diff, or right-click for quick Git actions.</p>
	</section>
	<section class="compose">
	<div class="form">
	<div class="section-heading">
		<h2>${icon('edit')} Commit message</h2>
		<div class="tools">
		<button class="secondary" id="historyMsgBtn" title="Pick from recent commit messages">History ▾</button>
		<button class="secondary" id="templateBtn" title="Load Git commit.template or Changelist comment">Template</button>
		<button class="secondary" id="lastMsgBtn" title="Use last commit message">Last message</button>
		<button class="secondary" id="draftBtn" disabled title="Draft with a VS Code language model or local summary">✦ Draft</button>
	</div>
	</div>
	<div class="history-dropdown" id="historyDropdown" hidden></div>
	<div id="suggestion" hidden role="status">
		<p id="draftText"></p>
		<button id="useDraft">Use message</button>
		<button class="secondary" id="dismissDraft">Dismiss</button>
	</div>
	<div class="editor">
	<div class="conv-bar" id="convBar" aria-label="Conventional commit prefixes">
		<button type="button" class="chip" data-prefix="feat: ">feat</button>
		<button type="button" class="chip" data-prefix="fix: ">fix</button>
		<button type="button" class="chip" data-prefix="refactor: ">refactor</button>
		<button type="button" class="chip" data-prefix="docs: ">docs</button>
		<button type="button" class="chip" data-prefix="test: ">test</button>
		<button type="button" class="chip" data-prefix="chore: ">chore</button>
	</div>
	<textarea title="Ctrl/⌘ + Enter to commit" id="commitMsg" aria-label="Commit message" placeholder="Describe your changes…"></textarea>
	<div class="editor-footer">
		<span><kbd id="shortcut">Ctrl + Enter</kbd> to commit</span>
		<span id="charCount" title="Subject length">0 / 72</span>
	</div>
	</div>

	<details open><summary>${icon('options')} Commit options <span class="badge"></span></summary>
	<div class="options-grid">
		<label><input type="checkbox" id="optAmend"> Amend commit</label>
		<label><input type="checkbox" id="optSignOff"> Sign-off (--signoff)</label>
		<label><input type="checkbox" id="optGpg"> GPG Sign (-S)</label>
		<label><input type="checkbox" id="optHooks" checked> Run Git Hooks</label>
	</div>
	<div class="author-row">
		<input type="text" id="optAuthor" aria-label="Author override" placeholder="Author override: Name <email@domain.com> (optional)">
	</div>

	</details>
	<details open><summary>${icon('checks')} Pre-commit checks <span class="badge"></span></summary>
	<p class="hint" id="indexHint" hidden>TODO and secret checks read staged content. Formatting and import edits are off to preserve your selection.</p>
	<div class="options-grid">
		<label><input type="checkbox" id="gateFormat"> Reformat code</label>
		<label><input type="checkbox" id="gateImports"> Optimize imports</label>
		<label><input type="checkbox" id="gateAnalyze" checked> Analyze code (LSP)</label>
		<label><input type="checkbox" id="gateTodo" checked> Check TODO/FIXME</label>
		<label><input type="checkbox" id="gateSecrets" checked> Scan secrets (offline)</label>
	</div>

	</details>
	</div>
	<footer>
	<div id="feedback" role="status">Loading changes…</div>
	<div class="btn-row">
		<button disabled id="commitBtn">Commit</button>
		<button class="secondary" disabled id="commitPushBtn">${icon('push')} Commit &amp; Push…</button>
	</div>
	</footer>
	</section>
	</main>

	<div class="file-ctx-menu" id="fileCtxMenu">
		<div class="file-ctx-item" data-act="diff">Open Diff</div>
		<div class="file-ctx-item" data-act="stage">Stage File</div>
		<div class="file-ctx-item" data-act="unstage">Unstage File</div>
		<div class="file-ctx-sep"></div>
		<div class="file-ctx-item" data-act="moveChangelist">Move to Changelist…</div>
		<div class="file-ctx-item" data-act="shelve">Shelve Changes…</div>
		<div class="file-ctx-item" data-act="ignore">Add to .gitignore</div>
		<div class="file-ctx-sep"></div>
		<div class="file-ctx-item" data-act="rollback">Rollback File</div>
	</div>

	<script nonce="${nonce}">
		const vscode = acquireVsCodeApi();
		let currentState = null;

		const changelistSelect = document.getElementById('changelistSelect');
		const filesContainer = document.getElementById('filesContainer');
		const commitMsg = document.getElementById('commitMsg');
		const charCount = document.getElementById('charCount');
		const fileCtxMenu = document.getElementById('fileCtxMenu');

		const byId = id => document.getElementById(id);
		const all = byId('allFiles');
		if (/Mac/.test(navigator.platform)) byId('shortcut').textContent = '⌘ + Enter';
		function updateCounts() {
			for (const group of document.querySelectorAll('details')) {
				const count = group.querySelectorAll('input[type=checkbox]:checked:enabled').length;
				group.querySelector('.badge').textContent = count + ' enabled';
			}
		}
		for (const group of document.querySelectorAll('details')) group.addEventListener('change', updateCounts);
		const amend = byId('optAmend');
		const savedState = vscode.getState() || {};
		const drafts = new Map(savedState.drafts || []);
		let treeMode = Boolean(savedState.treeMode);
		const collapsedFolders = new Set();
		let ctxTargetFile = null;
		let busy = false;
		let generating = false;
		let requestedSelection = '';

		function persistState() {
			vscode.setState({ drafts: [...drafts], treeMode });
		}
		function selectionKey() {
			return JSON.stringify([scope, getSelectedFiles()]);
		}
		byId('draftBtn').onclick = () => {
			generating = true;
			requestedSelection = selectionKey();
			byId('suggestion').hidden = true;
			update();
			vscode.postMessage({ type: 'draft', files: getSelectedFiles(), repoRoot: currentState.repoRoot, mode: currentState.stagingMode });
		};
		byId('dismissDraft').onclick = () => { byId('suggestion').hidden = true; };
		byId('useDraft').onclick = () => {
			commitMsg.value = byId('draftText').textContent;
			byId('suggestion').hidden = true;
			saveDraft();
			update();
			commitMsg.focus();
		};
		byId('viewToggle').onclick = () => {
			treeMode = !treeMode;
			byId('viewToggle').textContent = treeMode ? 'Tree' : 'Flat';
			persistState();
			if (currentState) renderFileList(currentState);
			update();
		};
		byId('viewToggle').textContent = treeMode ? 'Tree' : 'Flat';

		byId('repoSelect').onchange = () => {
			vscode.postMessage({ type: 'setActiveRepo', repoRoot: byId('repoSelect').value });
		};

		byId('templateBtn').onclick = () => {
			if (!currentState) return;
			vscode.postMessage({ type: 'loadTemplate', repoRoot: currentState.repoRoot });
		};

		byId('historyMsgBtn').onclick = () => {
			const dd = byId('historyDropdown');
			if (!dd.hidden) { dd.hidden = true; return; }
			const list = currentState?.recentMessages || [];
			dd.replaceChildren();
			if (!list.length) {
				const empty = document.createElement('div');
				empty.className = 'history-item';
				empty.textContent = 'No recent commit messages in this session.';
				dd.append(empty);
			} else {
				for (const item of list) {
					const el = document.createElement('button');
					el.className = 'history-item';
					el.textContent = item.split('\\n')[0];
					el.title = item;
					el.onclick = () => {
						commitMsg.value = item;
						dd.hidden = true;
						saveDraft();
						update();
						commitMsg.focus();
					};
					dd.append(el);
				}
			}
			dd.hidden = false;
		};

		document.querySelectorAll('#convBar .chip').forEach(btn => {
			btn.addEventListener('click', () => {
				const prefix = btn.getAttribute('data-prefix') || '';
				const val = commitMsg.value;
				const stripped = val.replace(/^(feat|fix|refactor|docs|test|chore)(\\([^)]*\\))?:\\s*/i, '');
				commitMsg.value = prefix + stripped;
				saveDraft();
				update();
				commitMsg.focus();
			});
		});

		byId('opContinueBtn').onclick = () => vscode.postMessage({ type: 'operationAction', repoRoot: currentState?.repoRoot, action: 'continue' });
		byId('opSkipBtn').onclick = () => vscode.postMessage({ type: 'operationAction', repoRoot: currentState?.repoRoot, action: 'skip' });
		byId('opAbortBtn').onclick = () => vscode.postMessage({ type: 'operationAction', repoRoot: currentState?.repoRoot, action: 'abort' });
		byId('opMergeBtn').onclick = () => vscode.postMessage({ type: 'operationAction', repoRoot: currentState?.repoRoot, action: 'merge' });

		document.addEventListener('click', () => { fileCtxMenu.style.display = 'none'; });
		fileCtxMenu.querySelectorAll('.file-ctx-item').forEach(item => {
			item.addEventListener('click', () => {
				fileCtxMenu.style.display = 'none';
				if (!ctxTargetFile || !currentState) return;
				vscode.postMessage({
					type: 'fileAction',
					repoRoot: currentState.repoRoot,
					relativePath: ctxTargetFile,
					action: item.getAttribute('data-act')
				});
			});
		});

		let scope;
		let choices = new Map();

		function saveDraft() {
			if (!currentState) return;
			drafts.set(currentState.repoRoot, commitMsg.value);
			persistState();
		}

		for (const type of ['history', 'commands', 'mode']) {
			byId(type).onclick = () => vscode.postMessage({ type });
		}

		function renderOperationBanner(opState) {
			const banner = byId('opBanner');
			if (!opState || opState.kind === 'none') {
				banner.hidden = true;
				return;
			}
			const conflictLabel = opState.conflictCount ? ' · ' + opState.conflictCount + ' conflict(s)' : '';
			byId('opBannerLabel').textContent = (opState.label || opState.kind) + conflictLabel;
			byId('opMergeBtn').hidden = !opState.conflictCount;
			byId('opContinueBtn').hidden = opState.kind === 'bisect';
			byId('opSkipBtn').hidden = opState.kind === 'merge' || opState.kind === 'bisect';
			byId('opAbortBtn').textContent = opState.kind === 'bisect' ? 'Reset Bisect' : 'Abort';
			banner.hidden = false;
		}

		function update() {
			byId('mode').disabled = busy;
			const prefix = commitMsg.value.match(/^([a-z]+)(?:\\([^()]*\\))?!?:/i)?.[1].toLowerCase();
		for (const chip of byId('convBar').querySelectorAll('.chip')) {
			chip.setAttribute('aria-pressed', String(prefix === chip.textContent));
			chip.disabled = busy;
		}
		const length = Array.from(commitMsg.value.split('\\n')[0]).length;
			charCount.textContent = length + ' / 72' + (length > 72 ? ' · Long subject' : '');
			charCount.classList.toggle('long', length > 72);
			const total = filesContainer.querySelectorAll('input[data-file]').length;
			const n = getSelectedFiles().length;
			const index = currentState?.stagingMode === 'index';
			all.checked = n > 0 && n === total;
			all.indeterminate = n > 0 && n < total;
			all.disabled = busy || index || !total;
			byId('count').textContent = index ? n + ' staged' : n + ' of ' + total + ' selected';
			const hint = busy ? 'Committing…' : !currentState ? 'Open a Git repository to begin.' :
				currentState.conflicts ? 'Resolve conflicts before committing.' :
				!n && !amend.checked ? (index ? 'Stage changes in Source Control.' : total ? 'Select files to commit.' : 'No changes to commit.') :
				!commitMsg.value.trim() ? 'Enter a commit message.' :
				${emptyCommitPrefix}.test(commitMsg.value.trim()) ? 'Add a subject after the prefix.' : '';
			byId('feedback').textContent = hint || (amend.checked ? 'This replaces the last commit.' : '');
			byId('commitBtn').textContent = amend.checked ? 'Amend' : 'Commit';
			byId('commitBtn').disabled = byId('commitPushBtn').disabled = !!hint;
			commitMsg.readOnly = busy;
			byId('draftBtn').disabled = busy || generating || !currentState || !n;
			byId('draftBtn').textContent = generating ? 'Drafting…' : '✦ Draft';
			if (busy || requestedSelection !== selectionKey()) byId('suggestion').hidden = true;
			byId('lastMsgBtn').disabled = busy || !currentState;
			byId('templateBtn').disabled = busy || !currentState;
			byId('historyMsgBtn').disabled = busy || !currentState;
			changelistSelect.disabled = busy;
			byId('newListBtn').disabled = busy;
			for (const box of filesContainer.querySelectorAll('input[data-file]')) box.disabled = busy || index;
		}

		all.onchange = () => {
			for (const box of filesContainer.querySelectorAll('input[data-file]')) {
				box.checked = all.checked;
				choices.set(box.dataset.file, box.checked);
			}
			update();
		};
		amend.onchange = update;
		commitMsg.oninput = () => { saveDraft(); update(); };
		commitMsg.onkeydown = e => {
			if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.isComposing) {
				e.preventDefault();
				triggerCommit(false);
			}
		};

		document.getElementById('refreshBtn').addEventListener('click', () => {
			vscode.postMessage({ type: 'refresh' });
		});

		document.getElementById('newListBtn').addEventListener('click', () => {
			vscode.postMessage({ type: 'newChangelist' });
		});

		document.getElementById('lastMsgBtn').addEventListener('click', () => {
			vscode.postMessage({ type: 'loadLastMessage' });
		});

		changelistSelect.addEventListener('change', () => {
			vscode.postMessage({ type: 'setActiveChangelist', repoRoot: currentState?.repoRoot, changelistId: changelistSelect.value });
		});

		function getSelectedFiles() {
			const boxes = filesContainer.querySelectorAll('input[type="checkbox"][data-file]');
			const selected = [];
			boxes.forEach(b => {
				if (b.checked) {
					selected.push(b.getAttribute('data-file'));
				}
			});
			return selected;
		}

		function triggerCommit(pushAfterCommit) {
			if (byId('commitBtn').disabled || busy) return;
			busy = true;
			update();
			vscode.postMessage({
				type: 'commit', repoRoot: currentState.repoRoot, stagingMode: currentState.stagingMode,
				message: commitMsg.value,
				selectedFiles: getSelectedFiles(),
				amend: document.getElementById('optAmend').checked,
				signOff: document.getElementById('optSignOff').checked,
				gpgSign: document.getElementById('optGpg').checked,
				author: document.getElementById('optAuthor').value,
				runGitHooks: document.getElementById('optHooks').checked,
				reformatCode: document.getElementById('gateFormat').checked,
				optimizeImports: document.getElementById('gateImports').checked,
				analyzeCode: document.getElementById('gateAnalyze').checked,
				checkTodo: document.getElementById('gateTodo').checked,
				checkSecrets: document.getElementById('gateSecrets').checked,
				pushAfterCommit
			});
		}

		document.getElementById('commitBtn').addEventListener('click', () => triggerCommit(false));
		document.getElementById('commitPushBtn').addEventListener('click', () => triggerCommit(true));

		function renderFileList(msg) {
			const index = msg.stagingMode === 'index';
			const activeList = (msg.changelists || []).find(l => l.isActive) || (msg.changelists || [])[0];
			const files = index ? (msg.staged || []) : (activeList?.files || []);
			const extra = index ? [] : (msg.untracked || []);
			const scroll = filesContainer.scrollTop;
			const previous = choices;
			choices = new Map();
			filesContainer.replaceChildren();

			function createFileRow(file, tracked, displayName, indentPx) {
				const row = document.createElement('div');
				row.className = 'file-row';
				if (indentPx) row.style.paddingLeft = indentPx + 'px';
				row.setAttribute('data-vscode-context', JSON.stringify({ webviewSection: 'commitFile', relativePath: file, preventDefaultContextMenuItems: true }));
				row.oncontextmenu = e => {
					e.preventDefault();
					ctxTargetFile = file;
					fileCtxMenu.style.display = 'block';
					fileCtxMenu.style.left = Math.min(e.clientX, window.innerWidth - 190) + 'px';
					fileCtxMenu.style.top = Math.min(e.clientY, window.innerHeight - 230) + 'px';
				};
				const box = document.createElement('input');
				box.type = 'checkbox';
				box.dataset.file = file;
				box.setAttribute('aria-label', (index ? 'Staged file: ' : 'Include in commit: ') + file);
				box.checked = index || (previous.get(file) ?? tracked);
				choices.set(file, box.checked);
				box.onchange = () => { choices.set(file, box.checked); update(); };
				const name = document.createElement('button');
				name.className = 'file-name';
				name.dataset.file = file;
				name.setAttribute('aria-label', 'Open diff for ' + file);
				name.textContent = displayName;
				name.title = 'Open diff for ' + file;
				name.onclick = () => vscode.postMessage({ type: 'openDiff', repoRoot: msg.repoRoot, relativePath: file });
				row.append(box, name);
				return row;
			}

			function appendGroup(list, tracked) {
				if (!treeMode) {
					for (const file of list) filesContainer.append(createFileRow(file, tracked, file, 0));
					return;
				}
				const folders = new Map();
				for (const file of list) {
					const slash = file.lastIndexOf('/');
					const dir = slash === -1 ? '.' : file.slice(0, slash);
					if (!folders.has(dir)) folders.set(dir, []);
					folders.get(dir).push(file);
				}
				for (const [dir, dirFiles] of folders) {
					if (dir === '.') {
						for (const file of dirFiles) filesContainer.append(createFileRow(file, tracked, file, 0));
						continue;
					}
					const key = (tracked ? 't:' : 'u:') + dir;
					const collapsed = collapsedFolders.has(key);
					const folderEl = document.createElement('button');
					folderEl.setAttribute('aria-expanded', String(!collapsed));
					folderEl.className = 'folder-row';
					folderEl.textContent = (collapsed ? '▸ ' : '▾ ') + dir + ' (' + dirFiles.length + ')';
					folderEl.onclick = () => {
						if (collapsedFolders.has(key)) collapsedFolders.delete(key);
						else collapsedFolders.add(key);
						renderFileList(msg);
						update();
					};
					filesContainer.append(folderEl);
					for (const file of dirFiles) {
						const base = file.slice(file.lastIndexOf('/') + 1);
						const row = createFileRow(file, tracked, base, 18);
						if (collapsed) row.hidden = true;
						filesContainer.append(row);
					}
				}
			}

			appendGroup(files, true);
			if (extra.length) {
				const heading = document.createElement('div');
				heading.className = 'section-title';
				heading.textContent = 'Untracked · ' + extra.length;
				filesContainer.append(heading);
				appendGroup(extra, false);
			}
			const empty = !files.length && !extra.length;
			filesContainer.hidden = byId('selection').hidden = byId('fileHint').hidden = empty;
			byId('emptyList').hidden = !empty;
			byId('emptyTitle').textContent = index ? 'No staged files' : 'No changes in this list';
			byId('emptyHint').textContent = index ? 'Stage changes in Source Control.' : 'Edit a file or switch changelists to see changes here.';
			filesContainer.scrollTop = scroll;
		}

		window.addEventListener('message', event => {
			const msg = event.data;
			if (msg.type === 'state') {
				const index = msg.stagingMode === 'index';
				if (currentState?.repoRoot !== msg.repoRoot) {
					commitMsg.value = drafts.get(msg.repoRoot) || '';
					amend.checked = false;
					byId('optAuthor').value = '';
					byId('optHooks').checked = true;
					byId('gateFormat').checked = Boolean(msg.qualityGates?.reformatCode);
					byId('gateImports').checked = Boolean(msg.qualityGates?.optimizeImports);
					byId('gateAnalyze').checked = msg.qualityGates?.analyzeCode !== false;
					byId('gateTodo').checked = msg.qualityGates?.checkTodo !== false;
					byId('gateSecrets').checked = msg.qualityGates?.checkSecrets !== false;
				}
				currentState = msg;
				byId('repoLabel').textContent = msg.repoName;
				byId('branchBadge').hidden = !msg.branch;
				byId('branch').textContent = byId('branch').title = msg.branch || '';
				byId('repoLabel').title = msg.repoRoot;

				const repos = msg.repositories || [];
				const repoSelect = byId('repoSelect');
				if (repos.length > 1) {
					repoSelect.hidden = false;
					repoSelect.replaceChildren();
					for (const r of repos) {
						const opt = document.createElement('option');
						opt.value = r.rootPath;
						opt.textContent = r.name + ' (' + r.branch + ')';
						if (r.rootPath === msg.repoRoot) opt.selected = true;
						repoSelect.append(opt);
					}
				} else {
					repoSelect.hidden = true;
				}

				renderOperationBanner(msg.operationState);

				byId('mode').textContent = index ? 'Git index ⇄' : 'Changelist ⇄';
				changelistSelect.parentElement.hidden = index;
				byId('indexHint').hidden = !index;
				byId('gateFormat').disabled = byId('gateImports').disabled = index;

				changelistSelect.innerHTML = '';
				let activeList = (msg.changelists || [])[0];
				for (const list of (msg.changelists || [])) {
					const opt = document.createElement('option');
					opt.value = list.id;
					opt.textContent = (list.isActive ? '● ' : '○ ') + list.name + ' (' + list.files.length + ')';
					if (list.isActive) {
						opt.selected = true;
						activeList = list;
					}
					changelistSelect.appendChild(opt);
				}

				const nextScope = JSON.stringify([msg.repoRoot, msg.stagingMode, activeList?.id]);
				const focused = document.hasFocus() && scope === nextScope && filesContainer.contains(document.activeElement) ? { file: document.activeElement.dataset.file, tag: document.activeElement.tagName } : null;
				if (scope !== nextScope) choices.clear();
				scope = nextScope;
				renderFileList(msg);
				if (focused?.file && !busy) Array.from(filesContainer.querySelectorAll('[data-file]')).find(el => el.dataset.file === focused.file && el.tagName === focused.tag)?.focus({ preventScroll: true });
			} else if (msg.type === 'operationState' && msg.repoRoot === currentState?.repoRoot) {
				currentState.operationState = msg.operationState;
				renderOperationBanner(msg.operationState);
			} else if (msg.type === 'empty') {
				currentState = null;
				byId('branchBadge').hidden = byId('fileHint').hidden = byId('selection').hidden = byId('emptyList').hidden = true;
				filesContainer.replaceChildren();
				changelistSelect.parentElement.hidden = true;
				byId('repoSelect').hidden = true;
				byId('opBanner').hidden = true;
				byId('repoLabel').textContent = 'No repository';
				commitMsg.value = '';
			} else if (msg.type === 'suggestion') {
				generating = false;
				if (msg.message && msg.repoRoot === currentState?.repoRoot && requestedSelection === selectionKey() && !busy) {
					byId('draftText').textContent = msg.message;
					byId('suggestion').hidden = false;
					byId('suggestion').scrollIntoView?.({ block: 'nearest' });
				}
			} else if (msg.type === 'setCommitMessage' && msg.repoRoot === currentState?.repoRoot && !busy) {
				commitMsg.value = msg.message || '';
				saveDraft();
			} else if (msg.type === 'commitSucceeded' || msg.type === 'commitFailed') {
				busy = false;
				if (msg.type === 'commitSucceeded') {
					drafts.delete(msg.repoRoot);
					persistState();
					if (msg.repoRoot === currentState?.repoRoot) {
						commitMsg.value = '';
						amend.checked = false;
					}
				}
			}
			updateCounts();
			update();
		});

		updateCounts();
		vscode.postMessage({ type: 'ready' });
	</script>
</body>
</html>`;
	}

	public dispose(): void {
		this.view?.dispose();
		this.subscriptions.forEach(subscription => subscription.dispose());
		this.view = undefined;
	}
}
