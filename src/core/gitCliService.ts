import * as vscode from 'vscode';
import { execFile } from 'child_process';
import * as path from 'path';
import * as fs from 'fs/promises';
import {
	BlameLineInfo,
	CommitFileDelta,
	CommitOptions,
	ConflictStages,
	FileStatusCode,
	GitBranchInfo,
	GitCommandLogEntry,
	GitCommitLogEntry,
	GitFileChange,
	GitLogFilter,
	GitOperationKind,
	GitOperationState,
	GitReflogEntry,
	GitRemoteInfo,
	GitTagInfo,
	StashEntry,
	SubmoduleInfo,
	WorktreeInfo
} from './types';

export interface GitExecResult {
	readonly stdout: string;
	readonly stderr: string;
	readonly exitCode: number;
}

/**
 * Low-level Git CLI Execution Engine.
 * Encapsulates all Git subprocess invocations with structured parsing,
 * console logging, and error safety.
 */
export class GitCliService implements vscode.Disposable {
	private readonly outputChannel: vscode.OutputChannel;
	private readonly commandHistory: GitCommandLogEntry[] = [];
	private readonly _onDidRunGitCommand = new vscode.EventEmitter<GitCommandLogEntry>();
	public readonly onDidRunGitCommand = this._onDidRunGitCommand.event;

	constructor() {
		this.outputChannel = vscode.window.createOutputChannel('CommitLoom Console');
	}

	public getCommandHistory(): readonly GitCommandLogEntry[] {
		return this.commandHistory;
	}

	public showConsole(): void {
		this.outputChannel.show(true);
	}

	public async execGit(
		repoRoot: string,
		args: string[],
		options?: { stdin?: string; env?: NodeJS.ProcessEnv; allowNonZeroExit?: boolean; omitOutput?: boolean }
	): Promise<GitExecResult> {
		const startTime = Date.now();
		const commandDisplay = `git ${args.map(a => (a.includes(' ') ? `"${a}"` : a)).join(' ')}`;

		return new Promise<GitExecResult>((resolve, reject) => {
			const child = execFile(
				'git',
				args,
				{
					cwd: repoRoot,
					maxBuffer: 25 * 1024 * 1024,
					env: {
						...process.env,
						GIT_TERMINAL_PROMPT: '0',
						GIT_OPTIONAL_LOCKS: '0',
						LC_ALL: 'C.UTF-8',
						...(options?.env ?? {})
					}
				},
				(error, stdout, stderr) => {
					const durationMs = Date.now() - startTime;
					const exitCode = error && typeof (error as { code?: number }).code === 'number'
						? (error as { code: number }).code
						: error ? 1 : 0;

					const entry: GitCommandLogEntry = {
						timestampIso: new Date().toISOString(),
						repoRoot,
						command: commandDisplay,
						durationMs,
						exitCode,
						stdoutPreview: options?.omitOutput ? '' : stdout.slice(0, 800),
						stderrPreview: options?.omitOutput ? '' : stderr.slice(0, 800)
					};

					this.recordCommandLog(entry);

					if (exitCode !== 0 && !options?.allowNonZeroExit) {
						reject(new Error(`Git command failed (${commandDisplay}): ${stderr.trim() || error?.message || 'Unknown error'}`));
						return;
					}

					resolve({ stdout, stderr, exitCode });
				}
			);

			if (options?.stdin !== undefined && child.stdin) {
				child.stdin.write(options.stdin);
				child.stdin.end();
			}
		});
	}

	private recordCommandLog(entry: GitCommandLogEntry): void {
		this.commandHistory.unshift(entry);
		if (this.commandHistory.length > 200) {
			this.commandHistory.pop();
		}
		this.outputChannel.appendLine(
			`[${entry.timestampIso}] (${path.basename(entry.repoRoot)}) ${entry.command} [${entry.durationMs}ms, exit=${entry.exitCode}]`
		);
		if (entry.stderrPreview.trim()) {
			this.outputChannel.appendLine(`  stderr: ${entry.stderrPreview.trim()}`);
		}
		this._onDidRunGitCommand.fire(entry);
	}

	// =========================================================================
	// Repository Setup & Status (Porcelain v2)
	// =========================================================================

	public async initRepository(targetDir: string): Promise<void> {
		await this.execGit(targetDir, ['init']);
	}

	public async getRepositoryStatus(repoRoot: string): Promise<{
		branch: string;
		upstream?: string;
		ahead: number;
		behind: number;
		isDetached: boolean;
		changes: GitFileChange[];
	}> {
		const { stdout } = await this.execGit(repoRoot, [
			'status',
			'--porcelain=v2', '-z',
			'--branch',
			'--untracked-files=all'
		]);

		let branch = 'HEAD';
		let upstream: string | undefined;
		let ahead = 0;
		let behind = 0;
		let isDetached = false;
		const changes: GitFileChange[] = [];

		const lines = stdout.split('\0').values();
		for (const line of lines) {
			if (!line) {
				continue;
			}
			if (line.startsWith('# branch.head ')) {
				const headVal = line.slice('# branch.head '.length).trim();
				if (headVal === '(detached)') {
					isDetached = true;
					branch = 'HEAD (detached)';
				} else {
					branch = headVal;
				}
			} else if (line.startsWith('# branch.upstream ')) {
				upstream = line.slice('# branch.upstream '.length).trim();
			} else if (line.startsWith('# branch.ab ')) {
				const parts = line.slice('# branch.ab '.length).trim().split(' ');
				for (const part of parts) {
					if (part.startsWith('+')) {
						ahead = parseInt(part.slice(1), 10) || 0;
					} else if (part.startsWith('-')) {
						behind = parseInt(part.slice(1), 10) || 0;
					}
				}
			} else if (line.startsWith('1 ') || line.startsWith('2 ')) {
				const isRename = line.startsWith('2 ');
				const fields = line.split(' ');
				const xy = fields[1];
				const indexStatus = (xy[0] || '.') as FileStatusCode | '.';
				const workTreeStatus = (xy[1] || '.') as FileStatusCode | '.';

				const normalizedRelPath = fields.slice(isRename ? 9 : 8).join(' ');
				const originalRelativePath = isRename ? lines.next().value : undefined;
				const uri = vscode.Uri.file(path.join(repoRoot, normalizedRelPath));
				changes.push({
					repoRoot,
					relativePath: normalizedRelPath,
					originalRelativePath,
					uri,
					indexStatus,
					workTreeStatus,
					isConflicted: false,
					isUntracked: false,
					isStaged: indexStatus !== '.',
					isModifiedInWorkTree: workTreeStatus !== '.'
				});
			} else if (line.startsWith('u ')) {
				const fields = line.split(' ');
				const relativePath = fields.slice(10).join(' ');
				const uri = vscode.Uri.file(path.join(repoRoot, relativePath));
				changes.push({
					repoRoot,
					relativePath,
					uri,
					indexStatus: 'U',
					workTreeStatus: 'U',
					isConflicted: true,
					isUntracked: false,
					isStaged: false,
					isModifiedInWorkTree: true
				});
			} else if (line.startsWith('? ')) {
				const relativePath = line.slice(2);
				const uri = vscode.Uri.file(path.join(repoRoot, relativePath));
				changes.push({
					repoRoot,
					relativePath,
					uri,
					indexStatus: '?',
					workTreeStatus: '?',
					isConflicted: false,
					isUntracked: true,
					isStaged: false,
					isModifiedInWorkTree: true
				});
			}
		}

		return { branch, upstream, ahead, behind, isDetached, changes };
	}

	// =========================================================================
	// Staging, Partial Patching, Rollback & Commit
	// =========================================================================

	public async stageFiles(repoRoot: string, relativePaths: string[]): Promise<void> {
		if (relativePaths.length === 0) {
			return;
		}
		await this.execGit(repoRoot, ['add', '--', ...relativePaths], { env: { GIT_LITERAL_PATHSPECS: '1' } });
	}

	public async unstageFiles(repoRoot: string, relativePaths: string[]): Promise<void> {
		if (relativePaths.length === 0) {
			return;
		}
		// Path-limited reset also works before the first commit.
		await this.execGit(repoRoot, ['reset', '--', ...relativePaths], { env: { GIT_LITERAL_PATHSPECS: '1' } });
	}

	public async discardFileChanges(repoRoot: string, relativePaths: string[], untrackedPaths: string[]): Promise<void> {
		if (relativePaths.length > 0) {
			await this.execGit(repoRoot, ['checkout', 'HEAD', '--', ...relativePaths]);
		}
		for (const untracked of untrackedPaths) {
			const fullPath = path.join(repoRoot, untracked);
			await fs.rm(fullPath, { force: true, recursive: true });
		}
	}

	public async applyPatchToIndex(repoRoot: string, patchContent: string): Promise<void> {
		await this.execGit(repoRoot, ['apply', '--cached', '--unidiff-zero', '-'], { stdin: patchContent });
	}

	public async commit(repoRoot: string, options: CommitOptions, specificFiles?: string[]): Promise<string> {
		const literal = { env: { GIT_LITERAL_PATHSPECS: '1' } };
		if (specificFiles?.length === 0 && !options.amend) {
			throw new Error('Select files to commit.');
		}
		if (specificFiles?.length) {
			// Tracked paths (including staged deletions) are handled by commit --only.
			const { stdout } = await this.execGit(repoRoot,
				['ls-files', '--others', '--exclude-standard', '-z', '--', ...specificFiles], literal);
			const newPaths = stdout.split('\0').filter(Boolean);
			if (newPaths.length) {
				await this.execGit(repoRoot, ['add', '--intent-to-add', '--', ...newPaths], literal);
			}
		}

		const args: string[] = ['commit', '-m', options.message];
		if (options.amend) {
			args.push('--amend');
		}
		if (options.signOff) {
			args.push('--signoff');
		}
		if (options.gpgSign) {
			args.push('-S');
		}
		if (options.author && options.author.trim().length > 0) {
			args.push(`--author=${options.author.trim()}`);
		}
		if (!options.runGitHooks) {
			args.push('--no-verify');
		}
		if (specificFiles && specificFiles.length > 0) {
			args.push('--only', '--', ...specificFiles);
		} else if (specificFiles && options.amend) {
			args.push('--only');
		}

		const { stdout } = await this.execGit(repoRoot, args, literal);
		return stdout;
	}

	public async undoLastCommit(repoRoot: string): Promise<void> {
		await this.execGit(repoRoot, ['reset', '--soft', 'HEAD~1']);
	}

	public async getLastCommitMessage(repoRoot: string): Promise<string> {
		const { stdout, exitCode } = await this.execGit(repoRoot, ['log', '-1', '--pretty=%B'], { allowNonZeroExit: true });
		return exitCode === 0 ? stdout.trim() : '';
	}

	public async getCommitMessage(repoRoot: string, commitHash: string): Promise<string> {
		const { stdout, exitCode } = await this.execGit(repoRoot, ['log', '-1', '--pretty=%B', commitHash], { allowNonZeroExit: true });
		return exitCode === 0 ? stdout.trim() : '';
	}

	public async getHeadCommitHash(repoRoot: string): Promise<string> {
		const { stdout, exitCode } = await this.execGit(repoRoot, ['rev-parse', 'HEAD'], { allowNonZeroExit: true });
		return exitCode === 0 ? stdout.trim() : '';
	}

	public async rewordHeadCommit(repoRoot: string, newMessage: string): Promise<void> {
		await this.execGit(repoRoot, ['commit', '--amend', '--only', '-m', newMessage]);
	}

	public async formatCommitPatch(repoRoot: string, commitHash: string): Promise<string> {
		const { stdout } = await this.execGit(repoRoot, ['format-patch', '-1', commitHash, '--stdout']);
		return stdout;
	}

	public async showFullCommit(repoRoot: string, commitHash: string): Promise<string> {
		const { stdout } = await this.execGit(repoRoot, ['show', '--stat', '--patch', commitHash], { allowNonZeroExit: true });
		return stdout;
	}

	public async dropSingleCommit(repoRoot: string, commitHash: string): Promise<GitExecResult> {
		return this.execGit(repoRoot, ['rebase', '--onto', `${commitHash}~1`, commitHash], { allowNonZeroExit: true });
	}

	public async restoreFileAtRevision(repoRoot: string, commitHash: string, relativePath: string): Promise<void> {
		await this.execGit(repoRoot, ['checkout', commitHash, '--', relativePath]);
	}

	// =========================================================================
	// .gitignore & Safe Untrack (git rm --cached)
	// =========================================================================

	public async untrackFileKeepingWorkingCopy(repoRoot: string, relativePath: string): Promise<void> {
		await this.execGit(repoRoot, ['rm', '--cached', '-r', '--', relativePath], { allowNonZeroExit: true });
	}

	// =========================================================================
	// Branches, Tags, Merge, Rebase, Cherry-Pick & Reset
	// =========================================================================

	public async getBranches(repoRoot: string, protectedPatterns: string[]): Promise<GitBranchInfo[]> {
		const format = '%(HEAD)|%(refname:short)|%(refname)|%(upstream:short)|%(upstream:track)|%(objectname:short)|%(contents:subject)';
		const { stdout } = await this.execGit(repoRoot, ['for-each-ref', `--format=${format}`, 'refs/heads', 'refs/remotes']);

		const branches: GitBranchInfo[] = [];
		for (const line of stdout.split(/\r?\n/)) {
			if (!line.trim() || line.includes('/HEAD|')) {
				continue;
			}
			const [headMark, shortName, fullRef, upstream, trackInfo, hash, subject] = line.split('|');
			const isRemote = fullRef.startsWith('refs/remotes/');
			let ahead = 0;
			let behind = 0;
			if (trackInfo) {
				const aheadMatch = /ahead (\d+)/.exec(trackInfo);
				const behindMatch = /behind (\d+)/.exec(trackInfo);
				if (aheadMatch) {
					ahead = parseInt(aheadMatch[1], 10);
				}
				if (behindMatch) {
					behind = parseInt(behindMatch[1], 10);
				}
			}

			const isProtected = this.matchesProtectedPattern(shortName, protectedPatterns);
			branches.push({
				name: shortName,
				isCurrent: headMark === '*',
				isRemote,
				remoteName: isRemote ? shortName.split('/')[0] : undefined,
				upstream: upstream || undefined,
				ahead,
				behind,
				lastCommitHash: hash || '',
				lastCommitSubject: subject || '',
				isProtected
			});
		}

		return branches;
	}

	public matchesProtectedPattern(branchName: string, patterns: string[]): boolean {
		const cleanName = branchName.replace(/^origin\//, '');
		for (const pattern of patterns) {
			const regexSource = '^' + pattern.replace(/\*/g, '.*') + '$';
			if (new RegExp(regexSource).test(cleanName) || new RegExp(regexSource).test(branchName)) {
				return true;
			}
		}
		return false;
	}

	public async checkoutBranch(repoRoot: string, branchName: string, createNew = false, startPoint?: string): Promise<void> {
		const args = ['checkout'];
		if (createNew) {
			args.push('-b', branchName);
			if (startPoint) {
				args.push(startPoint);
			}
		} else {
			args.push(branchName);
		}
		await this.execGit(repoRoot, args);
	}

	public async deleteBranch(repoRoot: string, branchName: string, force = false): Promise<void> {
		await this.execGit(repoRoot, ['branch', force ? '-D' : '-d', branchName]);
	}

	public async renameBranch(repoRoot: string, oldName: string, newName: string): Promise<void> {
		await this.execGit(repoRoot, ['branch', '-m', oldName, newName]);
	}

	public async mergeBranch(repoRoot: string, targetBranch: string): Promise<GitExecResult> {
		return this.execGit(repoRoot, ['merge', '--no-stat', '-v', targetBranch], { allowNonZeroExit: true });
	}

	public async rebaseBranch(repoRoot: string, upstreamBranch: string): Promise<GitExecResult> {
		return this.execGit(repoRoot, ['rebase', upstreamBranch], { allowNonZeroExit: true });
	}

	public async cherryPick(repoRoot: string, commitHash: string): Promise<GitExecResult> {
		return this.execGit(repoRoot, ['cherry-pick', commitHash], { allowNonZeroExit: true });
	}

	public async revertCommit(repoRoot: string, commitHash: string): Promise<GitExecResult> {
		return this.execGit(repoRoot, ['revert', '--no-edit', commitHash], { allowNonZeroExit: true });
	}

	public async resetBranch(repoRoot: string, targetCommit: string, mode: 'soft' | 'mixed' | 'hard' | 'keep'): Promise<void> {
		await this.execGit(repoRoot, ['reset', `--${mode}`, targetCommit]);
	}

	public async createTag(repoRoot: string, tagName: string, commitHash: string, message?: string): Promise<void> {
		if (message && message.trim().length > 0) {
			await this.execGit(repoRoot, ['tag', '-a', tagName, commitHash, '-m', message.trim()]);
		} else {
			await this.execGit(repoRoot, ['tag', tagName, commitHash]);
		}
	}

	// =========================================================================
	// Remotes, Fetch, Pull / Update Project & Push
	// =========================================================================

	public async getRemotes(repoRoot: string): Promise<GitRemoteInfo[]> {
		const { stdout } = await this.execGit(repoRoot, ['remote', '-v']);
		const map = new Map<string, { fetchUrl: string; pushUrl: string }>();

		for (const line of stdout.split(/\r?\n/)) {
			if (!line.trim()) {
				continue;
			}
			const parts = line.trim().split(/\s+/);
			const name = parts[0];
			const url = parts[1] ?? '';
			const kind = parts[2] ?? '';
			const existing = map.get(name) ?? { fetchUrl: url, pushUrl: url };
			if (kind.includes('fetch')) {
				existing.fetchUrl = url;
			} else if (kind.includes('push')) {
				existing.pushUrl = url;
			}
			map.set(name, existing);
		}

		return Array.from(map.entries()).map(([name, urls]) => ({
			name,
			fetchUrl: urls.fetchUrl,
			pushUrl: urls.pushUrl
		}));
	}

	public async addRemote(repoRoot: string, name: string, url: string): Promise<void> {
		await this.execGit(repoRoot, ['remote', 'add', name, url]);
	}

	public async removeRemote(repoRoot: string, name: string): Promise<void> {
		await this.execGit(repoRoot, ['remote', 'remove', name]);
	}

	public async fetchAll(repoRoot: string): Promise<void> {
		await this.execGit(repoRoot, ['fetch', '--all', '--prune']);
	}

	public async updateProject(repoRoot: string, strategy: 'merge' | 'rebase' | 'reset'): Promise<GitExecResult> {
		await this.fetchAll(repoRoot);
		if (strategy === 'merge') {
			return this.execGit(repoRoot, ['pull', '--no-rebase'], { allowNonZeroExit: true });
		}
		if (strategy === 'rebase') {
			return this.execGit(repoRoot, ['pull', '--rebase'], { allowNonZeroExit: true });
		}
		const status = await this.getRepositoryStatus(repoRoot);
		const targetUpstream = status.upstream || `origin/${status.branch}`;
		return this.execGit(repoRoot, ['reset', '--hard', targetUpstream], { allowNonZeroExit: true });
	}

	public async push(
		repoRoot: string,
		options?: {
			remote?: string;
			branch?: string;
			upToCommitSha?: string;
			forceWithLease?: boolean;
			pushTags?: 'none' | 'all' | 'follow';
			setUpstream?: boolean;
		}
	): Promise<void> {
		const args = ['push'];
		if (options?.forceWithLease) {
			args.push('--force-with-lease');
		}
		if (options?.setUpstream) {
			args.push('--set-upstream');
		}
		if (options?.pushTags === 'all') {
			args.push('--tags');
		} else if (options?.pushTags === 'follow') {
			args.push('--follow-tags');
		}

		const remote = options?.remote || 'origin';
		if (options?.upToCommitSha && options?.branch) {
			args.push(remote, `${options.upToCommitSha}:refs/heads/${options.branch}`);
		} else if (options?.branch) {
			args.push(remote, options.branch);
		}

		await this.execGit(repoRoot, args);
	}

	// =========================================================================
	// 3-Way Conflict Stages & File Revision Content
	// =========================================================================

	public async showFileAtRevision(repoRoot: string, revisionSpec: string): Promise<string> {
		const { stdout, exitCode } = await this.execGit(repoRoot, ['show', revisionSpec], { allowNonZeroExit: true });
		return exitCode === 0 ? stdout : '';
	}

	public async conflictIndex(repoRoot: string, relativePath: string): Promise<string> {
		const { stdout } = await this.execGit(repoRoot, ['--literal-pathspecs', 'ls-files', '-u', '-z', '--', relativePath]);
		return stdout.split('\0').filter(row => row.slice(row.indexOf('\t') + 1) === relativePath).join('\0');
	}

	public async getConflictStages(repoRoot: string, relativePath: string): Promise<ConflictStages> {
		const normalizedPath = relativePath.replace(/\\/g, '/');
		const [baseContent, yoursContent, theirsContent] = await Promise.all([
			this.showFileAtRevision(repoRoot, `:1:${normalizedPath}`),
			this.showFileAtRevision(repoRoot, `:2:${normalizedPath}`),
			this.showFileAtRevision(repoRoot, `:3:${normalizedPath}`)
		]);

		let workingCopyContent: string;
		try {
			workingCopyContent = await fs.readFile(path.join(repoRoot, normalizedPath), 'utf8');
		} catch {
			workingCopyContent = '';
		}

		return {
			repoRoot,
			relativePath: normalizedPath,
			baseContent,
			yoursContent,
			theirsContent,
			workingCopyContent
		};
	}

	// =========================================================================
	// Commit History, DAG Log, File History & Line Range History (-L)
	// =========================================================================

	public async getCommitLog(repoRoot: string, filter?: GitLogFilter): Promise<GitCommitLogEntry[]> {
		const maxCount = filter?.maxCount ?? 250;
		const sep = '\x1f';
		const format = `%H${sep}%h${sep}%P${sep}%an${sep}%ae${sep}%aI${sep}%cI${sep}%D${sep}%s`;
		const args: string[] = ['log', `--max-count=${maxCount}`, `--pretty=format:${format}`];

		if (filter?.skip && filter.skip > 0) {
			args.push(`--skip=${filter.skip}`);
		}

		if (filter?.branch && filter.branch.trim() && filter.branch !== 'ALL') {
			args.push(filter.branch.trim());
		} else {
			// Stash parents are implementation snapshots, not branch commits.
			args.push('--exclude=refs/stash', '--all');
		}

		if (filter?.firstParent) {
			args.push('--first-parent');
		}
		if (filter?.noMerges) {
			args.push('--no-merges');
		}

		if (filter?.user && filter.user.trim()) {
			args.push(`--author=${filter.user.trim()}`);
		}

		if (filter?.dateRange && filter.dateRange !== 'all') {
			if (filter.dateRange === 'today') {
				args.push('--since=midnight');
			} else if (filter.dateRange === '7days') {
				args.push('--since=7.days.ago');
			} else if (filter.dateRange === '30days') {
				args.push('--since=30.days.ago');
			} else {
				args.push(`--since=${filter.dateRange}`);
			}
		}

		const search = filter?.searchPattern?.trim() ?? '';
		const searchMode = filter?.searchMode ?? 'message';
		const hashPrefix = searchMode === 'message' && !filter?.isRegex && /^[0-9a-f]{7,40}$/i.test(search)
			? search.toLowerCase()
			: '';
		if (search && searchMode === 'diff-string') {
			args.push(`-S${search}`);
			if (filter?.isRegex) {
				args.push('--pickaxe-regex');
			}
		} else if (search && searchMode === 'diff-regex') {
			args.push(`-G${search}`);
		} else if (filter?.searchPattern && search && !hashPrefix) {
			args.push(`--grep=${filter.searchPattern.trim()}`);
			args.push('-i');
			if (filter.isRegex) {
				args.push('-E');
			} else {
				args.push('--fixed-strings');
			}
		}

		if (filter?.pathFilter && filter.pathFilter.trim()) {
			args.push('--follow', '--', filter.pathFilter.trim().replace(/\\/g, '/'));
		}

		const { stdout, exitCode } = await this.execGit(repoRoot, args, { allowNonZeroExit: true });
		if (exitCode !== 0 || !stdout.trim()) {
			return [];
		}

		const entries: GitCommitLogEntry[] = [];
		for (const line of stdout.split(/\r?\n/)) {
			if (!line.trim()) {
				continue;
			}
			const [hash, shortHash, parentsRaw, authorName, authorEmail, authorDateIso, committerDateIso, refsRaw, subject] = line.split(sep);
			if (!hash || (hashPrefix && !hash.startsWith(hashPrefix) && !subject?.toLowerCase().includes(hashPrefix))) {
				continue;
			}
			const parents = parentsRaw ? parentsRaw.trim().split(' ').filter(Boolean) : [];
			const refs = refsRaw
				? refsRaw.split(',').map(r => r.trim()).filter(Boolean)
				: [];

			entries.push({
				hash,
				shortHash,
				parents,
				authorName,
				authorEmail,
				authorDateIso,
				committerDateIso,
				subject: subject || '',
				refs
			});
		}

		return this.assignSwimlanes(entries);
	}

	private assignSwimlanes(entries: GitCommitLogEntry[]): GitCommitLogEntry[] {
		const activeLanes: (string | null)[] = [];

		for (const entry of entries) {
			let lane = activeLanes.indexOf(entry.hash);
			if (lane === -1) {
				lane = activeLanes.indexOf(null);
				if (lane === -1) {
					lane = activeLanes.length;
					activeLanes.push(entry.hash);
				} else {
					activeLanes[lane] = entry.hash;
				}
			}

			entry.lane = lane;
			entry.colorIndex = lane % 8;

			if (entry.parents.length === 0) {
				activeLanes[lane] = null;
			} else {
				activeLanes[lane] = entry.parents[0];
				for (let i = 1; i < entry.parents.length; i++) {
					const parentHash = entry.parents[i];
					if (!activeLanes.includes(parentHash)) {
						const emptySlot = activeLanes.indexOf(null);
						if (emptySlot !== -1) {
							activeLanes[emptySlot] = parentHash;
						} else {
							activeLanes.push(parentHash);
						}
					}
				}
			}
		}

		return entries;
	}

	private parseNameStatusZ(stdout: string): CommitFileDelta[] {
		const deltas: CommitFileDelta[] = [];
		const fields = stdout.split('\0').values();
		for (const status of fields) {
			const original = fields.next().value;
			const moved = /^[RC]/.test(status);
			const relativePath = moved ? fields.next().value : original;
			if (!relativePath) {
				continue;
			}
			deltas.push({ status, relativePath, oldRelativePath: moved ? original : undefined });
		}
		return deltas;
	}

	public async getCommitChangedFiles(repoRoot: string, commitHash: string): Promise<CommitFileDelta[]> {
		const { stdout } = await this.execGit(
			repoRoot,
			['diff-tree', '--no-commit-id', '--name-status', '-z', '-M', '-r', '--diff-merges=first-parent', '--root', commitHash, '--']
		);
		return this.parseNameStatusZ(stdout);
	}

	public async getCommitRangeChangedFiles(repoRoot: string, fromRef: string, toRef: string): Promise<CommitFileDelta[]> {
		const { stdout, exitCode } = await this.execGit(
			repoRoot,
			['diff', '--name-status', '-z', '-M', fromRef, toRef, '--'],
			{ allowNonZeroExit: true }
		);
		return exitCode === 0 ? this.parseNameStatusZ(stdout) : [];
	}

	public async getWorkingTreeDiffFiles(repoRoot: string, targetRef: string): Promise<CommitFileDelta[]> {
		const { stdout, exitCode } = await this.execGit(
			repoRoot,
			['diff', '--name-status', '-z', '-M', targetRef, '--'],
			{ allowNonZeroExit: true }
		);
		return exitCode === 0 ? this.parseNameStatusZ(stdout) : [];
	}

	public async getFileDiff(repoRoot: string, relativePath: string, cached = false, againstHead = false): Promise<string> {
		const normalized = relativePath.replace(/\\/g, '/');
		const args = ['diff', '--no-color', '--no-ext-diff', '-U0'];
		if (cached) {
			args.push('--cached');
		} else if (againstHead) {
			args.push('HEAD');
		}
		args.push('--', normalized);
		const { stdout, exitCode } = await this.execGit(repoRoot, args, {
			allowNonZeroExit: true,
			env: { GIT_LITERAL_PATHSPECS: '1' },
			omitOutput: true
		});
		return exitCode === 0 ? stdout : '';
	}

	public async getCommitTemplate(repoRoot: string): Promise<string> {
		const { stdout, exitCode } = await this.execGit(repoRoot, ['config', '--get', 'commit.template'], {
			allowNonZeroExit: true
		});
		if (exitCode !== 0 || !stdout.trim()) {
			return '';
		}
		const templatePath = stdout.trim();
		const resolved = path.isAbsolute(templatePath) ? templatePath : path.join(repoRoot, templatePath);
		try {
			return (await fs.readFile(resolved, 'utf8')).replace(/^\uFEFF/, '');
		} catch {
			return '';
		}
	}

	public async getSelectionHistory(repoRoot: string, relativePath: string, startLine: number, endLine: number): Promise<string> {
		const normalized = relativePath.replace(/\\/g, '/');
		const { stdout } = await this.execGit(
			repoRoot,
			['log', `-L${startLine},${endLine}:${normalized}`, '--max-count=25'],
			{ allowNonZeroExit: true }
		);
		return stdout;
	}

	// =========================================================================
	// Git Blame (--porcelain)
	// =========================================================================

	public async getFileBlame(repoRoot: string, relativePath: string): Promise<BlameLineInfo[]> {
		const normalized = relativePath.replace(/\\/g, '/');
		const { stdout, exitCode } = await this.execGit(
			repoRoot,
			['blame', '--porcelain', '--', normalized],
			{ allowNonZeroExit: true }
		);
		if (exitCode !== 0 || !stdout) {
			return [];
		}

		const result: BlameLineInfo[] = [];
		const commitMeta = new Map<string, { author: string; authorEmail: string; authorTime: number; summary: string }>();

		const lines = stdout.split(/\r?\n/);
		let currentHash = '';
		let currentFinalLine = 0;

		for (const line of lines) {
			const headerMatch = /^([0-9a-f]{40})\s+(\d+)\s+(\d+)/.exec(line);
			if (headerMatch) {
				currentHash = headerMatch[1];
				currentFinalLine = parseInt(headerMatch[3], 10);
				if (!commitMeta.has(currentHash)) {
					commitMeta.set(currentHash, {
						author: 'Unknown',
						authorEmail: '',
						authorTime: 0,
						summary: ''
					});
				}
				continue;
			}

			const meta = commitMeta.get(currentHash);
			if (meta) {
				if (line.startsWith('author ')) {
					meta.author = line.slice('author '.length).trim();
				} else if (line.startsWith('author-mail ')) {
					meta.authorEmail = line.slice('author-mail '.length).trim();
				} else if (line.startsWith('author-time ')) {
					meta.authorTime = parseInt(line.slice('author-time '.length).trim(), 10) || 0;
				} else if (line.startsWith('summary ')) {
					meta.summary = line.slice('summary '.length).trim();
				} else if (line.startsWith('\t')) {
					result.push({
						lineNumber: currentFinalLine,
						hash: currentHash,
						shortHash: currentHash.slice(0, 7),
						author: meta.author,
						authorEmail: meta.authorEmail,
						authorTimestampSec: meta.authorTime,
						summary: meta.summary
					});
				}
			}
		}

		return result;
	}

	// =========================================================================
	// Submodules, Worktrees, Stash & Diff Patches (Shelf)
	// =========================================================================

	public async getSubmodules(repoRoot: string): Promise<SubmoduleInfo[]> {
		const { stdout, exitCode } = await this.execGit(repoRoot, ['submodule', 'status'], { allowNonZeroExit: true });
		if (exitCode !== 0 || !stdout.trim()) {
			return [];
		}

		const submodules: SubmoduleInfo[] = [];
		for (const line of stdout.split(/\r?\n/)) {
			if (!line.trim()) {
				continue;
			}
			const prefix = line[0];
			const rest = line.slice(1).trim();
			const parts = rest.split(/\s+/);
			const sha = parts[0] || '';
			const relativePath = parts[1] || '';
			const describe = parts.slice(2).join(' ').replace(/^\(|\)$/g, '');
			submodules.push({
				name: path.basename(relativePath),
				relativePath,
				fullPath: path.join(repoRoot, relativePath),
				sha: sha.slice(0, 8),
				branchOrTag: describe || 'detached',
				isDetached: prefix === '+' || !describe,
				isUninitialized: prefix === '-'
			});
		}
		return submodules;
	}

	public async listWorktrees(repoRoot: string): Promise<WorktreeInfo[]> {
		const { stdout, exitCode } = await this.execGit(repoRoot, ['worktree', 'list', '--porcelain'], { allowNonZeroExit: true });
		if (exitCode !== 0 || !stdout.trim()) {
			return [];
		}

		const worktrees: WorktreeInfo[] = [];
		const blocks = stdout.trim().split(/\r?\n\r?\n/);
		blocks.forEach((block, index) => {
			let worktreePath = '';
			let headSha = '';
			let branch = 'HEAD (detached)';
			let isBare = false;
			let isDetached = false;

			for (const line of block.split(/\r?\n/)) {
				if (line.startsWith('worktree ')) {
					worktreePath = line.slice('worktree '.length).trim();
				} else if (line.startsWith('HEAD ')) {
					headSha = line.slice('HEAD '.length).trim().slice(0, 8);
				} else if (line.startsWith('branch ')) {
					branch = line.slice('branch '.length).trim().replace(/^refs\/heads\//, '');
				} else if (line === 'bare') {
					isBare = true;
				} else if (line === 'detached') {
					isDetached = true;
				}
			}

			if (worktreePath) {
				worktrees.push({
					repoRoot,
					worktreePath,
					headSha,
					branch,
					isBare,
					isMain: index === 0,
					isDetached
				});
			}
		});

		return worktrees;
	}

	public async addWorktree(repoRoot: string, targetPath: string, branchName: string, startPoint?: string): Promise<void> {
		const args = ['worktree', 'add', '-b', branchName, targetPath];
		if (startPoint) {
			args.push(startPoint);
		}
		await this.execGit(repoRoot, args);
	}

	public async removeWorktree(repoRoot: string, targetPath: string, force = false): Promise<void> {
		const args = ['worktree', 'remove'];
		if (force) {
			args.push('--force');
		}
		args.push(targetPath);
		await this.execGit(repoRoot, args);
	}

	public async listStashes(repoRoot: string): Promise<StashEntry[]> {
		const { stdout } = await this.execGit(repoRoot, ['stash', 'list', '--format=%gd|%gs'], { allowNonZeroExit: true });
		const stashes: StashEntry[] = [];
		for (const line of stdout.split(/\r?\n/)) {
			if (!line.trim()) {
				continue;
			}
			const separator = line.indexOf('|');
			const ref = separator < 0 ? line : line.slice(0, separator);
			const subject = separator < 0 ? '' : line.slice(separator + 1);
			const indexMatch = /stash@\{(\d+)\}/.exec(ref || '');
			const index = indexMatch ? parseInt(indexMatch[1], 10) : stashes.length;
			stashes.push({
				index,
				ref: ref || `stash@{${index}}`,
				branch: '',
				message: subject || '',
				repoRoot
			});
		}
		return stashes;
	}

	public async createStash(repoRoot: string, message: string, keepIndex = false, includeUntracked = true): Promise<void> {
		const args = ['stash', 'push', '-m', message];
		if (keepIndex) {
			args.push('--keep-index');
		}
		if (includeUntracked) {
			args.push('--include-untracked');
		}
		await this.execGit(repoRoot, args);
	}

	public async popStash(repoRoot: string, stashRef: string): Promise<void> {
		await this.execGit(repoRoot, ['stash', 'pop', '--index', stashRef]);
	}

	public async applyStash(repoRoot: string, stashRef: string): Promise<GitExecResult> {
		return this.execGit(repoRoot, ['stash', 'apply', stashRef], { allowNonZeroExit: true });
	}

	public async dropStash(repoRoot: string, stashRef: string): Promise<void> {
		await this.execGit(repoRoot, ['stash', 'drop', stashRef]);
	}

	public async branchFromStash(repoRoot: string, branchName: string, stashRef: string): Promise<void> {
		await this.execGit(repoRoot, ['stash', 'branch', branchName, stashRef]);
	}

	public async getStashChangedFiles(repoRoot: string, stashRef: string): Promise<(CommitFileDelta & { untracked?: boolean })[]> {
		const { stdout } = await this.execGit(
			repoRoot,
			['stash', 'show', '--name-status', '-z', '--include-untracked', stashRef]
		);
		const files = this.parseNameStatusZ(stdout);
		if (!files.some(file => file.status === 'A')) { return files; }
		// Git stores untracked files in a separate third parent of the stash.
		const extra = await this.execGit(repoRoot, ['ls-tree', '-r', '-z', '--name-only', stashRef + '^3'],
			{ allowNonZeroExit: true });
		const untracked = new Set(extra.stdout.split('\0'));
		return files.map(file => file.status === 'A' && untracked.has(file.relativePath)
			? { ...file, untracked: true } : file);
	}

	public async createDiffPatch(repoRoot: string, relativePaths?: string[]): Promise<string> {
		const args = ['diff', 'HEAD', '--binary'];
		if (relativePaths && relativePaths.length > 0) {
			args.push('--', ...relativePaths);
		}
		const { stdout } = await this.execGit(repoRoot, args);
		return stdout;
	}

	public async applyPatchFile(repoRoot: string, patchFilePath: string, threeWay = true): Promise<GitExecResult> {
		const args = ['apply'];
		if (threeWay) {
			args.push('--3way');
		}
		args.push(patchFilePath);
		const result = await this.execGit(repoRoot, args, { allowNonZeroExit: true });
		if (result.exitCode && /index\.lock.*(?:file exists|already exists)/i.test(result.stderr)) {
			await new Promise(resolve => setTimeout(resolve, 300));
			return this.execGit(repoRoot, args, { allowNonZeroExit: true });
		}
		return result;
	}

	// =========================================================================
	// In-Progress Operations (Merge / Rebase / Cherry-Pick / Revert / Bisect)
	// =========================================================================

	public async getOperationState(repoRoot: string, conflictCount = 0): Promise<GitOperationState> {
		const { stdout, exitCode } = await this.execGit(repoRoot, ['rev-parse', '--git-dir'], {
			allowNonZeroExit: true,
			omitOutput: true
		});
		if (exitCode !== 0 || !stdout.trim()) {
			return { kind: 'none', conflictCount, label: '' };
		}
		const rawDir = stdout.trim();
		const gitDir = path.isAbsolute(rawDir) ? rawDir : path.join(repoRoot, rawDir);

		const readTrim = async (...segments: string[]): Promise<string> => {
			try {
				return (await fs.readFile(path.join(gitDir, ...segments), 'utf8')).trim();
			} catch {
				return '';
			}
		};

		const rebaseMsgnum = await readTrim('rebase-merge', 'msgnum');
		const rebaseEnd = await readTrim('rebase-merge', 'end');
		if (/^\d+$/.test(rebaseMsgnum)) {
			const currentStep = parseInt(rebaseMsgnum, 10);
			const totalSteps = /^\d+$/.test(rebaseEnd) ? parseInt(rebaseEnd, 10) : undefined;
			const stepSuffix = totalSteps ? ` (${currentStep}/${totalSteps})` : '';
			return { kind: 'rebase', conflictCount, label: `Rebase in progress${stepSuffix}`, currentStep, totalSteps };
		}

		const rebaseApplyNext = await readTrim('rebase-apply', 'next');
		const rebaseApplyLast = await readTrim('rebase-apply', 'last');
		if (/^\d+$/.test(rebaseApplyNext)) {
			const currentStep = parseInt(rebaseApplyNext, 10);
			const totalSteps = /^\d+$/.test(rebaseApplyLast) ? parseInt(rebaseApplyLast, 10) : undefined;
			const stepSuffix = totalSteps ? ` (${currentStep}/${totalSteps})` : '';
			return { kind: 'rebase', conflictCount, label: `Rebase in progress${stepSuffix}`, currentStep, totalSteps };
		}

		const mergeHead = await readTrim('MERGE_HEAD');
		if (/^[0-9a-f]{40}\b/i.test(mergeHead)) {
			return { kind: 'merge', conflictCount, label: 'Merge in progress' };
		}

		const cherryPickHead = await readTrim('CHERRY_PICK_HEAD');
		if (/^[0-9a-f]{40}\b/i.test(cherryPickHead)) {
			return { kind: 'cherry-pick', conflictCount, label: 'Cherry-pick in progress' };
		}

		const revertHead = await readTrim('REVERT_HEAD');
		if (/^[0-9a-f]{40}\b/i.test(revertHead)) {
			return { kind: 'revert', conflictCount, label: 'Revert in progress' };
		}

		const bisectLog = await readTrim('BISECT_LOG');
		if (bisectLog.includes('git bisect start')) {
			const bisectBad = (await readTrim('refs', 'bisect', 'bad')).slice(0, 7) || undefined;
			return { kind: 'bisect', conflictCount, label: 'Git Bisect active', bisectBad };
		}

		return { kind: 'none', conflictCount, label: '' };
	}

	public async continueOperation(repoRoot: string, kind: GitOperationKind): Promise<GitExecResult> {
		if (kind === 'none' || kind === 'bisect') {
			return { stdout: '', stderr: '', exitCode: 0 };
		}
		return this.execGit(repoRoot, [kind, '--continue'], {
			allowNonZeroExit: true,
			env: { GIT_EDITOR: 'true' }
		});
	}

	public async skipOperation(repoRoot: string, kind: GitOperationKind): Promise<GitExecResult> {
		if (kind === 'rebase' || kind === 'cherry-pick' || kind === 'revert') {
			return this.execGit(repoRoot, [kind, '--skip'], {
				allowNonZeroExit: true,
				env: { GIT_EDITOR: 'true' }
			});
		}
		return { stdout: '', stderr: `Skip is not supported for ${kind}.`, exitCode: 1 };
	}

	public async abortOperation(repoRoot: string, kind: GitOperationKind): Promise<GitExecResult> {
		if (kind === 'bisect') {
			return this.bisectReset(repoRoot);
		}
		if (kind === 'none') {
			return { stdout: '', stderr: '', exitCode: 0 };
		}
		return this.execGit(repoRoot, [kind, '--abort'], { allowNonZeroExit: true });
	}

	// =========================================================================
	// Reflog, Bisect, Fixup/Autosquash, Tags & Remote Web Links
	// =========================================================================

	public async getReflog(repoRoot: string, maxCount = 100): Promise<GitReflogEntry[]> {
		const sep = '\x1f';
		const format = `%gd${sep}%H${sep}%h${sep}%gs${sep}%cI${sep}%an`;
		const { stdout, exitCode } = await this.execGit(
			repoRoot,
			['reflog', `--max-count=${maxCount}`, `--pretty=format:${format}`],
			{ allowNonZeroExit: true }
		);
		if (exitCode !== 0 || !stdout.trim()) {
			return [];
		}
		const entries: GitReflogEntry[] = [];
		for (const line of stdout.split(/\r?\n/)) {
			if (!line.trim()) {
				continue;
			}
			const [selector, hash, shortHash, rawSubject, dateIso, author] = line.split(sep);
			if (!hash) {
				continue;
			}
			const colonIdx = (rawSubject || '').indexOf(':');
			const action = colonIdx > 0 ? rawSubject.slice(0, colonIdx).trim() : 'reflog';
			const subject = colonIdx > 0 ? rawSubject.slice(colonIdx + 1).trim() : (rawSubject || '');
			entries.push({
				selector: selector || '',
				hash,
				shortHash: shortHash || hash.slice(0, 7),
				action,
				subject,
				dateIso: dateIso || '',
				author: author || ''
			});
		}
		return entries;
	}

	public async bisectStart(repoRoot: string, badRef: string, goodRef?: string): Promise<GitExecResult> {
		const args = ['bisect', 'start', badRef];
		if (goodRef) {
			args.push(goodRef);
		}
		return this.execGit(repoRoot, args, { allowNonZeroExit: true });
	}

	public async bisectMark(repoRoot: string, verdict: 'good' | 'bad' | 'skip'): Promise<GitExecResult> {
		return this.execGit(repoRoot, ['bisect', verdict], { allowNonZeroExit: true });
	}

	public async bisectReset(repoRoot: string): Promise<GitExecResult> {
		return this.execGit(repoRoot, ['bisect', 'reset'], { allowNonZeroExit: true });
	}

	public async createFixupCommit(repoRoot: string, targetHash: string, specificFiles?: string[]): Promise<GitExecResult> {
		const literal = { env: { GIT_LITERAL_PATHSPECS: '1' }, allowNonZeroExit: true };
		const args = ['commit', `--fixup=${targetHash}`];
		if (specificFiles && specificFiles.length > 0) {
			args.push('--only', '--', ...specificFiles);
		}
		return this.execGit(repoRoot, args, literal);
	}

	public async autosquashRebase(repoRoot: string, baseRef: string): Promise<GitExecResult> {
		return this.execGit(
			repoRoot,
			['rebase', '-i', '--autosquash', '--autostash', baseRef],
			{
				allowNonZeroExit: true,
				env: { GIT_SEQUENCE_EDITOR: 'true', GIT_EDITOR: 'true' }
			}
		);
	}

	public async listTags(repoRoot: string): Promise<GitTagInfo[]> {
		const sep = '\x1f';
		const format = `%(refname:short)${sep}%(objectname:short)${sep}%(objecttype)${sep}%(contents:subject)`;
		const { stdout, exitCode } = await this.execGit(
			repoRoot,
			['for-each-ref', '--sort=-creatordate', `--format=${format}`, 'refs/tags'],
			{ allowNonZeroExit: true }
		);
		if (exitCode !== 0 || !stdout.trim()) {
			return [];
		}
		const tags: GitTagInfo[] = [];
		for (const line of stdout.split(/\r?\n/)) {
			if (!line.trim()) {
				continue;
			}
			const [name, hash, objectType, subject] = line.split(sep);
			if (!name) {
				continue;
			}
			tags.push({
				name,
				hash: hash || '',
				subject: subject || '',
				isAnnotated: objectType === 'tag'
			});
		}
		return tags;
	}

	public async deleteTag(repoRoot: string, tagName: string, deleteRemote = false, remote = 'origin'): Promise<void> {
		await this.execGit(repoRoot, ['tag', '-d', tagName]);
		if (deleteRemote) {
			await this.execGit(repoRoot, ['push', remote, `:refs/tags/${tagName}`]);
		}
	}

	public async pushTag(repoRoot: string, tagName: string, remote = 'origin'): Promise<void> {
		await this.execGit(repoRoot, ['push', remote, `refs/tags/${tagName}`]);
	}

	public static parseRemoteWebUrl(remoteUrl: string): { baseUrl: string; provider: 'github' | 'gitlab' | 'bitbucket' | 'other' } | undefined {
		const trimmed = remoteUrl.trim();
		if (!trimmed) {
			return undefined;
		}
		const scpMatch = /^(?:[^@]+@)?([^:/]+):(.+?)(?:\.git)?$/i.exec(trimmed);
		const httpMatch = /^https?:\/\/(?:[^@]+@)?([^/]+)\/(.+?)(?:\.git)?\/?$/i.exec(trimmed);
		const sshMatch = /^ssh:\/\/(?:[^@]+@)?([^/:]+)(?::\d+)?\/(.+?)(?:\.git)?\/?$/i.exec(trimmed);
		let host: string;
		let repoPath: string;
		if (httpMatch) {
			host = httpMatch[1];
			repoPath = httpMatch[2];
		} else if (sshMatch) {
			host = sshMatch[1];
			repoPath = sshMatch[2];
		} else if (scpMatch) {
			host = scpMatch[1];
			repoPath = scpMatch[2];
		} else {
			return undefined;
		}
		const normalized = `https://${host}/${repoPath}`;
		const lowerHost = host.toLowerCase();
		const provider = lowerHost.includes('github')
			? 'github'
			: lowerHost.includes('gitlab')
				? 'gitlab'
				: lowerHost.includes('bitbucket')
					? 'bitbucket'
					: 'other';
		return { baseUrl: normalized, provider };
	}

	public async getRemoteWebUrl(repoRoot: string, remoteName = 'origin'): Promise<{ baseUrl: string; provider: 'github' | 'gitlab' | 'bitbucket' | 'other' } | undefined> {
		const remotes = await this.getRemotes(repoRoot);
		const target = remotes.find(r => r.name === remoteName) ?? remotes[0];
		if (!target) {
			return undefined;
		}
		return GitCliService.parseRemoteWebUrl(target.fetchUrl || target.pushUrl);
	}

	public dispose(): void {
		this._onDidRunGitCommand.dispose();
		this.outputChannel.dispose();
	}
}
