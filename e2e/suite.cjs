/* global require, exports, document */
/* eslint-disable @typescript-eslint/no-require-imports */
const vscode = require('vscode');
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const root = process.env.CP_ROOT;
const repo = path.join(root, 'repo');
const log = (message) => fs.appendFileSync(path.join(root, 'results.txt'), message + '\n');
const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: 'pipe' }).trim();
const invoked = new Set();
const command = (id, ...args) => {
	invoked.add('commitPro.' + id);
	return vscode.commands.executeCommand('commitPro.' + id, ...args);
};
async function until(read, label) {
	for (let i = 0; i < 80; i++) {
		const result = await read();
		if (result) {
			return result;
		}
		await wait(150);
	}
	throw new Error('Timeout: ' + label);
}
exports.run = async () => {
	let page;
	try {
		const { chromium } = require('playwright-core');
		const browser = await chromium.connectOverCDP('http://127.0.0.1:' + process.env.CP_PORT);
		page = browser
			.contexts()[0]
			.pages()
			.find((p) => p.url().includes('workbench'));
		page.setDefaultTimeout(15000);
		const frameFor = (selector) =>
			until(async () => {
				for (const f of page.frames()) {
					if (
						f.url().includes('webview') &&
						(await f
							.locator(selector)
							.count()
							.catch(() => 0))
					) {
						return f;
					}
				}
			}, selector);
		await vscode.extensions.getExtension('HalilCeyhan.commit-pro').activate();
		await command('refresh');
		const switchProvider = async label => {
			const request = command('chooseSourceControl');
			await page.locator('.monaco-dialog-box').getByText(label, { exact: true }).click();
			await request;
		};
		await switchProvider('Use CommitLoom');
		assert.equal(vscode.workspace.getConfiguration('git').get('enabled'), false);
		const sidebar = page.locator('.part.sidebar');
		const draftFile = path.join(repo, 'sidebar-demo.txt');
		git('switch', '-c', 'sidebar-check');
		fs.writeFileSync(draftFile, 'first draft\n');
		const sidebarRow = sidebar.getByText('sidebar-demo.txt', { exact: true });
		await sidebarRow.first().waitFor();
		await sidebarRow.first().hover();
		await sidebar.locator('[aria-label*="Stage File"]').first().click();
		await until(() => git('diff', '--cached', '--name-only') === 'sidebar-demo.txt', 'SCM stage');
		fs.appendFileSync(draftFile, 'not staged\n');
		await until(async () => (await sidebarRow.count()) === 2, 'staged and working copies');
		await sidebarRow.first().click();
		await until(() => vscode.window.tabGroups.activeTabGroup.activeTab?.label.includes('HEAD ↔ Index'), 'staged diff');
		await sidebarRow.last().click();
		await until(() => vscode.window.tabGroups.activeTabGroup.activeTab?.label.includes('Index ↔ Working Tree'), 'working diff');
		await vscode.commands.executeCommand('workbench.action.closeAllEditors');
		await sidebar.screenshot({ path: path.join(root, 'source-control.png') });
		await sidebar.locator('.monaco-editor').first().click();
		await page.keyboard.type('Commit staged draft');
		await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter');
		await until(() => git('log', '-1', '--format=%s') === 'Commit staged draft', 'SCM commit');
		assert.equal(git('show', 'HEAD:sidebar-demo.txt'), 'first draft');
		assert(git('diff').includes('+not staged'));
		await until(async () => (await sidebarRow.count()) === 1, 'unstaged draft remains');
		await command('stageResource', { resourceUri: vscode.Uri.file(draftFile) });
		await sidebarRow.first().hover();
		await sidebar.locator('[aria-label*="Unstage File"]').first().click();
		await until(() => !git('diff', '--cached', '--name-only'), 'SCM unstage');
		await sidebar.getByText('Staged Changes', { exact: true }).first().waitFor({ state: 'hidden' });
		git('add', 'sidebar-demo.txt');
		await sidebar.getByText('Staged Changes', { exact: true }).first().waitFor();
		await sidebar.locator('.monaco-editor').first().click();
		await page.keyboard.type('Commit second draft');
		await sidebar.locator('[aria-label*="Commit Staged Changes"]').first().click();
		await until(() => git('log', '-1', '--format=%s') === 'Commit second draft', 'SCM check button');
		invoked.add('commitPro.commitStaged');
		git('switch', 'topic');
		git('branch', '-D', 'sidebar-check');
		await until(async () => (await sidebarRow.count()) === 0, 'external Git refresh');
		await switchProvider('Use Built-in Git');
		assert.equal(vscode.workspace.getConfiguration('git').get('enabled'), true);
		log('Source Control with git.enabled=false and switch back');
		for (const view of ['repositoryView', 'shelfView', 'worktreeView']) {
			await command(view + '.focus');
		}
		log('Activated ' + vscode.version);
		const fixtures = path.join(repo, '.vscode');
		fs.mkdirSync(fixtures, { recursive: true });
		const sample = vscode.Uri.file(path.join(fixtures, 'scanner.txt'));
		fs.writeFileSync(sample.fsPath, '');
		const sampleEditor = await vscode.window.showTextDocument(sample);
		const hasSecret = () => vscode.languages.getDiagnostics(sample).some(d => d.code === 'commitPro.secret');
		await sampleEditor.edit(edit => edit.insert(new vscode.Position(0, 0), 'ghp_' + 'x'.repeat(36)));
		await until(hasSecret, 'secret diagnostic before save');
		await sampleEditor.edit(edit => edit.delete(sampleEditor.document.lineAt(0).range));
		await until(() => !hasSecret(), 'clear secret diagnostic');
		await sampleEditor.document.save();
		await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
		log('Live secret diagnostics');
		const todo = vscode.Uri.file(path.join(fixtures, 'git-rebase-todo'));
		fs.writeFileSync(todo.fsPath, 'pick abc1234 Example commit\n');
		await vscode.commands.executeCommand('vscode.openWith', todo, 'commitPro.rebaseTodoEditor');
		const todoFrame = await frameFor('#rows select');
		await todoFrame.locator('#rows select').first().selectOption('reword');
		await until(() => vscode.workspace.textDocuments.some(doc =>
			doc.uri.fsPath === todo.fsPath && doc.getText().startsWith('reword ')), 'rebase edit');
		await todoFrame.locator('#saveBtn').click();
		// The file can reach disk before VS Code clears the editor's dirty state.
		await until(() => vscode.workspace.textDocuments.some(doc =>
			doc.uri.fsPath === todo.fsPath && !doc.isDirty) &&
			!vscode.window.tabGroups.activeTabGroup.activeTab?.isDirty && fs.readFileSync(todo.fsPath, 'utf8').startsWith('reword '), 'save rebase todo');
		await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
		log('Visual rebase todo editor');
		const activeGroup = () => vscode.window.tabGroups.activeTabGroup;
		await command('focusLogWindow');
		const initialLog = await frameFor('#fSearch');
		await initialLog.locator('#tabReflog').click();
		await initialLog.locator('.reflog-row').filter({ hasText: 'Initial' }).first().waitFor();
		await initialLog.locator('#tabLog').click();
		log('Reflog and history tabs');
		await initialLog.locator('.commit-row').filter({ hasText: 'Initial' }).first().click({ button: 'right' });
		await initialLog.locator('[data-act="showChanges"]').click();
		await until(() => activeGroup().activeTab?.label.includes('Initial'), 'initial commit changes');
		const changes = page.locator('.part.editor');
		await changes.getByText('example.txt', { exact: true }).first().waitFor();
		await changes.getByText('.gitignore', { exact: true }).first().waitFor();
		await changes.getByText('three', { exact: true }).first().waitFor();
		await page.screenshot({ path: path.join(root, 'changes.png') });
		await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
		await until(() => activeGroup().activeTab?.label === 'Commits', 'back from changes');
		log('Multi-file commit changes');
		await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
		fs.appendFileSync(path.join(repo, 'example.txt'), 'last\n');
		await command('refresh');
		await command('focusCommitWindow');
		const panel = await frameFor('#commitMsg');
		await panel.locator('.file-name').first().waitFor();
		const fileBox = panel.locator('input[data-file="example.txt"]');
		await fileBox.uncheck();
		await fileBox.focus();
		await fileBox.evaluate(el => { el.dataset.testRefresh = 'old'; });
		await command('refresh');
		await panel.waitForFunction(() => !document.querySelector('[data-test-refresh]'));
		assert.equal(await panel.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Include in commit: example.txt');
		assert.equal(await fileBox.isChecked(), false);
		const fileButton = panel.locator('button[data-file="example.txt"]');
		await fileButton.focus();
		await fileButton.evaluate(el => { el.dataset.testRefresh = 'old'; });
		await command('refresh');
		await panel.waitForFunction(() => !document.querySelector('[data-test-refresh]'));
		assert.equal(await panel.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Open diff for example.txt');

		const checkDiff = async (label, reopen) => {
			await until(() => activeGroup().activeTab?.input instanceof vscode.TabInputTextDiff, label + ' diff');
			assert.equal(activeGroup().activeTab.isPreview, false);
			assert.equal(activeGroup().tabs.filter(tab => tab.label === label).length, 1);
			await command(reopen);
			await until(() => activeGroup().activeTab?.label === label, label);
			assert.equal(activeGroup().tabs.filter(tab => tab.label === label).length, 1);
			log(label + ' retained next to diff');
		};
		await panel.locator('#commitMsg').fill('Unfinished draft');
		await fileButton.click();
		await checkDiff('Commit', 'focusCommitWindow');
		assert.equal(await fileBox.isChecked(), false);
		assert.equal(await panel.locator('#commitMsg').inputValue(), 'Unfinished draft');
		await fileBox.check();
		await page.screenshot({ path: path.join(root, 'commit.png') });
		await panel.locator('#draftBtn').click();
		await page.locator('.quick-input-widget').getByText('Local summary', { exact: true }).first().click();
		await panel.locator('#useDraft').click();
		assert.equal(await panel.locator('#commitMsg').inputValue(), 'Update example.txt');
		log('Local draft reviewed');
		await panel.locator('#commitMsg').fill('feat: ');
		assert(await panel.locator('#commitBtn').isDisabled());
		assert(await panel.locator('#commitPushBtn').isDisabled());
		await panel.locator('#commitMsg').fill('Panel test');
		await panel.locator('#commitBtn').click();
		await until(() => git('log', '-1', '--format=%s') === 'Panel test', 'commit');
		log('Panel commit');
		await command('gitCommands');
		const commands = await frameFor('#category');
		await commands.locator('#search').fill('git status');
		await commands.locator('[data-name="status"]').click();
		await commands.locator('#examples button').first().click();
		assert.equal(await commands.locator('#preview').textContent(), 'git status --short --branch');
		const result = new Promise((resolve) => {
			const listener = vscode.tasks.onDidEndTaskProcess((event) => {
				if (event.execution.task.name === 'git status') {
					listener.dispose();
					resolve(event.exitCode);
				}
			});
		});
		await commands.locator('#run').click();
		await page.locator('.monaco-dialog-box').getByText('Run Git', { exact: true }).click();
		assert.equal(await Promise.race([result, wait(15000).then(() => 'timeout')]), 0);
		await commands.locator('#search').fill('git worktree');
		await commands.locator('[data-name="worktree"]').click();
		await commands.locator('#pin').click();
		await until(async () => (await commands.locator('#pin').textContent()).includes('Pinned'), 'pin');
		await page.screenshot({ path: path.join(root, 'commands.png') });
		await vscode.commands.executeCommand('workbench.action.closeAllEditors');
		log('Ran status through Git Commands, pinned worktree');
		await vscode.commands.executeCommand('workbench.action.closePanel');
		await page.locator('.part.statusbar').getByText('Commits', { exact: true }).click();
		const history = await frameFor('#fSearch');
		await history.locator('.commit-row').first().waitFor();
		await history.locator('[data-git="commit"]').click();
		const composer = await frameFor('#commitMsg');
		await composer.locator('#history').click();
		await until(() => activeGroup().activeTab?.label === 'Commits', 'back to history');
		log('Status bar and editor navigation');
		log('Log rows ' + (await history.locator('.commit-row').count()));
		await page.screenshot({ path: path.join(root, 'screen.png') });
		const capture = async (name) => {
			await vscode.commands.executeCommand('notifications.clearAll');
			await wait(300);
			await page.screenshot({ path: path.join(root, name + '.png') });
		};
		const quick = async (value = '') => {
			const box = page.locator('.quick-input-widget input:visible').first();
			await box.waitFor();
			if (value) {
				await box.fill(value);
			}
			await wait(220);
			await box.press('Enter');
			await wait(280);
		};
		const interact = async (id, ...steps) => {
			log('Start ' + id);
			const pending = command(id);
			for (const step of steps) {
				if (typeof step === 'function') {
					await step();
				} else {
					await quick(step);
				}
			}
			await Promise.race([
				pending,
				wait(20000).then(() => {
					throw new Error('Waiting for ' + id);
				})
			]);
			log(id);
		};
		const button = (name) => () => page.getByRole('button', { name, exact: true }).last().click();
		const file = path.join(repo, 'example.txt');
		const uri = vscode.Uri.file(file);
		const edit = async (text) => {
			fs.writeFileSync(file, text);
			await command('refresh');
		};
		await history.locator('#fSearch').fill('Initial');
		await history.locator('#applyFilterBtn').click();
		await until(async () => (await history.locator('.commit-row').count()) === 1, 'log filter');
		await history.locator('.commit-row').first().click();
		await history.locator('.file-row').first().click();
		await checkDiff('Commits', 'focusLogWindow');
		assert.equal(await history.locator('#fSearch').inputValue(), 'Initial');
		await history.locator('#resetFilterBtn').click();
		await history.locator('#tabConsole').click();
		assert.equal(await history.locator('#filters').isVisible(), false);
		assert.equal(await history.locator('#tabConsole').getAttribute('aria-pressed'), 'true');
		await history.locator('#consoleView').waitFor();
		await history.locator('#tabLog').click();
		await edit('one\ntwo\nthree\nlast\nextra\n');
		for (const [name, theme] of Object.entries({
			light: 'Default Light Modern',
			contrast: 'Default High Contrast',
			hcLight: 'Default High Contrast Light',
			dark: 'Default Dark Modern'
		})) {
			await vscode.workspace
				.getConfiguration('workbench')
				.update('colorTheme', theme, vscode.ConfigurationTarget.Global);
			await wait(500);
			await capture(name);
			const kind = await history.locator('body').getAttribute('data-vscode-theme-kind');
			assert.equal(
				kind,
				{
					dark: 'vscode-dark',
					light: 'vscode-light',
					contrast: 'vscode-high-contrast',
					hcLight: 'vscode-high-contrast-light'
				}[name]
			);
			log(name + ' ' + kind);
			await until(
				() =>
					history
						.locator('.commit-subject-text')
						.first()
						.evaluate((el) => el.getBoundingClientRect().width > 40),
				'subject clipped'
			);
		}
		const rollback = command('rollbackResource', { resourceUri: uri });
		await page.locator('.monaco-dialog-box').getByText('Rollback', { exact: true }).click();
		await rollback;
		assert.equal(git('diff'), '');
		log('Rollback');
		await edit('one\ntwo\nthree\nlast\nextra\n');
		const todoHead = git('rev-parse', 'HEAD');
		await edit('one\ntwo\nthree\nlast\n// TODO: test\n');
		const gate = command('commit');
		await quick('Gate check');
		const dialog = page.locator('.monaco-dialog-box');
		await dialog
			.getByText(/Check TODO found/)
			.first()
			.waitFor();
		await page.keyboard.press('Escape');
		await gate;
		assert.equal(git('rev-parse', 'HEAD'), todoHead);
		log('TODO gate cancelled');
		const diagnostic = vscode.languages.createDiagnosticCollection('e2e');
		diagnostic.set(uri, [
			new vscode.Diagnostic(new vscode.Range(0, 0, 0, 1), 'Example issue', vscode.DiagnosticSeverity.Error)
		]);
		const blocked = command('commit');
		await quick('Review issue');
		await dialog
			.getByText(/Code Analysis found/)
			.first()
			.waitFor();
		await page.keyboard.press('Escape');
		await blocked;
		diagnostic.dispose();
		assert.equal(git('rev-parse', 'HEAD'), todoHead);
		log('Diagnostics gate cancelled');
		const selector = { language: 'plaintext', scheme: 'file' };
		const first = new vscode.Position(0, 0);
		const format = vscode.languages.registerDocumentFormattingEditProvider(selector, {
			provideDocumentFormattingEdits: () => [vscode.TextEdit.insert(first, 'formatted ')]
		});
		const organize = vscode.languages.registerCodeActionsProvider(
			selector,
			{
				provideCodeActions: (doc) => {
					const action = new vscode.CodeAction('Organize', vscode.CodeActionKind.SourceOrganizeImports);
					action.edit = new vscode.WorkspaceEdit();
					action.edit.insert(doc.uri, first, 'organized ');
					return [action];
				}
			},
			{ providedCodeActionKinds: [vscode.CodeActionKind.SourceOrganizeImports] }
		);
		const config = vscode.workspace.getConfiguration('commitPro.qualityGates');
		await config.update('reformatCode', true, vscode.ConfigurationTarget.Global);
		await config.update('optimizeImports', true, vscode.ConfigurationTarget.Global);
		const formatAttempt = command('commit');
		await quick('Format');
		await dialog
			.getByText(/Diagnostics may be out of date/)
			.first()
			.waitFor();
		await page.keyboard.press('Escape');
		await formatAttempt;
		assert.equal(git('rev-parse', 'HEAD'), todoHead);
		assert(fs.readFileSync(file, 'utf8').startsWith('organized formatted '));
		format.dispose();
		organize.dispose();
		await config.update('reformatCode', false, vscode.ConfigurationTarget.Global);
		await config.update('optimizeImports', false, vscode.ConfigurationTarget.Global);
		log('Formatting and organize imports');
		await edit('one\ntwo\nthree\nlast\nextra\n');
		await interact('newChangelist', 'Feature', 'Description');
		await vscode.window.showTextDocument(uri);
		await interact('moveToChangelist', 'Feature');
		await vscode.commands.executeCommand('workbench.action.closeAllEditors');
		await interact('setActiveChangelist', 'Changes');
		await interact('deleteChangelist', 'Feature');
		await interact('manageDirectoryMappings', 'Toggle Synchronous');
		await interact('manageDirectoryMappings', 'Toggle Synchronous');
		await interact('manageRemotes', 'Add New', 'mirror', path.join(root, 'origin.git'));
		assert(git('remote').includes('mirror'));
		await interact('manageRemotes', 'mirror', button('Remove'));
		assert(!git('remote').includes('mirror'));
		await interact('stashChanges', 'stash demo');
		assert(git('stash', 'list').includes('stash demo'));
		await interact('previewShelfOrStash', '');
		await interact('applyStash', '');
		assert(fs.readFileSync(file, 'utf8').includes('extra'));
		await interact('dropStash', '', button('Drop Stash'));
		await interact('stashChanges', 'stash branch demo');
		await interact('branchFromStash', '', 'stash-branch');
		assert.equal(git('branch', '--show-current'), 'stash-branch');
		git('switch', 'topic');
		git('branch', '-D', 'stash-branch');
		await command('stageResource', { resourceUri: uri });
		const stagedBeforeStash = git('write-tree');
		await interact('stashChanges', 'stash pop demo');
		await interact('unstashChanges', '');
		assert(fs.readFileSync(file, 'utf8').includes('extra'));
		assert.equal(git('write-tree'), stagedBeforeStash);
		await command('unstageResource', { resourceUri: uri });
		log('Stash pop restored the Git index');
		await interact('shelveChanges', 'shelf demo', '');
		assert(!fs.readFileSync(file, 'utf8').includes('extra'));
		await wait(550);
		await interact('unshelveChanges', '');
		assert(fs.readFileSync(file, 'utf8').includes('extra'));
		await interact('deleteShelfEntry', '', button('Cancel'));
		await interact('deleteShelfEntry', '', button('Delete'));
		await command('unstageResource', { resourceUri: uri });
		await command('stageResource', { resourceUri: uri });
		assert(git('diff', '--cached').includes('+extra'));
		await command('unstageResource', { resourceUri: uri });
		assert.equal(git('diff', '--cached'), '');
		await interact('commit', 'Commit via palette');
		assert.equal(git('log', '-1', '--format=%s'), 'Commit via palette');
		await interact('undoLastCommit', button('Undo Commit'));
		assert.equal(git('log', '-1', '--format=%s'), 'Panel test');
		await interact('commitAndPush', '');
		assert.equal(git('rev-parse', 'HEAD'), git('rev-parse', 'origin/topic'));
		await command('fetch');
		await interact('updateProject', 'Merge incoming');
		await interact('updateProject', 'Rebase the current');
		fs.writeFileSync(path.join(repo, '.worktreeinclude'), 'local-only.txt');
		fs.writeFileSync(path.join(repo, 'local-only.txt'), 'example');
		await interact('createWorktree', '', 'side', path.join(root, 'work'), button('Stay Here'));
		assert(fs.existsSync(path.join(root, 'work', 'example.txt')));
		assert.equal(fs.readFileSync(path.join(root, 'work', 'local-only.txt'), 'utf8'), 'example');
		fs.unlinkSync(path.join(root, 'work', 'local-only.txt'));
		fs.unlinkSync(path.join(repo, '.worktreeinclude'));
		fs.unlinkSync(path.join(repo, 'local-only.txt'));
		const worktreePick = command('openWorktree');
		await page.locator('.quick-input-widget').getByText('side', { exact: true }).first().click();
		await worktreePick;
		const other = await until(async () => {
			for (const candidate of browser.contexts()[0].pages()) {
				if (
					candidate !== page &&
					candidate.url().includes('workbench') &&
					/work/i.test(await candidate.title())
				) {
					return candidate;
				}
			}
		}, 'worktree window');
		await other.close();
		await page.bringToFront();
		log('Opened worktree in second window');
		await interact('deleteWorktree', '', button('Remove'));
		assert(!fs.existsSync(path.join(root, 'work')));
		await command('toggleStagingMode');
		const eof = vscode.Uri.file(path.join(repo, 'eof.txt'));
		fs.writeFileSync(eof.fsPath, 'base');
		git('add', 'eof.txt');
		fs.writeFileSync(eof.fsPath, 'base\nselected\nother');
		const eofEditor = await vscode.window.showTextDocument(eof);
		eofEditor.selection = new vscode.Selection(1, 0, 2, 0);
		await command('stageSelectedLines');
		const readIndex = () => execFileSync('git', ['show', ':eof.txt'], { cwd: repo, encoding: 'utf8' });
		assert.equal(readIndex(), 'base\nselected\n');
		await command('stageQuickDiffChange', eof, [{
			originalStartLineNumber: 2, originalEndLineNumber: 0,
			modifiedStartLineNumber: 3, modifiedEndLineNumber: 3
		}], 0);
		assert.equal(readIndex(), 'base\nselected\nother');
		assert.equal(git('diff', '--', 'eof.txt'), '');
		assert(await eofEditor.edit(edit => edit.delete(new vscode.Range(1, 8, 2, 5))));
		await eofEditor.document.save();
		await command('stageQuickDiffChange', eof, [{
			originalStartLineNumber: 3, originalEndLineNumber: 3,
			modifiedStartLineNumber: 2, modifiedEndLineNumber: 0
		}], 0);
		assert.equal(readIndex(), 'base\nselected');
		assert.equal(git('diff', '--', 'eof.txt'), '');
		await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
		git('restore', '--staged', '--', 'eof.txt');
		fs.unlinkSync(eof.fsPath);
		log('Selected lines and Quick Diff preserved exact EOF bytes');
		await edit('ONE\ntwo\nTHREE\nlast\nextra\n');
		const editor = await vscode.window.showTextDocument(uri);
		editor.selection = new vscode.Selection(0, 0, 0, 2);
		await command('stageSelectedLines');
		assert.equal(git('show', ':example.txt'), 'ONE\ntwo\nthree\nlast\nextra');
		editor.selection = new vscode.Selection(2, 0, 2, 3);
		await command('rollbackSelectedLines');
		assert.equal(editor.document.lineAt(2).text, 'three');
		assert.equal(editor.document.lineAt(0).text, 'ONE');
		const indexed = editor.document.getText();
		await editor.edit(edit => edit.insert(new vscode.Position(1, 0), 'temporary\n'));
		editor.selection = new vscode.Selection(1, 0, 1, 5);
		await command('rollbackSelectedLines');
		assert.equal(editor.document.getText(), indexed);
		await editor.edit(edit => edit.delete(new vscode.Range(1, 0, 2, 0)));
		await command('revertQuickDiffChange', uri, [{ originalStartLineNumber: 2, originalEndLineNumber: 2, modifiedStartLineNumber: 1, modifiedEndLineNumber: 0 }], 0);
		assert.equal(editor.document.getText(), indexed);
		log('Restored inserted and deleted lines without losing staged edits');
		await command('stageQuickDiffChange', uri, [{ originalStartLineNumber: 1, originalEndLineNumber: 1, modifiedStartLineNumber: 1, modifiedEndLineNumber: 1 }], 0);
		await command('revertQuickDiffChange', uri, [{ originalStartLineNumber: 3, originalEndLineNumber: 3, modifiedStartLineNumber: 3, modifiedEndLineNumber: 3 }], 0);
		await command('toggleAnnotateBlame');
		await command('toggleAnnotateBlame');
		await command('showSelectionHistory');
		assert(
			vscode.workspace.textDocuments.some(
				(d) => d.uri.scheme === 'commitpro-history' && !d.isDirty && d.getText().includes('Initial')
			)
		);
		await command('openFileDiff', uri);
		await vscode.commands.executeCommand('workbench.action.closeAllEditors');
		await interact('commit', 'Partial change');
		await command('toggleStagingMode');
		await command('showFileHistory', uri);
		await interact('showBranchesPopup', 'New Branch', 'ui-feature');
		assert.equal(git('branch', '--show-current'), 'ui-feature');
		await edit(fs.readFileSync(file, 'utf8') + 'signed\n');
		await command('focusCommitWindow');
		const signing = await frameFor('#commitMsg');
		const options = signing.locator('details').filter({ has: signing.locator('#optGpg') });
		assert(await options.locator('#optGpg').isVisible());
		await options.locator('summary').click();
		assert(await options.locator('#optGpg').isHidden());
		await options.locator('summary').click();
		await signing.locator('#optGpg').check();
		await signing.locator('#optSignOff').check();
		await signing.locator('#optAuthor').fill('Example User <author@example.invalid>');
		await signing.locator('#commitMsg').fill('Signed change');
		await signing.locator('#commitBtn').click();
		await until(() => git('log', '-1', '--format=%s') === 'Signed change', 'signed commit');
		assert(git('log', '-1', '--format=%B').includes('Signed-off-by:'));
		assert.equal(git('log', '-1', '--format=%an'), 'Example User');
		git('verify-commit', 'HEAD');
		log('Verified GPG, sign-off and author');
		await signing.locator('#optGpg').uncheck();
		await signing.locator('#optAmend').check();
		await signing.locator('#lastMsgBtn').click();
		await until(
			async () => (await signing.locator('#commitMsg').inputValue()).includes('Signed change'),
			'last message'
		);
		await signing.locator('#commitMsg').fill('Amended');
		await signing.locator('#commitBtn').click();
		await until(() => git('log', '-1', '--format=%s') === 'Amended', 'amend');
		await interact('push', 'Push (');
		assert.equal(git('rev-parse', 'HEAD'), git('rev-parse', 'origin/ui-feature'));
		const localFile = path.join(repo, 'local.txt');
		fs.writeFileSync(localFile, 'private');
		const ignore = command('addToGitignore', vscode.Uri.file(localFile));
		await quick('Local Repository');
		await quick();
		await ignore;
		assert.equal(git('check-ignore', 'local.txt'), 'local.txt');
		log('Local exclusion');
		await command('interactiveRebase', git('rev-parse', 'HEAD'));
		const rebase = await frameFor('#startBtn');
		await rebase.locator('[data-subject]').first().fill('Reworded');
		await vscode.commands.executeCommand('notifications.clearAll');
		await page.locator('.notification-toast-container:visible').first().waitFor({ state: 'hidden' });
		await rebase.locator('#startBtn').click();
		await until(() => rebase.isDetached(), 'rebase');
		assert.equal(git('log', '-1', '--format=%s'), 'Reworded');
		log('Interactive rebase');
		git('switch', '-c', 'incoming');
		fs.writeFileSync(file, 'incoming\n');
		git('commit', '-am', 'incoming');
		git('switch', 'topic');
		fs.writeFileSync(file, 'local\n');
		git('commit', '-am', 'local');
		assert.throws(() => git('merge', 'incoming'));
		await command('refresh');
		await command('openThreeWayMerge', uri);
		const merge = await frameFor('#centerEditor');
		await merge.locator('#magicWandBtn').click();
		await merge.locator('#simpleResolveBtn').click();
		if (await merge.locator('#right').isVisible()) {
			await merge.locator('#right').check();
		}
		await merge.locator('[data-side="theirs"]').first().click();
		await until(
			async () => (await merge.locator('#centerEditor').inputValue()).includes('incoming'),
			'resolve'
		);
		await vscode.commands.executeCommand('notifications.clearAll');
		await page.locator('.notification-toast-container:visible').first().waitFor({ state: 'hidden' });
		await merge.locator('#applyBtn').click();
		await until(() => git('ls-files', '-u') === '', 'stage merge');
		assert.equal(git('show', ':example.txt'), 'incoming');
		await command('toggleStagingMode');
		await interact('commit', 'merged');
		assert(git('rev-parse', 'HEAD^2'));
		await command('toggleStagingMode');
		log('Merge');
		await command('refresh');
		await command('focusLogWindow');
		const graph = await frameFor('#fSearch');
		await vscode.commands.executeCommand('notifications.clearAll');
		await page.locator('.notification-toast-container:visible').first().waitFor({ state: 'hidden' });
		await graph.locator('#resetFilterBtn').click();
		const row = graph.locator('.commit-row').filter({ hasText: 'merged' }).first();
		await row.click({ button: 'right' });
		await graph.locator('.ctx-item[data-act="tag"]').click();
		await quick('ui-tag');
		await quick('UI tag annotation');
		await until(() => git('tag').includes('ui-tag'), 'tag');
		log('Tag from graph');
		await interact('showBranchesPopup', 'main', 'Checkout');
		assert.equal(git('branch', '--show-current'), 'main');
		const head = git('rev-parse', 'HEAD');
		await command('undoLastCommit');
		assert.equal(git('rev-parse', 'HEAD'), head);
		log('Protected branch');
		const nested = path.join(repo, 'second');
		fs.mkdirSync(nested);
		const init = command('initRepository');
		const folder = page.locator('.quick-input-widget input:visible').first();
		await folder.waitFor();
		await folder.fill(nested + path.sep);
		await wait(800);
		assert((await folder.inputValue()).toLowerCase().includes('second'));
		await folder.press('Enter');
		await button('Create .gitignore')();
		await init;
		assert(fs.existsSync(path.join(nested, '.git')));
		assert(fs.existsSync(path.join(nested, '.gitignore')));
		log('Initialized nested repository');
		git('-C', nested, 'config', 'user.email', 'ui@example.invalid');
		git('-C', nested, 'config', 'user.name', 'UI Test');
		git('-C', nested, 'add', '.gitignore');
		git('-C', nested, 'commit', '-m', 'Second repository');
		git('-C', nested, 'branch', '-M', 'main');
		await command('refresh');
		await interact('showBranchesPopup', 'New Branch', 'shared-test');
		assert.equal(git('branch', '--show-current'), 'shared-test');
		assert.equal(git('-C', nested, 'branch', '--show-current'), 'shared-test');
		log('Synchronized two repositories');
		await command('focusCommitWindow');
		const multi = await frameFor('#repoSelect');
		await multi.locator('#repoSelect').waitFor();
		const otherRoot = await multi.locator('#repoSelect option:not(:checked)').first().getAttribute('value');
		await multi.locator('#repoSelect').selectOption(otherRoot);
		await until(async () => (await multi.locator('#repoLabel').getAttribute('title')) === otherRoot, 'switch repository');
		log('Commit panel repository switch');
		const all = vscode.extensions.getExtension('HalilCeyhan.commit-pro').packageJSON.contributes.commands;
		assert.deepEqual(
			all.filter((c) => !invoked.has(c.command)),
			[]
		);
		log('Exercised ' + all.length + ' palette commands');
		log('PASS');
		fs.writeFileSync(path.join(root, 'finished'), 'ok');
	} catch (err) {
		log(err.stack);
		if (page) {
			log(
				page
					.frames()
					.map((f) => f.url().slice(0, 90))
					.join('\n')
			);
			await page.screenshot({ path: path.join(root, 'failure.png') }).catch(() => {});
		}
		fs.writeFileSync(path.join(root, 'finished'), 'failed');
		throw err;
	}
};
