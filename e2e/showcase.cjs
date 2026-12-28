/* global require, exports, process */
/* eslint-disable @typescript-eslint/no-require-imports */
const vscode = require('vscode');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { setTimeout: wait } = require('node:timers/promises');
const { chromium } = require('playwright-core');

const root = process.env.CP_ROOT;
const repo = path.join(root, 'atlas');
const git = (...args) => execFileSync('git', args, { cwd: repo, stdio: 'pipe' });
const write = (file, text) => {
	const dest = path.join(repo, file);
	fs.mkdirSync(path.dirname(dest), { recursive: true });
	fs.writeFileSync(dest, text);
};
const people = ['Maya Chen', 'Noah Park', 'Lea Costa', 'Sam Rivera'];
const file = 'src/search/ranking.ts';
const ranking = (weight, limit) => `import type { Place } from '../map/place';

export function rankPlaces(
  places: Place[],
  query: string,
) {
  const term = query.trim().toLowerCase();
  const maxResults = ${limit};
  const nearbyBonus = ${weight};

  return places
    .filter(place => place.name.includes(term))
    .map(place => ({
      ...place,
      score: place.rating + (
        place.nearby ? nearbyBonus : 0
      ),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults);
}
`;

function seed() {
	git('config', 'user.name', people[0]);
	git('config', 'user.email', 'maya@example.invalid');
	git('config', 'commit.gpgSign', 'false');
	const files = [file, 'src/search/query.ts', 'src/search/suggestions.ts', 'src/map/place.ts',
		'src/map/viewport.ts', 'tests/ranking.test.ts', 'tests/query.test.ts',
		'docs/search.md', 'docs/shortcuts.md', 'README.md'];
	files.forEach(f => write(f, f === file ? ranking(1, 12) : '// Atlas\n'));
	let n = 0;
	function commit(subject, author = 0) {
		const name = people[author];
		if (!subject.includes('rank nearby places first')) {
			write('notes/' + (++n) + '.md', subject + '\n');
		}
		git('add', '.');
		git('commit', '--author', name + ' <' + name.split(' ')[0].toLowerCase() + '@example.invalid>', '-m', subject);
	}
	commit('Start Atlas with a city map and search bar');
	commit('feat(map): show transit stations at street level', 2);
	git('switch', '-c', 'feat/routes');
	commit('feat(routes): draw walking paths between stops', 1);
	commit('test(routes): cover disconnected paths', 1);
	git('switch', 'main');
	commit('fix(map): center the map on first load', 2);
	git('merge', '--no-ff', 'feat/routes', '-m', 'Merge walking routes into main');
	git('tag', 'v2.3.0');
	git('switch', '-c', 'feat/offline');
	commit('feat(cache): store recently viewed maps', 3);
	commit('fix(cache): expire tiles after seven days', 3);
	git('switch', 'main');
	commit('docs: add a guide to map shortcuts', 2);
	git('switch', '-c', 'feat/search');
	commit('feat(search): suggest recently visited places');
	git('switch', '-c', 'fix/accents');
	commit('fix(search): normalize accented characters', 1);
	commit('test(search): cover multilingual place names', 1);
	git('switch', 'feat/search');
	commit('perf(search): cache popular queries');
	git('merge', '--no-ff', 'fix/accents', '-m', 'Merge accent handling into search');
	git('switch', 'main');
	commit('fix(map): keep labels visible at high zoom', 2);
	git('merge', '--no-ff', 'feat/offline', '-m', 'Merge offline map support');
	git('switch', 'feat/search');
	commit('refactor(search): share query parsing', 3);
	commit('feat(search): highlight matching street names');
	commit('test(search): cover empty and partial queries', 1);
	write(file, ranking(2, 15));
	write('docs/search.md', '# Nearby places\n');
	write('tests/ranking.test.ts', '// Rank nearby places first\n');
	commit('feat(search): rank nearby places first');
	return files;
}

exports.run = async () => {
	const log = message => fs.appendFileSync(path.join(root, 'results.txt'), message + '\n');
	try {
		const files = seed();
		const browser = await chromium.connectOverCDP('http://127.0.0.1:' + process.env.CP_PORT);
		const page = browser.contexts()[0].pages().find(p => p.url().includes('workbench'));
		page.setDefaultTimeout(10000);
		const run = (id, ...args) => vscode.commands.executeCommand(id, ...args);
		const panel = async (id, selector, ...args) => {
			await run('commitPro.' + id, ...args);
			for (let i = 0; i < 100; i++) {
				for (const f of page.frames()) {
					if (f.url().includes('webview') && await f.locator(selector).first().isVisible()) {
						return f;
					}
				}
				await wait(150);
			}
			throw new Error('Missing webview ' + selector);
		};
		const capture = async name => {
			await run('notifications.clearAll');
			await page.mouse.move(4, 4);
			await wait(700);
			await page.locator('.part.editor').screenshot({ path: path.join(process.env.CP_IMAGES, name + '.png') });
			log(name);
		};
		fs.mkdirSync(process.env.CP_IMAGES, { recursive: true });
		await vscode.extensions.getExtension('HalilCeyhan.commit-pro').activate();
		await run('workbench.action.closeSidebar');
		await run('workbench.action.closeAuxiliaryBar');
		await run('commitPro.refresh');
		const graph = await panel('focusLogWindow', '.commit-row');
		await graph.locator('.commit-row').filter({ hasText: 'rank nearby places first' }).first().click();
		await capture('history');
		const branches = run('commitPro.showBranchesPopup');
		const picker = page.locator('.quick-input-widget:visible').first();
		await picker.getByText('Manage Tags...', { exact: false }).first().waitFor();
		await wait(300);
		await picker.screenshot({ path: path.join(process.env.CP_IMAGES, 'branches.png') });
		await page.keyboard.press('Escape');
		await branches;
		log('branches');
		files.forEach(f => fs.appendFileSync(path.join(repo, f), '\n// Search improvements\n'));
		await run('commitPro.refresh');
		const commit = await panel('focusCommitWindow', '#filesContainer .file-name');
		await commit.locator('#viewToggle').click();
		await commit.locator('input[data-file="README.md"]').uncheck();
		await commit.locator('input[data-file="docs/shortcuts.md"]').uncheck();
		await commit.locator('#commitMsg').fill('feat(search): keep suggestions inside the visible map\n\nFilter results by viewport before ranking nearby places.\nCover partial queries and empty results.');
		await commit.getByText('Pre-commit checks', { exact: true }).click();
		await capture('commit');
		await run('workbench.action.closeAllEditors');
		// Discard only the generated edits in the disposable screenshot fixture.
		git('restore', '--worktree', '.');
		git('switch', '-c', 'feat/distance');
		write(file, ranking(5, 15));
		git('commit', '-am', 'Boost nearby matches');
		git('switch', 'feat/search');
		write(file, ranking(3, 20));
		git('commit', '-am', 'Increase search result limit');
		try {
			git('merge', 'feat/distance');
		} catch (err) {
			if (err.status !== 1 || !git('ls-files', '-u').length) { throw err; }
		}
		await run('commitPro.refresh');
		await panel('openThreeWayMerge', '#centerEditor', vscode.Uri.file(path.join(repo, file)));
		await capture('merge');
		log('PASS');
	} catch (error) {
		log(error.stack);
	} finally {
		fs.writeFileSync(path.join(root, 'finished'), 'done');
	}
};
