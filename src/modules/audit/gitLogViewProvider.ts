import * as vscode from 'vscode';
import * as path from 'path';
import { GitCliService } from '../../core/gitCliService';
import { GitLogFilter, GitOperationState } from '../../core/types';
import { CommitProScmProvider } from '../changelist/scmProvider';
import { RepositoryManager } from '../repository/repositoryManager';
import { ProtectedBranchGuard } from './protectedBranchGuard';
import { InteractiveRebasePanel } from '../branches/interactiveRebasePanel';

/**
 * Commits, Reflog & Console Panel (`Alt+9`) (`commitPro.logView`).
 * Features an IDE-grade UI/UX:
 * - Unified toolbar with Branch `<select>`, Message / Pickaxe Diff (`-S`/`-G`) search + `[.*]` Regex, `--first-parent`, author/date/path filters
 * - Dynamic-width multi-lane Swimlane SVG DAG graph with smooth Bezier fork/merge curves & Uncommitted Changes (WIP) row
 * - Reflog Recovery tab (`HEAD@{n}`), In-Progress Operation Banner & interactive Git Bisect Banner
 * - Multi-commit selection (`Ctrl/Cmd+Click`) with native `vscode.changes` multi-diff comparison
 * - Commit Inspector with remote commit/issue links, Fixup/Autosquash, Bisect, and full context menus
 * - WebviewPanelSerializer support for seamless VS Code reload restoration
 */
export class GitLogViewProvider implements vscode.WebviewPanelSerializer, vscode.Disposable {
	public static readonly viewType = 'commitPro.logView';
	private view?: vscode.WebviewPanel;
	private refreshId = 0;
	private currentFilter: GitLogFilter = {
		branch: 'ALL',
		dateRange: 'all',
		searchMode: 'message',
		isRegex: false,
		firstParent: false,
		maxCount: 250
	};

	constructor(
		private readonly gitCli: GitCliService,
		private readonly repoManager: RepositoryManager,
		private readonly scmProvider: CommitProScmProvider,
		private readonly protectedGuard: ProtectedBranchGuard,
		private readonly interactiveRebase: InteractiveRebasePanel
	) {
		this.scmProvider.onDidUpdateStatus(() => {
			void this.refreshLogData();
		});
		this.gitCli.onDidRunGitCommand(() => {
			this.postConsoleHistory();
		});
	}

	public async deserializeWebviewPanel(panel: vscode.WebviewPanel, state: unknown): Promise<void> {
		if (state && typeof state === 'object' && 'filter' in state) {
			const saved = (state as { filter?: Partial<GitLogFilter> }).filter;
			if (saved) {
				this.currentFilter = { ...this.currentFilter, ...saved, skip: 0 };
			}
		}
		this.attachPanel(panel);
		await this.refreshLogData();
		this.postConsoleHistory();
	}

	private openEditor(): void {
		if (this.view) {
			this.view.reveal(this.view.viewColumn);
			return;
		}
		const panel = vscode.window.createWebviewPanel(
			GitLogViewProvider.viewType, 'Commits', vscode.ViewColumn.Active,
			{ enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] }
		);
		this.attachPanel(panel);
	}

	private attachPanel(panel: vscode.WebviewPanel): void {
		this.view = panel;
		panel.onDidDispose(() => {
			if (this.view === panel) {
				this.view = undefined;
				this.refreshId++;
			}
		});
		panel.webview.onDidReceiveMessage(async msg => {
			const repo = this.repoManager.getActiveRepository();
			if (!repo) {
				return;
			}

			switch (msg.type) {
				case 'ready':
				case 'refresh':
					await this.refreshLogData();
					this.postConsoleHistory();
					break;

				case 'loadReflog': {
					const entries = await this.gitCli.getReflog(repo.rootPath, 150).catch(() => []);
					if (this.view !== panel) { return; }
					panel.webview.postMessage({ type: 'reflogData', entries });
					break;
				}

				case 'loadMore': {
					const skip = typeof msg.skip === 'number' && msg.skip > 0 ? msg.skip : 250;
					const moreCommits = await this.gitCli.getCommitLog(repo.rootPath, {
						...this.currentFilter,
						skip
					});
					if (this.view !== panel) { return; }
					panel.webview.postMessage({
						type: 'logDataAppend',
						commits: moreCommits,
						hasMore: moreCommits.length >= (this.currentFilter.maxCount ?? 250)
					});
					break;
				}

				case 'toolbarGitAction':
					if (msg.command === 'commit' || msg.command === 'commands') {
						await vscode.commands.executeCommand(msg.command === 'commit' ? 'commitPro.focusCommitWindow' : 'commitPro.gitCommands');
						break;
					}
					if (msg.command === 'refresh') {
						await vscode.commands.executeCommand('commitPro.refresh');
					} else if (msg.command === 'fetch') {
						await vscode.commands.executeCommand('commitPro.fetch');
					} else if (msg.command === 'pull') {
						await vscode.commands.executeCommand('commitPro.updateProject');
					} else if (msg.command === 'push') {
						await vscode.commands.executeCommand('commitPro.push');
					} else if (msg.command === 'branches') {
						await vscode.commands.executeCommand('commitPro.showBranchesPopup');
					}
					break;

				case 'operationAction': {
					if (msg.action === 'merge') {
						await vscode.commands.executeCommand('commitPro.openThreeWayMerge');
						break;
					}
					const op = await this.safeGetOperationState(repo.rootPath);
					if (op.kind === 'none') {
						break;
					}
					let res;
					if (msg.action === 'continue') {
						res = await this.gitCli.continueOperation(repo.rootPath, op.kind);
					} else if (msg.action === 'skip') {
						res = await this.gitCli.skipOperation(repo.rootPath, op.kind);
					} else if (msg.action === 'abort') {
						res = await this.gitCli.abortOperation(repo.rootPath, op.kind);
					}
					if (res && res.exitCode !== 0) {
						vscode.window.showErrorMessage(`Git ${op.kind} ${msg.action} failed: ${res.stderr || res.stdout}`);
					} else if (res) {
						vscode.window.showInformationMessage(`Git ${op.kind} ${msg.action} completed.`);
					}
					await this.repoManager.discoverRepositories();
					await this.scmProvider.refreshRepository(repo.rootPath);
					await this.refreshLogData();
					break;
				}

				case 'bisectAction': {
					let res;
					if (msg.verdict === 'reset') {
						res = await this.gitCli.bisectReset(repo.rootPath);
					} else if (msg.verdict === 'good' || msg.verdict === 'bad' || msg.verdict === 'skip') {
						res = await this.gitCli.bisectMark(repo.rootPath, msg.verdict);
					}
					if (res) {
						const summary = (res.stdout || res.stderr).trim().split('\n')[0];
						if (res.exitCode !== 0) {
							vscode.window.showErrorMessage(`Git bisect ${msg.verdict} failed: ${summary}`);
						} else if (summary) {
							vscode.window.showInformationMessage(`Bisect: ${summary}`);
						}
					}
					await this.repoManager.discoverRepositories();
					await this.scmProvider.refreshRepository(repo.rootPath);
					await this.refreshLogData();
					break;
				}

				case 'applyFilter':
					this.currentFilter = {
						branch: msg.branch || 'ALL',
						user: msg.user || '',
						dateRange: msg.dateRange || 'all',
						pathFilter: msg.pathFilter || '',
						searchPattern: msg.searchPattern || '',
						searchMode: msg.searchMode === 'diff-string' || msg.searchMode === 'diff-regex' ? msg.searchMode : 'message',
						isRegex: Boolean(msg.isRegex),
						firstParent: Boolean(msg.firstParent),
						maxCount: 250
					};
					await this.refreshLogData();
					break;

				case 'selectCommit': {
					const [files, fullMessage, remoteInfo] = await Promise.all([
						this.gitCli.getCommitChangedFiles(repo.rootPath, msg.hash as string).catch(() => []),
						this.gitCli.getCommitMessage(repo.rootPath, msg.hash as string),
						this.gitCli.getRemoteWebUrl(repo.rootPath).catch(() => undefined)
					]);
					if (this.view !== panel) { return; }
					panel.webview.postMessage({
						type: 'commitDetails',
						hash: msg.hash,
						subject: msg.subject || '',
						fullMessage: fullMessage || msg.subject || '',
						authorName: msg.authorName || '',
						authorEmail: msg.authorEmail || '',
						authorDateIso: msg.authorDateIso || '',
						refs: msg.refs || [],
						remoteWebUrl: remoteInfo ? this.buildRemoteCommitUrl(remoteInfo, msg.hash as string) : undefined,
						remoteBaseUrl: remoteInfo?.baseUrl,
						remoteProvider: remoteInfo?.provider,
						files
					});
					break;
				}

				case 'openRemoteIssue': {
					const remoteInfo = await this.gitCli.getRemoteWebUrl(repo.rootPath).catch(() => undefined);
					const issueNum = String(msg.issueNumber || '').replace(/[^\d]/g, '');
					if (remoteInfo && issueNum) {
						const issuePath = remoteInfo.provider === 'gitlab'
							? `/-/issues/${issueNum}`
							: `/issues/${issueNum}`;
						await vscode.env.openExternal(vscode.Uri.parse(`${remoteInfo.baseUrl}${issuePath}`));
					}
					break;
				}

				case 'compareTwoCommits': {
					const fromHash = String(msg.fromHash || '');
					const toHash = String(msg.toHash || '');
					if (fromHash && toHash) {
						await this.compareCommits(fromHash, toHash, repo.rootPath);
					}
					break;
				}

				case 'openCommitFileDiff': {
					const commitHash = msg.hash as string;
					const relPath = msg.relativePath as string;
					const shortSha = commitHash.slice(0, 7);
					const beforeUri = this.scmProvider.createRevisionUri(repo.rootPath, relPath, `${commitHash}~1`);
					const afterUri = this.scmProvider.createRevisionUri(repo.rootPath, relPath, commitHash);
					await vscode.commands.executeCommand(
						'vscode.diff',
						beforeUri,
						afterUri,
						`${path.basename(relPath)} (${shortSha}~1 ↔ ${shortSha})`, { preview: false }
					);
					break;
				}

				case 'fileAction':
					await this.handleFileAction(
						repo.rootPath,
						msg.action as string,
						msg.hash as string,
						msg.relativePath as string
					);
					break;

				case 'commitAction':
					await this.handleCommitAction(
						repo.rootPath,
						repo.currentBranch,
						msg.action as string,
						msg.hash as string,
						msg.subject as string | undefined
					);
					break;
			}
		});

		panel.webview.html = this.getHtml(panel.webview);
	}

	public async focusWithFilter(branchFilter?: string, pathFilter?: string): Promise<void> {
		if (typeof branchFilter === 'string' && branchFilter) {
			this.currentFilter.branch = branchFilter;
		}
		if (typeof pathFilter === 'string') {
			this.currentFilter.pathFilter = pathFilter;
		}
		this.openEditor();
		await this.refreshLogData();
	}

	public async focusWithSearch(searchPattern: string, branchFilter = 'ALL'): Promise<void> {
		this.currentFilter = {
			...this.currentFilter,
			branch: branchFilter,
			searchPattern,
			searchMode: 'message',
			isRegex: false
		};
		this.openEditor();
		await this.refreshLogData();
	}

	public async compareCommits(fromRef: string, toRef: string, explicitRepoRoot?: string): Promise<void> {
		const repoRoot = explicitRepoRoot ?? this.repoManager.getActiveRepository()?.rootPath;
		if (!repoRoot) {
			return;
		}
		try {
			const files = await this.gitCli.getCommitRangeChangedFiles(repoRoot, fromRef, toRef);
			if (!files.length) {
				vscode.window.showInformationMessage(`No differences between ${fromRef.slice(0, 7)} and ${toRef.slice(0, 7)}.`);
				return;
			}
			const resources = files.map(({ relativePath, oldRelativePath, status }) => [
				vscode.Uri.file(path.join(repoRoot, relativePath)),
				status === 'A' ? undefined : this.scmProvider.createRevisionUri(repoRoot, oldRelativePath ?? relativePath, fromRef),
				status === 'D' ? undefined : this.scmProvider.createRevisionUri(repoRoot, relativePath, toRef)
			]);
			await vscode.commands.executeCommand(
				'vscode.changes',
				`Compare ${fromRef.slice(0, 7)} ↔ ${toRef.slice(0, 7)} (${files.length} files)`,
				resources
			);
		} catch (error) {
			vscode.window.showErrorMessage(`Could not compare ${fromRef.slice(0, 7)} and ${toRef.slice(0, 7)}: ${error}`);
		}
	}

	private buildRemoteCommitUrl(
		remote: { baseUrl: string; provider: 'github' | 'gitlab' | 'bitbucket' | 'other' },
		commitHash: string
	): string {
		if (remote.provider === 'gitlab') {
			return `${remote.baseUrl}/-/commit/${commitHash}`;
		}
		if (remote.provider === 'bitbucket') {
			return `${remote.baseUrl}/commits/${commitHash}`;
		}
		return `${remote.baseUrl}/commit/${commitHash}`;
	}

	private async safeGetOperationState(repoRoot: string): Promise<GitOperationState> {
		const conflictCount = this.scmProvider.getLatestChanges(repoRoot).filter(c => c.isConflicted).length;
		try {
			return await this.gitCli.getOperationState(repoRoot, conflictCount);
		} catch {
			return { kind: 'none', conflictCount, label: '' };
		}
	}

	private async refreshLogData(): Promise<void> {
		if (!this.view) {
			return;
		}
		const repo = this.repoManager.getActiveRepository();
		if (!repo) {
			return;
		}

		const request = ++this.refreshId;
		const [commits, branches, operationState] = await Promise.all([
			this.gitCli.getCommitLog(repo.rootPath, this.currentFilter),
			this.gitCli.getBranches(repo.rootPath, this.protectedGuard.getProtectedPatterns()),
			this.safeGetOperationState(repo.rootPath)
		]);

		if (request !== this.refreshId) {
			return;
		}
		const localBranches = branches
			.filter(b => !b.isRemote)
			.map(b => ({ name: b.name, isCurrent: b.isCurrent }));
		const remoteBranches = branches
			.filter(b => b.isRemote)
			.map(b => ({ name: b.name, isCurrent: false }));
		const uncommittedCount = this.scmProvider.getLatestChanges(repo.rootPath).length;

		this.view.webview.postMessage({
			type: 'logData',
			repoName: repo.name,
			currentBranch: repo.currentBranch,
			ahead: repo.ahead,
			behind: repo.behind,
			uncommittedCount,
			operationState,
			hasMore: commits.length >= (this.currentFilter.maxCount ?? 250),
			filter: this.currentFilter,
			localBranches,
			remoteBranches,
			commits
		});
	}

	private postConsoleHistory(): void {
		if (!this.view) {
			return;
		}
		this.view.webview.postMessage({
			type: 'consoleData',
			commands: this.gitCli.getCommandHistory().slice(0, 80)
		});
	}

	private async handleFileAction(
		repoRoot: string,
		action: string,
		commitHash: string,
		relativePath: string
	): Promise<void> {
		const shortSha = commitHash.slice(0, 7);
		switch (action) {
			case 'diffCommit': {
				const beforeUri = this.scmProvider.createRevisionUri(repoRoot, relativePath, `${commitHash}~1`);
				const afterUri = this.scmProvider.createRevisionUri(repoRoot, relativePath, commitHash);
				await vscode.commands.executeCommand(
					'vscode.diff',
					beforeUri,
					afterUri,
					`${path.basename(relativePath)} (${shortSha}~1 ↔ ${shortSha})`, { preview: false }
				);
				break;
			}

			case 'compareWithLocal': {
				const revUri = this.scmProvider.createRevisionUri(repoRoot, relativePath, commitHash);
				const localUri = vscode.Uri.file(path.join(repoRoot, relativePath));
				await vscode.commands.executeCommand(
					'vscode.diff',
					revUri,
					localUri,
					`${path.basename(relativePath)} (${shortSha} ↔ Working Tree)`, { preview: false }
				);
				break;
			}

			case 'openRevision': {
				const revUri = this.scmProvider.createRevisionUri(repoRoot, relativePath, commitHash);
				const docRev = await vscode.workspace.openTextDocument(revUri);
				await vscode.window.showTextDocument(docRev, { preview: true });
				break;
			}

			case 'openLocalFile': {
				const localUri = vscode.Uri.file(path.join(repoRoot, relativePath));
				await vscode.window.showTextDocument(localUri, { preview: false });
				break;
			}

			case 'restoreFile': {
				const confirm = await vscode.window.showWarningMessage(
					`Restore '${relativePath}' in working tree to its state at commit ${shortSha}?`,
					{ modal: true },
					'Restore File'
				);
				if (confirm !== 'Restore File') {
					return;
				}
				await this.gitCli.restoreFileAtRevision(repoRoot, commitHash, relativePath);
				await this.scmProvider.refreshRepository(repoRoot);
				vscode.window.showInformationMessage(`Restored '${relativePath}' from ${shortSha}.`);
				break;
			}

			case 'fileHistory':
				this.currentFilter.pathFilter = relativePath;
				await this.refreshLogData();
				break;

			case 'copyPath':
				await vscode.env.clipboard.writeText(relativePath);
				vscode.window.showInformationMessage(`Copied path '${relativePath}'.`);
				break;
		}
	}

	private async handleCommitAction(
		repoRoot: string,
		currentBranch: string,
		action: string,
		commitHash: string,
		commitSubject?: string
	): Promise<void> {
		const shortSha = commitHash.slice(0, 7);

		switch (action) {
			case 'showChanges': {
				try {
					const files = await this.gitCli.getCommitChangedFiles(repoRoot, commitHash);
					if (!files.length) {
						void vscode.window.showInformationMessage(`No file changes in commit ${shortSha}.`);
						break;
					}
					const resources = files.map(({ relativePath, oldRelativePath, status }) => [
						vscode.Uri.file(path.join(repoRoot, relativePath)),
						status === 'A' ? undefined : this.scmProvider.createRevisionUri(repoRoot, oldRelativePath ?? relativePath, `${commitHash}~1`),
						status === 'D' ? undefined : this.scmProvider.createRevisionUri(repoRoot, relativePath, commitHash)
					]);
					const title = commitSubject ? `${shortSha} — ${commitSubject}` : shortSha;
					await vscode.commands.executeCommand('vscode.changes', title, resources);
				} catch (error) {
					void vscode.window.showErrorMessage(`Could not show changes for ${shortSha}: ${error}`);
				}
				break;
			}

			case 'checkoutRevision': {
				const confirm = await vscode.window.showWarningMessage(
					`Checkout revision ${shortSha}? This will put the repository in Detached HEAD state.`,
					{ modal: true },
					'Checkout Revision'
				);
				if (confirm !== 'Checkout Revision') {
					return;
				}
				await this.gitCli.checkoutBranch(repoRoot, commitHash, false);
				await this.scmProvider.refreshRepository(repoRoot);
				vscode.window.showInformationMessage(`Checked out revision ${shortSha}.`);
				break;
			}

			case 'newBranchFromCommit': {
				const newBranchName = await vscode.window.showInputBox({
					prompt: `Create and checkout new branch starting at ${shortSha}`,
					placeHolder: 'feature/my-branch'
				});
				if (!newBranchName || !newBranchName.trim()) {
					return;
				}
				await this.gitCli.checkoutBranch(repoRoot, newBranchName.trim(), true, commitHash);
				this.currentFilter.branch = newBranchName.trim();
				await this.scmProvider.refreshRepository(repoRoot);
				vscode.window.showInformationMessage(`Created and checked out branch '${newBranchName.trim()}' at ${shortSha}.`);
				break;
			}

			case 'cherryPick': {
				const res = await this.gitCli.cherryPick(repoRoot, commitHash);
				await this.scmProvider.refreshRepository(repoRoot);
				if (res.exitCode === 0) {
					vscode.window.showInformationMessage(`Cherry-picked commit ${shortSha}.`);
				} else {
					vscode.window.showWarningMessage(
						`Cherry-pick of ${shortSha} paused due to conflicts. Use 'Resolve Conflicts in 3-Pane Merge Editor' to resolve.`
					);
				}
				break;
			}

			case 'rewordCommit': {
				if (!this.protectedGuard.canRewriteHistory(currentBranch, 'Edit Commit Message (Reword)')) {
					return;
				}
				const headHash = await this.gitCli.getHeadCommitHash(repoRoot);
				if (headHash === commitHash) {
					const existingMsg = await this.gitCli.getCommitMessage(repoRoot, commitHash);
					const updatedMsg = await vscode.window.showInputBox({
						prompt: `Edit commit message for HEAD (${shortSha})`,
						value: existingMsg
					});
					if (!updatedMsg || !updatedMsg.trim()) {
						return;
					}
					await this.gitCli.rewordHeadCommit(repoRoot, updatedMsg.trim());
					await this.scmProvider.refreshRepository(repoRoot);
					vscode.window.showInformationMessage(`Updated commit message for ${shortSha}.`);
				} else {
					await this.interactiveRebase.openInteractiveRebase(commitHash);
				}
				break;
			}

			case 'interactiveRebase':
				await this.interactiveRebase.openInteractiveRebase(commitHash);
				break;

			case 'fixupCommit': {
				const changes = this.scmProvider.getLatestChanges(repoRoot);
				const files = changes.filter(c => !c.isUntracked).map(c => c.relativePath);
				if (files.length === 0) {
					vscode.window.showWarningMessage('No tracked working tree or staged changes to fixup.');
					return;
				}
				const staged = changes.filter(c => c.isStaged).map(c => c.relativePath);
				const res = await this.gitCli.createFixupCommit(
					repoRoot,
					commitHash,
					staged.length > 0 ? undefined : files
				);
				await this.scmProvider.refreshRepository(repoRoot);
				if (res.exitCode === 0) {
					vscode.window.showInformationMessage(`Created fixup! commit targeting ${shortSha}.`);
				} else {
					vscode.window.showErrorMessage(`Fixup commit failed: ${res.stderr || res.stdout}`);
				}
				break;
			}

			case 'autosquashRebase': {
				if (!this.protectedGuard.canRewriteHistory(currentBranch, 'Autosquash Rebase')) {
					return;
				}
				const confirm = await vscode.window.showWarningMessage(
					`Autosquash fixup!/squash! commits onto ${shortSha}~1 on branch '${currentBranch}'?`,
					{ modal: true },
					'Run Autosquash'
				);
				if (confirm !== 'Run Autosquash') {
					return;
				}
				const res = await this.gitCli.autosquashRebase(repoRoot, `${commitHash}~1`);
				await this.scmProvider.refreshRepository(repoRoot);
				await this.refreshLogData();
				if (res.exitCode === 0) {
					vscode.window.showInformationMessage(`Autosquash rebase completed on '${currentBranch}'.`);
				} else {
					vscode.window.showWarningMessage(`Autosquash paused due to conflicts: ${(res.stderr || res.stdout).trim()}`);
				}
				break;
			}

			case 'bisectStart': {
				const goodRef = await vscode.window.showInputBox({
					prompt: `Start Git Bisect with BAD = ${shortSha}. Enter a known GOOD commit/tag/ref (or leave empty to mark later):`,
					placeHolder: `${shortSha}~10`
				});
				if (goodRef === undefined) {
					return;
				}
				const res = await this.gitCli.bisectStart(repoRoot, commitHash, goodRef.trim() || undefined);
				await this.repoManager.discoverRepositories();
				await this.scmProvider.refreshRepository(repoRoot);
				await this.refreshLogData();
				if (res.exitCode === 0) {
					vscode.window.showInformationMessage(`Git Bisect started (bad=${shortSha}). Use the Bisect banner to mark Good/Bad/Skip.`);
				} else {
					vscode.window.showErrorMessage(`Git Bisect failed: ${(res.stderr || res.stdout).trim()}`);
				}
				break;
			}

			case 'revert': {
				const res = await this.gitCli.revertCommit(repoRoot, commitHash);
				await this.scmProvider.refreshRepository(repoRoot);
				if (res.exitCode === 0) {
					vscode.window.showInformationMessage(`Reverted commit ${shortSha} (created new revert commit).`);
				} else {
					vscode.window.showWarningMessage(`Revert of ${shortSha} encountered conflicts.`);
				}
				break;
			}

			case 'undoCommit': {
				if (!this.protectedGuard.canRewriteHistory(currentBranch, 'Undo Commit')) {
					return;
				}
				await this.gitCli.undoLastCommit(repoRoot);
				await this.scmProvider.refreshRepository(repoRoot);
				vscode.window.showInformationMessage(`Undid last commit (${shortSha}) and kept changes staged.`);
				break;
			}

			case 'dropCommit': {
				if (!this.protectedGuard.canRewriteHistory(currentBranch, 'Drop Commit')) {
					return;
				}
				const confirm = await vscode.window.showWarningMessage(
					`Drop commit ${shortSha} (${commitSubject || ''}) from branch '${currentBranch}'?`,
					{ modal: true },
					'Drop Commit'
				);
				if (confirm !== 'Drop Commit') {
					return;
				}
				const res = await this.gitCli.dropSingleCommit(repoRoot, commitHash);
				await this.scmProvider.refreshRepository(repoRoot);
				if (res.exitCode === 0) {
					vscode.window.showInformationMessage(`Dropped commit ${shortSha}.`);
				} else {
					vscode.window.showWarningMessage(`Drop commit paused due to conflicts: ${res.stderr.trim()}`);
				}
				break;
			}

			case 'reset': {
				const modePick = await vscode.window.showQuickPick(
					[
						{ label: 'Soft (--soft)', mode: 'soft' as const, description: 'Keep all changes staged' },
						{ label: 'Mixed (--mixed)', mode: 'mixed' as const, description: 'Keep changes in working tree, unstage index' },
						{ label: 'Keep (--keep)', mode: 'keep' as const, description: 'Reset and preserve uncommitted local changes safely' },
						{ label: 'Hard (--hard)', mode: 'hard' as const, description: '⚠️ Discard all working tree & index changes after target commit' }
					],
					{ placeHolder: `Reset current branch '${currentBranch}' to ${shortSha}` }
				);
				if (!modePick) {
					return;
				}
				if (!this.protectedGuard.canRewriteHistory(currentBranch, 'Reset Branch')) {
					return;
				}
				if (modePick.mode === 'hard' && await vscode.window.showWarningMessage(
					'Discard tracked working and staged changes and reset to ' + shortSha + '?',
					{ modal: true }, 'Hard Reset'
				) !== 'Hard Reset') {
					return;
				}
				await this.gitCli.resetBranch(repoRoot, commitHash, modePick.mode);
				await this.scmProvider.refreshRepository(repoRoot);
				vscode.window.showInformationMessage(`Reset '${currentBranch}' (${modePick.mode}) to ${shortSha}.`);
				break;
			}

			case 'tag': {
				const tagName = await vscode.window.showInputBox({
					prompt: `New Tag name at ${shortSha}`,
					placeHolder: 'v1.2.0'
				});
				if (!tagName || !tagName.trim()) {
					return;
				}
				const message = await vscode.window.showInputBox({
					prompt: 'Tag annotation message (optional — leave empty for lightweight tag)'
				});
				await this.gitCli.createTag(repoRoot, tagName.trim(), commitHash, message);
				await this.refreshLogData();
				vscode.window.showInformationMessage(`Created tag '${tagName.trim()}' on ${shortSha}.`);
				break;
			}

			case 'pushUpToHere':
				await this.protectedGuard.pushInteractive(repoRoot, commitHash);
				break;

			case 'openRemote': {
				const remoteInfo = await this.gitCli.getRemoteWebUrl(repoRoot).catch(() => undefined);
				if (!remoteInfo) {
					vscode.window.showWarningMessage('No recognized Git remote URL found for this repository.');
					return;
				}
				await vscode.env.openExternal(vscode.Uri.parse(this.buildRemoteCommitUrl(remoteInfo, commitHash)));
				break;
			}

			case 'copyRemoteUrl': {
				const remoteInfo = await this.gitCli.getRemoteWebUrl(repoRoot).catch(() => undefined);
				if (!remoteInfo) {
					vscode.window.showWarningMessage('No recognized Git remote URL found for this repository.');
					return;
				}
				const url = this.buildRemoteCommitUrl(remoteInfo, commitHash);
				await vscode.env.clipboard.writeText(url);
				this.view?.webview.postMessage({ type: 'toast', message: 'Copied remote commit URL' });
				break;
			}

			case 'showFullCommitDiff': {
				const diffUri = this.scmProvider.createPatchUri(repoRoot, `commit-${shortSha}.diff`, commitHash, false);
				const doc = await vscode.workspace.openTextDocument(diffUri);
				await vscode.window.showTextDocument(doc, { preview: false });
				break;
			}

			case 'createPatch': {
				const patchUri = this.scmProvider.createPatchUri(repoRoot, `${shortSha}.patch`, commitHash, true);
				const doc = await vscode.workspace.openTextDocument(patchUri);
				await vscode.window.showTextDocument(doc, { preview: false });
				break;
			}

			case 'copyHash':
				await vscode.env.clipboard.writeText(commitHash);
				this.view?.webview.postMessage({ type: 'toast', message: `Copied SHA ${shortSha}` });
				break;

			case 'copySubject':
				if (commitSubject) {
					await vscode.env.clipboard.writeText(commitSubject);
					this.view?.webview.postMessage({ type: 'toast', message: 'Copied commit message' });
				}
				break;
		}
	}

	private getHtml(webview: vscode.Webview): string {
		const nonce = String(Date.now());
		return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>
	:root {
		--row-height: 28px;
		--border-subtle: var(--vscode-panel-border, rgba(128, 128, 128, 0.22));
		--accent: var(--vscode-focusBorder, #388bfd);
	}
	* {
		box-sizing: border-box;
	}
	body {
		margin: 0;
		padding: 0;
		font-family: var(--vscode-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
		font-size: 12px;
		color: var(--vscode-foreground);
		background: var(--vscode-editor-background);
		display: flex;
		flex-direction: column;
		height: 100vh;
		overflow: hidden;
		user-select: none;
	}

	/* Unified Top Toolbar */
	.top-toolbar {
		max-height: 38vh;
		overflow: auto;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 5px 10px;
		background: var(--vscode-editorWidget-background, var(--vscode-sideBar-background));
		border-bottom: 1px solid var(--border-subtle);
		flex-wrap: wrap;
	}
	.mode-tabs {
		display: inline-flex;
		background: rgba(128, 128, 128, 0.12);
		border-radius: 5px;
		padding: 2px;
		gap: 2px;
	}
	.tab-btn {
		background: transparent;
		color: var(--vscode-foreground);
		border: none;
		border-radius: 4px;
		padding: 3px 10px;
		cursor: pointer;
		font-size: 11.5px;
		font-weight: 600;
		opacity: 0.78;
		transition: all 0.12s ease;
	}
	.tab-btn:hover {
		opacity: 1;
	}
	.tab-btn.active {
		background: var(--vscode-button-background);
		color: var(--vscode-button-foreground);
		opacity: 1;
		box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
	}
	.toolbar-divider {
		width: 1px;
		height: 18px;
		background: var(--border-subtle);
		margin: 0 2px;
	}

	/* Branch Select Pill */
	.branch-pill {
		display: inline-flex;
		align-items: center;
		background: var(--vscode-dropdown-background, var(--vscode-input-background));
		border: 1px solid var(--vscode-dropdown-border, var(--vscode-input-border, rgba(128,128,128,0.35)));
		border-radius: 5px;
		padding: 0 4px 0 8px;
		height: 25px;
		gap: 5px;
		transition: border-color 0.12s ease;
	}
	.branch-pill:focus-within {
		border-color: var(--accent);
	}
	.branch-icon {
		color: var(--vscode-textLink-foreground, var(--vscode-foreground));
		font-size: 12px;
		font-weight: 700;
	}
	#fBranch {
		background: transparent;
		color: var(--vscode-dropdown-foreground, var(--vscode-input-foreground));
		border: none;
		outline: none;
		font-size: 11.5px;
		font-weight: 600;
		min-width: 175px;
		max-width: 240px;
		height: 23px;
		cursor: pointer;
	}
	#fBranch option, #fBranch optgroup {
		background: var(--vscode-dropdown-background, #252526);
		color: var(--vscode-dropdown-foreground, #cccccc);
	}

	/* Search Input with Inline Regex Toggle */
	.search-box {
		display: inline-flex;
		align-items: center;
		background: var(--vscode-input-background);
		border: 1px solid var(--vscode-input-border, rgba(128,128,128,0.35));
		border-radius: 5px;
		height: 25px;
		padding: 0 3px 0 7px;
		gap: 4px;
	}
	.search-box:focus-within {
		border-color: var(--accent);
	}
	.search-box input {
		background: transparent;
		color: var(--vscode-input-foreground);
		border: none;
		outline: none;
		font-size: 11.5px;
		width: 145px;
	}
	.regex-toggle {
		font-family: var(--vscode-editor-font-family, monospace);
		font-size: 10.5px;
		font-weight: 700;
		padding: 1px 5px;
		border-radius: 3px;
		cursor: pointer;
		background: transparent;
		color: var(--vscode-foreground);
		opacity: 0.6;
		border: 1px solid transparent;
	}
	.regex-toggle:hover {
		opacity: 0.9;
		background: rgba(128, 128, 128, 0.15);
	}
	.regex-toggle.active {
		opacity: 1;
		background: rgba(56, 139, 253, 0.25);
		color: var(--vscode-textLink-foreground, var(--vscode-foreground));
		border-color: rgba(56, 139, 253, 0.5);
	}

	/* Compact Filter Inputs */
	.compact-input, .compact-select {
		background: var(--vscode-input-background);
		color: var(--vscode-input-foreground);
		border: 1px solid var(--vscode-input-border, rgba(128,128,128,0.35));
		border-radius: 5px;
		height: 25px;
		padding: 0 7px;
		font-size: 11.5px;
		outline: none;
	}
	.compact-input:focus, .compact-select:focus {
		border-color: var(--accent);
	}
	.btn-icon {
		background: rgba(128, 128, 128, 0.14);
		color: var(--vscode-foreground);
		border: 1px solid transparent;
		border-radius: 5px;
		height: 25px;
		padding: 0 8px;
		cursor: pointer;
		font-size: 11.5px;
		display: inline-flex;
		align-items: center;
		gap: 4px;
		transition: background 0.12s ease;
	}
	.btn-icon:hover {
		background: rgba(128, 128, 128, 0.25);
	}
	.btn-primary {
		background: var(--vscode-button-background);
		color: var(--vscode-button-foreground);
	}
	.btn-primary:hover {
		background: var(--vscode-button-hoverBackground);
	}

	.toolbar-right {
		flex-wrap: wrap;
		margin-left: auto;
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.meta-pill {
		font-size: 11px;
		padding: 2px 8px;
		border-radius: 10px;
		background: rgba(128, 128, 128, 0.15);
		opacity: 0.85;
		font-weight: 600;
	}

	/* Main Resizable Split Layout */
	.split-layout {
		display: flex;
		flex: 1;
		overflow: hidden;
		position: relative;
	}
	.log-section {
		flex: 1;
		min-width: 340px;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}
	.resizer {
		width: 4px;
		cursor: col-resize;
		background: var(--border-subtle);
		transition: background 0.15s ease;
		flex-shrink: 0;
	}
	.resizer:hover, .resizer.dragging {
		background: var(--accent);
	}
	.details-pane {
		width: 380px;
		min-width: 260px;
		max-width: 65vw;
		overflow-y: auto;
		background: var(--vscode-sideBar-background, var(--vscode-editor-background));
		display: flex;
		flex-direction: column;
	}

	/* Sticky Table Header & Rows */
	.table-header {
		display: grid;
		grid-template-columns: var(--graph-col-w, 85px) minmax(0,1fr) 125px 90px 76px;
		align-items: center;
		height: 25px;
		padding: 0 10px;
		background: var(--vscode-editorWidget-background, rgba(128, 128, 128, 0.08));
		border-bottom: 1px solid var(--border-subtle);
		font-size: 10.5px;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.4px;
		opacity: 0.72;
		flex-shrink: 0;
	}
	.log-table-wrap {
		flex: 1;
		overflow-y: auto;
		overflow-x: hidden;
		outline: none;
	}
	.commit-row {
		display: grid;
		grid-template-columns: var(--graph-col-w, 85px) minmax(0,1fr) 125px 90px 76px;
		align-items: center;
		height: var(--row-height);
		padding: 0 10px;
		border-bottom: 1px solid rgba(128, 128, 128, 0.07);
		cursor: pointer;
		transition: background 0.06s ease;
	}
	.commit-row:hover {
		background: var(--vscode-list-hoverBackground);
	}
	.commit-row.selected {
		background: var(--vscode-list-activeSelectionBackground);
		color: var(--vscode-list-activeSelectionForeground);
	}
	.commit-row.multi-selected {
		box-shadow: inset 3px 0 0 var(--accent);
		background: rgba(56, 139, 253, 0.16);
	}
	.graph-cell {
		height: var(--row-height);
		display: flex;
		align-items: center;
		overflow: hidden;
	}
	.subject-cell {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		display: flex;
		align-items: center;
		gap: 6px;
		padding-right: 10px;
	}
	.commit-subject-text {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 12px;
	}
	.commit-row.is-head .commit-subject-text {
		font-weight: 600;
	}

	/* Refined Ref Pills */
	.badge {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		font-size: 10.5px;
		padding: 1px 6px;
		border-radius: 4px;
		font-weight: 600;
		flex-shrink: 0;
		line-height: 1.35;
	}
	.badge-head {
		background: rgba(240, 136, 62, 0.18);
		border: 1px solid rgba(240, 136, 62, 0.65);
		color: var(--vscode-gitDecoration-modifiedResourceForeground, var(--vscode-foreground));
	}
	.badge-local {
		background: rgba(46, 160, 67, 0.18);
		border: 1px solid rgba(46, 160, 67, 0.5);
		color: var(--vscode-gitDecoration-addedResourceForeground, var(--vscode-foreground));
	}
	.badge-remote {
		background: rgba(56, 139, 253, 0.18);
		border: 1px solid rgba(56, 139, 253, 0.5);
		color: var(--vscode-textLink-foreground, var(--vscode-foreground));
	}
	.badge-tag {
		background: rgba(210, 153, 34, 0.16);
		border: 1px solid rgba(210, 153, 34, 0.45);
		color: var(--vscode-gitDecoration-modifiedResourceForeground, var(--vscode-foreground));
	}

	/* Author Cell with Avatar */
	.author-cell {
		display: flex;
		align-items: center;
		gap: 6px;
		overflow: hidden;
		padding-right: 8px;
	}
	.avatar {
		width: 18px;
		height: 18px;
		border-radius: 50%;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font-size: 9.5px;
		font-weight: 700;
		color: #ffffff;
		flex-shrink: 0;
		text-shadow: 0 1px 1px rgba(0, 0, 0, 0.3);
	}
	.author-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		opacity: 0.9;
		font-size: 11.5px;
	}
	.date-cell {
		opacity: 0.72;
		font-size: 11px;
		font-variant-numeric: tabular-nums;
	}
	.hash-cell code {
		font-family: var(--vscode-editor-font-family, monospace);
		font-size: 11px;
		padding: 1px 5px;
		border-radius: 4px;
		background: rgba(128, 128, 128, 0.12);
		opacity: 0.88;
	}

	/* Right-Hand Details Inspector */
	.inspector-empty {
		padding: 28px 16px;
		text-align: center;
		opacity: 0.6;
		line-height: 1.5;
	}
	.inspector-card {
		padding: 10px 12px;
		border-bottom: 1px solid var(--border-subtle);
		background: rgba(128, 128, 128, 0.04);
	}
	.inspector-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 6px;
	}
	.sha-chip {
		font-family: var(--vscode-editor-font-family, monospace);
		font-size: 11px;
		padding: 2px 7px;
		border-radius: 4px;
		background: rgba(56, 139, 253, 0.16);
		color: var(--vscode-textLink-foreground, var(--vscode-foreground));
		cursor: pointer;
		border: 1px solid rgba(56, 139, 253, 0.35);
	}
	.sha-chip:hover {
		background: rgba(56, 139, 253, 0.28);
	}
	.inspector-msg {
		font-size: 12.5px;
		font-weight: 600;
		line-height: 1.4;
		margin-bottom: 6px;
		white-space: pre-wrap;
		word-break: break-word;
		user-select: text;
	}
	.inspector-meta {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 11px;
		opacity: 0.78;
	}
	.inspector-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		padding: 8px 12px;
		border-bottom: 1px solid var(--border-subtle);
	}
	.act-pill {
		background: rgba(128, 128, 128, 0.14);
		color: var(--vscode-foreground);
		border: 1px solid rgba(128, 128, 128, 0.2);
		border-radius: 4px;
		padding: 3px 8px;
		font-size: 11px;
		font-weight: 500;
		cursor: pointer;
		transition: all 0.1s ease;
	}
	.act-pill:hover {
		background: var(--vscode-button-background);
		color: var(--vscode-button-foreground);
		border-color: transparent;
	}

	/* Changed Files Section */
	.files-header {
		padding: 7px 12px;
		font-size: 11px;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.4px;
		opacity: 0.78;
		display: flex;
		align-items: center;
		justify-content: space-between;
		border-bottom: 1px solid rgba(128, 128, 128, 0.1);
	}
	.files-list {
		flex: 1;
		overflow-y: auto;
		padding: 4px 6px;
	}
	.file-row {
		display: flex;
		align-items: center;
		gap: 7px;
		padding: 4px 6px;
		border-radius: 4px;
		cursor: pointer;
		font-size: 11.5px;
	}
	.file-row:hover {
		background: var(--vscode-list-hoverBackground);
	}
	.status-badge {
		width: 17px;
		height: 17px;
		border-radius: 3px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font-size: 10px;
		font-weight: 700;
		font-family: var(--vscode-editor-font-family, monospace);
		flex-shrink: 0;
	}
	.st-M { background: rgba(210, 153, 34, 0.22); color: var(--vscode-gitDecoration-modifiedResourceForeground, var(--vscode-foreground)); }
	.st-A { background: rgba(46, 160, 67, 0.22); color: var(--vscode-gitDecoration-addedResourceForeground, var(--vscode-foreground)); }
	.st-D { background: rgba(248, 81, 73, 0.22); color: var(--vscode-errorForeground, var(--vscode-foreground)); }
	.st-R { background: rgba(188, 140, 255, 0.22); color: var(--vscode-gitDecoration-renamedResourceForeground, var(--vscode-foreground)); }
	.file-name {
		font-weight: 600;
		white-space: nowrap;
	}
	.file-dir {
		opacity: 0.55;
		font-size: 11px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		flex: 1;
	}
	.file-diff-hint {
		opacity: 0;
		font-size: 10.5px;
		padding: 1px 5px;
		border-radius: 3px;
		background: rgba(128, 128, 128, 0.2);
	}
	.file-row:hover .file-diff-hint {
		opacity: 0.85;
	}

	/* Console View */
	#consoleView {
		display: none;
		flex: 1;
		overflow: auto;
		padding: 8px 14px;
		font-family: var(--vscode-editor-font-family, monospace);
		font-size: 11.5px;
	}
	.cmd-entry {
		padding: 5px 0;
		border-bottom: 1px solid rgba(128, 128, 128, 0.12);
		display: flex;
		align-items: center;
		gap: 8px;
	}

	/* Context Menus */
	.context-menu {
		position: fixed;
		display: none;
		z-index: 9999;
		width: max-content;
		max-width: calc(100vw - 16px);
		max-height: calc(100vh - 16px);
		overflow-y: auto;
		overscroll-behavior: contain;
		background: var(--vscode-menu-background, var(--vscode-editorWidget-background, #252526));
		color: var(--vscode-menu-foreground, var(--vscode-foreground, #cccccc));
		border: 1px solid var(--vscode-menu-border, var(--vscode-panel-border, #454545));
		border-radius: 6px;
		box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
		padding: 4px;
		animation: menuFadeIn 0.09s ease-out;
	}
	@keyframes menuFadeIn {
		from { opacity: 0; transform: scale(0.97); }
		to { opacity: 1; transform: scale(1); }
	}
	.ctx-header {
		padding: 4px 10px 5px;
		font-size: 11px;
		font-weight: 600;
		opacity: 0.68;
		border-bottom: 1px solid var(--vscode-menu-separatorBackground, rgba(128,128,128,0.22));
		margin-bottom: 3px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		max-width: 270px;
	}
	.ctx-item {
		padding: 5px 10px;
		border-radius: 4px;
		cursor: pointer;
		display: grid;
		grid-template-columns: 16px minmax(0, 1fr) auto;
		align-items: center;
		column-gap: 10px;
		overflow-wrap: anywhere;
		font-size: 12px;
	}
	.ctx-item:hover {
		background: var(--vscode-menu-selectionBackground, var(--vscode-list-activeSelectionBackground, #094771));
		color: var(--vscode-menu-selectionForeground, var(--vscode-list-activeSelectionForeground, #ffffff));
	}
	.ctx-item.danger {
		color: var(--vscode-errorForeground, var(--vscode-foreground));
	}
	.ctx-item.danger:hover {
		background: rgba(248, 81, 73, 0.25);
		color: #ffa198;
	}
	.ctx-icon {
		text-align: center;
		font-size: 12px;
		opacity: 0.85;
	}
	.ctx-hint {
		white-space: nowrap;
		font-size: 10.5px;
		opacity: 0.55;
	}
	@media (max-width: 360px) {
		.ctx-hint { display: none; }
		.ctx-item { grid-template-columns: 16px minmax(0, 1fr); }
	}
	.ctx-sep {
		height: 1px;
		margin: 3px 4px;
		background: var(--vscode-menu-separatorBackground, rgba(128,128,128,0.22));
	}

	/* Toast Notification */
	#toast {
		position: fixed;
		bottom: 14px;
		right: 16px;
		background: var(--vscode-button-background);
		color: var(--vscode-button-foreground);
		padding: 6px 12px;
		border-radius: 5px;
		font-size: 11.5px;
		font-weight: 600;
		box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
		opacity: 0;
		pointer-events: none;
		transition: opacity 0.18s ease;
		z-index: 10000;
	}
	#toast.visible {
		opacity: 1;
	}
	.log-section { container-type: inline-size; min-width: min(300px, 50vw); }
	.table-header > div { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.details-pane { width: clamp(265px, 34vw, 410px); min-width: min(260px, 46vw); }
	.commit-subject-text { order: -1; flex: 1; min-width: 50%; }
	.subject-cell .badge { max-width: 28%; overflow: hidden; }
	.commit-row.selected .badge { color: inherit; border-color: currentColor; background: transparent; }
	.commit-row.selected :is(.hash-cell,.author-cell,.date-cell) { opacity: 1; }
	@container (max-width: 720px) {
		.table-header, .commit-row { grid-template-columns: 62px minmax(0,1fr) 100px 78px; }
		.table-header > :last-child, .hash-cell { display: none; }
		.subject-cell .badge:not(:first-child) { display: none; }
	}
	@container (max-width: 540px) {
		.table-header, .commit-row { grid-template-columns: 48px minmax(0,1fr) 88px; }
		.table-header > :nth-child(4), .date-cell { display: none; }
	}
	@container (max-width: 385px) {
		.table-header, .commit-row { grid-template-columns: 48px minmax(0,1fr); }
		.table-header > :nth-child(3), .author-cell, .subject-cell .badge { display: none; }
	}
	@media (max-width: 580px) {
		.top-toolbar { max-height: 34vh; overflow: auto; }
		.split-layout { flex-direction: column; }
		.details-pane { width: 100% !important; max-width: none; height: 45%; }
		.resizer { display: none; }
	}
	:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
	body[class*="high-contrast"] :is(button,.badge,.commit-row.selected,.meta-pill) {
		border: 1px solid var(--vscode-contrastBorder, currentColor); opacity: 1;
	}
	.op-banner {
		display: none;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
		padding: 6px 12px;
		background: var(--vscode-inputValidation-warningBackground, rgba(229, 192, 123, 0.16));
		border-bottom: 1px solid var(--vscode-inputValidation-warningBorder, #e5c07b);
		font-size: 11.5px;
	}
	.op-banner.visible { display: flex; }
	.op-banner strong { flex: 1; }
	.compare-bar {
		display: none;
		align-items: center;
		gap: 8px;
		padding: 5px 12px;
		background: rgba(56, 139, 253, 0.14);
		border-bottom: 1px solid rgba(56, 139, 253, 0.4);
		font-size: 11.5px;
	}
	.compare-bar.visible { display: flex; }
	.wip-row {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 6px 12px;
		border-bottom: 1px dashed var(--border-subtle);
		background: rgba(210, 153, 34, 0.08);
		cursor: pointer;
		font-size: 11.5px;
	}
	.wip-row:hover { background: var(--vscode-list-hoverBackground); }
	.load-more-wrap {
		padding: 10px;
		text-align: center;
		border-top: 1px solid var(--border-subtle);
	}
	#reflogView {
		display: none;
		flex: 1;
		overflow: auto;
		padding: 6px 12px;
	}
	.reflog-row {
		display: grid;
		grid-template-columns: 95px 110px minmax(0, 1fr) 90px auto;
		gap: 8px;
		align-items: center;
		padding: 6px 8px;
		border-bottom: 1px solid rgba(128, 128, 128, 0.12);
		font-size: 11.5px;
	}
	.reflog-row:hover { background: var(--vscode-list-hoverBackground); }
	.reflog-actions { display: flex; gap: 4px; }
	.issue-link {
		color: var(--vscode-textLink-foreground, #58a6ff);
		text-decoration: underline;
		cursor: pointer;
	}
</style>
</head>
<body>
	<div class="top-toolbar">
		<div class="mode-tabs">
			<button class="tab-btn active" id="tabLog">Commits</button>
			<button class="tab-btn" id="tabReflog">Reflog</button>
			<button class="tab-btn" id="tabConsole">Console</button>
		</div>

		<div class="toolbar-divider"></div>

		<!-- Branch Selectbox -->
		<div class="branch-pill" title="Select a branch to immediately list its commits">
			<span class="branch-icon">⎇</span>
			<select id="fBranch">
				<option value="ALL">All Branches (--all)</option>
				<option value="HEAD">HEAD (Current Branch)</option>
			</select>
		</div>

		<!-- Search + Mode + Inline Regex Toggle -->
		<div class="search-box">
			<span style="opacity:0.55;font-size:11px;">🔍</span>
			<input type="text" id="fSearch" placeholder="Filter message, hash, or diff...">
			<button type="button" class="regex-toggle" id="fSearchModeBtn" title="Cycle Search Mode: Message / Diff Pickaxe (-S) / Diff Regex (-G)">Msg</button>
			<button type="button" class="regex-toggle" id="fRegexBtn" title="Toggle Regular Expression Search">.*</button>
		</div>

		<button type="button" class="btn-icon" id="fFirstParentBtn" title="Show first-parent commits only (--first-parent)">1st</button>

		<input type="text" class="compact-input" id="fUser" placeholder="Author..." style="width:100px;">

		<select class="compact-select" id="fDate">
			<option value="all">Date: All</option>
			<option value="today">Today</option>
			<option value="7days">Last 7 Days</option>
			<option value="30days">Last 30 Days</option>
		</select>

		<input type="text" class="compact-input" id="fPath" placeholder="Path / file..." style="width:115px;">

		<button class="btn-icon btn-primary" id="applyFilterBtn">Filter</button>
		<button class="btn-icon" id="resetFilterBtn" title="Reset all filters">✕ Clear</button>

		<div class="toolbar-right">
			<span class="meta-pill" id="commitCountBadge">0 commits</span>
			<button class="btn-icon" data-git="branches" title="Open Branches Switcher">⎇ <span id="repoInfo">Repo</span></button>
			<button class="btn-icon btn-primary" data-git="commit">New commit</button>
			<button class="btn-icon" data-git="commands">Git commands</button>
			<button class="btn-icon" data-git="refresh" title="Refresh commits and branches">↻ Refresh</button>
			<button class="btn-icon" data-git="fetch" title="Fetch All Remotes">⟳ Fetch</button>
			<button class="btn-icon" data-git="pull" title="Update Project (Pull)">↓ Pull</button>
			<button class="btn-icon" data-git="push" title="Push Commits">↑ Push</button>
		</div>
	</div>

	<div class="op-banner" id="opBanner" role="alert">
		<strong id="opBannerLabel">Git operation in progress</strong>
		<button class="btn-icon btn-primary" id="opMergeBtn" style="display:none;">Open 3-Pane Merge</button>
		<button class="btn-icon btn-primary" id="opContinueBtn">Continue</button>
		<button class="btn-icon" id="opSkipBtn">Skip</button>
		<button class="btn-icon" id="opAbortBtn">Abort</button>
		<button class="btn-icon btn-primary" id="bisectGoodBtn" style="display:none;">✓ Good</button>
		<button class="btn-icon" id="bisectBadBtn" style="display:none;">✕ Bad</button>
		<button class="btn-icon" id="bisectSkipBtn" style="display:none;">↷ Skip</button>
		<button class="btn-icon" id="bisectResetBtn" style="display:none;">Reset Bisect</button>
	</div>

	<div class="compare-bar" id="compareBar">
		<span id="compareBarLabel">2 commits selected</span>
		<button class="btn-icon btn-primary" id="compareSelectedBtn">Compare Selected Commits</button>
		<button class="btn-icon" id="clearCompareBtn">Clear</button>
	</div>

	<div id="logViewContainer" style="display:flex;flex-direction:column;flex:1;overflow:hidden;">
		<div class="split-layout">
			<div class="log-section" id="logSection">
				<div class="table-header">
					<div>Graph</div>
					<div>Commit Message &amp; Refs</div>
					<div>Author</div>
					<div>Date</div>
					<div>SHA</div>
				</div>
				<div class="log-table-wrap" id="commitList" tabindex="0"></div>
			</div>

			<div class="resizer" id="paneResizer"></div>

			<div class="details-pane" id="detailsPane">
				<div class="inspector-empty">Select or right-click a commit to inspect changed files &amp; run commit actions. Ctrl/⌘+Click 2 commits to compare.</div>
			</div>
		</div>
	</div>

	<div id="reflogView"></div>
	<div id="consoleView"></div>

	<!-- Commit Right-Click Context Menu -->
	<div class="context-menu" id="commitContextMenu">
		<div class="ctx-header" id="ctxMenuHeader">Commit</div>
		<div class="ctx-item" data-act="showChanges"><span class="ctx-icon">±</span><span>${vscode.env.language === 'tr' ? 'Değişiklikleri Göster' : 'Show Changes'}</span></div>
		<div class="ctx-item" id="ctxCompareItem" data-act="compareTwoCommits" style="display:none;"><span class="ctx-icon">⇄</span><span>Compare Selected Commits</span><span class="ctx-hint">Multi-Diff</span></div>
		<div class="ctx-sep"></div>
		<div class="ctx-item" data-act="checkoutRevision"><span class="ctx-icon">↱</span><span>Checkout Revision</span><span class="ctx-hint">Detached HEAD</span></div>
		<div class="ctx-item" data-act="newBranchFromCommit"><span class="ctx-icon">⎇</span><span>New Branch from Here...</span><span class="ctx-hint">checkout -b</span></div>
		<div class="ctx-item" data-act="tag"><span class="ctx-icon">🏷</span><span>New Tag at Commit...</span><span class="ctx-hint">git tag</span></div>
		<div class="ctx-sep"></div>
		<div class="ctx-item" data-act="cherryPick"><span class="ctx-icon">🍒</span><span>Cherry-Pick Commit</span><span class="ctx-hint">cherry-pick</span></div>
		<div class="ctx-item" data-act="rewordCommit"><span class="ctx-icon">✎</span><span>Edit Commit Message (Reword)...</span></div>
		<div class="ctx-item" data-act="fixupCommit"><span class="ctx-icon">🔧</span><span>Fixup into This Commit</span><span class="ctx-hint">--fixup</span></div>
		<div class="ctx-item" data-act="autosquashRebase"><span class="ctx-icon">⚡</span><span>Autosquash Fixups from Here...</span><span class="ctx-hint">--autosquash</span></div>
		<div class="ctx-item" data-act="interactiveRebase"><span class="ctx-icon">⇄</span><span>Interactively Rebase from Here...</span><span class="ctx-hint">rebase -i</span></div>
		<div class="ctx-item" data-act="bisectStart"><span class="ctx-icon">🔎</span><span>Start Git Bisect Here (Bad)...</span><span class="ctx-hint">git bisect</span></div>
		<div class="ctx-item" data-act="revert"><span class="ctx-icon">↶</span><span>Revert Commit</span><span class="ctx-hint">git revert</span></div>
		<div class="ctx-item" data-act="undoCommit"><span class="ctx-icon">↩</span><span>Undo Last Commit (Soft Reset)</span><span class="ctx-hint">HEAD~1</span></div>
		<div class="ctx-sep"></div>
		<div class="ctx-item danger" data-act="reset"><span class="ctx-icon">↺</span><span>Reset Current Branch to Here...</span><span class="ctx-hint">Soft/Mixed/Hard</span></div>
		<div class="ctx-item danger" data-act="dropCommit"><span class="ctx-icon">🗑</span><span>Drop Commit</span></div>
		<div class="ctx-sep"></div>
		<div class="ctx-item" data-act="pushUpToHere"><span class="ctx-icon">↑</span><span>Push All Commits up to Here...</span></div>
		<div class="ctx-item" data-act="openRemote"><span class="ctx-icon">↗</span><span>Open Commit on Remote</span><span class="ctx-hint">GitHub/GitLab</span></div>
		<div class="ctx-item" data-act="copyRemoteUrl"><span class="ctx-icon">🔗</span><span>Copy Remote Permalink</span></div>
		<div class="ctx-item" data-act="showFullCommitDiff"><span class="ctx-icon">📄</span><span>Show Full Commit Diff in Editor</span></div>
		<div class="ctx-item" data-act="createPatch"><span class="ctx-icon">🩹</span><span>Create Patch from Commit</span></div>
		<div class="ctx-sep"></div>
		<div class="ctx-item" data-act="copyHash"><span class="ctx-icon">📋</span><span>Copy Commit Revision SHA</span></div>
		<div class="ctx-item" data-act="copySubject"><span class="ctx-icon">📝</span><span>Copy Commit Subject</span></div>
	</div>

	<!-- Changed File Right-Click Context Menu -->
	<div class="context-menu" id="fileContextMenu">
		<div class="ctx-header" id="fileCtxHeader">File</div>
		<div class="ctx-item" data-file-act="diffCommit"><span class="ctx-icon">⇄</span><span>Show Commit Diff</span></div>
		<div class="ctx-item" data-file-act="compareWithLocal"><span class="ctx-icon">◫</span><span>Compare with Local Working Tree</span></div>
		<div class="ctx-item" data-file-act="openRevision"><span class="ctx-icon">📄</span><span>Open File at This Revision</span></div>
		<div class="ctx-item" data-file-act="openLocalFile"><span class="ctx-icon">✎</span><span>Open Working Tree File</span></div>
		<div class="ctx-sep"></div>
		<div class="ctx-item" data-file-act="fileHistory"><span class="ctx-icon">🕓</span><span>Filter Commits by This File</span></div>
		<div class="ctx-item danger" data-file-act="restoreFile"><span class="ctx-icon">↺</span><span>Restore File from This Commit...</span></div>
		<div class="ctx-sep"></div>
		<div class="ctx-item" data-file-act="copyPath"><span class="ctx-icon">📋</span><span>Copy Relative Path</span></div>
	</div>

	<div id="toast"></div>

	<script nonce="${nonce}">
		const vscode = acquireVsCodeApi();
		const LANE_COLORS = ['#58a6ff', '#3fb950', '#d29922', '#f78166', '#bc8cff', '#39c5cf', '#ff7b72', '#a5d6ff'];
		const SEARCH_MODES = ['message', 'diff-string', 'diff-regex'];
		const SEARCH_MODE_LABELS = { 'message': 'Msg', 'diff-string': 'Diff -S', 'diff-regex': 'Diff -G' };
		let currentCommits = [];
		let selectedCommit = null;
		let multiSelected = [];
		let contextCommit = null;
		let contextFile = null;
		let filtersInitialized = false;
		let isRegexActive = false;
		let searchMode = 'message';
		let firstParentActive = false;
		let hasMoreCommits = false;
		let uncommittedCount = 0;

		const tabLog = document.getElementById('tabLog');
		const tabReflog = document.getElementById('tabReflog');
		const tabConsole = document.getElementById('tabConsole');
		const logViewContainer = document.getElementById('logViewContainer');
		const reflogView = document.getElementById('reflogView');
		const consoleView = document.getElementById('consoleView');
		const fBranch = document.getElementById('fBranch');
		const fRegexBtn = document.getElementById('fRegexBtn');
		const fSearchModeBtn = document.getElementById('fSearchModeBtn');
		const fFirstParentBtn = document.getElementById('fFirstParentBtn');
		const commitListEl = document.getElementById('commitList');
		const logSectionEl = document.getElementById('logSection');
		const detailsPaneEl = document.getElementById('detailsPane');
		const ctxMenu = document.getElementById('commitContextMenu');
		const ctxMenuHeader = document.getElementById('ctxMenuHeader');
		const fileCtxMenu = document.getElementById('fileContextMenu');
		const fileCtxHeader = document.getElementById('fileCtxHeader');
		const toastEl = document.getElementById('toast');

		function showToast(text) {
			toastEl.textContent = text;
			toastEl.classList.add('visible');
			setTimeout(() => toastEl.classList.remove('visible'), 1800);
		}

		function setActiveTab(tab) {
			tabLog.classList.toggle('active', tab === 'log');
			tabReflog.classList.toggle('active', tab === 'reflog');
			tabConsole.classList.toggle('active', tab === 'console');
			logViewContainer.style.display = tab === 'log' ? 'flex' : 'none';
			reflogView.style.display = tab === 'reflog' ? 'block' : 'none';
			consoleView.style.display = tab === 'console' ? 'block' : 'none';
			if (tab === 'reflog') {
				vscode.postMessage({ type: 'loadReflog' });
			}
		}

		tabLog.addEventListener('click', () => setActiveTab('log'));
		tabReflog.addEventListener('click', () => setActiveTab('reflog'));
		tabConsole.addEventListener('click', () => setActiveTab('console'));

		// Operation & Bisect Banner Actions
		document.getElementById('opMergeBtn').addEventListener('click', () => vscode.postMessage({ type: 'operationAction', action: 'merge' }));
		document.getElementById('opContinueBtn').addEventListener('click', () => vscode.postMessage({ type: 'operationAction', action: 'continue' }));
		document.getElementById('opSkipBtn').addEventListener('click', () => vscode.postMessage({ type: 'operationAction', action: 'skip' }));
		document.getElementById('opAbortBtn').addEventListener('click', () => vscode.postMessage({ type: 'operationAction', action: 'abort' }));
		document.getElementById('bisectGoodBtn').addEventListener('click', () => vscode.postMessage({ type: 'bisectAction', verdict: 'good' }));
		document.getElementById('bisectBadBtn').addEventListener('click', () => vscode.postMessage({ type: 'bisectAction', verdict: 'bad' }));
		document.getElementById('bisectSkipBtn').addEventListener('click', () => vscode.postMessage({ type: 'bisectAction', verdict: 'skip' }));
		document.getElementById('bisectResetBtn').addEventListener('click', () => vscode.postMessage({ type: 'bisectAction', verdict: 'reset' }));

		function renderOperationBanner(op) {
			const banner = document.getElementById('opBanner');
			if (!op || op.kind === 'none') {
				banner.classList.remove('visible');
				return;
			}
			const isBisect = op.kind === 'bisect';
			const conflictText = op.conflictCount ? ' · ' + op.conflictCount + ' conflict(s)' : '';
			document.getElementById('opBannerLabel').textContent = (op.label || op.kind) + conflictText;
			document.getElementById('opMergeBtn').style.display = op.conflictCount ? 'inline-flex' : 'none';
			document.getElementById('opContinueBtn').style.display = isBisect ? 'none' : 'inline-flex';
			document.getElementById('opSkipBtn').style.display = (isBisect || op.kind === 'merge') ? 'none' : 'inline-flex';
			document.getElementById('opAbortBtn').style.display = isBisect ? 'none' : 'inline-flex';
			document.getElementById('bisectGoodBtn').style.display = isBisect ? 'inline-flex' : 'none';
			document.getElementById('bisectBadBtn').style.display = isBisect ? 'inline-flex' : 'none';
			document.getElementById('bisectSkipBtn').style.display = isBisect ? 'inline-flex' : 'none';
			document.getElementById('bisectResetBtn').style.display = isBisect ? 'inline-flex' : 'none';
			banner.classList.add('visible');
		}

		function updateCompareBar() {
			const bar = document.getElementById('compareBar');
			const ctxCompare = document.getElementById('ctxCompareItem');
			if (multiSelected.length === 2) {
				bar.classList.add('visible');
				ctxCompare.style.display = 'grid';
				document.getElementById('compareBarLabel').textContent =
					'Comparing ' + multiSelected[1].slice(0, 7) + ' ↔ ' + multiSelected[0].slice(0, 7);
			} else {
				bar.classList.remove('visible');
				ctxCompare.style.display = 'none';
			}
		}

		document.getElementById('compareSelectedBtn').addEventListener('click', () => {
			if (multiSelected.length === 2) {
				vscode.postMessage({ type: 'compareTwoCommits', fromHash: multiSelected[1], toHash: multiSelected[0] });
			}
		});
		document.getElementById('clearCompareBtn').addEventListener('click', () => {
			multiSelected = [];
			commitListEl.querySelectorAll('.commit-row.multi-selected').forEach(r => r.classList.remove('multi-selected'));
			updateCompareBar();
		});

		// Toolbar Git Quick Actions
		document.querySelectorAll('button[data-git]').forEach(btn => {
			btn.addEventListener('click', () => {
				vscode.postMessage({ type: 'toolbarGitAction', command: btn.getAttribute('data-git') });
			});
		});

		// Search Mode, Regex & First-Parent Toggles
		fSearchModeBtn.addEventListener('click', () => {
			const idx = (SEARCH_MODES.indexOf(searchMode) + 1) % SEARCH_MODES.length;
			searchMode = SEARCH_MODES[idx];
			fSearchModeBtn.textContent = SEARCH_MODE_LABELS[searchMode];
			fSearchModeBtn.classList.toggle('active', searchMode !== 'message');
			if (document.getElementById('fSearch').value.trim()) submitFilter();
		});

		fRegexBtn.addEventListener('click', () => {
			isRegexActive = !isRegexActive;
			fRegexBtn.classList.toggle('active', isRegexActive);
			submitFilter();
		});

		fFirstParentBtn.addEventListener('click', () => {
			firstParentActive = !firstParentActive;
			fFirstParentBtn.classList.toggle('btn-primary', firstParentActive);
			submitFilter();
		});

		function submitFilter() {
			const filterPayload = {
				searchPattern: document.getElementById('fSearch').value,
				searchMode,
				isRegex: isRegexActive,
				firstParent: firstParentActive,
				branch: fBranch.value || 'ALL',
				user: document.getElementById('fUser').value,
				dateRange: document.getElementById('fDate').value,
				pathFilter: document.getElementById('fPath').value
			};
			vscode.setState({ filter: filterPayload });
			vscode.postMessage({ type: 'applyFilter', ...filterPayload });
		}

		fBranch.addEventListener('change', submitFilter);
		document.getElementById('fDate').addEventListener('change', submitFilter);
		['fSearch', 'fUser', 'fPath'].forEach(id => {
			document.getElementById(id).addEventListener('keydown', e => {
				if (e.key === 'Enter') submitFilter();
			});
		});

		document.getElementById('applyFilterBtn').addEventListener('click', submitFilter);
		document.getElementById('resetFilterBtn').addEventListener('click', () => {
			document.getElementById('fSearch').value = '';
			isRegexActive = false;
			searchMode = 'message';
			firstParentActive = false;
			fRegexBtn.classList.remove('active');
			fSearchModeBtn.textContent = 'Msg';
			fSearchModeBtn.classList.remove('active');
			fFirstParentBtn.classList.remove('btn-primary');
			fBranch.value = 'ALL';
			document.getElementById('fUser').value = '';
			document.getElementById('fDate').value = 'all';
			document.getElementById('fPath').value = '';
			submitFilter();
		});

		// Draggable Splitter
		const resizer = document.querySelector('.resizer');
		let isResizing = false;
		resizer.addEventListener('mousedown', () => {
			isResizing = true;
			resizer.classList.add('dragging');
		});
		window.addEventListener('mousemove', e => {
			if (!isResizing) return;
			const newWidth = window.innerWidth - e.clientX;
			if (newWidth >= 260 && newWidth <= window.innerWidth * 0.65) {
				detailsPaneEl.style.width = newWidth + 'px';
			}
		});
		window.addEventListener('mouseup', () => {
			if (isResizing) {
				isResizing = false;
				resizer.classList.remove('dragging');
			}
		});

		function populateBranchSelect(localBranches, remoteBranches, currentBranch, selectedValue) {
			fBranch.innerHTML = '';

			const optAll = document.createElement('option');
			optAll.value = 'ALL';
			optAll.textContent = 'All Branches (--all)';
			fBranch.appendChild(optAll);

			const optHead = document.createElement('option');
			optHead.value = 'HEAD';
			optHead.textContent = 'HEAD (' + (currentBranch || 'current') + ')';
			fBranch.appendChild(optHead);

			if (localBranches && localBranches.length > 0) {
				const localGroup = document.createElement('optgroup');
				localGroup.label = 'Local Branches';
				localBranches.forEach(b => {
					const opt = document.createElement('option');
					opt.value = b.name;
					opt.textContent = (b.isCurrent ? '★ ' : '   ') + b.name;
					localGroup.appendChild(opt);
				});
				fBranch.appendChild(localGroup);
			}

			if (remoteBranches && remoteBranches.length > 0) {
				const remoteGroup = document.createElement('optgroup');
				remoteGroup.label = 'Remote Branches';
				remoteBranches.forEach(b => {
					const opt = document.createElement('option');
					opt.value = b.name;
					opt.textContent = '   ' + b.name;
					remoteGroup.appendChild(opt);
				});
				fBranch.appendChild(remoteGroup);
			}

			const targetVal = selectedValue || 'ALL';
			const exists = Array.from(fBranch.options).some(o => o.value === targetVal);
			if (!exists && targetVal !== 'ALL') {
				const customOpt = document.createElement('option');
				customOpt.value = targetVal;
				customOpt.textContent = targetVal;
				fBranch.appendChild(customOpt);
			}
			fBranch.value = targetVal;
		}

		// Context Menus Management
		function hideAllMenus() {
			ctxMenu.style.display = 'none';
			fileCtxMenu.style.display = 'none';
		}
		window.addEventListener('click', hideAllMenus);
		window.addEventListener('keydown', e => {
			if (e.key === 'Escape') hideAllMenus();
		});
		commitListEl.addEventListener('scroll', hideAllMenus);

		function positionPopup(menuEl, clientX, clientY) {
			menuEl.style.display = 'block';
			const w = menuEl.offsetWidth || 260;
			const h = menuEl.offsetHeight || 340;
			menuEl.scrollTop = 0;
			const left = Math.max(8, Math.min(clientX, window.innerWidth - w - 8));
			const top = Math.max(8, Math.min(clientY, window.innerHeight - h - 8));
			menuEl.style.left = left + 'px';
			menuEl.style.top = top + 'px';
		}

		ctxMenu.querySelectorAll('.ctx-item[data-act]').forEach(item => {
			item.addEventListener('click', e => {
				e.stopPropagation();
				const action = item.getAttribute('data-act');
				hideAllMenus();
				if (action === 'compareTwoCommits' && multiSelected.length === 2) {
					vscode.postMessage({ type: 'compareTwoCommits', fromHash: multiSelected[1], toHash: multiSelected[0] });
					return;
				}
				if (contextCommit && action) {
					vscode.postMessage({
						type: 'commitAction',
						action,
						hash: contextCommit.hash,
						subject: contextCommit.subject
					});
				}
			});
		});

		fileCtxMenu.querySelectorAll('.ctx-item[data-file-act]').forEach(item => {
			item.addEventListener('click', e => {
				e.stopPropagation();
				const action = item.getAttribute('data-file-act');
				hideAllMenus();
				if (contextFile && action) {
					vscode.postMessage({
						type: 'fileAction',
						action,
						hash: contextFile.hash,
						relativePath: contextFile.relativePath
					});
				}
			});
		});

		// Author Initials & Color
		function getAuthorAvatar(name) {
			const clean = String(name || '?').trim();
			const parts = clean.split(/\\s+/);
			const initials = parts.length >= 2
				? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
				: clean.slice(0, 2).toUpperCase();
			let hash = 0;
			for (let i = 0; i < clean.length; i++) {
				hash = clean.charCodeAt(i) + ((hash << 5) - hash);
			}
			const hue = Math.abs(hash) % 360;
			return { initials, bg: 'hsl(' + hue + ', 55%, 42%)' };
		}

		function escapeHtml(str) {
			return String(str || '')
				.replace(/&/g, '&amp;')
				.replace(/</g, '&lt;')
				.replace(/>/g, '&gt;')
				.replace(/"/g, '&quot;');
		}

		function formatMessageWithIssueLinks(text, hasRemote) {
			const safe = escapeHtml(text);
			if (!hasRemote) return safe;
			return safe.replace(/#(\\d+)/g, '<a class="issue-link" data-issue="$1">#$1</a>');
		}

		// Continuous Swimlane DAG Graph Generator (dynamic unbounded lanes)
		function computeGraphModels(commits) {
			const activeLanes = [];
			return commits.map(c => {
				let lane = activeLanes.indexOf(c.hash);
				const wasExistingLane = lane !== -1;
				if (lane === -1) {
					lane = activeLanes.indexOf(null);
					if (lane === -1) {
						lane = activeLanes.length;
						activeLanes.push(c.hash);
					} else {
						activeLanes[lane] = c.hash;
					}
				}

				const topLanes = activeLanes.map((h, idx) => (idx === lane && !wasExistingLane ? null : h));
				const parents = c.parents || [];
				const parentConnections = [];

				if (parents.length === 0) {
					activeLanes[lane] = null;
				} else {
					activeLanes[lane] = parents[0];
					parentConnections.push({ fromLane: lane, toLane: lane, colorIdx: lane });

					for (let p = 1; p < parents.length; p++) {
						const pHash = parents[p];
						let pLane = activeLanes.indexOf(pHash);
						if (pLane === -1) {
							pLane = activeLanes.indexOf(null);
							if (pLane === -1) {
								pLane = activeLanes.length;
								activeLanes.push(pHash);
							} else {
								activeLanes[pLane] = pHash;
							}
						}
						parentConnections.push({ fromLane: lane, toLane: pLane, colorIdx: pLane });
					}
				}

				// Deduplicate lanes pointing to the same commit
				const seen = new Map();
				for (let i = 0; i < activeLanes.length; i++) {
					const h = activeLanes[i];
					if (!h) continue;
					if (seen.has(h)) {
						const target = seen.get(h);
						parentConnections.push({ fromLane: i, toLane: target, colorIdx: i });
						activeLanes[i] = null;
					} else {
						seen.set(h, i);
					}
				}

				const bottomLanes = [...activeLanes];
				return {
					lane,
					wasExistingLane,
					topLanes,
					bottomLanes,
					parentConnections,
					isMerge: parents.length > 1,
					isHead: (c.refs || []).some(r => r.includes('HEAD'))
				};
			});
		}

		function renderSwimlaneSvg(g, svgWidth) {
			const H = 28;
			const MID = 14;
			const xOf = l => 12 + l * 14;
			const colOf = l => LANE_COLORS[l % LANE_COLORS.length];
			let svg = '<svg width="' + svgWidth + '" height="' + H + '">';

			g.topLanes.forEach((h, idx) => {
				if (h) {
					const x = xOf(idx);
					svg += '<line x1="' + x + '" y1="0" x2="' + x + '" y2="' + MID + '" stroke="' + colOf(idx) + '" stroke-width="2"/>';
				}
			});

			g.bottomLanes.forEach((h, idx) => {
				if (h && idx !== g.lane) {
					const x = xOf(idx);
					svg += '<line x1="' + x + '" y1="' + MID + '" x2="' + x + '" y2="' + H + '" stroke="' + colOf(idx) + '" stroke-width="2"/>';
				}
			});

			g.parentConnections.forEach(conn => {
				const x1 = xOf(conn.fromLane);
				const x2 = xOf(conn.toLane);
				const stroke = colOf(conn.colorIdx);
				if (x1 === x2) {
					svg += '<line x1="' + x1 + '" y1="' + MID + '" x2="' + x2 + '" y2="' + H + '" stroke="' + stroke + '" stroke-width="2"/>';
				} else {
					svg += '<path d="M ' + x1 + ' ' + MID + ' C ' + x1 + ' ' + (H - 4) + ', ' + x2 + ' ' + (MID + 4) + ', ' + x2 + ' ' + H + '" stroke="' + stroke + '" stroke-width="2" fill="none"/>';
				}
			});

			const cx = xOf(g.lane);
			const nodeColor = colOf(g.lane);
			if (g.isHead) {
				svg += '<circle cx="' + cx + '" cy="' + MID + '" r="6" fill="var(--vscode-editor-background)" stroke="#ff9b50" stroke-width="2"/>';
				svg += '<circle cx="' + cx + '" cy="' + MID + '" r="3" fill="#ff9b50"/>';
			} else if (g.isMerge) {
				svg += '<circle cx="' + cx + '" cy="' + MID + '" r="4.5" fill="var(--vscode-editor-background)" stroke="' + nodeColor + '" stroke-width="2.2"/>';
			} else {
				svg += '<circle cx="' + cx + '" cy="' + MID + '" r="4" fill="' + nodeColor + '" stroke="var(--vscode-editor-background)" stroke-width="1.5"/>';
			}

			svg += '</svg>';
			return svg;
		}

		function renderBadges(refs) {
			if (!refs || refs.length === 0) return '';
			return refs.map(r => {
				if (r.includes('HEAD ->')) {
					const branch = r.replace('HEAD ->', '').trim();
					return '<span class="badge badge-head">● ' + escapeHtml(branch) + '</span>';
				}
				if (r === 'HEAD') {
					return '<span class="badge badge-head">● HEAD</span>';
				}
				if (r.startsWith('tag:')) {
					const tag = r.replace(/^tag:\\s*/, '').trim();
					return '<span class="badge badge-tag">🏷 ' + escapeHtml(tag) + '</span>';
				}
				if (r.includes('/')) {
					return '<span class="badge badge-remote">⎇ ' + escapeHtml(r) + '</span>';
				}
				return '<span class="badge badge-local">⎇ ' + escapeHtml(r) + '</span>';
			}).join('');
		}

		function selectCommitObj(c, rowEl) {
			selectedCommit = c.hash;
			commitListEl.querySelectorAll('.commit-row').forEach(r => r.classList.remove('selected'));
			if (rowEl) {
				rowEl.classList.add('selected');
				rowEl.scrollIntoView({ block: 'nearest' });
			}
			vscode.postMessage({
				type: 'selectCommit',
				hash: c.hash,
				subject: c.subject,
				authorName: c.authorName,
				authorEmail: c.authorEmail,
				authorDateIso: c.authorDateIso,
				refs: c.refs || []
			});
		}

		// Keyboard Navigation (Up / Down Arrows)
		commitListEl.addEventListener('keydown', e => {
			if (!currentCommits.length) return;
			if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
				e.preventDefault();
				const idx = currentCommits.findIndex(c => c.hash === selectedCommit);
				const nextIdx = e.key === 'ArrowDown'
					? Math.min(currentCommits.length - 1, idx + 1)
					: Math.max(0, idx - 1);
				const rows = commitListEl.querySelectorAll('.commit-row');
				if (currentCommits[nextIdx]) {
					selectCommitObj(currentCommits[nextIdx], rows[nextIdx]);
				}
			}
		});

		function renderLog(commits) {
			currentCommits = commits || [];
			document.getElementById('commitCountBadge').textContent = currentCommits.length + ' commits';
			commitListEl.innerHTML = '';

			if (uncommittedCount > 0 && !document.getElementById('fSearch').value.trim() && !document.getElementById('fPath').value.trim()) {
				const wip = document.createElement('div');
				wip.className = 'wip-row';
				wip.innerHTML = '<span style="color:#e5c07b;">●</span><strong>Uncommitted Changes (' + uncommittedCount + ' file' + (uncommittedCount === 1 ? '' : 's') + ')</strong><span style="margin-left:auto;opacity:0.7;">Open Commit Panel →</span>';
				wip.addEventListener('click', () => vscode.postMessage({ type: 'toolbarGitAction', command: 'commit' }));
				commitListEl.appendChild(wip);
			}

			if (currentCommits.length === 0) {
				selectedCommit = null;
				detailsPaneEl.replaceChildren();
				const empty = document.createElement('div');
				empty.className = 'inspector-empty';
				empty.textContent = 'No commits match the selected branch or filter criteria.';
				commitListEl.appendChild(empty);
				return;
			}

			const graphModels = computeGraphModels(currentCommits);
			let maxLane = 4;
			for (const g of graphModels) {
				maxLane = Math.max(maxLane, g.lane, g.topLanes.length - 1, g.bottomLanes.length - 1);
			}
			const graphColW = Math.min(260, Math.max(85, 24 + (maxLane + 1) * 14));
			logSectionEl.style.setProperty('--graph-col-w', graphColW + 'px');

			currentCommits.forEach((c, idx) => {
				const g = graphModels[idx];
				const avatar = getAuthorAvatar(c.authorName);
				const row = document.createElement('div');
				row.className = 'commit-row' +
					(selectedCommit === c.hash ? ' selected' : '') +
					(multiSelected.includes(c.hash) ? ' multi-selected' : '') +
					(g.isHead ? ' is-head' : '');
				row.setAttribute('data-vscode-context', JSON.stringify({ webviewSection: 'commitRow', commitHash: c.hash, preventDefaultContextMenuItems: true }));

				const dateFormatted = (c.authorDateIso || '').slice(0, 16).replace('T', ' ');
				row.innerHTML =
					'<div class="graph-cell">' + renderSwimlaneSvg(g, graphColW) + '</div>' +
					'<div class="subject-cell">' + renderBadges(c.refs) + '<span class="commit-subject-text" title="' + escapeHtml(c.subject) + '">' + escapeHtml(c.subject) + '</span></div>' +
					'<div class="author-cell"><span class="avatar" style="background:' + avatar.bg + ';">' + escapeHtml(avatar.initials) + '</span><span class="author-name" title="' + escapeHtml(c.authorName) + '">' + escapeHtml(c.authorName) + '</span></div>' +
					'<div class="date-cell">' + escapeHtml(dateFormatted.slice(0, 10)) + '</div>' +
					'<div class="hash-cell"><code>' + escapeHtml(c.shortHash) + '</code></div>';

				row.addEventListener('click', e => {
					hideAllMenus();
					if (e.ctrlKey || e.metaKey) {
						if (multiSelected.includes(c.hash)) {
							multiSelected = multiSelected.filter(h => h !== c.hash);
							row.classList.remove('multi-selected');
						} else {
							if (multiSelected.length >= 2) {
								const removed = multiSelected.shift();
								commitListEl.querySelectorAll('.commit-row.multi-selected').forEach((r, rIdx) => {
									if (currentCommits[rIdx]?.hash === removed) r.classList.remove('multi-selected');
								});
							}
							multiSelected.push(c.hash);
							row.classList.add('multi-selected');
						}
						updateCompareBar();
					}
					selectCommitObj(c, row);
				});

				row.addEventListener('contextmenu', e => {
					e.preventDefault();
					e.stopPropagation();
					fileCtxMenu.style.display = 'none';
					selectCommitObj(c, row);
					contextCommit = c;
					ctxMenuHeader.textContent = c.shortHash + ' — ' + c.subject;
					updateCompareBar();
					positionPopup(ctxMenu, e.clientX, e.clientY);
				});

				commitListEl.appendChild(row);
			});

			if (hasMoreCommits) {
				const moreWrap = document.createElement('div');
				moreWrap.className = 'load-more-wrap';
				const moreBtn = document.createElement('button');
				moreBtn.className = 'btn-icon';
				moreBtn.id = 'loadMoreBtn';
				moreBtn.textContent = 'Load More Commits…';
				moreBtn.onclick = () => {
					moreBtn.disabled = true;
					moreBtn.textContent = 'Loading…';
					vscode.postMessage({ type: 'loadMore', skip: currentCommits.length });
				};
				moreWrap.appendChild(moreBtn);
				commitListEl.appendChild(moreWrap);
			}

			const existingIdx = currentCommits.findIndex(c => c.hash === selectedCommit);
			const rows = commitListEl.querySelectorAll('.commit-row');
			if (existingIdx === -1 && currentCommits.length > 0) {
				selectCommitObj(currentCommits[0], rows[0]);
			}
		}

		function renderReflog(entries) {
			if (!entries || !entries.length) {
				reflogView.innerHTML = '<div class="inspector-empty">No reflog entries available.</div>';
				return;
			}
			reflogView.innerHTML = entries.map(e =>
				'<div class="reflog-row">' +
					'<code>' + escapeHtml(e.selector) + '</code>' +
					'<span class="badge badge-local">' + escapeHtml(e.action) + '</span>' +
					'<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="' + escapeHtml(e.subject) + '">' + escapeHtml(e.subject) + '</span>' +
					'<span style="opacity:0.7;">' + escapeHtml((e.dateIso || '').slice(0, 10)) + ' · ' + escapeHtml(e.shortHash) + '</span>' +
					'<div class="reflog-actions">' +
						'<button class="act-pill" data-reflog-act="reset" data-hash="' + escapeHtml(e.hash) + '">Reset…</button>' +
						'<button class="act-pill" data-reflog-act="newBranchFromCommit" data-hash="' + escapeHtml(e.hash) + '">+Branch</button>' +
						'<button class="act-pill" data-reflog-act="cherryPick" data-hash="' + escapeHtml(e.hash) + '">Pick</button>' +
					'</div>' +
				'</div>'
			).join('');

			reflogView.querySelectorAll('button[data-reflog-act]').forEach(btn => {
				btn.addEventListener('click', () => {
					vscode.postMessage({
						type: 'commitAction',
						action: btn.getAttribute('data-reflog-act'),
						hash: btn.getAttribute('data-hash')
					});
				});
			});
		}

		function renderDetails(msg) {
			const hash = msg.hash;
			const files = msg.files || [];
			const avatar = getAuthorAvatar(msg.authorName);
			const dateStr = (msg.authorDateIso || '').slice(0, 16).replace('T', ' ');
			const remoteBtn = msg.remoteWebUrl
				? '<button class="act-pill" data-act="openRemote" title="Open commit on remote host">↗ Remote</button>'
				: '';

			detailsPaneEl.innerHTML =
				'<div class="inspector-card">' +
					'<div class="inspector-top">' +
						'<span class="sha-chip" id="copyShaChip" title="Click to copy full commit SHA">📋 ' + escapeHtml(hash.slice(0, 10)) + '</span>' +
						'<span style="font-size:11px;opacity:0.65;">' + escapeHtml(dateStr) + '</span>' +
					'</div>' +
					'<div class="inspector-msg">' + formatMessageWithIssueLinks(msg.fullMessage || msg.subject, Boolean(msg.remoteBaseUrl)) + '</div>' +
					'<div class="inspector-meta">' +
						'<span class="avatar" style="background:' + avatar.bg + ';">' + escapeHtml(avatar.initials) + '</span>' +
						'<strong>' + escapeHtml(msg.authorName) + '</strong>' +
						(msg.authorEmail ? '<span>&lt;' + escapeHtml(msg.authorEmail) + '&gt;</span>' : '') +
					'</div>' +
				'</div>' +
				'<div class="inspector-actions">' +
					'<button class="act-pill" data-act="checkoutRevision" title="Checkout this commit">↱ Checkout</button>' +
					'<button class="act-pill" data-act="newBranchFromCommit" title="Create branch from here">⎇ +Branch</button>' +
					'<button class="act-pill" data-act="cherryPick" title="Cherry-pick this commit">🍒 Cherry-Pick</button>' +
					'<button class="act-pill" data-act="fixupCommit" title="Create fixup! commit targeting this commit">🔧 Fixup</button>' +
					'<button class="act-pill" data-act="interactiveRebase" title="Interactive Rebase from here">⇄ Rebase</button>' +
					'<button class="act-pill" data-act="rewordCommit" title="Edit commit message">✎ Reword</button>' +
					'<button class="act-pill" data-act="revert" title="Revert commit">↶ Revert</button>' +
					'<button class="act-pill" data-act="reset" title="Reset current branch to here">↺ Reset…</button>' +
					'<button class="act-pill" data-act="tag" title="Create tag at commit">🏷 +Tag</button>' +
					remoteBtn +
				'</div>' +
				'<div class="files-header">' +
					'<span>Changed Files (' + files.length + ')</span>' +
					'<span style="font-size:10px;text-transform:none;font-weight:400;">Click for Diff • Right-click for options</span>' +
				'</div>' +
				'<div class="files-list" id="changedFilesList"></div>';

			document.getElementById('copyShaChip').addEventListener('click', () => {
				vscode.postMessage({ type: 'commitAction', action: 'copyHash', hash });
			});

			detailsPaneEl.querySelectorAll('.issue-link').forEach(link => {
				link.addEventListener('click', () => {
					vscode.postMessage({ type: 'openRemoteIssue', issueNumber: link.getAttribute('data-issue') });
				});
			});

			detailsPaneEl.querySelectorAll('button[data-act]').forEach(btn => {
				btn.addEventListener('click', () => {
					vscode.postMessage({
						type: 'commitAction',
						action: btn.getAttribute('data-act'),
						hash,
						subject: msg.subject
					});
				});
			});

			const filesBox = detailsPaneEl.querySelector('#changedFilesList');
			files.forEach(f => {
				const stLetter = (f.status || 'M')[0].toUpperCase();
				const stClass = ['M', 'A', 'D', 'R'].includes(stLetter) ? 'st-' + stLetter : 'st-M';
				const slashIdx = f.relativePath.lastIndexOf('/');
				const fileName = slashIdx >= 0 ? f.relativePath.slice(slashIdx + 1) : f.relativePath;
				const dirPath = slashIdx >= 0 ? f.relativePath.slice(0, slashIdx) : '';

				const item = document.createElement('div');
				item.className = 'file-row';
				item.title = 'Open diff in a separate tab: ' + f.relativePath;
				item.tabIndex = 0;
				item.setAttribute('role', 'button');
				item.setAttribute('aria-label', item.title);
				item.setAttribute('data-vscode-context', JSON.stringify({ webviewSection: 'commitFile', commitHash: hash, relativePath: f.relativePath, preventDefaultContextMenuItems: true }));
				item.addEventListener('keydown', event => {
					if (event.key === 'Enter' || event.key === ' ') {
						event.preventDefault();
						event.stopPropagation();
						item.click();
					}
				});
				item.innerHTML =
					'<span class="status-badge ' + stClass + '">' + escapeHtml(stLetter) + '</span>' +
					'<span class="file-name"' + (stLetter === 'D' ? ' style="text-decoration:line-through;opacity:0.7;"' : '') + '>' + escapeHtml(fileName) + '</span>' +
					'<span class="file-dir">' + escapeHtml(dirPath) + '</span>' +
					'<span class="file-diff-hint">Diff</span>';

				item.addEventListener('click', () => {
					hideAllMenus();
					vscode.postMessage({
						type: 'openCommitFileDiff',
						hash,
						relativePath: f.relativePath
					});
				});

				item.addEventListener('contextmenu', e => {
					e.preventDefault();
					e.stopPropagation();
					ctxMenu.style.display = 'none';
					contextFile = { hash, relativePath: f.relativePath };
					fileCtxHeader.textContent = fileName + ' (' + hash.slice(0, 7) + ')';
					positionPopup(fileCtxMenu, e.clientX, e.clientY);
				});

				filesBox.appendChild(item);
			});
		}

		window.addEventListener('message', event => {
			const msg = event.data;
			if (msg.type === 'logData') {
				const syncBadge = (msg.ahead ? ' ↑' + msg.ahead : '') + (msg.behind ? ' ↓' + msg.behind : '');
				document.getElementById('repoInfo').textContent = msg.repoName + ' • ' + msg.currentBranch + syncBadge;
				uncommittedCount = msg.uncommittedCount || 0;
				hasMoreCommits = Boolean(msg.hasMore);
				renderOperationBanner(msg.operationState);
				populateBranchSelect(
					msg.localBranches || [],
					msg.remoteBranches || [],
					msg.currentBranch,
					msg.filter ? msg.filter.branch : 'ALL'
				);
				if (msg.filter && !filtersInitialized) {
					filtersInitialized = true;
					document.getElementById('fSearch').value = msg.filter.searchPattern || '';
					document.getElementById('fUser').value = msg.filter.user || '';
					document.getElementById('fDate').value = msg.filter.dateRange || 'all';
					isRegexActive = !!msg.filter.isRegex;
					searchMode = msg.filter.searchMode || 'message';
					firstParentActive = !!msg.filter.firstParent;
					fRegexBtn.classList.toggle('active', isRegexActive);
					fSearchModeBtn.textContent = SEARCH_MODE_LABELS[searchMode] || 'Msg';
					fSearchModeBtn.classList.toggle('active', searchMode !== 'message');
					fFirstParentBtn.classList.toggle('btn-primary', firstParentActive);
				}
				if (msg.filter && document.activeElement.id !== 'fPath') {
					document.getElementById('fPath').value = msg.filter.pathFilter || '';
				}
				renderLog(msg.commits || []);
			} else if (msg.type === 'logDataAppend') {
				hasMoreCommits = Boolean(msg.hasMore);
				const seen = new Set(currentCommits.map(c => c.hash));
				const appended = (msg.commits || []).filter(c => !seen.has(c.hash));
				renderLog(currentCommits.concat(appended));
			} else if (msg.type === 'reflogData') {
				renderReflog(msg.entries || []);
			} else if (msg.type === 'commitDetails' && msg.hash === selectedCommit) {
				renderDetails(msg);
			} else if (msg.type === 'consoleData') {
				consoleView.innerHTML = (msg.commands || []).map(cmd =>
					'<div class="cmd-entry">' +
						'<span style="opacity:0.55;">' + escapeHtml(cmd.timestampIso.slice(11, 19)) + '</span>' +
						'<code style="color:var(--vscode-textLink-foreground);font-weight:600;">' + escapeHtml(cmd.command) + '</code>' +
						'<span style="margin-left:auto;opacity:0.65;">' + cmd.durationMs + 'ms • exit ' + cmd.exitCode + '</span>' +
					'</div>'
				).join('');
			} else if (msg.type === 'toast') {
				showToast(msg.message);
			}
		});

		vscode.postMessage({ type: 'ready' });
	</script>
</body>
</html>`;
	}

	public dispose(): void {
		this.view?.dispose();
	}
}
