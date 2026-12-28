import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';
import assert from 'node:assert/strict';

const mode = process.argv[2] || 'dirty';
assert.ok(['dirty', 'clean', 'conflict', 'remote', 'history'].includes(mode), 'dirty | clean | conflict | remote | history');
const source = resolve(process.argv[3] || '../vscode-commits-examples');
const root = mkdtempSync(join(tmpdir(), 'commitloom-qa-'));
const repo = join(root, 'rota');
const origin = join(root, 'origin.git');
const profile = join(root, 'profile');
const extensions = join(root, 'extensions');
const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' };
for (const name of Object.keys(env)) {
	if (/^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|CONFIG.*|NAMESPACE)$/i.test(name)) {
		delete env[name];
	}
}
env.GIT_CONFIG_NOSYSTEM = '1';
env.GIT_CONFIG_GLOBAL = join(root, 'empty.gitconfig');
writeFileSync(env.GIT_CONFIG_GLOBAL, '');
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { env, encoding: 'utf8', stdio: 'pipe' }).trimEnd();
const src = (...args) => git(source, ...args);
const run = (...args) => git(repo, ...args);
assert.equal(src('rev-parse', '--short=7', 'HEAD'), '15367c9', 'Expected the original Rota snapshot');
assert.equal(src('rev-parse', '--short=7', 'refs/stash'), 'a0a4c2b');
mkdirSync(join(profile, 'User'), { recursive: true });
mkdirSync(extensions);
writeFileSync(join(profile, 'User', 'settings.json'), JSON.stringify({
	'git.enabled': false, 'commitPro.autoFetchIntervalMinutes': 0,
	'extensions.autoUpdate': false, 'extensions.autoCheckUpdates': false,
	'workbench.startupEditor': 'none'
}, null, 2));
git(root, 'init', '-q', '--bare', '-b', 'master', origin);
git(root, 'init', '-q', '-b', 'demo/rota', repo);
function configure(dir) {
	git(dir, 'config', 'user.name', 'Rota QA');
	git(dir, 'config', 'user.email', 'qa@example.invalid');
	git(dir, 'config', 'commit.gpgSign', 'false');
	git(dir, 'config', 'core.autocrlf', 'false');
	git(dir, 'config', 'core.quotePath', 'false');
	git(dir, 'config', 'core.hooksPath', join(root, 'no-hooks'));
}
configure(repo);
run('fetch', '-q', '--update-head-ok', source, 'refs/heads/*:refs/heads/*', 'refs/tags/*:refs/tags/*', 'refs/stash:refs/stash');
run('read-tree', '--reset', '-u', 'HEAD');
const stash = run('rev-parse', 'refs/stash');
run('update-ref', '-d', 'refs/stash');
run('stash', 'store', '-m', src('log', '-1', '--format=%s', 'refs/stash'), stash);
run('remote', 'add', 'origin', origin);
run('push', '-q', '-u', 'origin', 'master');
assert.equal(run('remote', 'get-url', '--push', 'origin'), origin);
assert.equal(run('rev-list', '--count', '--exclude=refs/stash', '--all'), '14');
const peer = join(root, 'peer');
if (mode === 'dirty') {
	for (const cached of [true, false]) {
		const patch = join(root, cached ? 'index.patch' : 'work.patch');
		src('diff', '--binary', '--no-ext-diff', '--no-textconv', '--output=' + patch, ...(cached ? ['--cached'] : []));
		run('apply', ...(cached ? ['--index'] : []), patch);
	}
	const todo = 'docs/Yapılacaklar.md';
	copyFileSync(join(source, todo), join(repo, todo));
	assert.equal(run('status', '--porcelain'), src('-c', 'core.quotePath=false', 'status', '--porcelain'));
	for (const flags of [[], ['--cached']]) {
		assert.equal(run('diff', '--binary', ...flags), src('-c', 'core.quotePath=false', 'diff', '--binary', ...flags));
	}
} else {
	run('switch', '-qc', 'qa/base');
	if (mode === 'conflict') {
		try {
			run('merge', '--no-commit', '--no-ff', 'demo/conflict-incoming');
		} catch (error) {
			if (error.status !== 1) { throw error; }
		}
		assert.equal(run('status', '--porcelain'), 'UU src/rank.js');
	}
	if (mode === 'remote') {
		run('push', '-q', '-u', 'origin', 'qa/base');
		git(root, 'clone', '-q', '--no-local', '-b', 'qa/base', origin, peer);
		configure(peer);
	}
	if (mode === 'history') {
		for (const letter of ['A', 'B', 'C']) {
			writeFileSync(join(repo, letter + '.txt'), letter + '\n');
			run('add', letter + '.txt');
			run('commit', '-qm', 'qa: ' + letter);
		}
	}
}
process.stdout.write(JSON.stringify({ mode, root, repo, origin, profile, extensions, peer: mode === 'remote' ? peer : undefined,
	head: run('rev-parse', 'HEAD'), status: run('status', '--porcelain'), stash: run('stash', 'list') }, null, 2) + '\n');
