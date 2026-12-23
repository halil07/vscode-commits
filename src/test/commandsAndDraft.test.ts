import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as vscode from 'vscode';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { buildCatalog, parseArguments } from '../modules/commands/catalog';
import { GitCommandsPanel } from '../modules/commands/gitCommandsPanel';
import { generateDraft, localDraft } from '../modules/commit/messageDraft';
import { GitCliService } from '../core/gitCliService';
import { GitFileChange } from '../core/types';
import { RepositoryManager } from '../modules/repository/repositoryManager';
import { CommitProScmProvider } from '../modules/changelist/scmProvider';
import { ProtectedBranchGuard } from '../modules/audit/protectedBranchGuard';

describe('Git Commands', () => {
	it('keeps the reference list unique, merges local commands and excludes help-only pages', () => {
		const catalog = buildCatalog(
			'   add   Add changes\nUser-facing repository, command and file interfaces\n   ignore   Ignore syntax',
			'add\nlocal-tool\ninvalid;name\n'
		);
		expect(catalog).toHaveLength(158);
		expect(new Set(catalog.map((c) => c.name)).size).toBe(catalog.length);
		expect(catalog.find((c) => c.name === 'add')).toMatchObject({
			available: true,
			description: 'Add changes'
		});
		expect(catalog.filter((c) => c.available).map((c) => c.name)).toEqual(['add', 'local-tool']);
		expect(buildCatalog('   log    View commits\n', '').find((c) => c.name === 'log')?.available).toBe(true);
	});

	it('parses quoted arguments as literal process arguments without a shell', () => {
		expect(parseArguments(' -m "hello world" -- "şube 1.txt" ')).toEqual([
			'-m',
			'hello world',
			'--',
			'şube 1.txt'
		]);
		expect(parseArguments("'' 'a b' C:\\tmp\\demo ; $(test)")).toEqual([
			'',
			'a b',
			'C:\\tmp\\demo',
			';',
			'$(test)'
		]);
		expect(parseArguments('"a\\"b"')).toEqual(['a"b']);
		expect(parseArguments('')).toEqual([]);
		expect(() => parseArguments("'unfinished")).toThrow('quoted');
		expect(() => parseArguments('a\nb')).toThrow('single line');
	});

	it('exposes searchable presets, disables missing tools and never executes on selection', () => {
		const api = { postMessage: vi.fn() };
		const dom = new JSDOM(readFileSync('resources/commands.html', 'utf8'), {
			runScripts: 'dangerously',
			beforeParse(window) {
				Object.assign(window, { acquireVsCodeApi: () => api });
			}
		});
		const win = dom.window;
		const element = (id: string) => win.document.getElementById(id) as HTMLInputElement;
		const catalog = buildCatalog('   status   <b>State</b>', 'status');
		win.dispatchEvent(
			new win.MessageEvent('message', {
				data: { catalog, root: '/repo', version: 'Git', pinned: ['status'] }
			})
		);
		expect(element('description').textContent).toBe('<b>State</b>');
		win.document.querySelector<HTMLButtonElement>('#examples button')!.click();
		expect(element('preview').textContent).toBe('git status --short --branch');
		expect(api.postMessage).toHaveBeenCalledTimes(1);
		element('run').click();
		expect(api.postMessage).toHaveBeenLastCalledWith({
			type: 'run',
			name: 'status',
			args: '--short --branch'
		});
		win.dispatchEvent(new win.MessageEvent('message', { data: { feedback: 'Done' } }));
		for (const query of ['git log', 'unknown command', 'status']) {
			element('search').value = query;
			element('search').dispatchEvent(new win.Event('input'));
			if (query === 'unknown command') {
				expect(element('empty').textContent).toContain('No matches');
			}
			if (query === 'git log') {
				expect(element('run').disabled).toBe(true);
			}
		}
		expect(element('args').value).toBe('');
		dom.window.close();
	});

	it('validates webview messages, confirms arguments and checks protected branches', async () => {
		const git = new GitCliService();
		vi.spyOn(git, 'execGit').mockResolvedValue({ stdout: 'status\npush', stderr: '', exitCode: 0 });
		vi.spyOn(git, 'getRepositoryStatus').mockResolvedValue({
			branch: 'main',
			ahead: 0,
			behind: 0,
			isDetached: false,
			changes: []
		});
		const guard = { canRewriteHistory: vi.fn(() => false) } as unknown as ProtectedBranchGuard;
		const context = {
			extensionPath: process.cwd(),
			globalState: { get: () => [], update: vi.fn() }
		} as unknown as vscode.ExtensionContext;
		const panel = new GitCommandsPanel(
			context,
			git,
			{ getActiveRepository: () => ({ rootPath: '/repo' }) } as RepositoryManager,
			{} as CommitProScmProvider,
			guard
		);
		await panel.open();
		const view = vi.mocked(vscode.window.createWebviewPanel).mock.results.at(-1)?.value.webview;
		view._fireMessage({ type: 'ready' });
		view._fireMessage({ type: 'pin', name: 'status' });
		view._fireMessage({ type: 'run', name: 'not-installed', args: '' });
		view._fireMessage({ type: 'run', name: 'push', args: '--force' });
		await vi.waitFor(() => expect(guard.canRewriteHistory).toHaveBeenCalled());
		expect(view.postMessage).toHaveBeenCalledWith({ feedback: 'Blocked on main' });
		vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce(undefined);
		view._fireMessage({ type: 'run', name: 'status', args: '--short' });
		await vi.waitFor(() =>
			expect(view.postMessage).toHaveBeenCalledWith({ feedback: 'Cancelled. No command ran.' })
		);
		git.dispose();
	});
});

describe('Commit message suggestions', () => {
	const file: GitFileChange = {
		repoRoot: '/repo',
		relativePath: 'src/main.ts',
		uri: vscode.Uri.file('/repo/src/main.ts'),
		indexStatus: 'M',
		workTreeStatus: 'M',
		isStaged: true,
		isModifiedInWorkTree: true,
		isConflicted: false,
		isUntracked: false
	};
	let git: GitCliService;
	const pick = (ai: boolean) =>
		vi.mocked(vscode.window.showQuickPick).mockResolvedValueOnce({ ai } as unknown as vscode.QuickPickItem);
	beforeEach(() => {
		vi.clearAllMocks();
		git = new GitCliService();
		vi.spyOn(git, 'getRepositoryStatus').mockResolvedValue({
			branch: 'topic',
			ahead: 0,
			behind: 0,
			isDetached: false,
			changes: [file, { ...file, relativePath: '.env' }, { ...file, relativePath: 'other.ts' }]
		});
		vi.spyOn(git, 'execGit').mockResolvedValue({ stdout: 'selected diff', stderr: '', exitCode: 0 });
	});
	it('creates local summaries without contacting a model', async () => {
		pick(false);
		expect(await generateDraft(git, '/repo', 'index', [file.relativePath])).toBe('Update src/main.ts');
		expect(localDraft([{ ...file, isUntracked: true, workTreeStatus: '?' }], 'changelist')).toBe(
			'Add src/main.ts'
		);
		expect(vscode.lm.selectChatModels).not.toHaveBeenCalled();
		await expect(generateDraft(git, '/repo', 'index', ['missing'])).rejects.toThrow('Refresh');
	});
	it('does not send without permission and falls back if no model is installed', async () => {
		pick(true);
		expect(await generateDraft(git, '/repo', 'index', [file.relativePath])).toBe('Update src/main.ts');
		const sendRequest = vi.fn();
		vi.mocked(vscode.lm.selectChatModels).mockResolvedValueOnce([
			{ sendRequest } as unknown as vscode.LanguageModelChat
		]);
		pick(true);
		expect(await generateDraft(git, '/repo', 'index', [file.relativePath])).toBeUndefined();
		expect(sendRequest).not.toHaveBeenCalled();
	});
	it('limits staged context to selected paths and returns an editable subject', async () => {
		pick(true);
		const sendRequest = vi.fn(async () => ({ text: ['Update ', 'the parser\nignored'] }));
		vi.mocked(vscode.lm.selectChatModels).mockResolvedValueOnce([
			{ sendRequest } as unknown as vscode.LanguageModelChat
		]);
		vi.mocked(vscode.window.showInformationMessage).mockResolvedValueOnce(
			'Send excerpt' as unknown as vscode.MessageItem
		);
		expect(await generateDraft(git, '/repo', 'index', [file.relativePath, '.env'])).toBe('Update the parser');
		const [, args, options] = vi.mocked(git.execGit).mock.calls[0];
		expect(args).toContain('--cached');
		expect(args.slice(args.indexOf('--') + 1)).toEqual([file.relativePath]);
		expect(options?.omitOutput).toBe(true);
		expect(JSON.stringify(sendRequest.mock.calls)).not.toContain('.env');
	});
});
