import { icon, webviewStyles, rebaseStyles } from '../../webview';
import * as vscode from 'vscode';
import * as path from 'path';
import { GitCliService } from '../../core/gitCliService';
import { ChangelistStore } from '../changelist/changelistStore';
import { CommitProScmProvider } from '../changelist/scmProvider';
import { RepositoryManager } from '../repository/repositoryManager';
import { GitLogViewProvider } from '../audit/gitLogViewProvider';
import { ShelfManager } from '../audit/shelfManager';
import { scanContentForSecrets } from '../commit/secretScanner';

/**
 * CodeLens provider displaying a direct "Open in CommitLoom 3-Pane Merge Editor"
 * action above Git conflict markers (`<<<<<<<`).
 */
export class ConflictCodeLensProvider implements vscode.CodeLensProvider {
	public provideCodeLenses(document: vscode.TextDocument): vscode.CodeLens[] {
		const lenses: vscode.CodeLens[] = [];
		const maxLines = Math.min(document.lineCount, 10_000);
		for (let i = 0; i < maxLines; i++) {
			const text = document.lineAt(i).text;
			if (text.startsWith('<<<<<<<')) {
				const range = new vscode.Range(i, 0, i, text.length);
				lenses.push(
					new vscode.CodeLens(range, {
						title: '$(git-merge) Open in CommitLoom 3-Pane Merge Editor',
						command: 'commitPro.openThreeWayMerge',
						arguments: [document.uri]
					})
				);
			}
		}
		return lenses;
	}
}

export interface GitCommitTerminalLink extends vscode.TerminalLink {
	readonly sha: string;
}

/**
 * Terminal Link Provider detecting Git commit SHAs (7-40 hex chars) in integrated terminal output
 * and jumping straight into CommitLoom's Commits Log filtered to that revision.
 */
export class GitTerminalLinkProvider implements vscode.TerminalLinkProvider<GitCommitTerminalLink> {
	constructor(private readonly gitLogView: GitLogViewProvider) {}

	public provideTerminalLinks(context: vscode.TerminalLinkContext): GitCommitTerminalLink[] {
		const links: GitCommitTerminalLink[] = [];
		const regex = /\b([0-9a-f]{7,40})\b/gi;
		let match: RegExpExecArray | null;
		while ((match = regex.exec(context.line)) !== null) {
			const sha = match[1];
			// Avoid false positives on purely numeric dates/IDs unless full 40-char SHA
			if (/^\d+$/.test(sha) && sha.length < 40) {
				continue;
			}
			links.push({
				startIndex: match.index,
				length: sha.length,
				tooltip: `Inspect commit ${sha.slice(0, 7)} in CommitLoom Log`,
				sha
			});
		}
		return links;
	}

	public async handleTerminalLink(link: GitCommitTerminalLink): Promise<void> {
		await this.gitLogView.focusWithSearch(link.sha);
	}
}

/**
 * Deep-Link URI Handler supporting:
 * - `vscode://HalilCeyhan.commit-pro/commit/<sha>`
 * - `vscode://HalilCeyhan.commit-pro/compare/<from>...<to>`
 */
export class CommitProUriHandler implements vscode.UriHandler {
	constructor(private readonly gitLogView: GitLogViewProvider) {}

	public async handleUri(uri: vscode.Uri): Promise<void> {
		const normalizedPath = uri.path.replace(/^\/+/, '');
		const commitMatch = /^commit\/([0-9a-f]{4,40})$/i.exec(normalizedPath);
		if (commitMatch) {
			await this.gitLogView.focusWithSearch(commitMatch[1]);
			return;
		}
		const compareMatch = /^compare\/([^/.]+)(?:\.\.\.|\.\.)([^/]+)$/.exec(normalizedPath);
		if (compareMatch) {
			await this.gitLogView.compareCommits(compareMatch[1], compareMatch[2]);
		}
	}
}

interface ParsedRebaseLine {
	readonly kind: 'command' | 'raw';
	action?: string;
	hash?: string;
	subject?: string;
	raw: string;
}

export function parseRebaseTodoDocument(text: string): ParsedRebaseLine[] {
	const cmdRegex = /^(pick|p|reword|r|edit|e|squash|s|fixup|f|drop|d)\s+([0-9a-f]{4,40})(?:\s+(.*))?$/i;
	const normalizeAction = (raw: string): string => {
		const lower = raw.toLowerCase();
		const map: Record<string, string> = {
			p: 'pick',
			r: 'reword',
			e: 'edit',
			s: 'squash',
			f: 'fixup',
			d: 'drop'
		};
		return map[lower] ?? lower;
	};
	return text.split(/\r?\n/).map(raw => {
		const m = cmdRegex.exec(raw.trim());
		if (m) {
			return {
				kind: 'command',
				action: normalizeAction(m[1]),
				hash: m[2],
				subject: m[3] ?? '',
				raw
			};
		}
		return { kind: 'raw', raw };
	});
}

export function serializeRebaseTodoLines(lines: ParsedRebaseLine[]): string {
	return lines
		.map(l => (l.kind === 'command' ? `${l.action} ${l.hash}${l.subject ? ` ${l.subject}` : ''}` : l.raw))
		.join('\n');
}

/**
 * Custom Text Editor (`commitPro.rebaseTodoEditor`) for `git-rebase-todo` files.
 * Synchronizes visual reorder and action edits directly into the underlying TextDocument
 * so VS Code's native Undo/Redo and Save (`Ctrl+S`) remain authoritative.
 */
export class RebaseTodoCustomEditorProvider implements vscode.CustomTextEditorProvider {
	public static readonly viewType = 'commitPro.rebaseTodoEditor';

	public async resolveCustomTextEditor(
		document: vscode.TextDocument,
		webviewPanel: vscode.WebviewPanel
	): Promise<void> {
		webviewPanel.webview.options = { enableScripts: true };
		webviewPanel.webview.html = this.getHtml(webviewPanel.webview);

		const updateWebview = () => {
			webviewPanel.webview.postMessage({
				type: 'update',
				lines: parseRebaseTodoDocument(document.getText())
			});
		};

		const changeSub = vscode.workspace.onDidChangeTextDocument(e => {
			if (e.document.uri.toString() === document.uri.toString()) {
				updateWebview();
			}
		});

		const msgSub = webviewPanel.webview.onDidReceiveMessage(async msg => {
			if (msg.type === 'ready') {
				updateWebview();
				return;
			}
			if (msg.type === 'applyLines' && Array.isArray(msg.lines)) {
				const nextText = serializeRebaseTodoLines(msg.lines as ParsedRebaseLine[]);
				if (nextText === document.getText()) {
					return;
				}
				const edit = new vscode.WorkspaceEdit();
				const lastLine = Math.max(0, document.lineCount - 1);
				const fullRange = new vscode.Range(
					new vscode.Position(0, 0),
					new vscode.Position(lastLine, document.lineAt(lastLine).text.length)
				);
				edit.replace(document.uri, fullRange, nextText);
				await vscode.workspace.applyEdit(edit);
			} else if (msg.type === 'save') {
				await document.save();
			}
		});

		webviewPanel.onDidDispose(() => {
			changeSub.dispose();
			msgSub.dispose();
		});
	}

	private getHtml(webview: vscode.Webview): string {
		const nonce = String(Date.now());
		return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>
	${webviewStyles}
	${rebaseStyles}
	.row { display: grid; grid-template-columns: 110px minmax(85px, auto) 1fr auto; gap: 14px; align-items: center; padding: 12px 16px; }
	.row + .row { border-top: 1px solid var(--line); }
	.subject, code { overflow-wrap: anywhere; }
	#rows:empty::before { content: "No rebase commands in this file."; display: block; padding: 24px; text-align: center; color: var(--muted); }
	@media (max-width: 620px) {
		.row { grid-template-columns: 92px 1fr auto; padding: 10px; gap: 8px; }
		.subject { grid-row: 2; grid-column: 1/-1; }
	}
</style>
</head>
<body>
	<header class="page-bar">
		<h1 class="page-title">${icon('rebase')} Rebase todo</h1>
		<span class="pill" id="total"></span>
		<span class="muted">Change an action or move a commit to reorder it.</span>
	</header>
	<main><div class="sheet" id="rows"></div></main>
	<footer class="action-bar">
		<button class="primary" id="saveBtn" title="Ctrl/⌘ + S">${icon('save')} Save</button>
	</footer>
	<script nonce="${nonce}">
		const vscode = acquireVsCodeApi();
		let allLines = [];
		const actions = ['pick', 'reword', 'edit', 'squash', 'fixup', 'drop'];

		function render() {
			const container = document.getElementById('rows');
			container.replaceChildren();
			const cmdIndices = [];
			allLines.forEach((l, idx) => { if (l.kind === 'command') cmdIndices.push(idx); });
			document.getElementById('total').textContent = cmdIndices.length + (cmdIndices.length === 1 ? ' commit' : ' commits');
			cmdIndices.forEach((lineIdx, pos) => {
				const item = allLines[lineIdx];
				const row = document.createElement('div');
				row.className = 'row';
				row.dataset.operation = item.action;
				const sel = document.createElement('select');
				sel.setAttribute('aria-label', 'Action for ' + item.hash);
				for (const act of actions) {
					const opt = document.createElement('option');
					opt.value = act;
					opt.textContent = act;
					if (act === item.action) opt.selected = true;
					sel.append(opt);
				}
				sel.onchange = () => {
					allLines[lineIdx] = { ...item, action: sel.value };
					vscode.postMessage({ type: 'applyLines', lines: allLines });
				};
				const sha = document.createElement('code');
				sha.textContent = item.hash;
				const subj = document.createElement('span');
				subj.className = 'subject';
				subj.textContent = item.subject || '';
				const controls = document.createElement('div');
				const up = document.createElement('button');
				up.title = 'Move up';
				up.textContent = '↑';
				up.disabled = pos === 0;
				up.onclick = () => {
					const prevIdx = cmdIndices[pos - 1];
					[allLines[prevIdx], allLines[lineIdx]] = [allLines[lineIdx], allLines[prevIdx]];
					vscode.postMessage({ type: 'applyLines', lines: allLines });
				};
				const down = document.createElement('button');
				down.title = 'Move down';
				down.textContent = '↓';
				down.disabled = pos === cmdIndices.length - 1;
				down.onclick = () => {
					const nextIdx = cmdIndices[pos + 1];
					[allLines[nextIdx], allLines[lineIdx]] = [allLines[lineIdx], allLines[nextIdx]];
					vscode.postMessage({ type: 'applyLines', lines: allLines });
				};
				controls.append(up, ' ', down);
				row.append(sel, sha, subj, controls);
				container.append(row);
			});
		}

		document.getElementById('saveBtn').onclick = () => vscode.postMessage({ type: 'save' });
		window.addEventListener('message', e => {
			if (e.data?.type === 'update') {
				allLines = e.data.lines || [];
				render();
			}
		});
		vscode.postMessage({ type: 'ready' });
	</script>
</body>
</html>`;
	}
}

/**
 * Real-time offline Secret Diagnostics + Quick Fix CodeActionProvider.
 * Highlights accidental credentials in open files and offers quick fixes to ignore or add to `.gitignore`.
 */
export class SecretDiagnosticsController implements vscode.CodeActionProvider, vscode.Disposable {
	public static readonly DIAGNOSTIC_CODE = 'commitPro.secret';
	private readonly collection: vscode.DiagnosticCollection;
	private readonly pending = new Map<string, NodeJS.Timeout>();
	private readonly disposables: vscode.Disposable[] = [];

	constructor(private readonly repoManager: RepositoryManager) {
		this.collection = vscode.languages.createDiagnosticCollection('commitProSecrets');
		this.disposables.push(
			this.collection,
			vscode.workspace.onDidOpenTextDocument(doc => this.scanDocument(doc)),
			vscode.workspace.onDidSaveTextDocument(doc => this.scanDocument(doc)),
			vscode.workspace.onDidChangeTextDocument(({ document, contentChanges }) => {
				if (document.uri.scheme !== 'file' || !contentChanges.length) {
					return;
				}
				const key = document.uri.toString();
				clearTimeout(this.pending.get(key));
				this.pending.set(key, setTimeout(() => this.scanDocument(document), 300));
			}),
			vscode.workspace.onDidCloseTextDocument(doc => {
				const key = doc.uri.toString();
				clearTimeout(this.pending.get(key));
				this.pending.delete(key);
				this.collection.delete(doc.uri);
			}),
			vscode.workspace.onDidChangeConfiguration(e => {
				if (e.affectsConfiguration('commitPro.qualityGates.checkSecrets')) {
					for (const doc of vscode.workspace.textDocuments) {
						this.scanDocument(doc);
					}
				}
			})
		);
	}

	public scanDocument(doc: vscode.TextDocument): void {
		const key = doc.uri.toString();
		clearTimeout(this.pending.get(key));
		this.pending.delete(key);
		if (doc.uri.scheme !== 'file') {
			return;
		}
		const enabled = vscode.workspace
			.getConfiguration('commitPro.qualityGates')
			.get<boolean>('checkSecrets', true);
		if (!enabled) {
			this.collection.delete(doc.uri);
			return;
		}
		const repo = this.repoManager.getRepositoryForUri(doc.uri);
		if (!repo) {
			return;
		}
		const relPath = path.relative(repo.rootPath, doc.uri.fsPath).replace(/\\/g, '/');
		const findings = scanContentForSecrets(relPath, doc.getText());
		const diagnostics = findings.map(f => {
			const lineIdx = Math.max(0, Math.min(doc.lineCount - 1, f.line - 1));
			const lineLen = doc.lineAt(lineIdx).text.length;
			const diag = new vscode.Diagnostic(
				new vscode.Range(lineIdx, 0, lineIdx, lineLen),
				`Potential secret detected (${f.rule}): ${f.preview}`,
				vscode.DiagnosticSeverity.Warning
			);
			diag.source = 'CommitLoom Secret Scanner';
			diag.code = SecretDiagnosticsController.DIAGNOSTIC_CODE;
			return diag;
		});
		this.collection.set(doc.uri, diagnostics);
	}

	public provideCodeActions(
		document: vscode.TextDocument,
		_range: vscode.Range,
		context: vscode.CodeActionContext
	): vscode.CodeAction[] {
		const secretDiags = (context.diagnostics || []).filter(
			d => d.code === SecretDiagnosticsController.DIAGNOSTIC_CODE
		);
		if (secretDiags.length === 0) {
			return [];
		}

		const actions: vscode.CodeAction[] = [];
		const first = secretDiags[0];
		const lineIdx = first.range.start.line;
		const lineText = document.lineAt(lineIdx).text;

		const ignoreAction = new vscode.CodeAction(
			'CommitLoom: Suppress secret warning on this line',
			vscode.CodeActionKind.QuickFix
		);
		ignoreAction.diagnostics = [first];
		const edit = new vscode.WorkspaceEdit();
		edit.insert(document.uri, new vscode.Position(lineIdx, lineText.length), ' // commitpro-ignore-secret');
		ignoreAction.edit = edit;
		actions.push(ignoreAction);

		const gitignoreAction = new vscode.CodeAction(
			'CommitLoom: Add file to .gitignore',
			vscode.CodeActionKind.QuickFix
		);
		gitignoreAction.diagnostics = [first];
		gitignoreAction.command = {
			title: 'Add to .gitignore',
			command: 'commitPro.addToGitignore',
			arguments: [document.uri]
		};
		actions.push(gitignoreAction);

		return actions;
	}

	public dispose(): void {
		for (const timer of this.pending.values()) {
			clearTimeout(timer);
		}
		this.pending.clear();
		for (const d of this.disposables) {
			d.dispose();
		}
	}
}

/**
 * Registers CommitLoom Language Model Tools (`vscode.lm.registerTool`) for VS Code Copilot / Agent Mode.
 * Destructive or mutating operations require user confirmation via `prepareInvocation`.
 */
export function registerCommitProLmTools(
	gitCli: GitCliService,
	repoManager: RepositoryManager,
	changelistStore: ChangelistStore,
	scmProvider: CommitProScmProvider,
	shelfManager: ShelfManager
): vscode.Disposable[] {
	const lm = (vscode as unknown as {
		lm?: {
			registerTool?: <T>(name: string, tool: vscode.LanguageModelTool<T>) => vscode.Disposable;
		};
	}).lm;
	if (!lm || typeof lm.registerTool !== 'function') {
		return [];
	}

	const disposables: vscode.Disposable[] = [];

	disposables.push(
		lm.registerTool<Record<string, never>>('commitPro_getRepoState', {
			prepareInvocation: () => ({
				invocationMessage: 'Reading CommitLoom Git repository state and changelists'
			}),
			invoke: async () => {
				const repo = repoManager.getActiveRepository();
				if (!repo) {
					return new vscode.LanguageModelToolResult([
						new vscode.LanguageModelTextPart(JSON.stringify({ error: 'No active Git repository.' }))
					]);
				}
				const changes = scmProvider.getLatestChanges(repo.rootPath);
				const changelists = changelistStore.getChangelists(repo.rootPath);
				const opState = await gitCli.getOperationState(repo.rootPath, changes.filter(c => c.isConflicted).length).catch(() => ({
					kind: 'none',
					conflictCount: 0,
					label: ''
				}));
				return new vscode.LanguageModelToolResult([
					new vscode.LanguageModelTextPart(
						JSON.stringify({
							repository: repo.name,
							branch: repo.currentBranch,
							ahead: repo.ahead,
							behind: repo.behind,
							stagingMode: scmProvider.getStagingMode(),
							operationState: opState,
							changelists: changelists.map(c => ({ id: c.id, name: c.name, isActive: c.isActive, files: c.files })),
							changes: changes.map(c => ({
								path: c.relativePath,
								staged: c.isStaged,
								untracked: c.isUntracked,
								conflicted: c.isConflicted
							}))
						})
					)
				]);
			}
		})
	);

	disposables.push(
		lm.registerTool<{ name: string; files: string[]; comment?: string }>('commitPro_groupChangelist', {
			prepareInvocation: options => ({
				invocationMessage: `Creating CommitLoom Changelist "${options.input.name}"`,
				confirmationMessages: {
					title: 'Group Files into CommitLoom Changelist',
					message: new vscode.MarkdownString(
						`Create/update Changelist **${options.input.name}** with ${options.input.files?.length ?? 0} file(s)?`
					)
				}
			}),
			invoke: async options => {
				const repo = repoManager.getActiveRepository();
				if (!repo) {
					return new vscode.LanguageModelToolResult([
						new vscode.LanguageModelTextPart('No active Git repository.')
					]);
				}
				const { name, files = [], comment = '' } = options.input;
				const existing = changelistStore.getChangelists(repo.rootPath).find(l => l.name === name);
				const target = existing ?? await changelistStore.createChangelist(repo.rootPath, name, comment, false);
				if (files.length > 0) {
					await changelistStore.moveFilesToChangelist(repo.rootPath, files, target.id);
				}
				return new vscode.LanguageModelToolResult([
					new vscode.LanguageModelTextPart(`Grouped ${files.length} file(s) into Changelist "${target.name}".`)
				]);
			}
		})
	);

	disposables.push(
		lm.registerTool<{ name?: string; files?: string[] }>('commitPro_createSafetyShelf', {
			prepareInvocation: options => ({
				invocationMessage: `Creating CommitLoom safety shelf "${options.input.name || 'AI Safety Snapshot'}"`,
				confirmationMessages: {
					title: 'Create CommitLoom Safety Shelf Snapshot',
					message: new vscode.MarkdownString(
						`Save a non-destructive patch backup (**${options.input.name || 'AI Safety Snapshot'}**) to CommitLoom Shelf?`
					)
				}
			}),
			invoke: async options => {
				const repo = repoManager.getActiveRepository();
				if (!repo) {
					return new vscode.LanguageModelToolResult([
						new vscode.LanguageModelTextPart('No active Git repository.')
					]);
				}
				const targetFiles = options.input.files && options.input.files.length > 0
					? options.input.files
					: scmProvider.getLatestChanges(repo.rootPath).filter(c => !c.isUntracked).map(c => c.relativePath);
				const entry = await shelfManager.createSafetyShelf(
					repo.rootPath,
					options.input.name || `Safety Snapshot (${new Date().toISOString().slice(0, 16)})`,
					targetFiles
				);
				return new vscode.LanguageModelToolResult([
					new vscode.LanguageModelTextPart(
						entry
							? `Saved safety shelf "${entry.name}" (${entry.files.length} file(s), base ${entry.baseCommitSha}).`
							: 'No modified tracked files produced a diff to shelve.'
					)
				]);
			}
		})
	);

	return disposables;
}

/**
 * Timeline is optional and is not exposed in our minimum VS Code typings.
 * Surfaces CommitLoom Patch Shelf entries affecting the currently open file inside VS Code's native Timeline view.
 */
export function registerOptionalShelfTimelineProvider(
	repoManager: RepositoryManager,
	shelfManager: ShelfManager
): vscode.Disposable | undefined {
	const workspaceWithTimeline = vscode.workspace as unknown as {
		registerTimelineProvider?: (
			id: string,
			label: string,
			schemes: string[],
			provider: {
				readonly onDidChangeTimeline: vscode.Event<unknown>;
				provideTimeline: (uri: vscode.Uri) => Promise<{ items: unknown[] }>;
			}
		) => vscode.Disposable;
	};
	if (typeof workspaceWithTimeline.registerTimelineProvider !== 'function') {
		return undefined;
	}
	const onDidChange = new vscode.EventEmitter<unknown>();
	const provider = {
		onDidChangeTimeline: onDidChange.event,
		provideTimeline: async (uri: vscode.Uri) => {
			const repo = repoManager.getRepositoryForUri(uri);
			if (!repo) {
				return { items: [] };
			}
			const relPath = path.relative(repo.rootPath, uri.fsPath).replace(/\\/g, '/');
			const entries = await shelfManager.listShelfEntries(repo.rootPath);
			const matching = entries.filter(e => e.files.includes(relPath));
			return {
				items: matching.map(e => ({
					id: e.id,
					label: `Shelf: ${e.name}`,
					description: `Base ${e.baseCommitSha.slice(0, 7)}`,
					timestamp: Date.parse(e.createdAtIso) || Date.now(),
					source: 'commitPro.shelfTimeline',
					iconPath: new vscode.ThemeIcon('archive'),
					command: {
						title: 'Preview Shelf Patch',
						command: 'vscode.open',
						arguments: [vscode.Uri.file(e.patchFilePath)]
					}
				}))
			};
		}
	};
	let registration: vscode.Disposable;
	try {
		registration = workspaceWithTimeline.registerTimelineProvider(
			'commitPro.shelfTimeline', 'CommitLoom Shelf Snapshots', ['file'], provider
		);
	} catch (error) {
		onDidChange.dispose();
		console.warn('CommitLoom: Shelf Timeline unavailable', error);
		return undefined;
	}
	const sub = shelfManager.onDidChangeTreeData(() => onDidChange.fire({ reset: true }));
	return {
		dispose: () => {
			sub.dispose();
			onDidChange.dispose();
			registration.dispose();
		}
	};
}

/**
 * Registers all CommitLoom native VS Code API integrations.
 */
export function registerNativeIntegrations(
	gitCli: GitCliService,
	repoManager: RepositoryManager,
	changelistStore: ChangelistStore,
	scmProvider: CommitProScmProvider,
	shelfManager: ShelfManager,
	gitLogView: GitLogViewProvider
): vscode.Disposable[] {
	const disposables: vscode.Disposable[] = [];
	const conflictLens = new ConflictCodeLensProvider();
	const terminalLinks = new GitTerminalLinkProvider(gitLogView);
	const uriHandler = new CommitProUriHandler(gitLogView);
	const rebaseTodoEditor = new RebaseTodoCustomEditorProvider();
	const secretDiagnostics = new SecretDiagnosticsController(repoManager);

	disposables.push(secretDiagnostics);

	if (typeof vscode.languages.registerCodeLensProvider === 'function') {
		disposables.push(vscode.languages.registerCodeLensProvider({ scheme: 'file' }, conflictLens));
	}
	if (typeof vscode.languages.registerCodeActionsProvider === 'function') {
		disposables.push(
			vscode.languages.registerCodeActionsProvider({ scheme: 'file' }, secretDiagnostics, {
				providedCodeActionKinds: [vscode.CodeActionKind.QuickFix]
			})
		);
	}
	if (typeof vscode.window.registerTerminalLinkProvider === 'function') {
		disposables.push(vscode.window.registerTerminalLinkProvider(terminalLinks));
	}
	if (typeof vscode.window.registerUriHandler === 'function') {
		disposables.push(vscode.window.registerUriHandler(uriHandler));
	}
	if (typeof vscode.window.registerCustomEditorProvider === 'function') {
		disposables.push(
			vscode.window.registerCustomEditorProvider(RebaseTodoCustomEditorProvider.viewType, rebaseTodoEditor)
		);
	}

	disposables.push(...registerCommitProLmTools(gitCli, repoManager, changelistStore, scmProvider, shelfManager));

	const timelineDisp = registerOptionalShelfTimelineProvider(repoManager, shelfManager);
	if (timelineDisp) {
		disposables.push(timelineDisp);
	}

	return disposables;
}
