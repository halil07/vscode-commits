import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as vscode from 'vscode';
import { ChangelistStore } from '../modules/changelist/changelistStore';
import { CommitProScmProvider } from '../modules/changelist/scmProvider';
import { PartialChunkService } from '../modules/changelist/partialChunkService';
import { GitCliService } from '../core/gitCliService';
import { RepositoryManager } from '../modules/repository/repositoryManager';
import { chooseSourceControl, offerSourceControl, RepositorySourceControl } from '../modules/changelist/repositorySourceControl';
import { GitFileChange } from '../core/types';
import { mockConfigStore } from './__mocks__/vscode';

describe('ChangelistStore, CommitProScmProvider & PartialChunkService', () => {
	let gitCli: GitCliService;
	let repoManager: RepositoryManager;
	let changelistStore: ChangelistStore;
	let scmProvider: CommitProScmProvider;
	let partialService: PartialChunkService;
	let mementoState: Record<string, unknown>;

	beforeEach(() => {
		mementoState = {
			'commitPro.changelistsByRepo': {
				'/saved-repo': [
					{
						id: 'default-changes',
						name: 'Changes',
						comment: '',
						isActive: true,
						isDefault: true,
						files: ['saved.ts']
					}
				]
			}
		};
		const mockMemento: vscode.Memento = {
			keys: () => Object.keys(mementoState),
			get: <T>(key: string, defaultValue?: T): T => (mementoState[key] as T) ?? (defaultValue as T),
			update: vi.fn(async (key: string, value: unknown) => {
				mementoState[key] = value;
			})
		};

		gitCli = new GitCliService();
		repoManager = new RepositoryManager(gitCli);
		changelistStore = new ChangelistStore(mockMemento);
		scmProvider = new CommitProScmProvider(gitCli, repoManager, changelistStore);
		partialService = new PartialChunkService(gitCli, repoManager, changelistStore, scmProvider);

		vi.spyOn(repoManager, 'getRepositories').mockReturnValue([
			{
				rootPath: '/repo',
				rootUri: vscode.Uri.file('/repo'),
				name: 'repo',
				isExplicitMapping: false,
				isSubmodule: false,
				currentBranch: 'main',
				ahead: 0,
				behind: 0,
				isDetachedHead: false
			}
		]);
		vi.spyOn(repoManager, 'getActiveRepository').mockReturnValue(repoManager.getRepositories()[0]);
		vi.spyOn(repoManager, 'getRepositoryForUri').mockReturnValue(repoManager.getRepositories()[0]);
	});

	it('manages Changelist lifecycle: default list, create, activate, move files, reconcile, delete active', async () => {
		expect(changelistStore.getChangelists('/saved-repo')[0].files).toContain('saved.ts');

		const initial = changelistStore.getChangelists('/repo');
		expect(initial.length).toBe(1);
		expect(initial[0].isDefault).toBe(true);

		const featList = await changelistStore.createChangelist('/repo', 'Feature-UI', 'UI work', true);
		expect(changelistStore.getActiveChangelist('/repo').id).toBe(featList.id);

		await changelistStore.reconcileChanges('/repo', [
			{
				repoRoot: '/repo',
				relativePath: 'src/a.ts',
				uri: vscode.Uri.file('/repo/src/a.ts'),
				indexStatus: 'M',
				workTreeStatus: '.',
				isConflicted: false,
				isUntracked: false,
				isStaged: true,
				isModifiedInWorkTree: false
			}
		]);

		await changelistStore.moveFilesToChangelist('/repo', ['src/a.ts'], 'non-existent-id');
		await changelistStore.moveFilesToChangelist('/repo', ['src/a.ts'], featList.id);

		// Delete active changelist restores active flag to default list
		await changelistStore.deleteChangelist('/repo', featList.id);
		expect(changelistStore.getActiveChangelist('/repo').id).toBe('default-changes');
		changelistStore.dispose();
	});

	it('syncs repositories, removes stale repos, toggles staging mode, and provides original content', async () => {
		vi.spyOn(gitCli, 'getRepositoryStatus').mockResolvedValue({
			branch: 'main',
			upstream: 'origin/main',
			ahead: 1,
			behind: 0,
			isDetached: false,
			changes: [
				{
					repoRoot: '/repo',
					relativePath: 'src/index.ts',
					uri: vscode.Uri.file('/repo/src/index.ts'),
					indexStatus: 'M',
					workTreeStatus: 'M',
					isConflicted: false,
					isUntracked: false,
					isStaged: true,
					isModifiedInWorkTree: true
				}
			]
		});

		await scmProvider.syncAllRepositories();
		expect(scmProvider.getLatestChanges('/repo').length).toBe(1);

		// Sync when repositories list is empty -> disposes removed repo context
		vi.spyOn(repoManager, 'getRepositories').mockReturnValueOnce([]);
		await scmProvider.syncAllRepositories();

		await scmProvider.toggleStagingModeInteractive();
		await scmProvider.toggleStagingModeInteractive();

		vi.spyOn(gitCli, 'showFileAtRevision').mockResolvedValue('original-head-content');
		const origUri = scmProvider.provideOriginalResource(vscode.Uri.file('/repo/src/index.ts'));
		expect(await scmProvider.provideTextDocumentContent(origUri)).toBe('original-head-content');

		const revUri = scmProvider.createRevisionUri('/repo', 'src/index.ts', 'abcdef1');
		expect(revUri.path.endsWith('src/index.ts')).toBe(true);
		expect(await scmProvider.provideTextDocumentContent(revUri)).toBe('original-head-content');

		vi.spyOn(gitCli, 'showFullCommit').mockResolvedValueOnce('diff --git full');
		const fullDiffUri = scmProvider.createPatchUri('/repo', 'commit-abcdef1.diff', 'abcdef1', false);
		expect(await scmProvider.provideTextDocumentContent(fullDiffUri)).toBe('diff --git full');

		vi.spyOn(gitCli, 'formatCommitPatch').mockResolvedValueOnce('From abcdef1');
		const formatPatchUri = scmProvider.createPatchUri('/repo', 'abcdef1.patch', 'abcdef1', true);
		expect(await scmProvider.provideTextDocumentContent(formatPatchUri)).toBe('From abcdef1');

		// Invalid query returns empty string
		expect(await scmProvider.provideTextDocumentContent(vscode.Uri.file('/invalid'))).toBe('');

		await scmProvider.openFileDiff(vscode.Uri.file('/repo/src/index.ts'));
		scmProvider.dispose();
	});

	it('executes PartialChunkService: editor missing warnings, rollback, stage, and moveResources', async () => {
		// When no active editor
		(vscode.window as { activeTextEditor: unknown }).activeTextEditor = undefined;
		await partialService.rollbackSelectedLines();
		await partialService.stageSelectedLines();
		await partialService.moveResourcesToChangelistInteractive();

		const replaceMock = vi.fn();
		(vscode.window as { activeTextEditor: unknown }).activeTextEditor = {
			document: {
				uri: vscode.Uri.file('/repo/src/index.ts'),
				getText: () => 'new-line-1\nnew-line-2\n',
				lineCount: 2,
				lineAt: () => ({ text: 'new-line-1' }),
				save: vi.fn(async () => true)
			},
			selection: new vscode.Selection(0, 0, 0, 10),
			edit: vi.fn(async (cb: (eb: { replace: typeof replaceMock }) => void) => {
				cb({ replace: replaceMock });
				return true;
			}),
			setDecorations: vi.fn()
		};

		// Empty headContent warns
		vi.spyOn(gitCli, 'showFileAtRevision').mockResolvedValueOnce('');
		await partialService.rollbackSelectedLines();

		vi.spyOn(gitCli, 'showFileAtRevision').mockResolvedValue('old-line-1\nold-line-2\n');
		vi.spyOn(gitCli, 'applyPatchToIndex').mockResolvedValueOnce(undefined);
		vi.spyOn(scmProvider, 'refreshRepository').mockResolvedValue(undefined);

		await partialService.rollbackSelectedLines();
		expect(replaceMock).toHaveBeenCalled();

		await partialService.stageSelectedLines();
		expect(gitCli.applyPatchToIndex).toHaveBeenCalled();

		// stageSelectedLines error path
		vi.spyOn(gitCli, 'applyPatchToIndex').mockRejectedValueOnce(new Error('patch error'));
		await partialService.stageSelectedLines();

		// Move to existing changelist using activeTextEditor fallback
		vi.mocked(vscode.window.showQuickPick).mockResolvedValueOnce({
			label: 'Changes',
			id: 'default-changes'
		} as unknown as vscode.QuickPickItem);
		await partialService.moveResourcesToChangelistInteractive();

		// Move to newly created changelist
		vi.mocked(vscode.window.showQuickPick).mockResolvedValueOnce({
			label: '$(add) Create New Changelist...',
			id: '__new__'
		} as unknown as vscode.QuickPickItem);
		vi.mocked(vscode.window.showInputBox).mockResolvedValueOnce('Hotfix-List');

		await partialService.moveResourcesToChangelistInteractive({
			resourceUri: vscode.Uri.file('/repo/src/index.ts')
		});
		expect(changelistStore.getActiveChangelist('/repo').name).toBe('Hotfix-List');
	});

	it('offers once for an undecided workspace and writes only after an explicit opt-in', async () => {
		const data = new Map<string, unknown>();
		const state: vscode.Memento = {
			keys: () => [...data.keys()],
			get: <T>(key: string, fallback?: T) => (data.get(key) ?? fallback) as T,
			update: async (key: string, value: unknown) => { data.set(key, value); }
		};
		const prompt = vi.mocked(vscode.window.showInformationMessage);
		prompt.mockClear();
		try {
			mockConfigStore.set('git.enabled', true);
			await offerSourceControl(state);
			expect(prompt).not.toHaveBeenCalled();
			mockConfigStore.delete('git.enabled');
			prompt.mockResolvedValueOnce(undefined);
			await offerSourceControl(state);
			await offerSourceControl(state);
			expect(prompt).toHaveBeenCalledOnce();
			expect(mockConfigStore.has('git.enabled')).toBe(false);
			data.clear();
			prompt.mockResolvedValueOnce('Use CommitLoom' as unknown as vscode.MessageItem);
			await offerSourceControl(state);
			expect(mockConfigStore.get('git.enabled')).toBe(false);
		} finally {
			mockConfigStore.delete('git.enabled');
		}
	});

	it('offers the workspace switch, respects cancellation and avoids duplicate SCM providers', async () => {
		const create = vi.mocked(vscode.scm.createSourceControl);
		create.mockClear();
		vi.spyOn(gitCli, 'getRepositoryStatus').mockResolvedValue({
			branch: 'main', ahead: 0, behind: 0, isDetached: false, changes: []
		});
		try {
			vi.mocked(vscode.window.showInformationMessage).mockResolvedValueOnce(undefined);
			await chooseSourceControl();
			expect(mockConfigStore.has('git.enabled')).toBe(false);
			await scmProvider.syncAllRepositories();
			expect(create).not.toHaveBeenCalled();
			vi.mocked(vscode.window.showInformationMessage).mockResolvedValueOnce('Use CommitLoom' as unknown as vscode.MessageItem);
			await chooseSourceControl();
			expect(mockConfigStore.get('git.enabled')).toBe(false);
			await scmProvider.syncAllRepositories();
			await scmProvider.syncAllRepositories();
			expect(create).toHaveBeenCalledTimes(1);
			const source = scmProvider.getSourceControl('/repo')!;
			expect(source.acceptInputCommand?.arguments).toEqual(['/repo']);
			vi.mocked(vscode.window.showInformationMessage).mockResolvedValueOnce('Use Built-in Git' as unknown as vscode.MessageItem);
			await chooseSourceControl();
			await scmProvider.syncAllRepositories();
			expect(source.dispose).toHaveBeenCalledOnce();
			expect(scmProvider.getSourceControl('/repo')).toBeUndefined();
		} finally {
			mockConfigStore.delete('git.enabled');
			scmProvider.dispose();
		}
	});

	it('shows both sides of a partial stage, rename, deletion, conflict and untracked files', async () => {
		const control = new RepositorySourceControl(vscode.Uri.file('/repo'), scmProvider.createRevisionUri.bind(scmProvider));
		const file = (name: string, overrides: Partial<GitFileChange>): GitFileChange => ({
			repoRoot: '/repo', uri: vscode.Uri.file('/repo/' + name), relativePath: name,
			indexStatus: '.', workTreeStatus: 'M', isStaged: false, isModifiedInWorkTree: true,
			isUntracked: false, isConflicted: false, ...overrides
		});
		const files = [
			file('both', { isStaged: true, indexStatus: 'M' }),
			file('new', { isUntracked: true, workTreeStatus: '?' }),
			file('moved', { isStaged: true, indexStatus: 'R', originalRelativePath: 'old', isModifiedInWorkTree: false }),
			file('deleted', { workTreeStatus: 'D' }),
			file('conflict', { isConflicted: true, workTreeStatus: 'U' }),
			file('added', { isStaged: true, indexStatus: 'A', isModifiedInWorkTree: false })
		];
		control.update(files);
		expect(control.source.count).toBe(6);
		const groups = vi.mocked(control.source.createResourceGroup).mock.results.map(r => r.value as vscode.SourceControlResourceGroup);
		const [merge, index, working, untracked] = groups.map(g => g.resourceStates);
		expect(merge[0].command?.command).toBe('commitPro.openThreeWayMerge');
		expect(untracked[0].command?.command).toBe('vscode.open');
		expect(index[0].command?.arguments?.[1]).toEqual(working[0].command?.arguments?.[0]);
		expect(JSON.parse(index[1].command?.arguments?.[0].query).relativePath).toBe('old');
		expect(await scmProvider.provideTextDocumentContent(working[1].command?.arguments?.[1])).toBe('');
		const original = control.source.quickDiffProvider!.provideOriginalResource!;
		const token = {} as vscode.CancellationToken;
		expect(original(files[0].uri, token)).toEqual(index[0].command?.arguments?.[1]);
		expect(original(vscode.Uri.file('/outside/file'), token)).toBeUndefined();
		expect(control.provideFileDecoration(files[4].uri)?.badge).toBe('!');
		expect(control.provideFileDecoration(files[1].uri)?.badge).toBe('U');
		control.update([files[1]]);
		expect(control.source.inputBox.placeholder).toContain('Stage files');
		control.update([]);
		expect(control.provideFileDecoration(files[1].uri)).toBeUndefined();
		expect(groups.every(g => g.hideWhenEmpty && !g.resourceStates.length)).toBe(true);
		control.dispose();
	});

	it('debounces independent repositories without dropping concurrent edits', async () => {
		vi.useFakeTimers();
		try {
			const [repo] = repoManager.getRepositories();
			const roots = [repo, { ...repo, rootPath: '/other', rootUri: vscode.Uri.file('/other') }];
			vi.mocked(repoManager.getRepositories).mockReturnValue(roots);
			const refresh = vi.spyOn(scmProvider, 'refreshRepository').mockResolvedValue(undefined);
			const watchers = vi.mocked(vscode.workspace.createFileSystemWatcher);
			watchers.mockClear();
			await scmProvider.syncAllRepositories();
			refresh.mockClear();
			for (const { value } of watchers.mock.results) {
				const handler = vi.mocked(value.onDidChange).mock.calls[0][0];
				handler(vscode.Uri.file('/file'));
				handler(vscode.Uri.file('/file'));
			}
			await vi.advanceTimersByTimeAsync(500);
			expect(refresh.mock.calls).toEqual([['/repo'], ['/other']]);
		} finally {
			scmProvider.dispose();
			vi.useRealTimers();
		}
	});
});
