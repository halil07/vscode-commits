import { icon, webviewStyles, rebaseStyles } from '../../webview';
import * as vscode from 'vscode';
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs/promises';
import { GitCliService } from '../../core/gitCliService';
import { InteractiveRebaseEntry, RebaseAction } from '../../core/types';
import { CommitProScmProvider } from '../changelist/scmProvider';
import { RepositoryManager } from '../repository/repositoryManager';
import { ProtectedBranchGuard } from '../audit/protectedBranchGuard';

/**
 * Visual Interactive Rebase Console (`git rebase -i`).
 * Presents commits in a reorderable graphical table with color-coded action pills
 * (`pick`, `reword`, `edit`, `squash`, `fixup`, `drop`) and inline commit message rewording.
 */
export class InteractiveRebasePanel {
	constructor(
		private readonly gitCli: GitCliService,
		private readonly repoManager: RepositoryManager,
		private readonly scmProvider: CommitProScmProvider,
		private readonly protectedGuard: ProtectedBranchGuard
	) {}

	public async openInteractiveRebase(baseCommitSha?: string): Promise<void> {
		const repo = this.repoManager.getActiveRepository();
		if (!repo) {
			return;
		}

		if (!this.protectedGuard.canRewriteHistory(repo.currentBranch, 'Interactive Rebase')) {
			return;
		}

		const commits = await this.gitCli.getCommitLog(repo.rootPath, {
			branch: 'HEAD',
			maxCount: 30
		});

		if (commits.length < 2) {
			vscode.window.showWarningMessage('Need at least 2 commits in history to run Interactive Rebase.');
			return;
		}

		let selectedBase = baseCommitSha;
		if (!selectedBase) {
			const picked = await vscode.window.showQuickPick(
				commits.slice(0, -1).map(c => ({
					label: `${c.shortHash} — ${c.subject}`,
					description: c.authorName,
					hash: c.hash
				})),
				{ placeHolder: 'Interactively Rebase from Here (Select earliest commit to include)' }
			);
			if (!picked) {
				return;
			}
			selectedBase = picked.hash;
		}

		const targetIndex = commits.findIndex(c => c.hash === selectedBase || c.shortHash === selectedBase);
		if (targetIndex < 0 || !commits[targetIndex].parents.length ||
			commits.slice(0, targetIndex + 1).some(c => c.parents.length > 1)) {
			vscode.window.showWarningMessage('Select a recent linear range on this branch, excluding the root commit.');
			return;
		}
		const sliceCount = targetIndex + 1;
		const rebaseCommits: InteractiveRebaseEntry[] = commits
			.slice(0, sliceCount)
			.reverse()
			.map(c => ({
				hash: c.hash,
				shortHash: c.shortHash,
				author: c.authorName,
				dateIso: c.authorDateIso.slice(0, 10),
				subject: c.subject,
				action: 'pick' as RebaseAction
			}));

		const parentRef = `${rebaseCommits[0].hash}~1`;

		const panel = vscode.window.createWebviewPanel(
			'commitProInteractiveRebase',
			`Interactive Rebase (${repo.currentBranch})`,
			vscode.ViewColumn.Active,
			{ enableScripts: true }
		);

		panel.webview.html = this.getHtml(panel.webview, repo.currentBranch, rebaseCommits);

		panel.webview.onDidReceiveMessage(async msg => {
			if (msg.type === 'startRebase') {
				const entries = msg.entries as InteractiveRebaseEntry[];
				const head = await this.gitCli.getHeadCommitHash(repo.rootPath);
				const status = await this.gitCli.getRepositoryStatus(repo.rootPath);
				if (head !== commits[0].hash || status.branch !== repo.currentBranch ||
					!this.protectedGuard.canRewriteHistory(status.branch, 'Interactive Rebase')) {
					vscode.window.showWarningMessage('Branch or HEAD changed. Reopen the rebase panel.');
					panel.dispose();
					return;
				}
				await this.executeAutomatedInteractiveRebase(repo.rootPath, parentRef, entries);
				panel.dispose();
			} else if (msg.type === 'cancel') {
				panel.dispose();
			}
		});
	}

	private async executeAutomatedInteractiveRebase(
		repoRoot: string,
		parentRef: string,
		entries: InteractiveRebaseEntry[]
	): Promise<void> {
		const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'commit-pro-rebase-'));
		try {
			const todoLines: string[] = [];
			for (const entry of entries) {
				if (entry.action === 'reword') {
					const original = await this.gitCli.getCommitMessage(repoRoot, entry.hash);
					const message = original.replace(/^[^\r\n]*/, () => entry.subject.trim());
					const filename = 'commitloom-message-' + todoLines.length;
					await fs.writeFile(path.join(tmpDir, filename), message, 'utf8');
					todoLines.push('pick ' + entry.hash,
						'exec git commit --amend --allow-empty --only -F "$(git rev-parse --git-path rebase-merge)/' + filename + '"');
				} else {
					todoLines.push(entry.action + ' ' + entry.hash);
				}
			}
			await fs.writeFile(path.join(tmpDir, 'todo'), todoLines.join('\n') + '\n', 'utf8');

			// A later --continue has neither the initial process environment nor its temp directory.
			// Keep reword messages with Git's own per-worktree rebase state until finish/abort.
			const copyMessages = entries.some(entry => entry.action === 'reword')
				? 'cp "$COMMITPRO_TMP"/commitloom-message-* "$(git rev-parse --git-path rebase-merge)/" && '
				: '';
			const res = await this.gitCli.execGit(
				repoRoot,
				['rebase', '-i', parentRef],
				{
					env: {
						COMMITPRO_TMP: tmpDir.replace(/\\/g, '/'),
						GIT_SEQUENCE_EDITOR: copyMessages + 'cp "$COMMITPRO_TMP/todo"',
						GIT_EDITOR: 'true'
					},
					allowNonZeroExit: true
				}
			);

			await this.scmProvider.refreshRepository(repoRoot);
			const state = await this.gitCli.getOperationState(repoRoot);
			if (state.kind === 'rebase') {
				if (res.exitCode !== 0) {
					vscode.window.showWarningMessage('Interactive Rebase paused. Resolve the issue before continuing: ' + res.stderr.trim());
				} else {
					vscode.window.showInformationMessage('Interactive Rebase paused. Amend if needed, then continue, skip, or abort.');
				}
			} else if (res.exitCode === 0) {
				vscode.window.showInformationMessage('Interactive Rebase completed successfully.');
			} else {
				vscode.window.showErrorMessage('Interactive Rebase failed: ' + res.stderr.trim());
			}
		} finally {
			await fs.rm(tmpDir, { recursive: true, force: true });
		}
	}

	private getHtml(
		webview: vscode.Webview,
		branchName: string,
		entries: InteractiveRebaseEntry[]
	): string {
		const nonce = String(Date.now());
		const initialJson = JSON.stringify(entries).replace(/</g, '\\u003c');
		branchName = branchName.replace(/&/g, '&amp;').replace(/</g, '&lt;');

		return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>
	${webviewStyles}
	${rebaseStyles}
	main { flex: 0 1 auto; }
	table { width: 100%; border-spacing: 0; overflow: hidden; }
	th, td { padding: 10px; text-align: left; border-bottom: 1px solid var(--line); }
	th { color: var(--muted); font-size: 12px; font-weight: 600; }
	td { background: var(--bg); }
	tr:last-child td { border: none; }
	tr:hover td { background: var(--vscode-list-hoverBackground); }
	td:first-child { white-space: nowrap; }
	.author { overflow-wrap: anywhere; }
	select, input { width: 100%; }
	input { background: transparent; border-color: var(--vscode-contrastBorder, transparent); }
	input:hover, input:focus { border-color: var(--line); background: var(--surface); }
	#validation { margin-right: auto; color: var(--vscode-errorForeground); }
	@media (max-width: 880px) {
		th:nth-child(n+5), td:nth-child(n+5) { display: none; }
	}
	@media (max-width: 600px) {
		thead { display: none; }
		table, tbody { display: block; }
		tr { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; padding: 6px; border-bottom: 1px solid var(--line); }
		td { padding: 4px; border: none; background: transparent; }
		td:nth-child(4) { grid-column: 1/-1; }
		input { border-color: var(--line); }
	}
</style>
</head>
<body>
	<header class="page-bar">
		<h1 class="page-title">${icon('rebase')} Interactive rebase</h1>
		<span class="pill">${icon('branch')} ${branchName}</span>
		<span class="muted">${entries.length} ${entries.length === 1 ? 'commit' : 'commits'} · Oldest first</span>
	</header>
	<main>
		<table class="sheet">
			<thead>
				<tr>
					<th style="width:100px;">Order</th>
					<th style="width:130px;">Action</th>
					<th style="width:90px;">SHA</th>
					<th>Commit message</th>
					<th style="width:140px;">Author</th>
					<th style="width:105px;">Date</th>
				</tr>
			</thead>
			<tbody id="rebaseBody"></tbody>
		</table>
	</main>
	<footer class="action-bar">
		<div id="validation" role="alert"></div>
		<button class="secondary" id="cancelBtn">Cancel</button>
		<button class="primary" id="startBtn">${icon('play')} Start rebase</button>
	</footer>

	<script nonce="${nonce}">
		const vscode = acquireVsCodeApi();
		let entries = ${initialJson};
		const tbody = document.getElementById('rebaseBody');

		function render(focusIndex, control) {
			tbody.innerHTML = '';
			entries.forEach((e, idx) => {
				const tr = document.createElement('tr');
				tr.dataset.operation = e.action;
				tr.innerHTML =
					'<td><button class="secondary" data-up="' + idx + '" title="Move Up">↑</button> <button class="secondary" data-down="' + idx + '" title="Move Down">↓</button></td>' +
					'<td><select data-action="' + idx + '">' +
						['pick', 'reword', 'edit', 'squash', 'fixup', 'drop'].map(a =>
							'<option value="' + a + '"' + (e.action === a ? ' selected' : '') + '>' + a.toUpperCase() + '</option>'
						).join('') +
					'</select></td>' +
					'<td><code>' + e.shortHash + '</code></td>' +
					'<td><input class="subject" type="text" data-subject="' + idx + '" aria-label="Commit subject"></td>' +
					'<td class="author"></td>' +
					'<td style="opacity:0.75;">' + e.dateIso + '</td>';

				tr.querySelector('[data-up]').disabled = idx === 0;
				tr.querySelector('[data-down]').disabled = idx === entries.length - 1;
				tr.querySelector('select').setAttribute('aria-label', 'Action for ' + e.shortHash);
				tr.querySelector('.author').textContent = e.author;
				tr.querySelector('input').value = e.subject;
				tbody.appendChild(tr);
			});

			if (control) {
				const row = tbody.rows[focusIndex];
				const target = row.querySelector('[data-' + control + ']');
				(target.disabled ? row.querySelector('select') : target).focus();
			}

			tbody.querySelectorAll('button[data-up]').forEach(btn => {
				btn.addEventListener('click', () => {
					const i = Number(btn.getAttribute('data-up'));
					if (i > 0) {
						const tmp = entries[i - 1];
						entries[i - 1] = entries[i];
						entries[i] = tmp;
						render(i - 1, 'up');
					}
				});
			});

			tbody.querySelectorAll('button[data-down]').forEach(btn => {
				btn.addEventListener('click', () => {
					const i = Number(btn.getAttribute('data-down'));
					if (i < entries.length - 1) {
						const tmp = entries[i + 1];
						entries[i + 1] = entries[i];
						entries[i] = tmp;
						render(i + 1, 'down');
					}
				});
			});

			tbody.querySelectorAll('select[data-action]').forEach(sel => {
				sel.addEventListener('change', () => {
					const i = Number(sel.getAttribute('data-action'));
					entries[i].action = sel.value;
					render(i, 'action');
				});
			});

			tbody.querySelectorAll('input[data-subject]').forEach(inp => {
				inp.addEventListener('input', () => {
					const i = Number(inp.getAttribute('data-subject'));
					entries[i].subject = inp.value;
					if (entries[i].action === 'pick') {
						entries[i].action = 'reword';
						inp.closest('tr').dataset.operation = 'reword';
						inp.closest('tr').querySelector('select').value = 'reword';
					}
				});
			});
		}

		document.getElementById('cancelBtn').addEventListener('click', () => {
			vscode.postMessage({ type: 'cancel' });
		});
		document.getElementById('startBtn').addEventListener('click', () => {
			const first = entries.find(e => e.action !== 'drop');
			if (!first || ['squash', 'fixup'].includes(first.action) ||
				entries.some(e => e.action === 'reword' && !e.subject.trim())) {
				document.getElementById('validation').textContent = 'Keep a first commit before squash or fixup and enter all new subjects.';
				return;
			}
			document.getElementById('startBtn').disabled = true;
			vscode.postMessage({ type: 'startRebase', entries });
		});

		render();
	</script>
</body>
</html>`;
	}
}
