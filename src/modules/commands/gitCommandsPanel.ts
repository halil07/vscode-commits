import { icon, webviewStyles } from '../../webview';
import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { GitCliService } from '../../core/gitCliService';
import { RepositoryManager } from '../repository/repositoryManager';
import { CommitProScmProvider } from '../changelist/scmProvider';
import { ProtectedBranchGuard } from '../audit/protectedBranchGuard';
import { buildCatalog, parseArguments } from './catalog';

export class GitCommandsPanel {
	constructor(
		private readonly context: vscode.ExtensionContext,
		private readonly git: GitCliService,
		private readonly repositories: RepositoryManager,
		private readonly scm: CommitProScmProvider,
		private readonly guard: ProtectedBranchGuard
	) {
		this.context.globalState?.setKeysForSync?.(['gitPins']);
	}

	public async open(): Promise<void> {
		const root =
			this.repositories.getActiveRepository()?.rootPath ?? vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
		if (!root) {
			vscode.window.showInformationMessage('Open a folder to use Git commands.');
			return;
		}
		const pagePath = join(this.context.extensionPath, 'resources', 'commands.html');
		const [help, installed, version, html] = await Promise.all([
			this.git.execGit(root, ['help', '-a', '--no-external-commands', '--no-aliases'], {
				allowNonZeroExit: true
			}),
			this.git.execGit(root, ['--list-cmds=main'], { allowNonZeroExit: true }),
			this.git.execGit(root, ['--version']),
			readFile(pagePath, 'utf8')
		]);
		const catalog = buildCatalog(help.stdout, installed.stdout);
		const panel = vscode.window.createWebviewPanel(
			'commitPro.commands',
			'Git Commands',
			vscode.ViewColumn.Active,
			{ enableScripts: true, localResourceRoots: [], retainContextWhenHidden: true }
		);
		const pinned = new Set(
			this.context.globalState.get<string[]>('gitPins', ['status', 'log', 'diff', 'stash'])
		);
		let running = false;
		panel.webview.onDidReceiveMessage(async (msg) => {
			if (msg.type === 'ready') {
				await panel.webview.postMessage({
					catalog,
					root,
					version: version.stdout.trim(),
					pinned: [...pinned]
				});
				return;
			}
			const item = catalog.find((c) => c.name === msg.name);
			if (!item) {
				return;
			}
			if (msg.type === 'docs') {
				await vscode.env.openExternal(vscode.Uri.parse('https://git-scm.com/docs/git-' + item.name));
			} else if (msg.type === 'pin') {
				if (!pinned.delete(item.name)) {
					pinned.add(item.name);
				}
				await this.context.globalState.update('gitPins', [...pinned]);
				await panel.webview.postMessage({ pinned: [...pinned] });
			} else if (msg.type === 'run' && item.available && !running && typeof msg.args === 'string') {
				running = true;
				let feedback = '';
				try {
					feedback = await this.run(root, item.name, msg.args);
				} catch (e) {
					feedback = e instanceof Error ? e.message : String(e);
				} finally {
					running = false;
					await panel.webview.postMessage({ feedback });
				}
			}
		});
		panel.webview.html = html
			.replaceAll('__NONCE__', randomBytes(18).toString('hex'))
			.replace('/* shared styles */', webviewStyles)
			.replace('<!-- terminal -->', icon('terminal'))
			.replace('<!-- play -->', icon('play'));
	}

	private async run(root: string, name: string, input: string): Promise<string> {
		if (!vscode.workspace.isTrusted) {
			return 'Git execution requires a trusted workspace.';
		}
		const args = parseArguments(input);
		const rewrite =
			name === 'rebase' ||
			(name === 'reset' && args.includes('--hard')) ||
			(name === 'commit' && args.includes('--amend')) ||
			(name === 'push' && args.some((a) => a.startsWith('--force') || a === '-f' || a.startsWith('+')));
		if (rewrite) {
			const { branch } = await this.git.getRepositoryStatus(root);
			if (!this.guard.canRewriteHistory(branch, 'git ' + name)) {
				return 'Blocked on ' + branch;
			}
		}
		const preview = ['git', name, ...args.map((a) => (!a || /[\s"']/.test(a) ? JSON.stringify(a) : a))].join(
			' '
		);
		const approved = await vscode.window.showWarningMessage(
			'Run git ' + name + '?',
			{
				modal: true,
				detail: [root, preview, 'This runs Git directly. Review all arguments and targets.'].join('\n\n')
			},
			'Run Git'
		);
		if (approved !== 'Run Git') {
			return 'Cancelled. No command ran.';
		}
		const invocation = randomBytes(12).toString('hex');
		const task = new vscode.Task(
			{ type: 'commitPro.git', name, invocation },
			vscode.TaskScope.Workspace,
			'git ' + name,
			'CommitLoom',
			new vscode.ProcessExecution('git', [name, ...args], { cwd: root }),
			[]
		);
		task.presentationOptions = { reveal: vscode.TaskRevealKind.Always, focus: true, echo: false };
		const end = vscode.tasks.onDidEndTask((e) => {
			if (e.execution.task === task || e.execution.task.definition.invocation === invocation) {
				end.dispose();
				void this.scm.refreshRepository(root);
			}
		});
		try {
			await vscode.tasks.executeTask(task);
		} catch (err) {
			end.dispose();
			throw err;
		}
		return 'Started git ' + name + '. See Terminal for output.';
	}
}
