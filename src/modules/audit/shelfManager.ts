import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs/promises';
import * as crypto from 'crypto';
import { GitCliService } from '../../core/gitCliService';
import { ShelfEntry, StashEntry } from '../../core/types';
import { ChangelistStore } from '../changelist/changelistStore';
import { CommitProScmProvider } from '../changelist/scmProvider';
import { RepositoryManager } from '../repository/repositoryManager';

export class ShelfOrStashTreeItem extends vscode.TreeItem {
	constructor(
		label: string,
		collapsibleState: vscode.TreeItemCollapsibleState,
		public readonly kind: 'section' | 'shelfEntry' | 'stashEntry',
		public readonly shelfEntry?: ShelfEntry,
		public readonly stashEntry?: StashEntry,
		description?: string,
		tooltip?: string
	) {
		super(label, collapsibleState);
		this.contextValue = kind;
		this.id = shelfEntry?.id ?? stashEntry?.ref ?? kind + ':' + label;
		this.description = description;
		this.tooltip = tooltip;
		if (kind === 'shelfEntry') {
			this.iconPath = new vscode.ThemeIcon('archive');
		} else if (kind === 'stashEntry') {
			this.iconPath = new vscode.ThemeIcon('package');
		} else {
			this.iconPath = new vscode.ThemeIcon('folder');
		}
	}
}

/**
 * Patch Shelf & Git Native Stash Manager (`commitPro.shelfView`).
 * Stores file/chunk-granular patches alongside Base revision metadata in `.vscode/commit-pro/shelf/`
 * or VS Code's isolated extension storage (`commitPro.shelfStorageLocation`).
 * Supports unshelving onto dirty working trees with 3-way merge (`git apply --3way`),
 * plus stash Apply, Drop, Branch-from-Stash, and Multi-Diff / Patch preview.
 */
export class ShelfManager implements vscode.TreeDataProvider<ShelfOrStashTreeItem>, vscode.Disposable {
	private readonly sections = ['Patch Shelf (.patch + Base Revision)', 'Git Native Stashes']
		.map(label => new ShelfOrStashTreeItem(label, vscode.TreeItemCollapsibleState.Expanded, 'section'));
	private readonly _onDidChangeTreeData = new vscode.EventEmitter<ShelfOrStashTreeItem | undefined | void>();
	public readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

	constructor(
		private readonly gitCli: GitCliService,
		private readonly repoManager: RepositoryManager,
		private readonly changelistStore: ChangelistStore,
		private readonly scmProvider: CommitProScmProvider,
		private readonly extensionStorageUri?: vscode.Uri
	) {
		this.repoManager.onDidChangeRepositories(() => this.refresh());
	}

	public refresh(): void {
		this._onDidChangeTreeData.fire();
	}

	private getShelfDir(repoRoot: string): string {
		const loc = vscode.workspace
			.getConfiguration('commitPro')
			.get<'workspace' | 'extensionStorage'>('shelfStorageLocation', 'workspace');
		if (loc === 'extensionStorage' && this.extensionStorageUri) {
			const repoKey = crypto.createHash('sha1').update(repoRoot).digest('hex').slice(0, 12);
			return path.join(this.extensionStorageUri.fsPath, 'shelf', repoKey);
		}
		return path.join(repoRoot, '.vscode', 'commit-pro', 'shelf');
	}

	private getShelfIndexFile(repoRoot: string): string {
		return path.join(this.getShelfDir(repoRoot), 'shelf-index.json');
	}

	public async listShelfEntries(repoRoot: string): Promise<ShelfEntry[]> {
		try {
			const raw = await fs.readFile(this.getShelfIndexFile(repoRoot), 'utf8');
			const parsed = JSON.parse(raw) as ShelfEntry[];
			return Array.isArray(parsed) ? parsed : [];
		} catch {
			return [];
		}
	}

	public async getTotalItemCount(): Promise<number> {
		const repo = this.repoManager.getActiveRepository();
		if (!repo) {
			return 0;
		}
		const [shelves, stashes] = await Promise.all([
			this.listShelfEntries(repo.rootPath).catch(() => []),
			this.gitCli.listStashes(repo.rootPath).catch(() => [])
		]);
		return shelves.length + stashes.length;
	}

	private async saveShelfEntries(repoRoot: string, entries: ShelfEntry[]): Promise<void> {
		const dir = this.getShelfDir(repoRoot);
		await fs.mkdir(dir, { recursive: true });
		await fs.writeFile(this.getShelfIndexFile(repoRoot), JSON.stringify(entries, null, 2), 'utf8');
	}

	public async createSafetyShelf(repoRoot: string, shelfName: string, relativePaths: string[]): Promise<ShelfEntry | undefined> {
		if (relativePaths.length === 0) {
			return undefined;
		}
		const patchContent = await this.gitCli.createDiffPatch(repoRoot, relativePaths);
		if (!patchContent.trim()) {
			return undefined;
		}
		const { stdout: headShaOut } = await this.gitCli.execGit(repoRoot, ['rev-parse', 'HEAD'], { allowNonZeroExit: true });
		const baseCommitSha = headShaOut.trim().slice(0, 12);
		const shelfDir = this.getShelfDir(repoRoot);
		await fs.mkdir(shelfDir, { recursive: true });
		const id = `shelf-${Date.now()}`;
		const patchFilePath = path.join(shelfDir, `${id}.patch`);
		await fs.writeFile(patchFilePath, patchContent, 'utf8');
		const entry: ShelfEntry = {
			id,
			name: shelfName.trim(),
			createdAtIso: new Date().toISOString(),
			repoRoot,
			baseCommitSha,
			patchFilePath,
			files: relativePaths
		};
		const entries = await this.listShelfEntries(repoRoot);
		entries.unshift(entry);
		await this.saveShelfEntries(repoRoot, entries);
		this.refresh();
		return entry;
	}

	public async shelveChangesInteractive(
		...resourceStates: vscode.SourceControlResourceState[]
	): Promise<void> {
		const repo = this.repoManager.getActiveRepository();
		if (!repo) {
			return;
		}

		let targetRelPaths: string[];
		if (resourceStates && resourceStates.length > 0) {
			targetRelPaths = resourceStates
				.filter(r => r && r.resourceUri)
				.map(r => path.relative(repo.rootPath, r.resourceUri.fsPath).replace(/\\/g, '/'));
		} else {
			const activeList = this.changelistStore.getActiveChangelist(repo.rootPath);
			targetRelPaths = [...activeList.files];
		}

		if (targetRelPaths.length === 0) {
			vscode.window.showWarningMessage('No modified tracked files to shelve.');
			return;
		}

		const defaultTitle = `Shelved ${targetRelPaths.length} file(s) on ${repo.currentBranch}`;
		const shelfName = await vscode.window.showInputBox({
			prompt: 'Enter name/comment for Shelf entry',
			value: defaultTitle
		});
		if (!shelfName) {
			return;
		}

		const entry = await this.createSafetyShelf(repo.rootPath, shelfName, targetRelPaths);
		if (!entry) {
			vscode.window.showWarningMessage('Selected files produced an empty diff against HEAD.');
			return;
		}

		const removeWorking = await vscode.window.showQuickPick(
			[
				{ label: '$(check) Shelve and Rollback from Working Tree (Standard)', remove: true },
				{ label: '$(copy) Save to Shelf Only (Keep changes in Working Tree)', remove: false }
			],
			{ placeHolder: 'Remove shelved changes from working copy?' }
		);

		if (removeWorking?.remove) {
			await this.gitCli.discardFileChanges(repo.rootPath, targetRelPaths, []);
		}

		await this.scmProvider.refreshRepository(repo.rootPath);
		this.refresh();
		vscode.window.showInformationMessage(`Shelved ${targetRelPaths.length} file(s): "${shelfName}".`);
	}

	public async unshelveChangesInteractive(item?: ShelfOrStashTreeItem): Promise<void> {
		const repo = this.repoManager.getActiveRepository();
		if (!repo) {
			return;
		}

		let target = item?.shelfEntry;
		if (!target) {
			const entries = await this.listShelfEntries(repo.rootPath);
			if (entries.length === 0) {
				vscode.window.showInformationMessage('Shelf is empty.');
				return;
			}
			const pick = await vscode.window.showQuickPick(
				entries.map(e => ({
					label: e.name,
					description: `${e.files.length} file(s) • Base: ${e.baseCommitSha}`,
					entry: e
				})),
				{ placeHolder: 'Select Shelf entry to Unshelve' }
			);
			target = pick?.entry;
		}

		if (!target) {
			return;
		}

		const res = await this.gitCli.applyPatchFile(target.repoRoot, target.patchFilePath, true);
		await this.scmProvider.refreshRepository(target.repoRoot);

		if (res.exitCode === 0) {
			vscode.window.showInformationMessage(`Unshelved "${target.name}" cleanly.`);
		} else if (!this.scmProvider.getLatestChanges(target.repoRoot).some(c => c.isConflicted)) {
			vscode.window.showErrorMessage('Could not apply shelf: ' + (res.stderr.trim() || res.stdout.trim()));
		} else {
			const choice = await vscode.window.showWarningMessage(
				`Unshelving "${target.name}" produced conflicts. Open 3-Pane Conflict Resolver?`,
				'Open 3-Pane Resolver',
				'Close'
			);
			if (choice === 'Open 3-Pane Resolver') {
				await vscode.commands.executeCommand('commitPro.openThreeWayMerge');
			}
		}
	}

	public async deleteShelfEntry(item?: ShelfOrStashTreeItem): Promise<void> {
		let entry = item?.shelfEntry;
		if (!entry) {
			const repo = this.repoManager.getActiveRepository();
			if (!repo) {
				return;
			}
			const existing = await this.listShelfEntries(repo.rootPath);
			if (existing.length === 0) {
				vscode.window.showInformationMessage('Shelf is empty.');
				return;
			}
			const pick = await vscode.window.showQuickPick(
				existing.map(e => ({ label: e.name, description: `${e.files.length} file(s)`, entry: e })),
				{ placeHolder: 'Select Shelf entry to Delete' }
			);
			entry = pick?.entry;
		}
		if (!entry) {
			return;
		}
		const choice = await vscode.window.showWarningMessage(`Permanently delete Shelf entry "${entry.name}"? This cannot be undone.`, { modal: true }, 'Delete');
		if (choice !== 'Delete') { return; }
		const entries = await this.listShelfEntries(entry.repoRoot);
		const remaining = entries.filter(e => e.id !== entry.id);
		await this.saveShelfEntries(entry.repoRoot, remaining);
		await fs.rm(entry.patchFilePath, { force: true });
		this.refresh();
	}

	public async stashChangesInteractive(): Promise<void> {
		const repo = this.repoManager.getActiveRepository();
		if (!repo) {
			return;
		}
		const message = await vscode.window.showInputBox({
			prompt: `Git Stash message (${repo.currentBranch})`,
			placeHolder: 'WIP: feature in progress'
		});
		if (message === undefined) {
			return;
		}
		await this.gitCli.createStash(repo.rootPath, message || `WIP on ${repo.currentBranch}`);
		await this.scmProvider.refreshRepository(repo.rootPath);
		this.refresh();
		vscode.window.showInformationMessage('Created Git Stash.');
	}

	private async resolveStashRef(repoRoot: string, item?: ShelfOrStashTreeItem, placeholder = 'Select Git Stash'): Promise<string | undefined> {
		if (item?.stashEntry?.ref) {
			return item.stashEntry.ref;
		}
		const stashes = await this.gitCli.listStashes(repoRoot);
		if (stashes.length === 0) {
			vscode.window.showInformationMessage('No Git Stashes found.');
			return undefined;
		}
		const picked = await vscode.window.showQuickPick(
			stashes.map(s => ({ label: s.ref, description: s.message })),
			{ placeHolder: placeholder }
		);
		return picked?.label;
	}

	private stashRepository(item?: ShelfOrStashTreeItem) {
		const root = item?.stashEntry?.repoRoot;
		return root ? this.repoManager.getRepositories().find(repo => repo.rootPath === root)
			: this.repoManager.getActiveRepository();
	}

	public async unstashChangesInteractive(item?: ShelfOrStashTreeItem): Promise<void> {
		const repo = this.stashRepository(item);
		if (!repo) {
			return;
		}
		const stashRef = await this.resolveStashRef(repo.rootPath, item, 'Select Git Stash to Pop');
		if (!stashRef) {
			return;
		}
		try {
			await this.gitCli.popStash(repo.rootPath, stashRef);
		} catch (err) {
			void vscode.window.showErrorMessage('Could not restore stash and index. Check Git status before retrying. ' +
				(err instanceof Error ? err.message : String(err)));
			return;
		} finally {
			await this.scmProvider.refreshRepository(repo.rootPath);
			this.refresh();
		}
		vscode.window.showInformationMessage(`Popped ${stashRef}.`);
	}

	public async applyStashInteractive(item?: ShelfOrStashTreeItem): Promise<void> {
		const repo = this.stashRepository(item);
		if (!repo) {
			return;
		}
		const stashRef = await this.resolveStashRef(repo.rootPath, item, 'Select Git Stash to Apply (Keep Stash)');
		if (!stashRef) {
			return;
		}
		const result = await this.gitCli.applyStash(repo.rootPath, stashRef);
		await this.scmProvider.refreshRepository(repo.rootPath);
		this.refresh();
		if (result.exitCode !== 0) {
			void vscode.window.showErrorMessage(`Could not fully apply ${stashRef}. The stash was kept. ${result.stderr.trim() || result.stdout.trim()}`);
			return;
		}
		vscode.window.showInformationMessage(`Applied ${stashRef} (kept in stash list).`);
	}

	public async dropStashInteractive(item?: ShelfOrStashTreeItem): Promise<void> {
		const repo = this.stashRepository(item);
		if (!repo) {
			return;
		}
		const stashRef = await this.resolveStashRef(repo.rootPath, item, 'Select Git Stash to Drop');
		if (!stashRef) {
			return;
		}
		const confirm = await vscode.window.showWarningMessage(
			`Permanently drop ${stashRef}?`,
			{ modal: true },
			'Drop Stash'
		);
		if (confirm !== 'Drop Stash') {
			return;
		}
		await this.gitCli.dropStash(repo.rootPath, stashRef);
		this.refresh();
		vscode.window.showInformationMessage(`Dropped ${stashRef}.`);
	}

	public async branchFromStashInteractive(item?: ShelfOrStashTreeItem): Promise<void> {
		const repo = this.stashRepository(item);
		if (!repo) {
			return;
		}
		const stashRef = await this.resolveStashRef(repo.rootPath, item, 'Select Git Stash to Branch From');
		if (!stashRef) {
			return;
		}
		const branchName = await vscode.window.showInputBox({
			prompt: `New branch name from ${stashRef}`,
			placeHolder: 'feature/from-stash'
		});
		if (!branchName?.trim()) {
			return;
		}
		await this.gitCli.branchFromStash(repo.rootPath, branchName.trim(), stashRef);
		await this.scmProvider.refreshRepository(repo.rootPath);
		this.refresh();
		vscode.window.showInformationMessage(`Created branch '${branchName.trim()}' from ${stashRef}.`);
	}

	public async previewShelfOrStashInteractive(item?: ShelfOrStashTreeItem): Promise<void> {
		if (item?.shelfEntry) {
			const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(item.shelfEntry.patchFilePath));
			await vscode.window.showTextDocument(doc, { preview: true });
			return;
		}
		const repo = this.stashRepository(item);
		if (!repo) {
			return;
		}
		const stashRef = item?.stashEntry?.ref ?? await this.resolveStashRef(repo.rootPath, undefined, 'Select Git Stash to Preview');
		if (!stashRef) {
			return;
		}
		const files = await this.gitCli.getStashChangedFiles(repo.rootPath, stashRef);
		if (files.length === 0) {
			vscode.window.showInformationMessage(`No file changes in ${stashRef}.`);
			return;
		}
		const resources = files.map(({ relativePath, oldRelativePath, status, untracked }) => [
			vscode.Uri.file(path.join(repo.rootPath, relativePath)),
			status === 'A' ? undefined : this.scmProvider.createRevisionUri(repo.rootPath, oldRelativePath ?? relativePath, `${stashRef}^1`),
			status === 'D' ? undefined : this.scmProvider.createRevisionUri(repo.rootPath, relativePath, untracked ? stashRef + '^3' : stashRef)
		]);
		await vscode.commands.executeCommand('vscode.changes', stashRef, resources);
	}

	public getTreeItem(element: ShelfOrStashTreeItem): vscode.TreeItem {
		return element;
	}

	public async getChildren(element?: ShelfOrStashTreeItem): Promise<ShelfOrStashTreeItem[]> {
		const repo = this.repoManager.getActiveRepository();
		if (!repo) {
			return [];
		}

		if (!element) {
			return this.sections;
		}

		if (element.label?.toString().startsWith('Patch Shelf')) {
			const entries = await this.listShelfEntries(repo.rootPath);
			return entries.map(
				e =>
					new ShelfOrStashTreeItem(
						e.name,
						vscode.TreeItemCollapsibleState.None,
						'shelfEntry',
						e,
						undefined,
						`${e.files.length} file(s) • Base ${e.baseCommitSha.slice(0, 7)}`,
						`Files:\n${e.files.join('\n')}\nCreated: ${e.createdAtIso}`
					)
			);
		}

		if (element.label?.toString().startsWith('Git Native Stashes')) {
			const stashes = await this.gitCli.listStashes(repo.rootPath);
			return stashes.map(
				s =>
					new ShelfOrStashTreeItem(
						s.ref,
						vscode.TreeItemCollapsibleState.None,
						'stashEntry',
						undefined,
						s,
						s.message,
						`${s.ref}: ${s.message}`
					)
			);
		}

		return [];
	}

	public dispose(): void {
		this._onDidChangeTreeData.dispose();
	}
}
