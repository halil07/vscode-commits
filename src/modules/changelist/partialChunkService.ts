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
	endLine: number
): string | undefined {
	const blocks = computeDiffBlocks(oldLines, newLines);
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
			}
		}

		const oldSlice = oldLines.slice(sliceOldStart, sliceOldEnd);
		const newSlice = newLines.slice(sliceNewStart, sliceNewEnd);
		const oldCount = oldSlice.length;
		const newCount = newSlice.length;
		if (oldCount === 0 && newCount === 0) {
			continue;
		}

		const oldStart1 = oldCount === 0 ? sliceOldStart : sliceOldStart + 1;
		const newStart1 = newCount === 0
			? sliceOldStart + cumulativeDelta
			: sliceOldStart + cumulativeDelta + 1;

		hunks.push(
			`@@ -${oldStart1},${oldCount} +${newStart1},${newCount} @@`,
			...oldSlice.map(l => `-${l}`),
			...newSlice.map(l => `+${l}`)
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

/**
 * Partial Commit (Chunks / Lines) & Line-Level Rollback Service.
 * Enables rolling back selected lines in the active editor or staging only selected lines
 * into the Git index via LCS-aligned unified diff construction (`git apply --cached --unidiff-zero`),
 * as well as handling native Quick Diff gutter (`scm/change/title`) stage/revert actions.
 */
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
		const headContent = await this.gitCli.showFileAtRevision(repo.rootPath, `HEAD:${relPath}`);
		if (!headContent) {
			vscode.window.showWarningMessage('File has no HEAD revision to rollback from.');
			return;
		}

		const headLines = headContent.split(/\r?\n/);
		const workingLines = doc.getText().split(/\r?\n/);
		const selection = editor.selection;
		const startLine = selection.start.line;
		const endLine = selection.end.line > startLine && selection.end.character === 0
			? selection.end.line - 1 : selection.end.line;

		const blocks = computeDiffBlocks(headLines, workingLines);
		const selStart = startLine;
		const selEnd = endLine + 1;
		const overlapping = blocks.filter(b =>
			b.newStart === b.newEnd
				? b.newStart >= selStart && b.newStart <= selEnd
				: b.newEnd > selStart && b.newStart < selEnd
		);

		let replaceStartLine = startLine;
		let replaceEndLine = endLine;
		let replacementSlice: string[];

		if (overlapping.length === 1 && overlapping[0].oldEnd - overlapping[0].oldStart === overlapping[0].newEnd - overlapping[0].newStart) {
			const blk = overlapping[0];
			const clampedStart = Math.max(selStart, blk.newStart);
			const clampedEnd = Math.min(selEnd, blk.newEnd);
			const offset = clampedStart - blk.newStart;
			replaceStartLine = clampedStart;
			replaceEndLine = Math.max(clampedStart, clampedEnd - 1);
			replacementSlice = headLines.slice(blk.oldStart + offset, blk.oldStart + offset + (clampedEnd - clampedStart));
		} else if (overlapping.length > 0) {
			const first = overlapping[0];
			const last = overlapping[overlapping.length - 1];
			replaceStartLine = Math.min(first.newStart, doc.lineCount - 1);
			replaceEndLine = Math.max(replaceStartLine, Math.min(Math.max(last.newEnd - 1, first.newStart), doc.lineCount - 1));
			replacementSlice = headLines.slice(first.oldStart, last.oldEnd);
		} else {
			replacementSlice = headLines.slice(startLine, Math.min(endLine + 1, headLines.length));
		}

		const rangeToReplace = new vscode.Range(
			new vscode.Position(replaceStartLine, 0),
			new vscode.Position(replaceEndLine, doc.lineAt(replaceEndLine).text.length)
		);

		await editor.edit(editBuilder => {
			editBuilder.replace(rangeToReplace, replacementSlice.join('\n'));
		});
		await doc.save();
		await this.scmProvider.refreshRepository(repo.rootPath);
		vscode.window.showInformationMessage(`Rolled back lines ${replaceStartLine + 1}–${replaceEndLine + 1} in ${path.basename(doc.uri.fsPath)}.`);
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
		const indexLines = indexContent.split(/\r?\n/);
		const workingLines = doc.getText().split(/\r?\n/);

		const startLine = editor.selection.start.line;
		const end = editor.selection.end;
		const endLine = end.line > startLine && end.character === 0 ? end.line - 1 : end.line;

		const patch = buildPartialStagePatch(relPath, indexLines, workingLines, startLine, endLine);
		if (!patch) {
			vscode.window.showInformationMessage('Selected lines have no unstaged differences.');
			return;
		}

		try {
			await this.gitCli.applyPatchToIndex(repo.rootPath, patch);
			await this.scmProvider.refreshRepository(repo.rootPath);
			vscode.window.showInformationMessage(`Staged lines ${startLine + 1}–${endLine + 1} of ${relPath}.`);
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
		const patch = buildPartialStagePatch(relPath, indexContent.split(/\r?\n/), doc.getText().split(/\r?\n/), startLine, endLine);
		if (!patch) {
			return;
		}
		await this.gitCli.applyPatchToIndex(repo.rootPath, patch);
		await this.scmProvider.refreshRepository(repo.rootPath);
		vscode.window.showInformationMessage(`Staged hunk in ${path.basename(relPath)}.`);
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
		const headContent = await this.gitCli.showFileAtRevision(repo.rootPath, `HEAD:${relPath}`);
		if (!headContent) {
			return;
		}
		const headLines = headContent.split(/\r?\n/);
		const origStart = Math.max(0, change.originalStartLineNumber - 1);
		const origEnd = change.originalEndLineNumber > 0 ? change.originalEndLineNumber : origStart;
		const replacement = change.originalEndLineNumber === 0 ? '' : headLines.slice(origStart, origEnd).join('\n');

		const modStart = Math.max(0, change.modifiedStartLineNumber - 1);
		const modEnd = change.modifiedEndLineNumber > 0
			? Math.min(doc.lineCount - 1, change.modifiedEndLineNumber - 1)
			: Math.min(doc.lineCount - 1, modStart);
		const range = change.modifiedEndLineNumber === 0
			? new vscode.Range(new vscode.Position(modStart, 0), new vscode.Position(modStart, 0))
			: new vscode.Range(new vscode.Position(modStart, 0), new vscode.Position(modEnd, doc.lineAt(modEnd).text.length));

		const edit = new vscode.WorkspaceEdit();
		edit.replace(targetUri, range, change.modifiedEndLineNumber === 0 && replacement ? `${replacement}\n` : replacement);
		await vscode.workspace.applyEdit(edit);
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
