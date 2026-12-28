import * as vscode from 'vscode';
import * as path from 'path';
import { GitCliService } from '../../core/gitCliService';
import { RepositoryManager } from '../repository/repositoryManager';
import { ChangelistStore } from './changelistStore';
import { CommitProScmProvider } from './scmProvider';

export interface QuickDiffLineChange {
	readonly originalStartLineNumber: number;
	readonly originalEndLineNumber: number;
	readonly modifiedStartLineNumber: number;
	readonly modifiedEndLineNumber: number;
}

interface DiffBlock {
	readonly oldStart: number;
	readonly oldEnd: number;
	readonly newStart: number;
	readonly newEnd: number;
}

/**
 * Computes contiguous changed blocks between `oldLines` and `newLines` using LCS alignment.
 * Falls back to a single-block diff if the file matrix exceeds the memory ceiling.
 */
export function computeDiffBlocks(oldLines: string[], newLines: string[]): DiffBlock[] {
	const m = oldLines.length;
	const n = newLines.length;
	if (m * n > 2_000_000) {
		return oldLines.join('\n') === newLines.join('\n')
			? []
			: [{ oldStart: 0, oldEnd: m, newStart: 0, newEnd: n }];
	}

	const width = n + 1;
	const dp = new Uint32Array((m + 1) * width);
	for (let i = m - 1; i >= 0; i--) {
		for (let j = n - 1; j >= 0; j--) {
			if (oldLines[i] === newLines[j]) {
				dp[i * width + j] = dp[(i + 1) * width + (j + 1)] + 1;
			} else {
				const down = dp[(i + 1) * width + j];
				const right = dp[i * width + (j + 1)];
				dp[i * width + j] = down >= right ? down : right;
			}
		}
	}

	const blocks: DiffBlock[] = [];
	let i = 0;
	let j = 0;
	while (i < m || j < n) {
		if (i < m && j < n && oldLines[i] === newLines[j]) {
			i++;
			j++;
			continue;
		}
		const oldStart = i;
		const newStart = j;
		while (i < m || j < n) {
			if (i < m && j < n && oldLines[i] === newLines[j]) {
				break;
			}
			if (i < m && (j >= n || dp[(i + 1) * width + j] >= dp[i * width + (j + 1)])) {
				i++;
			} else if (j < n) {
				j++;
			}
		}
		blocks.push({ oldStart, oldEnd: i, newStart, newEnd: j });
	}
	return blocks;
}

/**
 * Builds an exact `--unidiff-zero` patch against the Git index (`oldLines`)
 * for only the diff hunks overlapping `[startLine, endLine]` (0-based inclusive) in `newLines`.
 */
export function buildPartialStagePatch(
	relPath: string,
	oldLines: string[],
	newLines: string[],
	startLine: number,
	endLine: number,
	oldHasFinalNewline = true,
	newHasFinalNewline = true,
	indexCRLF = false,
): string | undefined {
	// split() returns a trailing sentinel, not a second blank line in a Git patch.
	if (oldLines.at(-1) === '') { oldLines = oldLines.slice(0, -1); }
	if (newLines.at(-1) === '') { newLines = newLines.slice(0, -1); }
	const blocks = computeDiffBlocks(oldLines, newLines);
	const lastBlock = blocks.at(-1);
	if (oldHasFinalNewline !== newHasFinalNewline && oldLines.length && newLines.length &&
		oldLines.at(-1) === newLines.at(-1) && (!lastBlock ||
			(lastBlock.oldEnd < oldLines.length && lastBlock.newEnd < newLines.length))) {
		blocks.push({ oldStart: oldLines.length - 1, oldEnd: oldLines.length,
			newStart: newLines.length - 1, newEnd: newLines.length });
	}
	const selStart = startLine;
	const selEnd = endLine + 1; // exclusive
	const hunks: string[] = [];
	let cumulativeDelta = 0;

	for (const block of blocks) {
		const isPureDeletion = block.newStart === block.newEnd;
		const overlaps = isPureDeletion
			? block.newStart >= selStart && block.newStart <= selEnd
			: block.newEnd > selStart && block.newStart < selEnd;
		if (!overlaps) {
			continue;
		}

		let sliceOldStart = block.oldStart;
		let sliceOldEnd = block.oldEnd;
		let sliceNewStart = block.newStart;
		let sliceNewEnd = block.newEnd;

		const oldLen = block.oldEnd - block.oldStart;
		const newLen = block.newEnd - block.newStart;
		const partialSelection = !isPureDeletion && (selStart > block.newStart || selEnd < block.newEnd);
		if (partialSelection) {
			const clampedNewStart = Math.max(selStart, block.newStart);
			const clampedNewEnd = Math.min(selEnd, block.newEnd);
			if (oldLen === newLen) {
				const offset = clampedNewStart - block.newStart;
				sliceOldStart = block.oldStart + offset;
				sliceOldEnd = sliceOldStart + (clampedNewEnd - clampedNewStart);
				sliceNewStart = clampedNewStart;
				sliceNewEnd = clampedNewEnd;
			} else if (oldLen === 0) {
				sliceNewStart = clampedNewStart;
				sliceNewEnd = clampedNewEnd;
			} else {
				// There is no one-to-one mapping. Never stage the unselected remainder.
				throw new Error('Select the entire replacement to avoid staging other lines.');
			}
		}

		// Git owns the separator on the preceding line. Include it when adding
		// after an unterminated line or removing the last line and its separator.
		const anchorUnterminated = sliceOldStart > 0 && (
			(!oldHasFinalNewline && sliceOldStart === oldLines.length) ||
			(isPureDeletion && !newHasFinalNewline && sliceNewStart === newLines.length)
		);
		if (anchorUnterminated) { sliceOldStart--; }
		const oldSlice = oldLines.slice(sliceOldStart, sliceOldEnd);
		const newSlice = newLines.slice(sliceNewStart, sliceNewEnd);
		if (anchorUnterminated) { newSlice.unshift(oldLines[sliceOldStart]); }
		const oldCount = oldSlice.length;
		const newCount = newSlice.length;
		if (oldCount === 0 && newCount === 0) {
			continue;
		}

		const oldStart1 = oldCount === 0 ? sliceOldStart : sliceOldStart + 1;
		const newStart1 = newCount === 0
			? sliceOldStart + cumulativeDelta
			: sliceOldStart + cumulativeDelta + 1;

		const patchLines = (prefix: string, lines: string[], unterminated: boolean) =>
			lines.flatMap((line, i) => unterminated && i === lines.length - 1
				? [prefix + line, '\\ No newline at end of file']
				: [prefix + line + (indexCRLF ? '\r' : '')]);
		hunks.push(
			`@@ -${oldStart1},${oldCount} +${newStart1},${newCount} @@`,
			...patchLines('-', oldSlice, !oldHasFinalNewline && sliceOldEnd === oldLines.length),
			...patchLines('+', newSlice, !newHasFinalNewline && sliceOldEnd === oldLines.length && sliceNewEnd === newLines.length),
		);
		cumulativeDelta += newCount - oldCount;
	}

	if (hunks.length === 0) {
		return undefined;
	}

	return [
		`diff --git a/${relPath} b/${relPath}`,
		`--- a/${relPath}`,
		`+++ b/${relPath}`,
		...hunks,
		''
	].join('\n');
}

/** Replace a half-open interval of lines, including exactly one adjacent newline. */
export function lineReplacement(doc: vscode.TextDocument, start: number, end: number, lines: string[]) {
	const first = new vscode.Position(start, 0);
	if (end < doc.lineCount) {
		return {
			range: new vscode.Range(first, new vscode.Position(end, 0)),
			text: lines.length ? lines.join('\n') + '\n' : ''
		};
	}
	const last = doc.lineCount - 1;
	const finish = new vscode.Position(last, doc.lineAt(last).text.length);
	const from = start === 0 ? first : new vscode.Position(start - 1, doc.lineAt(start - 1).text.length);
	return { range: new vscode.Range(from, finish), text: (start && lines.length ? '\n' : '') + lines.join('\n') };
}

export class PartialChunkService {
	constructor(
		private readonly gitCli: GitCliService,
		private readonly repoManager: RepositoryManager,
		private readonly changelistStore: ChangelistStore,
		private readonly scmProvider: CommitProScmProvider
	) {}

	public async rollbackSelectedLines(): Promise<void> {
		const editor = vscode.window.activeTextEditor;
		if (!editor) {
			vscode.window.showWarningMessage('Open a modified file and select lines to rollback.');
			return;
		}

		const doc = editor.document;
		const repo = this.repoManager.getRepositoryForUri(doc.uri);
		if (!repo) {
			return;
		}

		const relPath = path.relative(repo.rootPath, doc.uri.fsPath).replace(/\\/g, '/');
		const baseline = await this.gitCli.showFileAtRevision(repo.rootPath, ':0:' + relPath);
		if (!baseline) {
			vscode.window.showWarningMessage('No staged content to restore for this file.');
			return;
		}
		const original = baseline.split(/\r?\n/);
		const current = doc.getText().split(/\r?\n/);
		const { start, end } = editor.selection;
		const startLine = start.line;
		const endLine = end.line > startLine && end.character === 0 ? end.line - 1 : end.line;
		const edits: ReturnType<typeof lineReplacement>[] = [];
		for (const block of computeDiffBlocks(original, current)) {
			const oldCount = block.oldEnd - block.oldStart;
			const newCount = block.newEnd - block.newStart;
			const from = Math.max(block.newStart, startLine);
			const to = Math.min(block.newEnd, endLine + 1);
			if (newCount === 0) {
				if (block.newStart < startLine || block.newStart > endLine + 1) { continue; }
				edits.push(lineReplacement(doc, block.newStart, block.newStart, original.slice(block.oldStart, block.oldEnd)));
			} else if (from < to) {
				if (oldCount && oldCount !== newCount && to - from !== newCount) {
					void vscode.window.showWarningMessage('Select the entire replacement to avoid changing other lines.');
					return;
				}
				const offset = block.oldStart - block.newStart;
				const lines = oldCount === newCount ? original.slice(from + offset, to + offset)
					: original.slice(block.oldStart, block.oldEnd);
				edits.push(lineReplacement(doc, from, to, lines));
			}
		}
		if (!edits.length) { return; }
		const applied = await editor.edit(builder => {
			for (const edit of edits) { builder.replace(edit.range, edit.text); }
		});
		if (!applied) { return; }
		await doc.save();
		await this.scmProvider.refreshRepository(repo.rootPath);
		vscode.window.showInformationMessage(`Rolled back lines ${startLine + 1}–${endLine + 1} in ${path.basename(doc.uri.fsPath)}.`);
	}

	public async stageSelectedLines(): Promise<void> {
		const editor = vscode.window.activeTextEditor;
		if (!editor) {
			vscode.window.showWarningMessage('Open a modified file and select lines to stage.');
			return;
		}

		const doc = editor.document;
		const repo = this.repoManager.getRepositoryForUri(doc.uri);
		if (!repo) {
			return;
		}

		const relPath = path.relative(repo.rootPath, doc.uri.fsPath).replace(/\\/g, '/');
		const indexContent = await this.gitCli.showFileAtRevision(repo.rootPath, `:0:${relPath}`);

		const startLine = editor.selection.start.line;
		const end = editor.selection.end;
		const endLine = end.line > startLine && end.character === 0 ? end.line - 1 : end.line;

		await this.stageRange(repo.rootPath, relPath, indexContent, doc.getText(), startLine, endLine,
			'Staged lines ' + (startLine + 1) + '–' + (endLine + 1) + ' of ' + relPath + '.');
	}

	private async stageRange(root: string, relPath: string, baseline: string, working: string,
		startLine: number, endLine: number, success: string): Promise<void> {
		try {
			const patch = buildPartialStagePatch(relPath, baseline.split(/\r?\n/), working.split(/\r?\n/),
				startLine, endLine, baseline.endsWith('\n'), working.endsWith('\n'), baseline.includes('\r\n'));
			if (!patch) {
				vscode.window.showInformationMessage('Selected lines have no unstaged differences.');
				return;
			}
			await this.gitCli.applyPatchToIndex(root, patch);
			await this.scmProvider.refreshRepository(root);
			vscode.window.showInformationMessage(success);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			vscode.window.showErrorMessage(`Could not stage selected chunk: ${msg}`);
		}
	}

	public async stageQuickDiffChange(
		uri?: vscode.Uri,
		changes?: QuickDiffLineChange[],
		index?: number
	): Promise<void> {
		const targetUri = uri ?? vscode.window.activeTextEditor?.document.uri;
		if (!targetUri) {
			return;
		}
		const change = changes && typeof index === 'number' ? changes[index] : undefined;
		if (!change) {
			await this.stageSelectedLines();
			return;
		}
		const repo = this.repoManager.getRepositoryForUri(targetUri);
		if (!repo) {
			return;
		}
		const doc = await vscode.workspace.openTextDocument(targetUri);
		const relPath = path.relative(repo.rootPath, targetUri.fsPath).replace(/\\/g, '/');
		const indexContent = await this.gitCli.showFileAtRevision(repo.rootPath, `:0:${relPath}`);
		const startLine = Math.max(0, change.modifiedStartLineNumber - 1);
		const endLine = Math.max(startLine, (change.modifiedEndLineNumber || change.modifiedStartLineNumber) - 1);
		await this.stageRange(repo.rootPath, relPath, indexContent, doc.getText(), startLine, endLine,
			'Staged hunk in ' + path.basename(relPath) + '.');
	}

	public async revertQuickDiffChange(
		uri?: vscode.Uri,
		changes?: QuickDiffLineChange[],
		index?: number
	): Promise<void> {
		const targetUri = uri ?? vscode.window.activeTextEditor?.document.uri;
		if (!targetUri) {
			return;
		}
		const change = changes && typeof index === 'number' ? changes[index] : undefined;
		if (!change) {
			await this.rollbackSelectedLines();
			return;
		}
		const repo = this.repoManager.getRepositoryForUri(targetUri);
		if (!repo) {
			return;
		}
		const doc = await vscode.workspace.openTextDocument(targetUri);
		const relPath = path.relative(repo.rootPath, targetUri.fsPath).replace(/\\/g, '/');
		const baseline = await this.gitCli.showFileAtRevision(repo.rootPath, `:0:${relPath}`);
		if (!baseline) {
			return;
		}
		const lines = baseline.split(/\r?\n/);
		const replacement = change.originalEndLineNumber === 0 ? []
			: lines.slice(change.originalStartLineNumber - 1, change.originalEndLineNumber);
		// A deletion is anchored after the preceding line, including line zero at BOF.
		const deleted = change.modifiedEndLineNumber === 0;
		const start = deleted ? change.modifiedStartLineNumber : change.modifiedStartLineNumber - 1;
		const end = deleted ? start : change.modifiedEndLineNumber;
		if (start < 0 || start > end || end > doc.lineCount) { return; }
		const { range, text } = lineReplacement(doc, start, end, replacement);
		const edit = new vscode.WorkspaceEdit();
		edit.replace(targetUri, range, text);
		if (!await vscode.workspace.applyEdit(edit)) { return; }
		await doc.save();
		await this.scmProvider.refreshRepository(repo.rootPath);
		vscode.window.showInformationMessage(`Reverted hunk in ${path.basename(relPath)}.`);
	}

	public async moveResourcesToChangelistInteractive(
		...resourceStates: vscode.SourceControlResourceState[]
	): Promise<void> {
		const uris =
			resourceStates.length > 0
				? resourceStates.map(r => r.resourceUri)
				: vscode.window.activeTextEditor
					? [vscode.window.activeTextEditor.document.uri]
					: [];

		if (uris.length === 0) {
			vscode.window.showWarningMessage('Select one or more changed files to move to a Changelist.');
			return;
		}

		const repo = this.repoManager.getRepositoryForUri(uris[0]);
		if (!repo) {
			return;
		}

		const lists = this.changelistStore.getChangelists(repo.rootPath);
		const pick = await vscode.window.showQuickPick(
			[
				...lists.map(l => ({
					label: `${l.isActive ? '$(check) ' : ''}${l.name}`,
					description: l.isDefault ? 'Default Changelist' : l.comment,
					id: l.id
				})),
				{
					label: '$(add) Create New Changelist...',
					description: 'Create a new bucket and move selected files into it',
					id: '__new__'
				}
			],
			{ placeHolder: `Move ${uris.length} file(s) to Changelist` }
		);

		if (!pick) {
			return;
		}

		let targetListId = pick.id;
		if (targetListId === '__new__') {
			const newName = await vscode.window.showInputBox({
				prompt: 'New Changelist Name',
				placeHolder: 'e.g., Auth-Refactor, Hotfix-104'
			});
			if (!newName) {
				return;
			}
			const created = await this.changelistStore.createChangelist(repo.rootPath, newName, '', true);
			targetListId = created.id;
		}

		const relPaths = uris.map(u => path.relative(repo.rootPath, u.fsPath).replace(/\\/g, '/'));
		await this.changelistStore.moveFilesToChangelist(repo.rootPath, relPaths, targetListId);
	}
}
