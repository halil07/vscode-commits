import * as vscode from 'vscode';
import { GitCliService } from '../../core/gitCliService';
import { CommitOptions } from '../../core/types';
import { ChangelistStore } from '../changelist/changelistStore';
import { CommitProScmProvider } from '../changelist/scmProvider';
import { RepositoryManager } from '../repository/repositoryManager';
import { ProtectedBranchGuard } from '../audit/protectedBranchGuard';
import { QualityGatesService } from './qualityGatesService';

export const emptyCommitPrefix = /^(feat|fix|refactor|docs|test|chore)(\([^()\r\n]*\))?!?:[ \t]*(?:\r?\n|$)/i;

/**
 * Commit & Commit-and-Push Pipeline Service.
 * Orchestrates Changelist-scoped commits, Pre-Commit Quality Gates, Amend, Sign-off,
 * GPG signing, Author override, and Undo Last Commit.
 */
export class CommitWorkflowService {
	private readonly recentCommitMessages: string[] = [];

	constructor(
		private readonly gitCli: GitCliService,
		private readonly repoManager: RepositoryManager,
		private readonly changelistStore: ChangelistStore,
		private readonly scmProvider: CommitProScmProvider,
		private readonly qualityGates: QualityGatesService,
		private readonly protectedBranchGuard: ProtectedBranchGuard
	) {}

	public getRecentCommitMessages(): readonly string[] {
		return this.recentCommitMessages;
	}

	public async executeCommit(
		repoRoot: string,
		options: CommitOptions,
		selectedFiles?: string[],
		stagedOnly = false
	): Promise<boolean> {
		if (!options.message.trim() || emptyCommitPrefix.test(options.message.trim())) {
			vscode.window.showWarningMessage('Please enter a commit message before committing.');
			return false;
		}

		if (options.amend) {
			const repo = this.repoManager.getRepositories().find(r => r.rootPath === repoRoot);
			if (repo && !this.protectedBranchGuard.canRewriteHistory(repo.currentBranch, 'Amend Commit')) {
				return false;
			}
		}

		const indexMode = stagedOnly || this.scmProvider.getStagingMode() === 'index';
		const changes = this.scmProvider.getLatestChanges(repoRoot);
		const staged = changes.filter(c => c.isStaged).map(c => c.relativePath);
		if (indexMode && selectedFiles && (selectedFiles.length !== staged.length ||
			staged.some(file => !selectedFiles.includes(file)))) {
			vscode.window.showWarningMessage('Staged files changed. Refresh and review the index before committing.');
			return false;
		}
		const filesToCommit = indexMode ? staged :
			selectedFiles ?? [...this.changelistStore.getActiveChangelist(repoRoot).files];

		if (filesToCommit.length === 0 && !options.amend) {
			vscode.window.showWarningMessage('Select changes or stage files before committing.');
			return false;
		}

		const gateCheck = await this.qualityGates.runPreCommitQualityGates(repoRoot, filesToCommit,
			indexMode ? { ...options, reformatCode: false, optimizeImports: false } : options, indexMode);
		if (!gateCheck.proceed) {
			return false;
		}

		try {
			if (indexMode) {
				const status = await this.gitCli.getRepositoryStatus(repoRoot);
				const current = new Set(status.changes.filter(c => c.isStaged).map(c => c.relativePath));
				if (current.size !== staged.length || staged.some(file => !current.has(file))) {
					await this.scmProvider.refreshRepository(repoRoot);
					vscode.window.showWarningMessage('Staged files changed. Review the index and try again.');
					return false;
				}
				// A pathspec would commit working tree contents, including unstaged hunks.
				await this.gitCli.commit(repoRoot, options);
			} else {
				const paths = new Set(filesToCommit);
				for (const change of changes) {
					if (change.indexStatus === 'R' && change.originalRelativePath && paths.has(change.relativePath)) {
						paths.add(change.originalRelativePath);
					}
				}
				await this.gitCli.commit(repoRoot, options, [...paths]);
			}
		} catch (err) {
			vscode.window.showErrorMessage(`Commit failed: ${err instanceof Error ? err.message : String(err)}`);
			return false;
		}

		try {
			this.recordCommitMessage(options.message.trim());
			this.scmProvider.setInputBoxValue(repoRoot, '');
			await this.scmProvider.refreshRepository(repoRoot);

			if (options.pushAfterCommit) {
				await this.protectedBranchGuard.pushInteractive(repoRoot);
			} else {
				vscode.window.setStatusBarMessage(
					'$(check) CommitLoom · ' + (options.amend ? 'Amended last commit' : 'Committed ' + filesToCommit.length + ' file(s)'), 4500
				);
			}
			return true;
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			vscode.window.showWarningMessage(`Commit created, but a follow-up step failed: ${msg}`);
			return true;
		}
	}

	public async commitInteractive(pushAfterCommit = false, explicitRepoRoot?: string, stagedOnly = false): Promise<void> {
		const repo = explicitRepoRoot
			? this.repoManager.getRepositories().find(r => r.rootPath === explicitRepoRoot)
			: this.repoManager.getActiveRepository();
		if (!repo) {
			return;
		}

		const source = stagedOnly ? this.scmProvider.getSourceControl(repo.rootPath) : undefined;
		if (stagedOnly && !source) { return; }
		let message = (source?.inputBox.value ?? this.scmProvider.getInputBoxValue(repo.rootPath)).trim();
		if (source && !message) {
			void vscode.window.showWarningMessage('Enter a commit message in Source Control.');
			return;
		}
		if (!message) {
			const lastMsg = await this.gitCli.getLastCommitMessage(repo.rootPath);
			const input = await vscode.window.showInputBox({
				prompt: `Commit message for ${repo.name} (${this.changelistStore.getActiveChangelist(repo.rootPath).name})`,
				placeHolder: 'feat(scope): summary (72 chars max recommended)',
				value: lastMsg ? '' : undefined
			});
			if (!input) {
				return;
			}
			message = input;
		}

		const config = vscode.workspace.getConfiguration('commitPro.qualityGates');
		const options: CommitOptions = {
			message,
			amend: false,
			signOff: false,
			gpgSign: false,
			runGitHooks: true,
			reformatCode: config.get<boolean>('reformatCode', false),
			optimizeImports: config.get<boolean>('optimizeImports', false),
			analyzeCode: config.get<boolean>('analyzeCode', true),
			checkTodo: config.get<boolean>('checkTodo', true),
			checkSecrets: config.get<boolean>('checkSecrets', true),
			pushAfterCommit
		};

		if (source) {
			const changes = this.scmProvider.getLatestChanges(repo.rootPath);
			if (changes.some(change => change.isConflicted) || !changes.some(change => change.isStaged)) {
				void vscode.window.showWarningMessage('Resolve conflicts and stage files with + before committing.');
				return;
			}
			if (!source.inputBox.enabled) { return; }
			source.inputBox.enabled = false;
			try {
				if (await this.executeCommit(repo.rootPath, options, undefined, true)) {
					source.inputBox.value = '';
				}
			} finally {
				source.inputBox.enabled = true;
			}
		} else {
			await this.executeCommit(repo.rootPath, options);
		}
	}

	public async undoLastCommitInteractive(): Promise<void> {
		const repo = this.repoManager.getActiveRepository();
		if (!repo) {
			return;
		}
		if (!this.protectedBranchGuard.canRewriteHistory(repo.currentBranch, 'Undo Last Commit')) {
			return;
		}

		const lastMessage = await this.gitCli.getLastCommitMessage(repo.rootPath);
		const confirm = await vscode.window.showWarningMessage(
			`Undo last commit ("${lastMessage.split('\n')[0]}") and keep changes in active Changelist?`,
			'Undo Commit',
			'Cancel'
		);
		if (confirm !== 'Undo Commit') {
			return;
		}

		await this.gitCli.undoLastCommit(repo.rootPath);
		if (lastMessage) {
			this.scmProvider.setInputBoxValue(repo.rootPath, lastMessage);
		}
		await this.scmProvider.refreshRepository(repo.rootPath);
		vscode.window.showInformationMessage('Undid last commit. Changes restored to active Changelist.');
	}

	private recordCommitMessage(message: string): void {
		if (!this.recentCommitMessages.includes(message)) {
			this.recentCommitMessages.unshift(message);
			if (this.recentCommitMessages.length > 25) {
				this.recentCommitMessages.pop();
			}
		}
	}
}
