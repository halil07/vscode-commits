import * as vscode from 'vscode';
import * as path from 'path';
import { GitCliService } from '../../core/gitCliService';
import { GitBranchInfo } from '../../core/types';
import { CommitProScmProvider } from '../changelist/scmProvider';
import { RepositoryManager } from '../repository/repositoryManager';
import { ProtectedBranchGuard } from '../audit/protectedBranchGuard';

interface BranchQuickPickItem extends vscode.QuickPickItem {
	readonly actionId?: string;
	readonly branch?: GitBranchInfo;
}

/**
 * Status Bar VCS Branch Widget & Hierarchical Branches Popup.
 * Tracks the 5 most recently checked-out branches and provides per-branch submenu actions:
 * Smart Checkout, Checkout and Update, Compare with Current (commits & native Multi-Diff),
 * Show Diff with Working Tree (native Multi-Diff), Rebase Current onto Selected, Merge into Current,
 * Tag Management, Rename, and Safe Delete.
 */
export class BranchWidgetService implements vscode.Disposable {
	private readonly statusBarItem: vscode.StatusBarItem;
	private readonly commitsItem = vscode.window.createStatusBarItem('commitPro.commits', vscode.StatusBarAlignment.Left, 94);
	private readonly recentBranchesByRepo = new Map<string, string[]>();

	constructor(
		private readonly gitCli: GitCliService,
		private readonly repoManager: RepositoryManager,
		private readonly scmProvider: CommitProScmProvider,
		private readonly protectedGuard: ProtectedBranchGuard
	) {
		this.statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 95);
		this.commitsItem.name = 'CommitLoom: Commits';
		this.commitsItem.text = '$(git-commit) Commits';
		this.commitsItem.tooltip = 'Open Commits in Editor';
		this.commitsItem.command = 'commitPro.focusLogWindow';
		this.statusBarItem.command = 'commitPro.showBranchesPopup';
		this.repoManager.onDidChangeRepositories(() => this.updateStatusBar());
		this.scmProvider.onDidUpdateStatus(() => this.updateStatusBar());
		this.updateStatusBar();
	}

	public updateStatusBar(): void {
		const repo = this.repoManager.getActiveRepository();
		if (!repo) {
			this.statusBarItem.hide();
			this.commitsItem.hide();
			return;
		}

		const incoming = repo.behind > 0 ? ` ↓${repo.behind}` : '';
		const outgoing = repo.ahead > 0 ? ` ↑${repo.ahead}` : '';
		const syncBadge =
			this.repoManager.isSynchronousBranchControlEnabled() && this.repoManager.getRepositories().length > 1
				? ' $(sync)'
				: '';

		this.statusBarItem.text = `$(git-branch) ${repo.currentBranch}${incoming}${outgoing}${syncBadge}`;
		this.statusBarItem.tooltip = new vscode.MarkdownString(
			`**CommitLoom Branch Widget**\n\n` +
			`- **Repository:** ${repo.name}\n` +
			`- **Current Branch:** \`${repo.currentBranch}\`\n` +
			`- **Incoming / Outgoing:** ↓${repo.behind} / ↑${repo.ahead}\n` +
			`- **Multi-Root Sync:** ${this.repoManager.isSynchronousBranchControlEnabled() ? 'Enabled' : 'Disabled'}\n\n` +
			`*Click to open Branches Popup*`
		);
		this.statusBarItem.show();
		this.commitsItem.show();
	}

	public async showBranchesPopup(): Promise<void> {
		const repo = this.repoManager.getActiveRepository();
		if (!repo) {
			return;
		}

		const protectedPatterns = this.protectedGuard.getProtectedPatterns();
		const branches = await this.gitCli.getBranches(repo.rootPath, protectedPatterns);
		const localBranches = branches.filter(b => !b.isRemote);
		const remoteBranches = branches.filter(b => b.isRemote);
		const recentNames = this.recentBranchesByRepo.get(repo.rootPath) ?? [];
		const recentBranches = recentNames
			.map(name => localBranches.find(b => b.name === name))
			.filter((b): b is GitBranchInfo => Boolean(b));

		const items: BranchQuickPickItem[] = [
			{ label: 'Top Actions', kind: vscode.QuickPickItemKind.Separator },
			{ label: '$(cloud-download) Update Project... (Ctrl+T)', actionId: 'updateProject', description: 'Fetch & Merge/Rebase incoming changes' },
			{ label: '$(git-commit) Commit...', actionId: 'commit', description: 'Open Commit Tool Window (Alt+0)' },
			{ label: '$(cloud-upload) Push... (Ctrl+Shift+K)', actionId: 'push', description: 'Preview & push outgoing commits' },
			{ label: '$(sync) Fetch All Remotes', actionId: 'fetch', description: 'Update remote tracking branches' },
			{ label: '$(add) New Branch...', actionId: 'newBranch', description: `Create branch from ${repo.currentBranch}` },
			{ label: '$(tag) Manage Tags...', actionId: 'manageTags', description: 'Checkout, push, or delete Git tags' },
			{ label: '$(EmptyWindow) New Worktree...', actionId: 'newWorktree', description: 'Create isolated Git Worktree' }
		];

		if (recentBranches.length > 0) {
			items.push({ label: 'Recent Branches', kind: vscode.QuickPickItemKind.Separator });
			for (const b of recentBranches) {
				items.push(this.toBranchPickItem(b));
			}
		}

		items.push({ label: 'Local Branches', kind: vscode.QuickPickItemKind.Separator });
		for (const b of localBranches) {
			items.push(this.toBranchPickItem(b));
		}

		if (remoteBranches.length > 0) {
			items.push({ label: 'Remote Branches', kind: vscode.QuickPickItemKind.Separator });
			for (const b of remoteBranches) {
				items.push(this.toBranchPickItem(b));
			}
		}

		const picked = await vscode.window.showQuickPick(items, {
			placeHolder: `Git Branches in ${repo.name} (Current: ${repo.currentBranch})`,
			matchOnDescription: true
		});

		if (!picked) {
			return;
		}

		if (picked.actionId) {
			switch (picked.actionId) {
				case 'updateProject':
					await vscode.commands.executeCommand('commitPro.updateProject');
					break;
				case 'commit':
					await vscode.commands.executeCommand('commitPro.focusCommitWindow');
					break;
				case 'push':
					await vscode.commands.executeCommand('commitPro.push');
					break;
				case 'fetch':
					await vscode.commands.executeCommand('commitPro.fetch');
					break;
				case 'newBranch':
					await this.createNewBranchInteractive(repo.rootPath, repo.currentBranch);
					break;
				case 'manageTags':
					await this.manageTagsInteractive(repo.rootPath);
					break;
				case 'newWorktree':
					await vscode.commands.executeCommand('commitPro.createWorktree');
					break;
			}
			return;
		}

		if (picked.branch) {
			await this.showBranchSubmenu(repo.rootPath, repo.currentBranch, picked.branch);
		}
	}

	private toBranchPickItem(branch: GitBranchInfo): BranchQuickPickItem {
		const icon = branch.isCurrent
			? '$(star-full)'
			: branch.isRemote
				? '$(cloud)'
				: '$(git-branch)';
		const lockBadge = branch.isProtected ? ' 🔒' : '';
		const trackBadge =
			branch.ahead || branch.behind
				? ` (↑${branch.ahead} ↓${branch.behind})`
				: '';

		return {
			label: `${icon} ${branch.name}${lockBadge}${trackBadge}`,
			description: branch.upstream ? `→ ${branch.upstream}` : branch.lastCommitHash,
			detail: branch.lastCommitSubject,
			branch
		};
	}

	private async showBranchSubmenu(
		repoRoot: string,
		currentBranch: string,
		selected: GitBranchInfo
	): Promise<void> {
		const actions: { label: string; id: string; description?: string }[] = [
			{ label: '$(check) Checkout', id: 'checkout', description: `Switch to ${selected.name} (Smart Checkout on dirty tree)` },
			{ label: '$(cloud-download) Checkout and Update', id: 'checkoutAndUpdate', description: 'Checkout & pull latest changes from upstream' },
			{ label: '$(add) New Branch from Selected...', id: 'newFromSelected', description: `Branch off ${selected.name}` },
			{ label: '$(diff) Compare Commits with Current', id: 'compareWithCurrent', description: `View commit log between ${currentBranch} and ${selected.name}` },
			{ label: '$(diff-multiple) Compare Changed Files with Current', id: 'compareFilesWithCurrent', description: `Open multi-file diff (${selected.name} ↔ ${currentBranch})` },
			{ label: '$(files) Show Diff with Working Tree', id: 'diffWorkingTree', description: `Open multi-file diff (${selected.name} ↔ Working Tree)` },
			{ label: '$(git-pull-request) Rebase Current onto Selected', id: 'rebaseOnto', description: `git rebase ${selected.name}` },
			{ label: '$(git-merge) Merge into Current', id: 'mergeIntoCurrent', description: `Merge ${selected.name} into ${currentBranch}` }
		];

		if (!selected.isRemote) {
			actions.push(
				{ label: '$(edit) Rename Branch...', id: 'rename' },
				{ label: '$(trash) Delete Branch...', id: 'delete' }
			);
		}

		const choice = await vscode.window.showQuickPick(actions, {
			placeHolder: `Branch '${selected.name}' Actions`
		});
		if (!choice) {
			return;
		}

		switch (choice.id) {
			case 'checkout': {
				const targetName = selected.isRemote ? selected.name.replace(/^[^/]+\//, '') : selected.name;
				let proceed = true;
				await this.repoManager.executeAcrossTargetRepositories(repoRoot, `Checkout ${targetName}`, async root => {
					if (proceed) {
						proceed = await this.smartCheckout(root, targetName, selected.isRemote, selected.isRemote ? selected.name : undefined);
					}
				});
				if (!proceed) { return; }
				this.recordRecentBranch(repoRoot, targetName);
				await this.scmProvider.refreshRepository(repoRoot);
				break;
			}

			case 'checkoutAndUpdate': {
				const targetName = selected.isRemote ? selected.name.replace(/^[^/]+\//, '') : selected.name;
				const switched = await this.smartCheckout(repoRoot, targetName, selected.isRemote, selected.isRemote ? selected.name : undefined);
				if (!switched) { return; }
				const result = await this.gitCli.updateProject(repoRoot, 'merge');
				this.recordRecentBranch(repoRoot, targetName);
				await this.scmProvider.refreshRepository(repoRoot);
				if (result.exitCode !== 0) {
					void vscode.window.showErrorMessage(`Switched to '${targetName}', but update failed: ${result.stderr || result.stdout}`);
					return;
				}
				vscode.window.showInformationMessage(`Checked out and updated '${targetName}'.`);
				break;
			}

			case 'newFromSelected':
				await this.createNewBranchInteractive(repoRoot, selected.name);
				break;

			case 'compareWithCurrent':
				await vscode.commands.executeCommand('commitPro.focusLogWindow', `${currentBranch}..${selected.name}`);
				break;

			case 'compareFilesWithCurrent': {
				const files = await this.gitCli.getCommitRangeChangedFiles(repoRoot, selected.name, currentBranch).catch(() => []);
				if (files.length === 0) {
					vscode.window.showInformationMessage(`No file differences between '${selected.name}' and '${currentBranch}'.`);
					break;
				}
				const resources = files.map(({ relativePath, oldRelativePath, status }) => [
					vscode.Uri.file(path.join(repoRoot, relativePath)),
					status === 'A' ? undefined : this.scmProvider.createRevisionUri(repoRoot, oldRelativePath ?? relativePath, selected.name),
					status === 'D' ? undefined : this.scmProvider.createRevisionUri(repoRoot, relativePath, currentBranch)
				]);
				await vscode.commands.executeCommand(
					'vscode.changes',
					`Compare ${selected.name} ↔ ${currentBranch}`,
					resources
				);
				break;
			}

			case 'diffWorkingTree': {
				const files = await this.gitCli.getWorkingTreeDiffFiles(repoRoot, selected.name).catch(() => []);
				if (files.length > 0) {
					const resources = files.map(({ relativePath, oldRelativePath, status }) => [
						vscode.Uri.file(path.join(repoRoot, relativePath)),
						status === 'A' ? undefined : this.scmProvider.createRevisionUri(repoRoot, oldRelativePath ?? relativePath, selected.name),
						status === 'D' ? undefined : vscode.Uri.file(path.join(repoRoot, relativePath))
					]);
					await vscode.commands.executeCommand(
						'vscode.changes',
						`Diff ${selected.name} ↔ Working Tree`,
						resources
					);
					break;
				}
				const { stdout } = await this.gitCli.execGit(repoRoot, ['diff', '--stat', selected.name], { allowNonZeroExit: true });
				vscode.window.showInformationMessage(
					stdout.trim()
						? `Diff summary vs ${selected.name}: ${stdout.trim().split('\n').pop()}`
						: `Working tree is identical to ${selected.name}.`
				);
				break;
			}

			case 'rebaseOnto': {
				if (!this.protectedGuard.canRewriteHistory(currentBranch, 'Rebase')) {
					return;
				}
				const res = await this.gitCli.rebaseBranch(repoRoot, selected.name);
				await this.scmProvider.refreshRepository(repoRoot);
				await this.handlePotentialConflicts(repoRoot, res.exitCode, `Rebase onto ${selected.name}`);
				break;
			}

			case 'mergeIntoCurrent': {
				const res = await this.gitCli.mergeBranch(repoRoot, selected.name);
				await this.scmProvider.refreshRepository(repoRoot);
				await this.handlePotentialConflicts(repoRoot, res.exitCode, `Merge ${selected.name} into ${currentBranch}`);
				break;
			}

			case 'rename': {
				const newName = await vscode.window.showInputBox({
					prompt: `Rename branch '${selected.name}' to:`,
					value: selected.name
				});
				if (newName && newName.trim() !== selected.name) {
					await this.gitCli.renameBranch(repoRoot, selected.name, newName.trim());
					await this.scmProvider.refreshRepository(repoRoot);
				}
				break;
			}

			case 'delete': {
				if (selected.isProtected) {
					vscode.window.showErrorMessage(`Cannot delete protected branch '${selected.name}'.`);
					return;
				}
				const confirm = await vscode.window.showWarningMessage(
					`Delete branch '${selected.name}'?`,
					'Safe Delete (-d)',
					'Force Delete (-D)',
					'Cancel'
				);
				if (confirm === 'Safe Delete (-d)' || confirm === 'Force Delete (-D)') {
					await this.gitCli.deleteBranch(repoRoot, selected.name, confirm === 'Force Delete (-D)');
					await this.scmProvider.refreshRepository(repoRoot);
				}
				break;
			}
		}
	}

	private async smartCheckout(
		repoRoot: string,
		branchName: string,
		createNew: boolean,
		startPoint?: string
	): Promise<boolean> {
		try {
			await this.gitCli.checkoutBranch(repoRoot, branchName, createNew, startPoint);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			const isDirtyCheckout = /local changes|overwritten by checkout|stash them/i.test(msg);
			if (!isDirtyCheckout) {
				throw err;
			}
			const choice = await vscode.window.showWarningMessage(
				`Checkout of '${branchName}' was blocked by uncommitted local changes. Use Smart Checkout (auto-stash, switch, then pop)?`,
				'Smart Checkout',
				'Cancel'
			);
			if (choice !== 'Smart Checkout') {
				return false;
			}
			await this.gitCli.createStash(repoRoot, `CommitLoom Smart Checkout → ${branchName}`);
			await this.gitCli.checkoutBranch(repoRoot, branchName, createNew, startPoint);
			try {
				await this.gitCli.popStash(repoRoot, 'stash@{0}');
				vscode.window.showInformationMessage(`Smart Checkout switched to '${branchName}' and restored stashed changes.`);
			} catch {
				await this.scmProvider.refreshRepository(repoRoot);
				await this.handlePotentialConflicts(repoRoot, 1, `Smart Checkout restore onto ${branchName}`);
				return false;
			}
		}
		return true;
	}

	private async manageTagsInteractive(repoRoot: string): Promise<void> {
		const tags = await this.gitCli.listTags(repoRoot);
		if (tags.length === 0) {
			vscode.window.showInformationMessage('No Git tags found in this repository.');
			return;
		}
		const pickedTag = await vscode.window.showQuickPick(
			tags.map(t => ({
				label: `$(tag) ${t.name}`,
				description: `${t.hash}${t.isAnnotated ? ' (annotated)' : ''}`,
				detail: t.subject,
				tag: t
			})),
			{ placeHolder: 'Select a Git tag to manage' }
		);
		if (!pickedTag) {
			return;
		}
		const action = await vscode.window.showQuickPick(
			[
				{ label: '$(check) Checkout Tag (Detached HEAD)', id: 'checkout' },
				{ label: '$(cloud-upload) Push Tag to origin', id: 'push' },
				{ label: '$(trash) Delete Local Tag', id: 'deleteLocal' },
				{ label: '$(trash) Delete Local & Remote Tag (origin)', id: 'deleteBoth' }
			],
			{ placeHolder: `Tag '${pickedTag.tag.name}' Actions` }
		);
		if (!action) {
			return;
		}
		if (action.id === 'checkout') {
			await this.gitCli.checkoutBranch(repoRoot, pickedTag.tag.name, false);
			await this.scmProvider.refreshRepository(repoRoot);
			vscode.window.showInformationMessage(`Checked out tag '${pickedTag.tag.name}'.`);
		} else if (action.id === 'push') {
			await this.gitCli.pushTag(repoRoot, pickedTag.tag.name);
			vscode.window.showInformationMessage(`Pushed tag '${pickedTag.tag.name}' to origin.`);
		} else if (action.id === 'deleteLocal' || action.id === 'deleteBoth') {
			await this.gitCli.deleteTag(repoRoot, pickedTag.tag.name, action.id === 'deleteBoth');
			await this.scmProvider.refreshRepository(repoRoot);
			vscode.window.showInformationMessage(`Deleted tag '${pickedTag.tag.name}'.`);
		}
	}

	private async createNewBranchInteractive(repoRoot: string, startPoint: string): Promise<void> {
		const newBranch = await vscode.window.showInputBox({
			prompt: `Create and checkout new branch from '${startPoint}'`,
			placeHolder: 'feature/my-new-branch'
		});
		if (!newBranch) {
			return;
		}
		await this.repoManager.executeAcrossTargetRepositories(repoRoot, `Create branch ${newBranch}`, async root => {
			await this.gitCli.checkoutBranch(root, newBranch.trim(), true, startPoint);
		});
		this.recordRecentBranch(repoRoot, newBranch.trim());
		await this.scmProvider.refreshRepository(repoRoot);
	}

	private async handlePotentialConflicts(repoRoot: string, exitCode: number, operationLabel: string): Promise<void> {
		const changes = this.scmProvider.getLatestChanges(repoRoot);
		const conflicted = changes.filter(c => c.isConflicted);
		if (conflicted.length > 0) {
			const choice = await vscode.window.showWarningMessage(
				`${operationLabel} resulted in ${conflicted.length} conflicted file(s). Open 3-Pane Conflict Resolver?`,
				'Open 3-Pane Resolver',
				'Later'
			);
			if (choice === 'Open 3-Pane Resolver') {
				await vscode.commands.executeCommand('commitPro.openThreeWayMerge', conflicted[0].uri);
			}
		} else if (exitCode === 0) {
			vscode.window.showInformationMessage(`${operationLabel} completed cleanly.`);
		} else {
			void vscode.window.showErrorMessage(`${operationLabel} failed. Check the CommitLoom Console for Git output.`);
		}
	}

	private recordRecentBranch(repoRoot: string, branchName: string): void {
		const list = this.recentBranchesByRepo.get(repoRoot) ?? [];
		const updated = [branchName, ...list.filter(b => b !== branchName)].slice(0, 5);
		this.recentBranchesByRepo.set(repoRoot, updated);
	}

	public dispose(): void {
		this.statusBarItem.dispose();
		this.commitsItem.dispose();
	}
}
