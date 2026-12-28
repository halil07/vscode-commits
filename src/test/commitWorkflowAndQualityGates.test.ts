import { JSDOM } from 'jsdom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as vscode from 'vscode';
import * as fs from 'fs/promises';
import { GitCliService } from '../core/gitCliService';
import { RepositoryManager } from '../modules/repository/repositoryManager';
import { ChangelistStore } from '../modules/changelist/changelistStore';
import { CommitProScmProvider } from '../modules/changelist/scmProvider';
import { ProtectedBranchGuard } from '../modules/audit/protectedBranchGuard';
import { QualityGatesService } from '../modules/commit/qualityGatesService';
import { CommitWorkflowService } from '../modules/commit/commitWorkflowService';
import { CommitToolViewProvider } from '../modules/commit/commitToolViewProvider';

vi.mock('fs/promises', () => ({
	access: vi.fn(async () => undefined),
	readFile: vi.fn(async () => 'const x = 1;\n// TODO: refactor this\n'),
	writeFile: vi.fn(async () => undefined)
}));

describe('QualityGatesService, CommitWorkflowService & CommitToolViewProvider', () => {
	let gitCli: GitCliService;
	let repoManager: RepositoryManager;
	let changelistStore: ChangelistStore;
	let scmProvider: CommitProScmProvider;
	let protectedGuard: ProtectedBranchGuard;
	let qualityGates: QualityGatesService;
	let commitWorkflow: CommitWorkflowService;
	let commitToolView: CommitToolViewProvider;

	beforeEach(() => {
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
		qualityGates = new QualityGatesService();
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

		vi.spyOn(repoManager, 'getRepositories').mockReturnValue([
			{
				rootPath: '/repo',
				rootUri: vscode.Uri.file('/repo'),
				name: 'repo',
				isExplicitMapping: false,
				isSubmodule: false,
				currentBranch: 'feature/test',
				ahead: 0,
				behind: 0,
				isDetachedHead: false
			}
		]);
		vi.spyOn(repoManager, 'getActiveRepository').mockReturnValue(repoManager.getRepositories()[0]);
	});

	it('executes command-backed organize imports', async () => {
		const doc = { isDirty: true, lineCount: 1, lineAt: () => ({ text: '' }), save: vi.fn().mockResolvedValue(true) } as unknown as vscode.TextDocument;
		vi.mocked(vscode.workspace.openTextDocument).mockResolvedValueOnce(doc);
		const execute = vi.mocked(vscode.commands.executeCommand);
		execute.mockResolvedValueOnce([{ title: 'Organize', command: 'qa.organize', arguments: ['fixture'] }]);
		await qualityGates['optimizeImportsIfSupported'](vscode.Uri.file('/repo/a.ts'));
		expect(execute).toHaveBeenCalledWith('vscode.executeCodeActionProvider', expect.anything(), expect.anything(), vscode.CodeActionKind.SourceOrganizeImports.value, 1);
		expect(execute).toHaveBeenCalledWith('qa.organize', 'fixture');
		expect(doc.save).toHaveBeenCalled();
	});

	it('uses only the index from Source Control and retains the message if the commit fails', async () => {
		const source = vscode.scm.createSourceControl('commitPro', 'CommitLoom', vscode.Uri.file('/repo'));
		const commit = vi.spyOn(gitCli, 'commit').mockResolvedValue('done');
		vi.spyOn(scmProvider, 'getStagingMode').mockReturnValue('changelist');
		vi.spyOn(scmProvider, 'getSourceControl').mockReturnValue(source);
		const submit = () => commitWorkflow.commitInteractive(false, '/repo', true);
		await submit();
		source.inputBox.value = 'fix: stage just this change';
		await submit();
		expect(commit).not.toHaveBeenCalled();
		const staged = [{
			repoRoot: '/repo', uri: vscode.Uri.file('/repo/src/index.ts'), relativePath: 'src/index.ts',
			isStaged: true, isConflicted: false, isUntracked: false, isModifiedInWorkTree: true,
			indexStatus: 'M' as const, workTreeStatus: 'M' as const
		}];
		vi.spyOn(scmProvider, 'getLatestChanges').mockReturnValue(staged);
		vi.spyOn(gitCli, 'getRepositoryStatus').mockResolvedValue({
			branch: 'feature/test', ahead: 0, behind: 0, isDetached: false, changes: staged
		});
		vi.spyOn(qualityGates, 'runPreCommitQualityGates').mockResolvedValue({
			proceed: true, summary: { passed: true, warnings: [], errors: [], todoItems: [] }
		});
		commit.mockRejectedValueOnce(new Error('hook rejected'));
		await submit();
		expect(source.inputBox.value).toBe('fix: stage just this change');
		expect(source.inputBox.enabled).toBe(true);
		await submit();
		expect(commit).toHaveBeenCalledWith('/repo', expect.objectContaining({ message: 'fix: stage just this change' }));
		expect(source.inputBox.value).toBe('');
		expect(qualityGates.runPreCommitQualityGates).toHaveBeenCalledWith('/repo', ['src/index.ts'], expect.anything(), true);
	});
    it('defers stale diagnostics after pre-commit edits', async () => {
		let content = 'before';
		const doc = { getText: () => content } as vscode.TextDocument;
		vi.mocked(vscode.workspace.openTextDocument).mockResolvedValueOnce(doc).mockResolvedValueOnce(doc);
		vi.spyOn(qualityGates as unknown as { optimizeImportsIfSupported: () => Promise<void> }, 'optimizeImportsIfSupported').mockImplementation(async () => { content = 'after'; });
		const diagnostics = vi.mocked(vscode.languages.getDiagnostics as (uri: vscode.Uri) => vscode.Diagnostic[]);
		diagnostics.mockReset().mockReturnValue([]);
		vi.mocked(vscode.window.showWarningMessage).mockClear();
		const options = { message: 'test', amend: false, signOff: false, gpgSign: false, runGitHooks: true, reformatCode: false, optimizeImports: true, analyzeCode: true, checkTodo: false, checkSecrets: false };
		const first = await qualityGates.runPreCommitQualityGates('/repo', ['src/a.ts'], options);
		expect(first.proceed).toBe(false);
		expect(diagnostics).not.toHaveBeenCalled();
		expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(expect.stringContaining('Diagnostics may be out of date'), { modal: true });
		const retry = await qualityGates.runPreCommitQualityGates('/repo', ['src/a.ts'], options);
		expect(retry.proceed).toBe(true);
		expect(diagnostics).toHaveBeenCalled();
	});
	it('runs Pre-Commit Quality Gates: proceed & cancel paths for diagnostics and TODOs', async () => {
		const getDiagnosticsMock = vi.mocked(
			vscode.languages.getDiagnostics as unknown as (uri: vscode.Uri) => vscode.Diagnostic[]
		);
		getDiagnosticsMock.mockReturnValueOnce([
			{
				severity: vscode.DiagnosticSeverity.Error,
				message: 'Type error on line 2',
				range: new vscode.Range(1, 0, 1, 10)
			} as unknown as vscode.Diagnostic,
			{
				severity: vscode.DiagnosticSeverity.Warning,
				message: 'Unused var',
				range: new vscode.Range(0, 0, 0, 5)
			} as unknown as vscode.Diagnostic
		]);

		vi.mocked(vscode.window.showWarningMessage)
			.mockResolvedValueOnce('Commit Anyway' as unknown as vscode.MessageItem)
			.mockResolvedValueOnce('Commit Anyway' as unknown as vscode.MessageItem);

		const res = await qualityGates.runPreCommitQualityGates('/repo', ['src/a.ts'], {
			message: 'feat: gate test',
			amend: false,
			signOff: false,
			gpgSign: false,
			runGitHooks: true,
			reformatCode: true,
			optimizeImports: true,
			analyzeCode: true,
			checkTodo: true
		});

		expect(res.proceed).toBe(true);
		expect(res.summary.errors.length).toBe(1);
		expect(res.summary.warnings.length).toBe(1);
		expect(res.summary.todoItems.length).toBe(1);
		expect(fs.readFile).toHaveBeenCalled();

		// Cancel on diagnostic error
		getDiagnosticsMock.mockReturnValueOnce([
			{
				severity: vscode.DiagnosticSeverity.Error,
				message: 'Fatal error',
				range: new vscode.Range(0, 0, 0, 5)
			} as unknown as vscode.Diagnostic
		]);
		vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce('Cancel' as unknown as vscode.MessageItem);
		const cancelledDiag = await qualityGates.runPreCommitQualityGates('/repo', ['src/a.ts'], {
			message: 'feat: cancel diag',
			amend: false,
			signOff: false,
			gpgSign: false,
			runGitHooks: true,
			reformatCode: false,
			optimizeImports: false,
			analyzeCode: true,
			checkTodo: false
		});
		expect(cancelledDiag.proceed).toBe(false);

		// Cancel on TODO item
		vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce('Cancel' as unknown as vscode.MessageItem);
		const cancelledTodo = await qualityGates.runPreCommitQualityGates('/repo', ['src/a.ts'], {
			message: 'feat: cancel todo',
			amend: false,
			signOff: false,
			gpgSign: false,
			runGitHooks: true,
			reformatCode: false,
			optimizeImports: false,
			analyzeCode: false,
			checkTodo: true
		});
		expect(cancelledTodo.proceed).toBe(false);

		// Missing file skips gracefully
		vi.mocked(fs.access).mockRejectedValueOnce(new Error('deleted'));
		const deletedRes = await qualityGates.runPreCommitQualityGates('/repo', ['src/deleted.ts'], {
			message: 'feat: deleted',
			amend: false,
			signOff: false,
			gpgSign: false,
			runGitHooks: true,
			reformatCode: true,
			optimizeImports: true,
			analyzeCode: true,
			checkTodo: true
		});
		expect(deletedRes.proceed).toBe(true);
	});

	it('executes commit workflow across changelist/index modes, error paths, and undoLastCommitInteractive', async () => {
		vi.spyOn(gitCli, 'commit').mockResolvedValue('committed');
		vi.spyOn(gitCli, 'undoLastCommit').mockResolvedValue(undefined);
		vi.spyOn(gitCli, 'getLastCommitMessage').mockResolvedValue('feat: previous commit');
		vi.spyOn(scmProvider, 'refreshRepository').mockResolvedValue(undefined);
		vi.spyOn(protectedGuard, 'pushInteractive').mockResolvedValue(undefined);

		const baseOpts = {
			message: 'feat: new module',
			amend: false,
			signOff: true,
			gpgSign: false,
			runGitHooks: true,
			reformatCode: false,
			optimizeImports: false,
			analyzeCode: false,
			checkTodo: false
		};

		// Empty message should warn and return false
		expect(await commitWorkflow.executeCommit('/repo', { ...baseOpts, message: '   ' })).toBe(false);
		for (const message of ['feat: ', 'fix(scope)!:', 'docs:\n\nbody']) {
			expect(await commitWorkflow.executeCommit('/repo', { ...baseOpts, message }, ['src/a.ts'])).toBe(false);
		}

		// No files in active changelist and not amend -> returns false
		expect(await commitWorkflow.executeCommit('/repo', baseOpts)).toBe(false);

		// Amend blocked on protected branch
		vi.spyOn(protectedGuard, 'canRewriteHistory').mockReturnValueOnce(false);
		expect(await commitWorkflow.executeCommit('/repo', { ...baseOpts, amend: true }, ['src/a.ts'])).toBe(false);

		// Clearing every checkbox must never fall back to the active list.
		changelistStore.getActiveChangelist('/repo').files.push('other.ts');
		expect(await commitWorkflow.executeCommit('/repo', baseOpts, [])).toBe(false);
		expect(gitCli.commit).not.toHaveBeenCalled();

		// Index mode commits exactly what Git has staged.
		vi.spyOn(scmProvider, 'getStagingMode').mockReturnValueOnce('index');
		const changes = [
			{
				repoRoot: '/repo',
				relativePath: 'src/staged.ts',
				uri: vscode.Uri.file('/repo/src/staged.ts'),
				indexStatus: 'M',
				workTreeStatus: '.',
				isConflicted: false,
				isUntracked: false,
				isStaged: true,
				isModifiedInWorkTree: false
			}
		] as const;
		vi.spyOn(scmProvider, 'getLatestChanges').mockReturnValue([...changes]);
		vi.spyOn(gitCli, 'getRepositoryStatus').mockResolvedValue({
			branch: 'feature/test', ahead: 0, behind: 0, isDetached: false, changes: [...changes]
		});
		expect(await commitWorkflow.executeCommit('/repo', baseOpts)).toBe(true);
		expect(gitCli.commit).toHaveBeenCalledWith('/repo', baseOpts);
		vi.mocked(scmProvider.getStagingMode).mockReturnValueOnce('index');
		expect(await commitWorkflow.executeCommit('/repo', baseOpts, [])).toBe(false);

		// Commit with pushAfterCommit
		const ok = await commitWorkflow.executeCommit('/repo', { ...baseOpts, pushAfterCommit: true }, ['src/a.ts']);
		expect(ok).toBe(true);
		expect(commitWorkflow.getRecentCommitMessages()).toContain('feat: new module');

		// CLI failure handled gracefully
		vi.spyOn(gitCli, 'commit').mockRejectedValueOnce(new Error('hook failed'));
		expect(await commitWorkflow.executeCommit('/repo', baseOpts, ['src/a.ts'])).toBe(false);

		// commitInteractive when inputBox is empty (prompts showInputBox)
		scmProvider.setInputBoxValue('/repo', '');
		changelistStore.getActiveChangelist('/repo').files.push('src/a.ts');
		vi.mocked(vscode.window.showInputBox).mockResolvedValueOnce('feat: prompted commit');
		await commitWorkflow.commitInteractive(false);

		// undoLastCommitInteractive
		vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce('Undo Commit' as unknown as vscode.MessageItem);
		await commitWorkflow.undoLastCommitInteractive();
		expect(gitCli.undoLastCommit).toHaveBeenCalledWith('/repo');
	});

	it('resolves CommitToolViewProvider webview and handles messages', async () => {
		const msgEmitter = new vscode.EventEmitter<unknown>();
		const postMessage = vi.fn(async () => true);
		const mockWebviewView = {
			webview: {
				cspSource: 'vscode-webview:',
				options: {},
				html: '',
				postMessage,
				onDidReceiveMessage: msgEmitter.event
			},
			reveal: vi.fn(), onDidDispose: vi.fn(), dispose: vi.fn()
		} as unknown as vscode.WebviewPanel;

		vi.spyOn(scmProvider, 'refreshRepository').mockResolvedValue(undefined);
		vi.spyOn(gitCli, 'getLastCommitMessage').mockResolvedValue('feat: last msg');
		vi.spyOn(commitWorkflow, 'executeCommit').mockResolvedValue(true);

		vi.mocked(vscode.window.createWebviewPanel).mockReturnValueOnce(mockWebviewView);
		commitToolView.focus();
		msgEmitter.fire({ type: 'ready' });
		msgEmitter.fire({ type: 'setActiveChangelist', changelistId: 'default-changes' });
		msgEmitter.fire({ type: 'newChangelist' });
		msgEmitter.fire({ type: 'openDiff', relativePath: 'src/a.ts' });
		msgEmitter.fire({ type: 'loadLastMessage' });
		msgEmitter.fire({
			type: 'commit',
			message: 'feat: from webview', repoRoot: '/repo', stagingMode: 'changelist',
			selectedFiles: ['src/a.ts'],
			amend: false
		});

		await new Promise(r => setTimeout(r, 20));
		expect(postMessage).toHaveBeenCalledWith({ type: 'commitSucceeded', repoRoot: '/repo' });
		commitToolView.dispose();
	});

	it('preserves choices and drafts, renders literal paths and prevents duplicate submits', () => {
		commitToolView.focus();
		const view = vi.mocked(vscode.window.createWebviewPanel).mock.results.at(-1)!.value;
		const api = { postMessage: vi.fn(), setState: vi.fn(), getState: vi.fn() };
		const dom = new JSDOM(view.webview.html, {
			runScripts: 'dangerously',
			beforeParse(window) { Object.assign(window, { acquireVsCodeApi: () => api }); }
		});
		const win = dom.window;
		const input = (id: string) => win.document.getElementById(id) as HTMLInputElement;
		const send = (data: unknown) => win.dispatchEvent(new win.MessageEvent('message', { data }));
		const file = 'şube <b>test</b> "x"';
		const state = {
			type: 'state', repoRoot: '/repo', repoName: 'repo', branch: 'test', stagingMode: 'changelist',
			changelists: [{ id: 'a', name: 'Changes', isActive: true, files: [file] }],
			untracked: ['new'], qualityGates: { analyzeCode: true }, staged: ['part.ts']
		};
		send(state);
		expect(win.document.querySelector('.file-name')?.textContent).toBe(file);
		expect(input('allFiles').indeterminate).toBe(true);
		input('commitMsg').value = 'draft';
		input('commitMsg').dispatchEvent(new win.Event('input'));
		input('gateAnalyze').click();
		input('allFiles').click();
		input('allFiles').click();
		send(state);
		expect(input('gateAnalyze').checked).toBe(false);
		expect(input('commitBtn').disabled).toBe(true);
		input('allFiles').click();
		input('commitBtn').click();
		input('commitPushBtn').click();
		expect(api.postMessage).toHaveBeenCalledTimes(2); // ready + commit
		expect(api.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ selectedFiles: [file, 'new'] }));
		send({ type: 'commitFailed' });
		expect(input('commitBtn').disabled).toBe(false);
		send({ ...state, repoRoot: '/other' });
		expect(input('commitMsg').value).toBe('');
		send({ ...state, stagingMode: 'index' });
		expect(input('commitMsg').value).toBe('draft');
		expect(input('allFiles').disabled).toBe(true);
		input('commitMsg').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true }));
		expect(api.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ selectedFiles: ['part.ts'] }));
		send({ type: 'commitSucceeded', repoRoot: '/repo' });
		expect(input('commitMsg').value).toBe('');
		dom.window.close();
	});

	it('stops if the index changes during checks and distinguishes a push error from a failed commit', async () => {
		const options = {
			message: 'fix', amend: false, signOff: false, gpgSign: false, runGitHooks: true,
			optimizeImports: false, reformatCode: false, analyzeCode: false, checkTodo: false
		};
		const commit = vi.spyOn(gitCli, 'commit').mockResolvedValue('ok');
		vi.spyOn(scmProvider, 'getStagingMode').mockReturnValueOnce('index');
		vi.spyOn(scmProvider, 'getLatestChanges').mockReturnValue([{
			repoRoot: '/repo', relativePath: 'a', uri: vscode.Uri.file('/repo/a'), indexStatus: 'M',
			workTreeStatus: 'M', isConflicted: false, isUntracked: false, isStaged: true, isModifiedInWorkTree: true
		}]);
		vi.spyOn(gitCli, 'getRepositoryStatus').mockResolvedValue({
			branch: 'test', ahead: 0, behind: 0, isDetached: false, changes: []
		});
		expect(await commitWorkflow.executeCommit('/repo', options, ['a'])).toBe(false);
		expect(commit).not.toHaveBeenCalled();
		vi.spyOn(protectedGuard, 'pushInteractive').mockRejectedValue(new Error('offline'));
		expect(await commitWorkflow.executeCommit('/repo', { ...options, pushAfterCommit: true }, ['a'])).toBe(true);
		expect(commit).toHaveBeenCalledTimes(1);
		expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(expect.stringContaining('offline'));
	});
});
