import { JSDOM } from 'jsdom';
import { execFileSync } from 'node:child_process';
import * as fsSync from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as vscode from 'vscode';
import { GitCliService } from '../core/gitCliService';
import { RepositoryManager } from '../modules/repository/repositoryManager';
import { ChangelistStore } from '../modules/changelist/changelistStore';
import { CommitProScmProvider } from '../modules/changelist/scmProvider';
import { PartialChunkService, buildPartialStagePatch, computeDiffBlocks } from '../modules/changelist/partialChunkService';
import { ProtectedBranchGuard } from '../modules/audit/protectedBranchGuard';
import { ShelfManager, ShelfOrStashTreeItem } from '../modules/audit/shelfManager';
import { BlameAnnotationController } from '../modules/audit/blameAnnotationController';
import { GitLogViewProvider } from '../modules/audit/gitLogViewProvider';
import { QualityGatesService } from '../modules/commit/qualityGatesService';
import { CommitWorkflowService } from '../modules/commit/commitWorkflowService';
import { CommitToolViewProvider } from '../modules/commit/commitToolViewProvider';
import { explainConflictWithAi, generateDraft } from '../modules/commit/messageDraft';
import { extractAddedLinesFromDiff, scanContentForSecrets, scanLinesForTodos } from '../modules/commit/secretScanner';
import { BranchWidgetService } from '../modules/branches/branchWidgetService';
import { Diff3Engine } from '../modules/branches/diff3Engine';
import { ThreeWayMergePanel } from '../modules/branches/threeWayMergePanel';
import { InteractiveRebasePanel } from '../modules/branches/interactiveRebasePanel';
import {
	CommitProUriHandler,
	ConflictCodeLensProvider,
	GitTerminalLinkProvider,
	RebaseTodoCustomEditorProvider,
	SecretDiagnosticsController,
	parseRebaseTodoDocument,
	registerCommitProLmTools,
	registerOptionalShelfTimelineProvider,
	serializeRebaseTodoLines
} from '../modules/integrations/nativeIntegrations';
import { mockConfigStore } from './__mocks__/vscode';

function createTempRepo(): { dir: string; git: (...args: string[]) => string; cleanup: () => void } {
	const dir = fsSync.mkdtempSync(path.join(os.tmpdir(), 'commitpro-v2-'));
	const git = (...args: string[]) =>
		execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
	git('init', '-b', 'main');
	// GitCliService launches its own Git processes in this repository.
	git('config', 'user.name', 'Test Dev');
	git('config', 'user.email', 'dev@example.invalid');
	git('config', 'commit.gpgsign', 'false');
	fsSync.writeFileSync(path.join(dir, 'app.ts'), 'line1\nline2\nline3\nline4\nline5\n');
	git('add', 'app.ts');
	git('commit', '-m', 'feat: initial commit');
	return {
		dir,
		git,
		cleanup: () => fsSync.rmSync(dir, { recursive: true, force: true })
	};
}

it('strips a UTF-8 BOM from commit templates', async () => {
	const tmp = createTempRepo();
	const cli = new GitCliService();
	try {
		fsSync.writeFileSync(path.join(tmp.dir, 'template.txt'), '\uFEFFtest: template\n\nbody\n', 'utf8');
		tmp.git('config', 'commit.template', 'template.txt');
		expect(await cli.getCommitTemplate(tmp.dir)).toBe('test: template\n\nbody\n');
	} finally {
		cli.dispose();
		tmp.cleanup();
	}
});

describe('CommitLoom v2 Features & Native VS Code API Integrations', () => {
	let gitCli: GitCliService;
	let repoManager: RepositoryManager;
	let changelistStore: ChangelistStore;
	let scmProvider: CommitProScmProvider;
	let protectedGuard: ProtectedBranchGuard;
	let shelfManager: ShelfManager;
	let qualityGates: QualityGatesService;
	let commitWorkflow: CommitWorkflowService;
	let commitToolView: CommitToolViewProvider;
	let rebasePanel: InteractiveRebasePanel;
	let gitLogView: GitLogViewProvider;
	let branchWidget: BranchWidgetService;
	let mergePanel: ThreeWayMergePanel;
	let partialService: PartialChunkService;
	let blameController: BlameAnnotationController;

	beforeEach(() => {
		mockConfigStore.clear();
		vi.clearAllMocks();
		const mockMemento: vscode.Memento = {
			keys: () => [],
			get: <T>(_k: string, def?: T): T => def as T,
			update: vi.fn(async () => undefined)
		};

		gitCli = new GitCliService();
		repoManager = new RepositoryManager(gitCli);
		changelistStore = new ChangelistStore(mockMemento);
		scmProvider = new CommitProScmProvider(gitCli, repoManager, changelistStore);
		protectedGuard = new ProtectedBranchGuard(gitCli, repoManager, scmProvider);
		shelfManager = new ShelfManager(
			gitCli,
			repoManager,
			changelistStore,
			scmProvider,
			vscode.Uri.file('/ext-storage')
		);
		qualityGates = new QualityGatesService(gitCli);
		commitWorkflow = new CommitWorkflowService(
			gitCli,
			repoManager,
			changelistStore,
			scmProvider,
			qualityGates,
			protectedGuard
		);
		commitToolView = new CommitToolViewProvider(
			gitCli,
			repoManager,
			changelistStore,
			scmProvider,
			commitWorkflow
		);
		rebasePanel = new InteractiveRebasePanel(gitCli, repoManager, scmProvider, protectedGuard);
		gitLogView = new GitLogViewProvider(gitCli, repoManager, scmProvider, protectedGuard, rebasePanel);
		branchWidget = new BranchWidgetService(gitCli, repoManager, scmProvider, protectedGuard);
		mergePanel = new ThreeWayMergePanel(gitCli, repoManager, scmProvider);
		partialService = new PartialChunkService(gitCli, repoManager, changelistStore, scmProvider);
		blameController = new BlameAnnotationController(gitCli, repoManager);

		const repos = [
			{
				rootPath: '/repo',
				rootUri: vscode.Uri.file('/repo'),
				name: 'repo',
				isExplicitMapping: false,
				isSubmodule: false,
				currentBranch: 'feature/v2',
				ahead: 2,
				behind: 1,
				isDetachedHead: false
			},
			{
				rootPath: '/repo-b',
				rootUri: vscode.Uri.file('/repo-b'),
				name: 'repo-b',
				isExplicitMapping: false,
				isSubmodule: false,
				currentBranch: 'main',
				ahead: 0,
				behind: 0,
				isDetachedHead: false
			}
		];
		vi.spyOn(repoManager, 'getRepositories').mockReturnValue(repos);
		vi.spyOn(repoManager, 'getActiveRepository').mockReturnValue(repos[0]);
		vi.spyOn(repoManager, 'getRepositoryForUri').mockReturnValue(repos[0]);
		vi.spyOn(scmProvider, 'refreshRepository').mockResolvedValue(undefined);
	});

	afterEach(() => {
		protectedGuard.dispose();
		blameController.dispose();
		commitToolView.dispose();
		gitLogView.dispose();
		branchWidget.dispose();
		shelfManager.dispose();
		scmProvider.dispose();
	});

	it('scans offline secrets, masks previews, honors ignore comments, and parses diff-only lines/TODOs', () => {
		const fakeAws = 'AKIA' + 'IOSFODNN7EXAMPLE';
		const fakeGh = 'ghp_' + '1234567890abcdefghijklmnopqrstuvwxyz';
		const content = [
			`const aws = "${fakeAws}";`,
			`const ignored = "${fakeGh}"; // commitpro-ignore-secret`,
			'-----BEGIN RSA PRIVATE KEY-----',
			'const apiKey = "super_secret_token_value_12345";'
		].join('\n');

		const findings = scanContentForSecrets('src/config.ts', content);
		expect(findings.length).toBe(3);
		expect(findings.map(f => f.rule)).toContain('AWS Access Key');
		expect(findings.map(f => f.rule)).toContain('Private Key Block');
		expect(findings.map(f => f.rule)).toContain('Hardcoded Secret Assignment');
		expect(findings[0].preview).not.toContain(fakeAws);

		const diff = [
			'diff --git a/src/a.ts b/src/a.ts',
			'--- a/src/a.ts',
			'+++ b/src/a.ts',
			'@@ -10,2 +10,4 @@',
			' const keep = 1;',
			'-const oldLine = 2;',
			'+// TODO: handle timeout cleanly',
			'+const added = 3;'
		].join('\n');
		const added = extractAddedLinesFromDiff(diff);
		expect(added).toEqual([
			{ line: 11, text: '// TODO: handle timeout cleanly' },
			{ line: 12, text: 'const added = 3;' }
		]);
		const todos = scanLinesForTodos('src/a.ts', added);
		expect(todos).toHaveLength(1);
		expect(todos[0].line).toBe(11);
	});

	it('starts auto-fetch only after workspace trust is granted and stops it on disposal', async () => {
		vi.useFakeTimers();
		const trust = new vscode.EventEmitter<void>();
		const listener = vi.spyOn(vscode.workspace, 'onDidGrantWorkspaceTrust').mockImplementation(trust.event);
		const workspace = vscode.workspace as { isTrusted: boolean };
		workspace.isTrusted = false;
		mockConfigStore.set('commitPro.autoFetchIntervalMinutes', 1);
		const fetch = vi.spyOn(gitCli, 'fetchAll').mockResolvedValue(undefined);
		const guard = new ProtectedBranchGuard(gitCli, repoManager, scmProvider);
		try {
			await vi.advanceTimersByTimeAsync(60000);
			expect(fetch).not.toHaveBeenCalled();
			workspace.isTrusted = true;
			trust.fire();
			await vi.advanceTimersByTimeAsync(60000);
			expect(fetch).toHaveBeenCalledTimes(2);
			guard.dispose();
			await vi.advanceTimersByTimeAsync(60000);
			expect(fetch).toHaveBeenCalledTimes(2);
		} finally {
			workspace.isTrusted = true;
			mockConfigStore.delete('commitPro.autoFetchIntervalMinutes');
			guard.dispose();
			listener.mockRestore();
			trust.dispose();
			vi.useRealTimers();
		}
	});

	it('pushes to two selected local remotes without changing branch tracking', async () => {
		const tmp = createTempRepo();
		try {
			const targets = ['first', 'second'];
			for (const name of targets) {
				tmp.git('init', '--bare', name);
				tmp.git('remote', 'add', name, path.join(tmp.dir, name));
			}
			const repo = { ...repoManager.getRepositories()[0], rootPath: tmp.dir, currentBranch: 'main' };
			vi.mocked(repoManager.getActiveRepository).mockReturnValueOnce(repo);
			vi.mocked(vscode.window.showQuickPick)
				.mockResolvedValueOnce(targets.map(remoteName => ({ remoteName })) as unknown as vscode.QuickPickItem)
				.mockResolvedValueOnce({ label: 'Push', id: 'push' } as unknown as vscode.QuickPickItem);
			await protectedGuard.pushInteractive();
			for (const name of targets) {
				expect(tmp.git('-C', name, 'rev-parse', 'refs/heads/main')).toBe(tmp.git('rev-parse', 'HEAD'));
			}
			expect(tmp.git('for-each-ref', '--format=%(upstream)', 'refs/heads/main')).toBe('');
		} finally {
			tmp.cleanup();
		}
	});

	it('runs QualityGatesService with offline Secret Scanner and diff-only TODO mode on real temp files', async () => {
		const tmp = createTempRepo();
		try {
			const filePath = path.join(tmp.dir, 'secret.ts');
			const fakeToken = 'ghp_' + 'abcdefghijklmnopqrstuvwxyz0123456789';
			fsSync.writeFileSync(filePath, `const token = "${fakeToken}";\n// TODO: old todo\n`);

			vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce('Cancel' as unknown as vscode.MessageItem);
			const blocked = await qualityGates.runPreCommitQualityGates(tmp.dir, ['secret.ts'], {
				message: 'feat: test',
				amend: false,
				signOff: false,
				gpgSign: false,
				runGitHooks: true,
				reformatCode: false,
				optimizeImports: false,
				analyzeCode: false,
				checkTodo: false,
				checkSecrets: true
			});
			expect(blocked.proceed).toBe(false);
			expect(blocked.summary.secretFindings?.length).toBeGreaterThan(0);

			// Diff-only TODO mode ignores preexisting TODO when only non-TODO line added
			fsSync.writeFileSync(path.join(tmp.dir, 'app.ts'), '// TODO: preexisting\nline1\nline2\n');
			tmp.git('commit', '-am', 'add preexisting todo');
			fsSync.writeFileSync(path.join(tmp.dir, 'app.ts'), '// TODO: preexisting\nline1\nline2\nconst clean = 42;\n');
			mockConfigStore.set('commitPro.qualityGates.todoDiffOnly', true);

			const res = await qualityGates.runPreCommitQualityGates(tmp.dir, ['app.ts'], {
				message: 'feat: clean addition',
				amend: false,
				signOff: false,
				gpgSign: false,
				runGitHooks: true,
				reformatCode: false,
				optimizeImports: false,
				analyzeCode: false,
				checkTodo: true,
				checkSecrets: true
			});
			expect(res.proceed).toBe(true);
			expect(res.summary.todoItems).toHaveLength(0);
			tmp.git('add', 'secret.ts');
			fsSync.writeFileSync(filePath, 'clean working copy\n');
			vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce(undefined);
			const staged = await qualityGates.runPreCommitQualityGates(tmp.dir, ['secret.ts'], {
				message: 'check index', amend: false, signOff: false, gpgSign: false, runGitHooks: true,
				reformatCode: false, optimizeImports: false, analyzeCode: false, checkTodo: true, checkSecrets: true
			}, true);
			expect(staged.proceed).toBe(false);
			expect(staged.summary.secretFindings).toHaveLength(1);
			expect(staged.summary.todoItems).toHaveLength(1);
		} finally {
			mockConfigStore.delete('commitPro.qualityGates.todoDiffOnly');
			tmp.cleanup();
		}
	});

	it('supports draftStyle modes and explainConflictWithAi', async () => {
		const mockModel = {
			name: 'MockLLM',
			vendor: 'copilot',
			sendRequest: vi.fn(async () => ({
				text: (async function* () {
					yield 'feat(parser): improve alignment\n\n- Align shifted blocks\n- Preserve anchors';
				})()
			}))
		};
		vi.mocked(vscode.lm.selectChatModels).mockResolvedValue([mockModel as unknown as vscode.LanguageModelChat]);
		vi.mocked(vscode.window.showQuickPick)
			.mockResolvedValueOnce({ label: 'AI', ai: true } as unknown as vscode.QuickPickItem)
			.mockResolvedValueOnce({ label: 'AI', ai: true } as unknown as vscode.QuickPickItem);
		vi.mocked(vscode.window.showInformationMessage).mockResolvedValue('Send excerpt' as unknown as vscode.MessageItem);

		vi.spyOn(gitCli, 'getRepositoryStatus').mockResolvedValue({
			branch: 'feature/v2',
			ahead: 0,
			behind: 0,
			isDetached: false,
			changes: [
				{
					repoRoot: '/repo',
					relativePath: 'src/parser.ts',
					uri: vscode.Uri.file('/repo/src/parser.ts'),
					indexStatus: '.',
					workTreeStatus: 'M',
					isConflicted: false,
					isUntracked: false,
					isStaged: false,
					isModifiedInWorkTree: true
				}
			]
		});
		vi.spyOn(gitCli, 'getHeadCommitHash').mockResolvedValue('abcdef123456');
		mockConfigStore.set('commitPro.draftStyle', 'detailed');
		vi.spyOn(gitCli, 'execGit').mockResolvedValue({ stdout: '+const a = 1;\n', stderr: '', exitCode: 0 });
		const detailed = await generateDraft(gitCli, '/repo', 'changelist', ['src/parser.ts']);
		expect(detailed).toContain('- Align shifted blocks');

		mockConfigStore.set('commitPro.draftStyle', 'conventional');
		const conv = await generateDraft(gitCli, '/repo', 'changelist', ['src/parser.ts']);
		expect(conv).toBe('feat(parser): improve alignment');
		let cancel!: () => void;
		let cancelledByUser = false;
		const dispose = vi.fn();
		const token = { get isCancellationRequested() { return cancelledByUser; }, onCancellationRequested: (listener: () => void) => { cancel = () => { cancelledByUser = true; listener(); }; return { dispose }; } };
		vi.mocked(vscode.window.withProgress).mockImplementationOnce(async (_options, task) => task({ report: vi.fn() }, token as unknown as vscode.CancellationToken));
		mockModel.sendRequest.mockImplementationOnce(() => new Promise<never>(() => { }));
		vi.mocked(vscode.window.showQuickPick).mockResolvedValueOnce({ label: 'AI', ai: true } as unknown as vscode.QuickPickItem);
		const pending = generateDraft(gitCli, '/repo', 'changelist', ['src/parser.ts']);
		await vi.waitFor(() => expect(cancel).toBeTypeOf('function'));
		cancel();
		await expect(pending).resolves.toBeUndefined();
		expect(dispose).toHaveBeenCalledOnce();

		// Explain conflict with consent & decline
		const explanation = await explainConflictWithAi('src/a.ts', ['x=1'], ['x=2'], ['x=3']);
		expect(explanation).toContain('feat(parser)');

		vi.mocked(vscode.window.showInformationMessage).mockResolvedValueOnce(undefined);
		const declined = await explainConflictWithAi('src/a.ts', ['x=1'], ['x=2'], ['x=3']);
		expect(declined).toBeUndefined();
	});

	it('exercises GitCliService v2 methods against a real temporary Git repository', async () => {
		const tmp = createTempRepo();
		try {
			const head1 = tmp.git('rev-parse', 'HEAD');
			fsSync.writeFileSync(path.join(tmp.dir, 'app.ts'), 'line1\nline2_pickaxe_token\nline3\nline4\nline5\n');
			tmp.git('commit', '-am', 'feat: add pickaxe token');
			const head2 = tmp.git('rev-parse', 'HEAD');

			// Pickaxe diff-string (-S), diff-regex (-G), firstParent, skip
			const pickaxe = await gitCli.getCommitLog(tmp.dir, {
				searchPattern: 'pickaxe_token',
				searchMode: 'diff-string',
				firstParent: true,
				noMerges: true
			});
			expect(pickaxe.length).toBe(1);
			expect(pickaxe[0].hash).toBe(head2);

			const regexDiff = await gitCli.getCommitLog(tmp.dir, {
				searchPattern: 'line2_.*token',
				searchMode: 'diff-regex',
				skip: 0
			});
			expect(regexDiff.length).toBe(1);

			// Commit range & working tree diffs
			const rangeFiles = await gitCli.getCommitRangeChangedFiles(tmp.dir, head1, head2);
			expect(rangeFiles).toEqual([{ status: 'M', relativePath: 'app.ts', oldRelativePath: undefined }]);

			fsSync.writeFileSync(path.join(tmp.dir, 'app.ts'), 'line1\nline2_pickaxe_token\nline3\nline4\nline5_dirty\n');
			const wtFiles = await gitCli.getWorkingTreeDiffFiles(tmp.dir, 'HEAD');
			expect(wtFiles.length).toBe(1);
			const fileDiff = await gitCli.getFileDiff(tmp.dir, 'app.ts', false);
			expect(fileDiff).toContain('+line5_dirty');

			// Stash apply, list changed files, branchFromStash, dropStash
			await gitCli.createStash(tmp.dir, 'v2-stash');
			const stashFiles = await gitCli.getStashChangedFiles(tmp.dir, 'stash@{0}');
			expect(stashFiles.length).toBe(1);
			await gitCli.applyStash(tmp.dir, 'stash@{0}');
			expect(fsSync.readFileSync(path.join(tmp.dir, 'app.ts'), 'utf8')).toContain('line5_dirty');
			tmp.git('checkout', '--', 'app.ts');
			await gitCli.branchFromStash(tmp.dir, 'from-stash-br', 'stash@{0}');
			expect(tmp.git('branch', '--show-current')).toBe('from-stash-br');
			tmp.git('checkout', '--', 'app.ts');
			tmp.git('switch', 'main');

			// Fixup commit & autosquash rebase
			fsSync.writeFileSync(path.join(tmp.dir, 'app.ts'), 'line1\nline2_pickaxe_token\nline3\nline4_fix\nline5\n');
			const fixupRes = await gitCli.createFixupCommit(tmp.dir, head2, ['app.ts']);
			expect(fixupRes.exitCode).toBe(0);
			expect(tmp.git('log', '-1', '--format=%s')).toContain('fixup!');

			const autoRes = await gitCli.autosquashRebase(tmp.dir, head1);
			expect(autoRes.exitCode).toBe(0);

			// Tags list & delete
			await gitCli.createTag(tmp.dir, 'v2.0.0', 'HEAD', 'Release v2');
			const tags = await gitCli.listTags(tmp.dir);
			expect(tags.some(t => t.name === 'v2.0.0' && t.isAnnotated)).toBe(true);
			await gitCli.deleteTag(tmp.dir, 'v2.0.0', false);
			expect((await gitCli.listTags(tmp.dir)).some(t => t.name === 'v2.0.0')).toBe(false);

			// Reflog
			const reflog = await gitCli.getReflog(tmp.dir, 20);
			expect(reflog.length).toBeGreaterThan(0);
			expect(reflog[0].selector).toBe('HEAD@{0}');

			// Bisect start, state detection, mark, reset
			const bStart = await gitCli.bisectStart(tmp.dir, 'HEAD', head1);
			expect(bStart.exitCode).toBe(0);
			const bState = await gitCli.getOperationState(tmp.dir, 0);
			expect(bState.kind).toBe('bisect');
			await gitCli.bisectReset(tmp.dir);
			expect((await gitCli.getOperationState(tmp.dir, 0)).kind).toBe('none');

			// Merge conflict operation state detection & abort
			tmp.git('checkout', '-b', 'conflict-br', head1);
			fsSync.writeFileSync(path.join(tmp.dir, 'app.ts'), 'line1\nconflict_branch\nline3\nline4\nline5\n');
			tmp.git('commit', '-am', 'conflict branch');
			expect(() => tmp.git('merge', 'main', '--no-commit', '--no-ff')).toThrow(
				expect.objectContaining({ status: 1 })
			);
			expect(tmp.git('diff', '--name-only', '--diff-filter=U')).toBe('app.ts');

			const opState = await gitCli.getOperationState(tmp.dir, 1);
			expect(opState.kind).toBe('merge');
			const abortRes = await gitCli.abortOperation(tmp.dir, 'merge');
			expect(abortRes.exitCode).toBe(0);
			expect((await gitCli.getOperationState(tmp.dir, 0)).kind).toBe('none');

			// Remote web URL parsing across GitHub, GitLab, Bitbucket, SSH, HTTPS
			expect(GitCliService.parseRemoteWebUrl('git@github.com:halil07/vscode-commits.git')).toEqual({
				baseUrl: 'https://github.com/halil07/vscode-commits',
				provider: 'github'
			});
			expect(GitCliService.parseRemoteWebUrl('https://gitlab.com/team/project.git')).toEqual({
				baseUrl: 'https://gitlab.com/team/project',
				provider: 'gitlab'
			});
			expect(GitCliService.parseRemoteWebUrl('ssh://git@bitbucket.org:22/org/repo.git')).toEqual({
				baseUrl: 'https://bitbucket.org/org/repo',
				provider: 'bitbucket'
			});
			expect(GitCliService.parseRemoteWebUrl('')).toBeUndefined();
		} finally {
			tmp.cleanup();
		}
	});

	it('keeps the full stash subject, reads the third parent and excludes stash snapshots from the graph', async () => {
		const tmp = createTempRepo();
		try {
			fsSync.writeFileSync(path.join(tmp.dir, 'added.md'), 'index\n');
			tmp.git('add', 'added.md');
			fsSync.writeFileSync(path.join(tmp.dir, 'İlk adımlar.md'), 'Taslak\n');
			await gitCli.createStash(tmp.dir, 'Rota | gece seferleri');
			const [stash] = await gitCli.listStashes(tmp.dir);
			expect(stash.message).toContain('Rota | gece seferleri');
			expect(await gitCli.getCommitLog(tmp.dir)).toHaveLength(1);
			const files = await gitCli.getStashChangedFiles(tmp.dir, stash.ref);
			expect(files.find(f => f.relativePath === 'added.md')?.untracked).toBeFalsy();
			expect(files.find(f => f.relativePath === 'İlk adımlar.md')?.untracked).toBe(true);
			const roots = repoManager.getRepositories();
			vi.mocked(repoManager.getRepositories).mockReturnValue([...roots, { ...roots[0], rootPath: tmp.dir }]);
			const item = new ShelfOrStashTreeItem(stash.ref, vscode.TreeItemCollapsibleState.None, 'stashEntry', undefined, stash);
			await shelfManager.previewShelfOrStashInteractive(item);
			const resources = vi.mocked(vscode.commands.executeCommand).mock.calls.at(-1)?.[2] as [vscode.Uri, undefined, vscode.Uri][];
			const preview = resources.find(row => row[0].fsPath.endsWith('İlk adımlar.md'))!;
			expect((await scmProvider.provideTextDocumentContent(preview[2])).trim()).toBe('Taslak');
			await shelfManager.unstashChangesInteractive(item);
			expect(tmp.git('show', ':added.md')).toBe('index');
			expect(tmp.git('stash', 'list')).toBe('');
			expect(fsSync.readFileSync(path.join(tmp.dir, 'İlk adımlar.md'), 'utf8').trim()).toBe('Taslak');
		} finally {
			tmp.cleanup();
		}
	});

	it('does not report success when a stash fails to apply', async () => {
		vi.spyOn(gitCli, 'applyStash').mockResolvedValue({ exitCode: 1, stderr: 'conflict', stdout: '' });
		const item = new ShelfOrStashTreeItem('stash@{0}', vscode.TreeItemCollapsibleState.None, 'stashEntry', undefined, {
			index: 0, ref: 'stash@{0}', branch: 'main', message: 'work', repoRoot: '/repo'
		});
		vi.mocked(vscode.window.showInformationMessage).mockClear();
		await shelfManager.applyStashInteractive(item);
		expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(expect.stringContaining('conflict'));
		expect(vscode.window.showInformationMessage).not.toHaveBeenCalled();
	});

	it('accurately builds LCS partial stage patches with earlier insertions and applies cleanly on real Git', async () => {
		const tmp = createTempRepo();
		try {
			// Original file: line1..line5
			// Insert 3 new lines at top AND edit line4 -> line4_edited
			const indexLines = ['line1', 'line2', 'line3', 'line4', 'line5'];
			const workingLines = ['topA', 'topB', 'topC', 'line1', 'line2', 'line3', 'line4_edited', 'line5'];
			const blocks = computeDiffBlocks(indexLines, workingLines);
			expect(blocks.length).toBe(2);

			// Select ONLY line4_edited (0-based index 6 in workingLines)
			const patch = buildPartialStagePatch('app.ts', indexLines, workingLines, 6, 6);
			expect(patch).toBeDefined();
			expect(patch).toContain('@@ -4,1 +4,1 @@');
			expect(patch).toContain('-line4');
			expect(patch).toContain('+line4_edited');

			// Apply to real Git index!
			await gitCli.applyPatchToIndex(tmp.dir, patch!);
			const stagedContent = tmp.git('show', ':app.ts');
			expect(stagedContent).toBe('line1\nline2\nline3\nline4_edited\nline5');
		} finally {
			tmp.cleanup();
		}
	});
	it('preserves reword instructions through a real rebase edit and continue', async () => {
		const tmp = createTempRepo();
		try {
			tmp.git('commit', '--allow-empty', '-m', 'first');
			tmp.git('commit', '--allow-empty', '-m', 'second', '-m', 'body');
			const entry = { shortHash: '', author: '', dateIso: '', subject: 'new subject' };
			await rebasePanel['executeAutomatedInteractiveRebase'](tmp.dir, 'HEAD~2', [
				{ ...entry, hash: tmp.git('rev-parse', 'HEAD~1'), action: 'edit' },
				{ ...entry, hash: tmp.git('rev-parse', 'HEAD'), action: 'reword' }
			]);
			expect((await gitCli.getOperationState(tmp.dir)).kind).toBe('rebase');
			const result = await gitCli.continueOperation(tmp.dir, 'rebase');
			expect(result.exitCode, result.stderr).toBe(0);
			expect(tmp.git('log', '-1', '--format=%B')).toBe('new subject\n\nbody');
			expect((await gitCli.getOperationState(tmp.dir)).kind).toBe('none');
		} finally {
			tmp.cleanup();
		}
	}, 20000);

	it('refuses partial replacements that would also stage unselected lines', () => {
		expect(() => buildPartialStagePatch('app.ts', ['before'], ['one', 'two'], 0, 0))
			.toThrow('Select the entire replacement');
	});

	it('preserves exact index bytes for empty files, CRLF and final newline changes', async () => {
		const tmp = createTempRepo();
		try {
			tmp.git('config', 'core.autocrlf', 'false');
			for (const [base, working, line, expected] of [
				['', 'new\nnext\n', 0, 'new\n'],
				['base\n', 'base\nnew\n', 1, 'base\nnew\n'],
				['base', 'base\nnew\n', 1, 'base\nnew\n'],
				['base\r\nlast\r\n', 'base\r\nedited\r\n', 1, 'base\r\nedited\r\n'],
				['base\n', 'base', 0, 'base'],
				['base', 'base\n', 0, 'base\n'],
				['base\nlast', 'base\n', 1, 'base\n'],
				['base\nlast', 'base', 0, 'base'],
				['base\r\nlast\r\n', 'base', 0, 'base'],
			] as const) {
				fsSync.writeFileSync(path.join(tmp.dir, 'app.ts'), base);
				tmp.git('add', 'app.ts');
				const patch = buildPartialStagePatch('app.ts', base.split(/\r?\n/), working.split(/\r?\n/),
					line, line, base.endsWith('\n'), working.endsWith('\n'), base.includes('\r\n'));
				expect(patch).toBeDefined();
				await gitCli.applyPatchToIndex(tmp.dir, patch!);
				expect(execFileSync('git', ['show', ':app.ts'], { cwd: tmp.dir, encoding: 'utf8' })).toBe(expected);
			}
		} finally {
			tmp.cleanup();
		}
	}, 20000);

	it('stages additions after an unterminated index line without joining lines', async () => {
		for (const [working, end, expected] of [
			['base\nselected\nunselected\n', 1, 'base\nselected\n'],
			['base\nselected\nunselected\n', 2, 'base\nselected\nunselected\n'],
			['base\nselected', 1, 'base\nselected'],
			['base\r\nselected\r\nunselected\r\n', 1, 'base\nselected\n'],
		] as const) {
			const tmp = createTempRepo();
			try {
				fsSync.writeFileSync(path.join(tmp.dir, 'app.ts'), 'base');
				tmp.git('add', 'app.ts');
				const patch = buildPartialStagePatch('app.ts', ['base'], working.split(/\r?\n/), 1, end, false, working.endsWith('\n'));
				expect(patch).toBeDefined();
				await gitCli.applyPatchToIndex(tmp.dir, patch!);
				expect(execFileSync('git', ['show', ':app.ts'], { cwd: tmp.dir, encoding: 'utf8' })).toBe(expected);
			} finally {
				tmp.cleanup();
			}
		}
	});

    it('handles CommitToolViewProvider v2 messages, serializer, tree view, chips, and history in JSDOM', async () => {
		vi.spyOn(gitCli, 'stageFiles').mockResolvedValue(undefined);
		vi.spyOn(gitCli, 'unstageFiles').mockResolvedValue(undefined);
		vi.spyOn(gitCli, 'discardFileChanges').mockResolvedValue(undefined);
		vi.spyOn(gitCli, 'getCommitTemplate').mockResolvedValue('chore: template msg');
		vi.spyOn(gitCli, 'getOperationState').mockResolvedValue({
			kind: 'rebase',
			conflictCount: 1,
			label: 'Rebase in progress (1/2)'
		});
		vi.spyOn(gitCli, 'continueOperation').mockResolvedValue({ stdout: '', stderr: '', exitCode: 0 });
		vi.spyOn(gitCli, 'skipOperation').mockResolvedValue({ stdout: '', stderr: '', exitCode: 0 });
		vi.spyOn(gitCli, 'abortOperation').mockResolvedValue({ stdout: '', stderr: '', exitCode: 0 });
		vi.spyOn(repoManager, 'discoverRepositories').mockResolvedValue(undefined);
		vi.spyOn(repoManager, 'setActiveRepository').mockReturnValue(undefined);

		const panel = vscode.window.createWebviewPanel('commitPro.commitToolView', 'Commit', vscode.ViewColumn.Active);
		await commitToolView.deserializeWebviewPanel(panel, {});

		const fire = (panel.webview as unknown as { _fireMessage: (m: unknown) => void })._fireMessage;
		fire({ type: 'setActiveRepo', repoRoot: '/repo-b' });
		fire({ type: 'fileAction', repoRoot: '/repo', relativePath: 'src/a.ts', action: 'stage' });
		fire({ type: 'fileAction', repoRoot: '/repo', relativePath: 'src/a.ts', action: 'unstage' });
		fire({ type: 'fileAction', repoRoot: '/repo', relativePath: 'src/a.ts', action: 'diff' });
		fire({ type: 'fileAction', repoRoot: '/repo', relativePath: 'src/a.ts', action: 'ignore' });
		vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce('Rollback File' as unknown as vscode.MessageItem);
		fire({ type: 'fileAction', repoRoot: '/repo', relativePath: 'src/a.ts', action: 'rollback' });
		fire({ type: 'operationAction', repoRoot: '/repo', action: 'continue' });
		fire({ type: 'operationAction', repoRoot: '/repo', action: 'skip' });
		fire({ type: 'operationAction', repoRoot: '/repo', action: 'abort' });
		fire({ type: 'loadTemplate', repoRoot: '/repo' });

		await new Promise(r => setTimeout(r, 30));
		expect(gitCli.stageFiles).toHaveBeenCalledWith('/repo', ['src/a.ts']);
		expect(gitCli.discardFileChanges).toHaveBeenCalledWith('/repo', ['src/a.ts'], []);
		expect(gitCli.continueOperation).toHaveBeenCalled();

		// JSDOM check of Tree/Flat toggle, Conventional Commit chips, Operation Banner, and History dropdown
		const api = { postMessage: vi.fn(), setState: vi.fn(), getState: vi.fn(() => ({})) };
		const dom = new JSDOM(panel.webview.html, {
			runScripts: 'dangerously',
			beforeParse(window) { Object.assign(window, { acquireVsCodeApi: () => api }); }
		});
		const win = dom.window;
		win.dispatchEvent(new win.MessageEvent('message', {
			data: {
				type: 'state',
				repoRoot: '/repo',
				repoName: 'repo',
				branch: 'feature/v2',
				repositories: [
					{ rootPath: '/repo', name: 'repo', branch: 'feature/v2' },
					{ rootPath: '/repo-b', name: 'repo-b', branch: 'main' }
				],
				stagingMode: 'changelist',
				changelists: [{ id: 'a', name: 'Changes', isActive: true, files: ['src/dir/a.ts'] }],
				untracked: [],
				staged: [],
				conflicts: 0,
				recentMessages: ['feat: previous session msg'],
				operationState: { kind: 'rebase', conflictCount: 1, label: 'Rebase in progress (1/2)' },
				qualityGates: { analyzeCode: true, checkTodo: true, checkSecrets: true }
			}
		}));

		expect(win.document.getElementById('opBanner')?.hidden).toBe(false);
		expect(win.document.getElementById('repoSelect')?.hidden).toBe(false);
		expect(win.document.getElementById('branch')?.textContent).toBe('feature/v2');
		expect(win.document.getElementById('emptyList')?.hidden).toBe(true);
		const options = win.document.querySelector('details .badge');
		expect(options?.textContent).toBe('1 enabled');
		win.document.getElementById('optSignOff')?.click();
		expect(options?.textContent).toBe('2 enabled');
		// Click conventional chip
		(win.document.querySelector('#convBar .chip[data-prefix="fix: "]') as HTMLElement).click();
		expect((win.document.getElementById('commitMsg') as HTMLTextAreaElement).value).toBe('fix: ');
		expect(win.document.querySelector('.chip[aria-pressed="true"]')?.textContent).toBe('fix');
		// Toggle to Tree view
		(win.document.getElementById('viewToggle') as HTMLElement).click();
		expect(win.document.querySelector('.folder-row')?.textContent).toContain('src/dir');
		// Open history dropdown & pick item
		(win.document.getElementById('historyMsgBtn') as HTMLElement).click();
		(win.document.querySelector('.history-item') as HTMLElement).click();
		expect((win.document.getElementById('commitMsg') as HTMLTextAreaElement).value).toBe('feat: previous session msg');
		dom.window.close();
	});

	it('handles GitLogViewProvider v2 serializer, Reflog, Bisect, Fixup, Autosquash, Compare, and Remote links', async () => {
		const sha1 = '1111222233334444555566667777888899990000';
		const sha2 = 'aaaa222233334444555566667777888899990000';
		vi.spyOn(gitCli, 'getCommitLog').mockResolvedValue([
			{
				hash: sha1, shortHash: '1111222', parents: [sha2],
				authorName: 'Alice', authorEmail: 'a@dev', authorDateIso: '2026-12-28T10:00:00Z',
				committerDateIso: '2026-12-28T10:00:00Z', subject: 'fix: issue #42', refs: ['HEAD -> feature/v2']
			}
		]);
		vi.spyOn(gitCli, 'getBranches').mockResolvedValue([]);
		vi.spyOn(gitCli, 'getOperationState').mockResolvedValue({ kind: 'bisect', conflictCount: 0, label: 'Git Bisect active' });
		vi.spyOn(gitCli, 'getReflog').mockResolvedValue([
			{ selector: 'HEAD@{0}', hash: sha1, shortHash: '1111222', action: 'commit', subject: 'fix: issue #42', dateIso: '2026-12-28', author: 'Alice' }
		]);
		vi.spyOn(gitCli, 'getCommitRangeChangedFiles').mockResolvedValue([{ status: 'M', relativePath: 'src/a.ts' }]);
		vi.spyOn(gitCli, 'getRemoteWebUrl').mockResolvedValue({ baseUrl: 'https://github.com/halil07/vscode-commits', provider: 'github' });
		vi.spyOn(gitCli, 'createFixupCommit').mockResolvedValue({ stdout: '', stderr: '', exitCode: 0 });
		vi.spyOn(gitCli, 'autosquashRebase').mockResolvedValue({ stdout: '', stderr: '', exitCode: 0 });
		vi.spyOn(gitCli, 'bisectStart').mockResolvedValue({ stdout: '', stderr: '', exitCode: 0 });
		vi.spyOn(gitCli, 'bisectMark').mockResolvedValue({ stdout: 'Bisecting: 1 revision left', stderr: '', exitCode: 0 });
		vi.spyOn(gitCli, 'bisectReset').mockResolvedValue({ stdout: '', stderr: '', exitCode: 0 });
		vi.spyOn(repoManager, 'discoverRepositories').mockResolvedValue(undefined);
		vi.spyOn(scmProvider, 'getLatestChanges').mockReturnValue([
			{
				repoRoot: '/repo', relativePath: 'src/a.ts', uri: vscode.Uri.file('/repo/src/a.ts'),
				indexStatus: 'M', workTreeStatus: '.', isConflicted: false, isUntracked: false,
				isStaged: true, isModifiedInWorkTree: false
			}
		]);

		const panel = vscode.window.createWebviewPanel('commitPro.logView', 'Commits', vscode.ViewColumn.Active);
		await gitLogView.deserializeWebviewPanel(panel, { filter: { branch: 'HEAD' } });
		await gitLogView.focusWithSearch('1111222');

		const fire = (panel.webview as unknown as { _fireMessage: (m: unknown) => void })._fireMessage;
		fire({ type: 'loadReflog' });
		fire({ type: 'loadMore', skip: 250 });
		fire({ type: 'bisectAction', verdict: 'good' });
		fire({ type: 'bisectAction', verdict: 'reset' });
		fire({ type: 'compareTwoCommits', fromHash: sha2, toHash: sha1 });
		fire({ type: 'openRemoteIssue', issueNumber: '42' });
		fire({ type: 'commitAction', action: 'fixupCommit', hash: sha1 });
		vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce('Run Autosquash' as unknown as vscode.MessageItem);
		fire({ type: 'commitAction', action: 'autosquashRebase', hash: sha1 });
		vi.mocked(vscode.window.showInputBox).mockResolvedValueOnce('HEAD~5');
		fire({ type: 'commitAction', action: 'bisectStart', hash: sha1 });
		fire({ type: 'commitAction', action: 'openRemote', hash: sha1 });
		fire({ type: 'commitAction', action: 'copyRemoteUrl', hash: sha1 });

		await new Promise(r => setTimeout(r, 30));
		expect(gitCli.getReflog).toHaveBeenCalled();
		expect(gitCli.createFixupCommit).toHaveBeenCalled();
		expect(gitCli.autosquashRebase).toHaveBeenCalled();
		expect(gitCli.bisectStart).toHaveBeenCalled();
		expect(vscode.env.openExternal).toHaveBeenCalled();
		expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
			'vscode.changes',
			expect.stringContaining('Compare aaaa222 ↔ 1111222'),
			expect.any(Array)
		);
	});

	it('handles multi-remote push, Smart Checkout, Tag Manager, Shelf/Stash extensions, Diff3 large shift, Merge AI, QuickDiff & Inline Blame', async () => {
		// 1. Multi-remote push
		vi.spyOn(gitCli, 'getRemotes').mockResolvedValue([
			{ name: 'origin', fetchUrl: 'https://github.com/a/b.git', pushUrl: 'https://github.com/a/b.git' },
			{ name: 'upstream', fetchUrl: 'https://github.com/org/b.git', pushUrl: 'https://github.com/org/b.git' }
		]);
		vi.spyOn(gitCli, 'getCommitLog').mockResolvedValue([]);
		vi.spyOn(gitCli, 'push').mockResolvedValue(undefined);
		vi.mocked(vscode.window.showQuickPick)
			.mockResolvedValueOnce([{ remoteName: 'origin' }, { remoteName: 'upstream' }] as unknown as vscode.QuickPickItem)
			.mockResolvedValueOnce({ label: 'Push', id: 'push' } as unknown as vscode.QuickPickItem);
		await protectedGuard.pushInteractive('/repo');
		expect(gitCli.push).toHaveBeenCalledTimes(2);
		expect(gitCli.push).toHaveBeenNthCalledWith(1, '/repo', expect.objectContaining({ remote: 'origin', setUpstream: false }));
		expect(gitCli.push).toHaveBeenNthCalledWith(2, '/repo', expect.objectContaining({ remote: 'upstream', setUpstream: false }));

		// 2. BranchWidgetService Smart Checkout + Compare Files + Manage Tags
		const br = {
			name: 'develop', isCurrent: false, isRemote: false, ahead: 0, behind: 0,
			lastCommitHash: '1234567', lastCommitSubject: 'dev', isProtected: false
		};
		vi.spyOn(gitCli, 'getBranches').mockResolvedValue([br]);
		vi.spyOn(repoManager, 'executeAcrossTargetRepositories').mockImplementation(async (_r, _op, fn) => {
			await fn('/repo');
		});
		vi.spyOn(gitCli, 'checkoutBranch')
			.mockRejectedValueOnce(new Error('error: Your local changes would be overwritten by checkout'))
			.mockResolvedValueOnce(undefined);
		vi.spyOn(gitCli, 'createStash').mockResolvedValue(undefined);
		vi.spyOn(gitCli, 'popStash').mockResolvedValue(undefined);
		vi.mocked(vscode.window.showQuickPick)
			.mockResolvedValueOnce({ label: 'develop', branch: br } as unknown as vscode.QuickPickItem)
			.mockResolvedValueOnce({ label: 'Checkout', id: 'checkout' } as unknown as vscode.QuickPickItem);
		vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce('Smart Checkout' as unknown as vscode.MessageItem);
		await branchWidget.showBranchesPopup();
		expect(gitCli.createStash).toHaveBeenCalled();
		expect(gitCli.popStash).toHaveBeenCalled();

		// Compare Changed Files with Current
		vi.spyOn(gitCli, 'getCommitRangeChangedFiles').mockResolvedValueOnce([{ status: 'M', relativePath: 'src/a.ts' }]);
		vi.mocked(vscode.window.showQuickPick)
			.mockResolvedValueOnce({ label: 'develop', branch: br } as unknown as vscode.QuickPickItem)
			.mockResolvedValueOnce({ label: 'Compare', id: 'compareFilesWithCurrent' } as unknown as vscode.QuickPickItem);
		await branchWidget.showBranchesPopup();
		expect(vscode.commands.executeCommand).toHaveBeenCalledWith('vscode.changes', expect.stringContaining('Compare develop'), expect.any(Array));

		// Manage Tags
		vi.spyOn(gitCli, 'listTags').mockResolvedValue([{ name: 'v1.0.0', hash: 'abc1234', subject: 'init', isAnnotated: true }]);
		vi.spyOn(gitCli, 'pushTag').mockResolvedValue(undefined);
		vi.mocked(vscode.window.showQuickPick)
			.mockResolvedValueOnce({ label: 'Manage Tags', actionId: 'manageTags' } as unknown as vscode.QuickPickItem)
			.mockResolvedValueOnce({ label: 'v1.0.0', tag: { name: 'v1.0.0', hash: 'abc1234', subject: 'init', isAnnotated: true } } as unknown as vscode.QuickPickItem)
			.mockResolvedValueOnce({ label: 'Push Tag', id: 'push' } as unknown as vscode.QuickPickItem);
		await branchWidget.showBranchesPopup();
		expect(gitCli.pushTag).toHaveBeenCalledWith('/repo', 'v1.0.0');

		// 3. ShelfManager v2 methods (applyStash, dropStash, branchFromStash, previewShelfOrStash, extensionStorage)
		mockConfigStore.set('commitPro.shelfStorageLocation', 'extensionStorage');
		vi.spyOn(gitCli, 'applyStash').mockResolvedValue({ stdout: '', stderr: '', exitCode: 0 });
		vi.spyOn(gitCli, 'dropStash').mockResolvedValue(undefined);
		vi.spyOn(gitCli, 'branchFromStash').mockResolvedValue(undefined);
		vi.spyOn(gitCli, 'getStashChangedFiles').mockResolvedValue([{ status: 'M', relativePath: 'src/a.ts' }]);
		const stashItem = new ShelfOrStashTreeItem('stash@{0}', vscode.TreeItemCollapsibleState.None, 'stashEntry', undefined, {
			index: 0, ref: 'stash@{0}', branch: 'main', message: 'wip', repoRoot: '/repo'
		});
		await shelfManager.applyStashInteractive(stashItem);
		expect(gitCli.applyStash).toHaveBeenCalledWith('/repo', 'stash@{0}');

		vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce('Drop Stash' as unknown as vscode.MessageItem);
		await shelfManager.dropStashInteractive(stashItem);
		expect(gitCli.dropStash).toHaveBeenCalledWith('/repo', 'stash@{0}');

		vi.mocked(vscode.window.showInputBox).mockResolvedValueOnce('stash-br');
		await shelfManager.branchFromStashInteractive(stashItem);
		expect(gitCli.branchFromStash).toHaveBeenCalledWith('/repo', 'stash-br', 'stash@{0}');

		await shelfManager.previewShelfOrStashInteractive(stashItem);
		expect(vscode.commands.executeCommand).toHaveBeenCalledWith('vscode.changes', expect.stringContaining('stash@{0}'), expect.any(Array));

		// 4. Diff3Engine >60-line shifted anchor sync
		const filler = Array.from({ length: 80 }, (_, idx) => `inserted_line_${idx}`);
		const base = ['header', 'shared_anchor', 'footer'].join('\n');
		const yours = ['header', ...filler, 'shared_anchor', 'footer'].join('\n');
		const theirs = ['header', 'shared_anchor', 'footer_theirs'].join('\n');
		const regions = Diff3Engine.computeRegions(base, yours, theirs);
		const applied = Diff3Engine.applyNonConflictingChanges(regions);
		const merged = Diff3Engine.buildMergedContent(applied);
		expect(merged).toContain('inserted_line_79');
		expect(merged).toContain('shared_anchor');
		expect(merged).toContain('footer_theirs');

		// 5. ThreeWayMergePanel resetToBase, switchFile & explainConflict
		vi.spyOn(gitCli, 'conflictIndex').mockResolvedValue('unmerged');
		vi.spyOn(gitCli, 'getConflictStages').mockResolvedValue({
			repoRoot: '/repo', relativePath: 'src/c.ts',
			baseContent: 'v=1', yoursContent: 'v=2', theirsContent: 'v=3', workingCopyContent: '<<<<<<<'
		});
		await mergePanel.openForFile(vscode.Uri.file('/repo/src/c.ts'));
		const mergeWebview = vi.mocked(vscode.window.createWebviewPanel).mock.results.at(-1)!.value.webview;
		mergeWebview._fireMessage({ type: 'resetToBase' });
		mergeWebview._fireMessage({ type: 'switchFile', relativePath: 'src/c2.ts' });
		mergeWebview._fireMessage({ type: 'explainConflict', regionId: 1 });
		await new Promise(r => setTimeout(r, 20));
		expect(gitCli.getConflictStages).toHaveBeenCalledWith('/repo', 'src/c2.ts');

		// 6. QuickDiff stage & revert
		vi.spyOn(gitCli, 'showFileAtRevision').mockResolvedValue('line1\nold2\nTODO: fix this\n');
		vi.spyOn(gitCli, 'applyPatchToIndex').mockResolvedValue(undefined);
		await partialService.stageQuickDiffChange(
			vscode.Uri.file('/repo/src/a.ts'),
			[{ originalStartLineNumber: 2, originalEndLineNumber: 2, modifiedStartLineNumber: 2, modifiedEndLineNumber: 2 }],
			0
		);
		expect(gitCli.applyPatchToIndex).toHaveBeenCalled();

		await partialService.revertQuickDiffChange(
			vscode.Uri.file('/repo/src/a.ts'),
			[{ originalStartLineNumber: 2, originalEndLineNumber: 2, modifiedStartLineNumber: 2, modifiedEndLineNumber: 2 }],
			0
		);
		expect(vscode.workspace.applyEdit).toHaveBeenCalled();

		// 7. Inline Blame active line
		const setDecorations = vi.fn();
		vi.spyOn(gitCli, 'getFileBlame').mockResolvedValue([
			{
				lineNumber: 1,
				hash: 'abcdef0123456789abcdef0123456789abcdef01',
				shortHash: 'abcdef0',
				author: 'Alice',
				authorEmail: '<alice@dev>',
				authorTimestampSec: Math.floor(Date.now() / 1000) - 7200,
				summary: 'feat: inline blame'
			}
		]);
		await blameController.updateInlineBlameForEditor({
			document: { uri: vscode.Uri.file('/repo/src/a.ts'), lineCount: 5 },
			selection: new vscode.Selection(0, 0, 0, 0),
			setDecorations
		} as unknown as vscode.TextEditor);
		expect(setDecorations).toHaveBeenCalledWith(expect.anything(), expect.arrayContaining([
			expect.objectContaining({
				renderOptions: expect.objectContaining({
					after: expect.objectContaining({ contentText: expect.stringContaining('Alice') })
				})
			})
		]));
	});

	it('verifies all Native VS Code API Integrations: CodeLens, TerminalLinks, UriHandler, RebaseTodo Custom Editor, Secret Diagnostics, LM Tools & Timeline', async () => {
		// 1. ConflictCodeLensProvider
		const lensProvider = new ConflictCodeLensProvider();
		const conflictDoc = {
			uri: vscode.Uri.file('/repo/src/conflict.ts'),
			lineCount: 3,
			lineAt: (i: number) => ({ text: ['const x = 1;', '<<<<<<< HEAD', 'const y = 2;'][i] })
		} as unknown as vscode.TextDocument;
		const lenses = lensProvider.provideCodeLenses(conflictDoc);
		expect(lenses).toHaveLength(1);
		expect(lenses[0].command?.command).toBe('commitPro.openThreeWayMerge');

		// 2. GitTerminalLinkProvider
		const focusSearchSpy = vi.spyOn(gitLogView, 'focusWithSearch').mockResolvedValue(undefined);
		const termProvider = new GitTerminalLinkProvider(gitLogView);
		const links = termProvider.provideTerminalLinks({
			line: 'commit 20261228 a1b2c3d4 fixed parser',
			terminal: {} as vscode.Terminal
		});
		expect(links).toHaveLength(1);
		expect(links[0].sha).toBe('a1b2c3d4');
		await termProvider.handleTerminalLink(links[0]);
		expect(focusSearchSpy).toHaveBeenCalledWith('a1b2c3d4');

		// 3. CommitProUriHandler
		const compareSpy = vi.spyOn(gitLogView, 'compareCommits').mockResolvedValue(undefined);
		const uriHandler = new CommitProUriHandler(gitLogView);
		await uriHandler.handleUri(vscode.Uri.parse('/commit/deadbeef'));
		expect(focusSearchSpy).toHaveBeenCalledWith('deadbeef');
		await uriHandler.handleUri(vscode.Uri.parse('/compare/main...feature'));
		expect(compareSpy).toHaveBeenCalledWith('main', 'feature');

		// 4. RebaseTodoCustomEditorProvider
		const parsed = parseRebaseTodoDocument('pick abc1234 First\ns def5678 Second\n# comment');
		expect(parsed[0]).toMatchObject({ kind: 'command', action: 'pick', hash: 'abc1234', subject: 'First' });
		expect(parsed[1]).toMatchObject({ kind: 'command', action: 'squash', hash: 'def5678', subject: 'Second' });
		expect(serializeRebaseTodoLines(parsed)).toBe('pick abc1234 First\nsquash def5678 Second\n# comment');

		const customEditor = new RebaseTodoCustomEditorProvider();
		const panel = vscode.window.createWebviewPanel('commitPro.rebaseTodoEditor', 'Rebase', vscode.ViewColumn.Active);
		const saveFn = vi.fn(async () => true);
		const todoDoc = {
			uri: vscode.Uri.file('/repo/.git/rebase-merge/git-rebase-todo'),
			getText: () => 'pick abc1234 First',
			lineCount: 1,
			lineAt: () => ({ text: 'pick abc1234 First' }),
			save: saveFn
		} as unknown as vscode.TextDocument;
		await customEditor.resolveCustomTextEditor(todoDoc, panel);
		const fireTodo = (panel.webview as unknown as { _fireMessage: (m: unknown) => void })._fireMessage;
		fireTodo({ type: 'ready' });
		fireTodo({ type: 'applyLines', lines: [{ kind: 'command', action: 'reword', hash: 'abc1234', subject: 'First', raw: '' }] });
		fireTodo({ type: 'save' });
		await new Promise(r => setTimeout(r, 20));
		expect(vscode.workspace.applyEdit).toHaveBeenCalled();
		expect(saveFn).toHaveBeenCalled();

		// 5. SecretDiagnosticsController & Quick Fixes
		const diagCtrl = new SecretDiagnosticsController(repoManager);
		const fakeKey = 'AKIA' + 'IOSFODNN7EXAMPLE';
		const secretDoc = {
			uri: vscode.Uri.file('/repo/src/env.ts'),
			getText: () => `const k = "${fakeKey}";`,
			lineCount: 1,
			lineAt: () => ({ text: `const k = "${fakeKey}";` })
		} as unknown as vscode.TextDocument;
		diagCtrl.scanDocument(secretDoc);
		const mockDiag = new vscode.Diagnostic(new vscode.Range(0, 0, 0, 20), 'secret', vscode.DiagnosticSeverity.Warning);
		mockDiag.code = SecretDiagnosticsController.DIAGNOSTIC_CODE;
		const fixes = diagCtrl.provideCodeActions(secretDoc, new vscode.Range(0, 0, 0, 20), {
			diagnostics: [mockDiag]
		} as unknown as vscode.CodeActionContext);
		expect(fixes.length).toBe(2);
		expect(fixes[0].edit).toBeDefined();
		expect(fixes[1].command?.command).toBe('commitPro.addToGitignore');
		diagCtrl.dispose();

		// 6. Language Model Tools (Agent Mode)
		vi.mocked(vscode.lm.registerTool).mockClear();
		vi.spyOn(gitCli, 'getOperationState').mockResolvedValue({ kind: 'none', conflictCount: 0, label: '' });
		vi.spyOn(shelfManager, 'createSafetyShelf').mockResolvedValue({
			id: 'shelf-9', name: 'Backup', createdAtIso: '2026-12-28T00:00:00Z',
			repoRoot: '/repo', baseCommitSha: 'abcdef1', patchFilePath: '/p.patch', files: ['src/a.ts']
		});
		const lmDisposables = registerCommitProLmTools(gitCli, repoManager, changelistStore, scmProvider, shelfManager);
		expect(lmDisposables.length).toBe(3);

		const toolCalls = vi.mocked(vscode.lm.registerTool).mock.calls;
		const getStateTool = toolCalls.find(c => c[0] === 'commitPro_getRepoState')![1] as vscode.LanguageModelTool<Record<string, never>>;
		const groupTool = toolCalls.find(c => c[0] === 'commitPro_groupChangelist')![1] as vscode.LanguageModelTool<{ name: string; files: string[] }>;
		const shelfTool = toolCalls.find(c => c[0] === 'commitPro_createSafetyShelf')![1] as vscode.LanguageModelTool<{ name?: string; files?: string[] }>;

		const stateRes = await getStateTool.invoke({ input: {}, toolInvocationToken: undefined }, {} as vscode.CancellationToken);
		expect(JSON.parse((stateRes!.content[0] as vscode.LanguageModelTextPart).value).branch).toBe('feature/v2');

		const prepGroup = await groupTool.prepareInvocation!({ input: { name: 'AI-Group', files: ['src/a.ts'] } }, {} as vscode.CancellationToken);
		expect(prepGroup?.confirmationMessages).toBeDefined();
		const groupRes = await groupTool.invoke({ input: { name: 'AI-Group', files: ['src/a.ts'] }, toolInvocationToken: undefined }, {} as vscode.CancellationToken);
		expect((groupRes!.content[0] as vscode.LanguageModelTextPart).value).toContain('AI-Group');

		const prepShelf = await shelfTool.prepareInvocation!({ input: { name: 'Backup', files: ['src/a.ts'] } }, {} as vscode.CancellationToken);
		expect(prepShelf?.confirmationMessages).toBeDefined();
		const shelfRes = await shelfTool.invoke({ input: { name: 'Backup', files: ['src/a.ts'] }, toolInvocationToken: undefined }, {} as vscode.CancellationToken);
		expect((shelfRes!.content[0] as vscode.LanguageModelTextPart).value).toContain('Backup');
		lmDisposables.forEach(d => d.dispose());

		// 7. Optional Timeline Provider (runtime feature detection)
		let registeredTimelineProvider: { provideTimeline: (uri: vscode.Uri) => Promise<{ items: unknown[] }> } | undefined;
		(vscode.workspace as unknown as { registerTimelineProvider?: unknown }).registerTimelineProvider = vi.fn(
			(_id: string, _label: string, _schemes: string[], provider: { provideTimeline: (uri: vscode.Uri) => Promise<{ items: unknown[] }> }) => {
				registeredTimelineProvider = provider;
				return { dispose: vi.fn() };
			}
		);
		vi.spyOn(shelfManager, 'listShelfEntries').mockResolvedValue([
			{
				id: 's1', name: 'WIP Snap', createdAtIso: '2026-12-28T00:00:00Z',
				repoRoot: '/repo', baseCommitSha: 'abcdef1', patchFilePath: '/p.patch', files: ['src/a.ts']
			}
		]);
		const tlDisp = registerOptionalShelfTimelineProvider(repoManager, shelfManager);
		expect(tlDisp).toBeDefined();
		const tlResult = await registeredTimelineProvider!.provideTimeline(vscode.Uri.file('/repo/src/a.ts'));
		expect(tlResult.items.length).toBe(1);
		expect((await registeredTimelineProvider!.provideTimeline(vscode.Uri.file('/outside/x.ts'))).items).toEqual([]);
		tlDisp?.dispose();
		const workspace = vscode.workspace as unknown as { registerTimelineProvider?: unknown };
		expect(workspace.registerTimelineProvider).toHaveBeenCalledWith(
			'commitPro.shelfTimeline', 'CommitLoom Shelf Snapshots', ['file'],
			expect.objectContaining({ onDidChangeTimeline: expect.any(Function) })
		);
		workspace.registerTimelineProvider = () => { throw new Error('Unsupported Timeline API'); };
		expect(registerOptionalShelfTimelineProvider(repoManager, shelfManager)).toBeUndefined();
		delete workspace.registerTimelineProvider;
		expect(registerOptionalShelfTimelineProvider(repoManager, shelfManager)).toBeUndefined();
	});

	it('covers edge-case branches across Blame, CommitTool, GitLog, Shelf, Branches, PartialChunk, Guard & Integrations', async () => {
		// 1. Blame relative ages (uncommitted, secs, mins, days, months, years) + disabled inline + no repo
		const now = Math.floor(Date.now() / 1000);
		const setDecorations = vi.fn();
		const makeEditor = (line: number, scheme = 'file') => ({
			document: {
				uri: scheme === 'file' ? vscode.Uri.file('/repo/src/ages.ts') : vscode.Uri.file('/repo/src/ages.ts').with({ scheme }),
				lineCount: 10
			},
			selection: new vscode.Selection(line, 0, line, 0),
			setDecorations
		}) as unknown as vscode.TextEditor;

		vi.spyOn(gitCli, 'getFileBlame').mockResolvedValue([
			{ lineNumber: 1, hash: '0000000000000000000000000000000000000000', shortHash: '0000000', author: 'Not Committed Yet', authorEmail: '', authorTimestampSec: 0, summary: 'WIP' },
			{ lineNumber: 2, hash: '1111111111111111111111111111111111111111', shortHash: '1111111', author: 'A', authorEmail: '<a@b>', authorTimestampSec: now - 10, summary: 'x'.repeat(70) },
			{ lineNumber: 3, hash: '2222222222222222222222222222222222222222', shortHash: '2222222', author: 'A', authorEmail: '<a@b>', authorTimestampSec: now - 300, summary: 'mins' },
			{ lineNumber: 4, hash: '3333333333333333333333333333333333333333', shortHash: '3333333', author: 'A', authorEmail: '<a@b>', authorTimestampSec: now - 86400 * 5, summary: 'days' },
			{ lineNumber: 5, hash: '4444444444444444444444444444444444444444', shortHash: '4444444', author: 'A', authorEmail: '<a@b>', authorTimestampSec: now - 86400 * 90, summary: 'months' },
			{ lineNumber: 6, hash: '5555555555555555555555555555555555555555', shortHash: '5555555', author: 'A', authorEmail: '<a@b>', authorTimestampSec: now - 86400 * 400, summary: 'years' }
		]);
		for (let line = 0; line < 7; line++) {
			await blameController.updateInlineBlameForEditor(makeEditor(line));
		}
		await blameController.updateInlineBlameForEditor(makeEditor(0, 'untitled'));
		vi.spyOn(repoManager, 'getRepositoryForUri').mockReturnValueOnce(undefined);
		await blameController.updateInlineBlameForEditor(makeEditor(0));
		expect(setDecorations).toHaveBeenCalled();

		// 2. CommitToolViewProvider alternate & error branches
		vi.spyOn(scmProvider, 'getStagingMode').mockReturnValue('index');
		vi.spyOn(scmProvider, 'getLatestChanges').mockReturnValue([
			{
				repoRoot: '/repo', relativePath: 'src/staged.ts', uri: vscode.Uri.file('/repo/src/staged.ts'),
				indexStatus: 'M', workTreeStatus: '.', isConflicted: false, isUntracked: false, isStaged: true, isModifiedInWorkTree: false
			}
		]);
		vi.spyOn(gitCli, 'getCommitTemplate').mockResolvedValue('');
		vi.spyOn(gitCli, 'getOperationState').mockResolvedValue({ kind: 'merge', conflictCount: 1, label: 'Merge in progress' });
		vi.spyOn(gitCli, 'continueOperation').mockResolvedValue({ stdout: '', stderr: 'still conflicted', exitCode: 1 });
		vi.spyOn(gitCli, 'skipOperation').mockResolvedValue({ stdout: '', stderr: 'not supported', exitCode: 1 });
		vi.spyOn(gitCli, 'abortOperation').mockResolvedValue({ stdout: '', stderr: 'abort failed', exitCode: 1 });
		vi.spyOn(repoManager, 'discoverRepositories').mockResolvedValue(undefined);
		commitToolView.focus();
		const ctPanel = vi.mocked(vscode.window.createWebviewPanel).mock.results.at(-1)!.value;
		const fireCt = ctPanel.webview._fireMessage as (m: unknown) => void;
		fireCt({ type: 'openDiff', repoRoot: '/repo', relativePath: 'src/staged.ts' });
		fireCt({ type: 'fileAction', repoRoot: '/repo', relativePath: '', action: 'diff' });
		fireCt({ type: 'fileAction', repoRoot: '/repo', relativePath: 'src/staged.ts', action: 'moveChangelist' });
		fireCt({ type: 'fileAction', repoRoot: '/repo', relativePath: 'src/staged.ts', action: 'shelve' });
		fireCt({ type: 'operationAction', repoRoot: '/repo', action: 'merge' });
		fireCt({ type: 'operationAction', repoRoot: '/repo', action: 'continue' });
		fireCt({ type: 'operationAction', repoRoot: '/repo', action: 'skip' });
		fireCt({ type: 'operationAction', repoRoot: '/repo', action: 'abort' });
		fireCt({ type: 'loadTemplate', repoRoot: '/repo' });
		fireCt({ type: 'draft', repoRoot: '/other-repo', mode: 'index', files: ['a'] });
		fireCt({ type: 'commit', repoRoot: '/other-repo', stagingMode: 'index', selectedFiles: ['a'], message: 'x' });
		fireCt({ type: 'commit', repoRoot: '/repo', stagingMode: 'changelist', selectedFiles: ['a'], message: 'x' });
		await new Promise(r => setTimeout(r, 30));

		// Empty repo state
		vi.spyOn(repoManager, 'getActiveRepository').mockReturnValueOnce(undefined);
		commitToolView.focus();

		// 3. GitLogViewProvider alternate & error branches (gitlab/bitbucket/missing remote, operationAction, empty compare)
		vi.spyOn(gitCli, 'getCommitLog').mockResolvedValue([]);
		vi.spyOn(gitCli, 'getBranches').mockResolvedValue([]);
		vi.spyOn(gitCli, 'getCommitRangeChangedFiles').mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('bad ref'));
		await gitLogView.compareCommits('aaa1111', 'bbb2222');
		await gitLogView.compareCommits('aaa1111', 'bbb2222');

		const logPanel = vscode.window.createWebviewPanel('commitPro.logView', 'Commits', vscode.ViewColumn.Active);
		await gitLogView.deserializeWebviewPanel(logPanel, {});
		const fireLog = (logPanel.webview as unknown as { _fireMessage: (m: unknown) => void })._fireMessage;
		fireLog({ type: 'applyFilter', searchPattern: 'foo', searchMode: 'diff-string', isRegex: true, firstParent: true });
		fireLog({ type: 'applyFilter', searchPattern: 'bar', searchMode: 'diff-regex', firstParent: false });
		fireLog({ type: 'operationAction', action: 'merge' });
		fireLog({ type: 'operationAction', action: 'continue' });
		fireLog({ type: 'operationAction', action: 'skip' });
		fireLog({ type: 'operationAction', action: 'abort' });
		vi.spyOn(gitCli, 'bisectMark').mockResolvedValue({ stdout: '', stderr: 'bisect err', exitCode: 1 });
		fireLog({ type: 'bisectAction', verdict: 'bad' });
		fireLog({ type: 'bisectAction', verdict: 'skip' });

		vi.spyOn(gitCli, 'getRemoteWebUrl')
			.mockResolvedValueOnce({ baseUrl: 'https://gitlab.com/a/b', provider: 'gitlab' })
			.mockResolvedValueOnce({ baseUrl: 'https://bitbucket.org/a/b', provider: 'bitbucket' })
			.mockResolvedValueOnce(undefined)
			.mockResolvedValueOnce(undefined);
		fireLog({ type: 'commitAction', action: 'openRemote', hash: 'abcdef123456' });
		fireLog({ type: 'commitAction', action: 'copyRemoteUrl', hash: 'abcdef123456' });
		fireLog({ type: 'commitAction', action: 'openRemote', hash: 'abcdef123456' });
		fireLog({ type: 'commitAction', action: 'copyRemoteUrl', hash: 'abcdef123456' });

		// fixupCommit no changes + failed exit, autosquash blocked on protected branch + conflict
		vi.spyOn(scmProvider, 'getLatestChanges').mockReturnValueOnce([]);
		fireLog({ type: 'commitAction', action: 'fixupCommit', hash: 'abcdef123456' });
		vi.spyOn(gitCli, 'createFixupCommit').mockResolvedValueOnce({ stdout: '', stderr: 'fixup err', exitCode: 1 });
		fireLog({ type: 'commitAction', action: 'fixupCommit', hash: 'abcdef123456' });
		vi.spyOn(protectedGuard, 'canRewriteHistory').mockReturnValueOnce(false);
		fireLog({ type: 'commitAction', action: 'autosquashRebase', hash: 'abcdef123456' });
		vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce('Run Autosquash' as unknown as vscode.MessageItem);
		vi.spyOn(gitCli, 'autosquashRebase').mockResolvedValueOnce({ stdout: '', stderr: 'conflict', exitCode: 1 });
		fireLog({ type: 'commitAction', action: 'autosquashRebase', hash: 'abcdef123456' });
		vi.mocked(vscode.window.showInputBox).mockResolvedValueOnce('');
		vi.spyOn(gitCli, 'bisectStart').mockResolvedValueOnce({ stdout: '', stderr: 'bad ref', exitCode: 1 });
		fireLog({ type: 'commitAction', action: 'bisectStart', hash: 'abcdef123456' });
		await new Promise(r => setTimeout(r, 40));

		// 4. ShelfManager empty/cancel/preview-shelf/delete-pick branches
		expect(await shelfManager.getTotalItemCount()).toBeGreaterThanOrEqual(0);
		vi.spyOn(repoManager, 'getActiveRepository').mockReturnValueOnce(undefined);
		expect(await shelfManager.getTotalItemCount()).toBe(0);

		const shelfItem = new ShelfOrStashTreeItem('S1', vscode.TreeItemCollapsibleState.None, 'shelfEntry', {
			id: 's1', name: 'S1', createdAtIso: '2026-12-28', repoRoot: '/repo',
			baseCommitSha: 'abc1234', patchFilePath: '/repo/s1.patch', files: ['src/a.ts']
		});
		await shelfManager.previewShelfOrStashInteractive(shelfItem);
		expect(vscode.workspace.openTextDocument).toHaveBeenCalled();

		vi.spyOn(shelfManager, 'listShelfEntries').mockResolvedValueOnce([]);
		await shelfManager.deleteShelfEntry();
		vi.spyOn(gitCli, 'listStashes').mockResolvedValue([]);
		await shelfManager.applyStashInteractive();
		await shelfManager.dropStashInteractive();
		await shelfManager.branchFromStashInteractive();
		await shelfManager.previewShelfOrStashInteractive();

		// 5. PartialChunkService pure deletion, no-diff, quickdiff fallback & edge ranges
		const delPatch = buildPartialStagePatch('a.ts', ['one', 'two', 'three'], ['one', 'three'], 1, 1);
		expect(delPatch).toContain('-two');
		const insertSlicePatch = buildPartialStagePatch('a.ts', ['one'], ['one', 'add1', 'add2'], 1, 1);
		expect(insertSlicePatch).toContain('+add1');
		expect(insertSlicePatch).not.toContain('+add2');
		expect(buildPartialStagePatch('a.ts', ['same'], ['same'], 0, 0)).toBeUndefined();

		(vscode.window as { activeTextEditor: unknown }).activeTextEditor = undefined;
		await partialService.stageQuickDiffChange();
		await partialService.revertQuickDiffChange();
		await partialService.revertQuickDiffChange(
			vscode.Uri.file('/repo/src/a.ts'),
			[{ originalStartLineNumber: 1, originalEndLineNumber: 0, modifiedStartLineNumber: 1, modifiedEndLineNumber: 0 }],
			0
		);

		// 6. BranchWidgetService Smart Checkout pop-conflict, diffWorkingTree multi-diff, manageTags checkout/delete
		const br = {
			name: 'develop', isCurrent: false, isRemote: false, ahead: 0, behind: 0,
			lastCommitHash: '1234567', lastCommitSubject: 'dev', isProtected: false
		};
		vi.spyOn(gitCli, 'getBranches').mockResolvedValue([br]);
		vi.spyOn(gitCli, 'getWorkingTreeDiffFiles').mockResolvedValueOnce([{ status: 'M', relativePath: 'src/a.ts' }]);
		vi.mocked(vscode.window.showQuickPick)
			.mockResolvedValueOnce({ label: 'develop', branch: br } as unknown as vscode.QuickPickItem)
			.mockResolvedValueOnce({ label: 'Diff WT', id: 'diffWorkingTree' } as unknown as vscode.QuickPickItem);
		await branchWidget.showBranchesPopup();

		vi.spyOn(gitCli, 'listTags').mockResolvedValueOnce([]);
		vi.mocked(vscode.window.showQuickPick).mockResolvedValueOnce({ label: 'Tags', actionId: 'manageTags' } as unknown as vscode.QuickPickItem);
		await branchWidget.showBranchesPopup();

		vi.spyOn(gitCli, 'listTags').mockResolvedValue([{ name: 'v1.0', hash: 'abc', subject: 's', isAnnotated: false }]);
		vi.spyOn(gitCli, 'checkoutBranch').mockResolvedValue(undefined);
		vi.spyOn(gitCli, 'deleteTag').mockResolvedValue(undefined);
		for (const tagAct of ['checkout', 'deleteLocal', 'deleteBoth']) {
			vi.mocked(vscode.window.showQuickPick)
				.mockResolvedValueOnce({ label: 'Tags', actionId: 'manageTags' } as unknown as vscode.QuickPickItem)
				.mockResolvedValueOnce({ label: 'v1.0', tag: { name: 'v1.0', hash: 'abc', subject: 's', isAnnotated: false } } as unknown as vscode.QuickPickItem)
				.mockResolvedValueOnce({ label: tagAct, id: tagAct } as unknown as vscode.QuickPickItem);
			await branchWidget.showBranchesPopup();
		}
		expect(gitCli.deleteTag).toHaveBeenCalledTimes(2);

		// 7. NativeIntegrations negative/fallback branches
		const lensProvider = new ConflictCodeLensProvider();
		expect(lensProvider.provideCodeLenses({
			uri: vscode.Uri.file('/repo/clean.ts'),
			lineCount: 1,
			lineAt: () => ({ text: 'const ok = true;' })
		} as unknown as vscode.TextDocument)).toEqual([]);

		const termProvider = new GitTerminalLinkProvider(gitLogView);
		const full40Numeric = '1'.repeat(40);
		expect(termProvider.provideTerminalLinks({ line: `date 20261228 sha ${full40Numeric}`, terminal: {} as vscode.Terminal })).toHaveLength(1);

		const uriHandler = new CommitProUriHandler(gitLogView);
		await uriHandler.handleUri(vscode.Uri.parse('/unknown/route'));

		const diagCtrl = new SecretDiagnosticsController(repoManager);
		mockConfigStore.set('commitPro.qualityGates.checkSecrets', false);
		diagCtrl.scanDocument({ uri: vscode.Uri.file('/repo/x.ts'), getText: () => '', lineCount: 1, lineAt: () => ({ text: '' }) } as unknown as vscode.TextDocument);
		diagCtrl.scanDocument({ uri: vscode.Uri.file('/repo/x.ts').with({ scheme: 'untitled' }), getText: () => '', lineCount: 1, lineAt: () => ({ text: '' }) } as unknown as vscode.TextDocument);
		expect(diagCtrl.provideCodeActions({} as vscode.TextDocument, new vscode.Range(0, 0, 0, 0), { diagnostics: [] } as unknown as vscode.CodeActionContext)).toEqual([]);
		diagCtrl.dispose();

		// LM tools no-active-repo branches
		vi.mocked(vscode.lm.registerTool).mockClear();
		vi.spyOn(repoManager, 'getActiveRepository').mockReturnValue(undefined);
		const toolsNoRepo = registerCommitProLmTools(gitCli, repoManager, changelistStore, scmProvider, shelfManager);
		for (const [, tool] of vi.mocked(vscode.lm.registerTool).mock.calls) {
			const t = tool as vscode.LanguageModelTool<{ name: string; files: string[] }>;
			const res = await t.invoke({ input: { name: 'X', files: [] }, toolInvocationToken: undefined }, {} as vscode.CancellationToken);
			expect(res).toBeDefined();
		}
		toolsNoRepo.forEach(d => d.dispose());

		// 8. ProtectedBranchGuard cancelled multi-remote pick & GitCliService edge helpers
		vi.spyOn(gitCli, 'getRemotes').mockResolvedValue([
			{ name: 'origin', fetchUrl: 'https://github.com/halil07/vscode-commits.git', pushUrl: 'https://github.com/halil07/vscode-commits.git' },
			{ name: 'upstream', fetchUrl: 'u2', pushUrl: 'u2' }
		]);
		vi.mocked(vscode.window.showQuickPick).mockResolvedValueOnce(undefined);
		await protectedGuard.pushInteractive('/repo');

		const freshCli = new GitCliService();
		vi.spyOn(freshCli, 'getRemotes').mockResolvedValueOnce([
			{ name: 'origin', fetchUrl: 'https://github.com/halil07/vscode-commits.git', pushUrl: 'https://github.com/halil07/vscode-commits.git' }
		]).mockResolvedValueOnce([]);
		expect(await freshCli.getRemoteWebUrl('/repo')).toEqual({
			baseUrl: 'https://github.com/halil07/vscode-commits',
			provider: 'github'
		});
		expect(await freshCli.getRemoteWebUrl('/repo')).toBeUndefined();

		expect((await freshCli.continueOperation('/repo', 'none')).exitCode).toBe(0);
		expect((await freshCli.continueOperation('/repo', 'bisect')).exitCode).toBe(0);
		expect((await freshCli.skipOperation('/repo', 'merge')).exitCode).toBe(1);
		expect((await freshCli.abortOperation('/repo', 'none')).exitCode).toBe(0);
		vi.spyOn(freshCli, 'execGit').mockResolvedValue({ stdout: '', stderr: '', exitCode: 0 });
		expect((await freshCli.continueOperation('/repo', 'rebase')).exitCode).toBe(0);
		expect((await freshCli.skipOperation('/repo', 'rebase')).exitCode).toBe(0);
		expect((await freshCli.abortOperation('/repo', 'bisect')).exitCode).toBe(0);
		await freshCli.pushTag('/repo', 'v1.0.0');
		await freshCli.deleteTag('/repo', 'v1.0.0', true);
		expect(await freshCli.getCommitTemplate('/repo')).toBe('');
		freshCli.dispose();

		// 9. MessageDraft untrusted & empty-model branches
		(vscode.workspace as { isTrusted: boolean }).isTrusted = false;
		await expect(explainConflictWithAi('src/a.ts', ['a'], ['b'], ['c'])).rejects.toThrow();
		(vscode.workspace as { isTrusted: boolean }).isTrusted = true;
		vi.mocked(vscode.lm.selectChatModels).mockResolvedValueOnce([]);
		expect(await explainConflictWithAi('src/a.ts', ['a'], ['b'], ['c'])).toBeUndefined();
	});
});
