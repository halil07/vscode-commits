import * as vscode from 'vscode';
import * as path from 'path';
import { GitCliService } from '../../core/gitCliService';
import { BlameLineInfo } from '../../core/types';
import { RepositoryManager } from '../repository/repositoryManager';

function formatRelativeAge(timestampSec: number): string {
	if (!timestampSec) {
		return 'Uncommitted';
	}
	const diffSec = Math.max(0, Math.floor(Date.now() / 1000) - timestampSec);
	if (diffSec < 60) {
		return 'just now';
	}
	const mins = Math.floor(diffSec / 60);
	if (mins < 60) {
		return `${mins}m ago`;
	}
	const hours = Math.floor(mins / 60);
	if (hours < 24) {
		return `${hours}h ago`;
	}
	const days = Math.floor(hours / 24);
	if (days < 30) {
		return `${days}d ago`;
	}
	const months = Math.floor(days / 30);
	if (months < 12) {
		return `${months}mo ago`;
	}
	return `${Math.floor(months / 12)}y ago`;
}

/**
 * Annotate with Git Blame, Silent Active-Line Inline Blame, & Code Block History (`git log -L`).
 * Renders theme-aware age-ordered blame annotations (`commitPro.blameTier0..4`)
 * and subtle inline active-line blame with clickable command hover actions.
 */
export class BlameAnnotationController implements vscode.Disposable {
	private readonly history = new Map<string, string>();
	private historyId = 0;
	private readonly annotatedDocuments = new Set<string>();
	private readonly blameCache = new Map<string, BlameLineInfo[]>();
	private readonly decorationTypes: vscode.TextEditorDecorationType[];
	private readonly inlineBlameDecorationType: vscode.TextEditorDecorationType;
	private readonly disposables: vscode.Disposable[] = [];
	private inlineTimer?: NodeJS.Timeout;

	private static readonly AGE_THEME_COLOR_IDS = [
		'commitPro.blameTier0',
		'commitPro.blameTier1',
		'commitPro.blameTier2',
		'commitPro.blameTier3',
		'commitPro.blameTier4'
	];

	constructor(
		private readonly gitCli: GitCliService,
		private readonly repoManager: RepositoryManager
	) {
		this.decorationTypes = BlameAnnotationController.AGE_THEME_COLOR_IDS.map(colorId =>
			vscode.window.createTextEditorDecorationType({
				isWholeLine: false,
				before: {
					margin: '0 14px 0 0',
					backgroundColor: new vscode.ThemeColor(colorId),
					color: new vscode.ThemeColor('editor.foreground'),
					fontStyle: 'normal'
				}
			})
		);

		this.inlineBlameDecorationType = vscode.window.createTextEditorDecorationType({
			isWholeLine: true,
			after: {
				margin: '0 0 0 28px',
				color: new vscode.ThemeColor('editorCodeLens.foreground'),
				fontStyle: 'italic'
			}
		});

		this.disposables.push(
			vscode.workspace.registerTextDocumentContentProvider('commitpro-history', {
				provideTextDocumentContent: uri => this.history.get(uri.toString()) ?? ''
			}),
			vscode.workspace.onDidCloseTextDocument(doc => {
				const key = doc.uri.toString();
				this.history.delete(key);
				this.annotatedDocuments.delete(key);
				this.blameCache.delete(key);
			}),
			vscode.workspace.onDidSaveTextDocument(doc => {
				this.blameCache.delete(doc.uri.toString());
				const editor = vscode.window.activeTextEditor;
				if (editor && editor.document.uri.toString() === doc.uri.toString()) {
					if (this.annotatedDocuments.has(doc.uri.toString())) {
						void this.applyAnnotations(editor);
					} else {
						this.scheduleInlineBlame(editor);
					}
				}
			}),
			vscode.window.onDidChangeActiveTextEditor(editor => {
				if (!editor) {
					return;
				}
				if (this.annotatedDocuments.has(editor.document.uri.toString())) {
					void this.applyAnnotations(editor);
				} else {
					this.scheduleInlineBlame(editor);
				}
			}),
			vscode.window.onDidChangeTextEditorSelection(event => {
				if (event.textEditor === vscode.window.activeTextEditor) {
					this.scheduleInlineBlame(event.textEditor);
				}
			}),
			vscode.workspace.onDidChangeConfiguration(e => {
				if (e.affectsConfiguration('commitPro.inlineBlame.enabled')) {
					const editor = vscode.window.activeTextEditor;
					if (editor) {
						this.scheduleInlineBlame(editor);
					}
				}
			})
		);
	}

	private buildCommitHover(item: BlameLineInfo, relPath: string): vscode.MarkdownString {
		const dateStr = item.authorTimestampSec
			? new Date(item.authorTimestampSec * 1000).toISOString().slice(0, 10)
			: 'Uncommitted';
		const argsLog = encodeURIComponent(JSON.stringify([item.hash]));
		const argsCopy = encodeURIComponent(JSON.stringify([item.hash]));
		const argsRemote = encodeURIComponent(JSON.stringify([item.hash]));
		const isCommitted = item.hash && !/^0+$/.test(item.hash);
		const actions = isCommitted
			? `\n\n[$(git-commit) Show in Log](command:commitPro.openCommitInLog?${argsLog}) · ` +
				`[$(copy) Copy SHA](command:commitPro.copyCommitSha?${argsCopy}) · ` +
				`[$(globe) Open on Remote](command:commitPro.openCommitOnRemote?${argsRemote})`
			: '';

		const hover = new vscode.MarkdownString(
			`### Commit \`${item.hash.slice(0, 10)}\`\n\n` +
			`- **Author:** ${item.author} ${item.authorEmail}\n` +
			`- **Date:** ${dateStr} (${formatRelativeAge(item.authorTimestampSec)})\n` +
			`- **File:** \`${relPath}\`\n` +
			`- **Summary:** ${item.summary}` +
			actions,
			true
		);
		hover.isTrusted = {
			enabledCommands: [
				'commitPro.openCommitInLog',
				'commitPro.copyCommitSha',
				'commitPro.openCommitOnRemote'
			]
		};
		return hover;
	}

	private scheduleInlineBlame(editor: vscode.TextEditor): void {
		if (this.inlineTimer) {
			clearTimeout(this.inlineTimer);
			this.inlineTimer = undefined;
		}
		const enabled = vscode.workspace
			.getConfiguration('commitPro.inlineBlame')
			.get<boolean>('enabled', true);
		const key = editor.document.uri.toString();
		if (!enabled || this.annotatedDocuments.has(key) || editor.document.uri.scheme !== 'file') {
			editor.setDecorations(this.inlineBlameDecorationType, []);
			return;
		}
		this.inlineTimer = setTimeout(() => {
			void this.updateInlineBlameForEditor(editor);
		}, 220);
	}

	public async updateInlineBlameForEditor(editor: vscode.TextEditor): Promise<void> {
		const uri = editor.document.uri;
		const key = uri.toString();
		if (this.annotatedDocuments.has(key) || uri.scheme !== 'file') {
			editor.setDecorations(this.inlineBlameDecorationType, []);
			return;
		}
		const repo = this.repoManager.getRepositoryForUri(uri);
		if (!repo) {
			editor.setDecorations(this.inlineBlameDecorationType, []);
			return;
		}
		const relPath = path.relative(repo.rootPath, uri.fsPath).replace(/\\/g, '/');
		let blameLines = this.blameCache.get(key);
		if (!blameLines) {
			blameLines = await this.gitCli.getFileBlame(repo.rootPath, relPath).catch(() => []);
			this.blameCache.set(key, blameLines);
		}
		const lineIdx = editor.selection.active.line;
		const lineInfo = blameLines.find(b => b.lineNumber === lineIdx + 1);
		if (!lineInfo) {
			editor.setDecorations(this.inlineBlameDecorationType, []);
			return;
		}
		const isUncommitted = !lineInfo.hash || /^0+$/.test(lineInfo.hash);
		const summaryShort = lineInfo.summary.length > 56 ? `${lineInfo.summary.slice(0, 55)}…` : lineInfo.summary;
		const text = isUncommitted
			? 'You · Uncommitted changes'
			: `${lineInfo.author}, ${formatRelativeAge(lineInfo.authorTimestampSec)} · ${summaryShort}`;

		editor.setDecorations(this.inlineBlameDecorationType, [
			{
				range: new vscode.Range(lineIdx, 0, lineIdx, 0),
				hoverMessage: this.buildCommitHover(lineInfo, relPath),
				renderOptions: {
					after: { contentText: text }
				}
			}
		]);
	}

	public async toggleAnnotateBlame(): Promise<void> {
		const editor = vscode.window.activeTextEditor;
		if (!editor) {
			vscode.window.showWarningMessage('Open a file in the editor to Annotate with Git Blame.');
			return;
		}

		const key = editor.document.uri.toString();
		if (this.annotatedDocuments.has(key)) {
			this.annotatedDocuments.delete(key);
			this.clearDecorations(editor);
			this.scheduleInlineBlame(editor);
			return;
		}

		this.annotatedDocuments.add(key);
		editor.setDecorations(this.inlineBlameDecorationType, []);
		await this.applyAnnotations(editor);
	}

	private clearDecorations(editor: vscode.TextEditor): void {
		for (const dt of this.decorationTypes) {
			editor.setDecorations(dt, []);
		}
	}

	private async applyAnnotations(editor: vscode.TextEditor): Promise<void> {
		const uri = editor.document.uri;
		const repo = this.repoManager.getRepositoryForUri(uri);
		if (!repo) {
			return;
		}

		const relPath = path.relative(repo.rootPath, uri.fsPath).replace(/\\/g, '/');
		const blameLines = await this.gitCli.getFileBlame(repo.rootPath, relPath);
		if (blameLines.length === 0) {
			vscode.window.showInformationMessage('No committed Git Blame history available for this file.');
			return;
		}
		this.blameCache.set(uri.toString(), blameLines);

		const timestamps = blameLines.map(b => b.authorTimestampSec).filter(t => t > 0);
		const minTime = timestamps.length > 0 ? Math.min(...timestamps) : 0;
		const maxTime = timestamps.length > 0 ? Math.max(...timestamps) : 1;
		const span = Math.max(1, maxTime - minTime);

		const buckets: vscode.DecorationOptions[][] = [[], [], [], [], []];

		for (const item of blameLines) {
			const zeroBasedLine = item.lineNumber - 1;
			if (zeroBasedLine < 0 || zeroBasedLine >= editor.document.lineCount) {
				continue;
			}

			const ageRatio = 1 - (item.authorTimestampSec - minTime) / span;
			const tierIndex = Math.min(4, Math.max(0, Math.floor(ageRatio * 5)));

			const dateStr = item.authorTimestampSec
				? new Date(item.authorTimestampSec * 1000).toISOString().slice(0, 10)
				: 'Uncommitted';
			const authorShort = item.author.slice(0, 14).padEnd(14, ' ');
			const label = ` ${dateStr} ${authorShort} ${item.shortHash} `;

			buckets[tierIndex].push({
				range: new vscode.Range(zeroBasedLine, 0, zeroBasedLine, 0),
				hoverMessage: this.buildCommitHover(item, relPath),
				renderOptions: {
					before: {
						contentText: label
					}
				}
			});
		}

		buckets.forEach((options, idx) => {
			editor.setDecorations(this.decorationTypes[idx], options);
		});
	}

	public async showFileHistory(resourceUri?: vscode.Uri): Promise<void> {
		const targetUri = resourceUri ?? vscode.window.activeTextEditor?.document.uri;
		if (!targetUri) {
			vscode.window.showWarningMessage('Select or open a file to view its Git History.');
			return;
		}
		const repo = this.repoManager.getRepositoryForUri(targetUri);
		if (!repo) {
			return;
		}
		const relPath = path.relative(repo.rootPath, targetUri.fsPath).replace(/\\/g, '/');
		await vscode.commands.executeCommand('commitPro.focusLogWindow', undefined, relPath);
	}

	public async showSelectionHistory(): Promise<void> {
		const editor = vscode.window.activeTextEditor;
		if (!editor) {
			vscode.window.showWarningMessage('Select a block of code in the editor first.');
			return;
		}
		const repo = this.repoManager.getRepositoryForUri(editor.document.uri);
		if (!repo) {
			return;
		}

		const relPath = path.relative(repo.rootPath, editor.document.uri.fsPath).replace(/\\/g, '/');
		const startLine = editor.selection.start.line + 1;
		const endLine = editor.selection.end.line + 1;

		const logOutput = await this.gitCli.getSelectionHistory(repo.rootPath, relPath, startLine, endLine);
		if (!logOutput.trim()) {
			vscode.window.showInformationMessage(`No history found for lines ${startLine}–${endLine} of ${relPath}.`);
			return;
		}

		const uri = editor.document.uri.with({
			scheme: 'commitpro-history',
			path: editor.document.uri.path + ' (' + startLine + '-' + endLine + ').diff',
			query: String(++this.historyId)
		});
		this.history.set(uri.toString(), '# ' + relPath + ' · ' + startLine + '–' + endLine + '\n\n' + logOutput);
		const doc = await vscode.workspace.openTextDocument(uri);
		await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preview: true });
	}

	public dispose(): void {
		if (this.inlineTimer) {
			clearTimeout(this.inlineTimer);
			this.inlineTimer = undefined;
		}
		this.inlineBlameDecorationType.dispose();
		for (const dt of this.decorationTypes) {
			dt.dispose();
		}
		for (const d of this.disposables) {
			d.dispose();
		}
	}
}
