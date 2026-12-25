import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GitCliService } from '../core/gitCliService';

describe('Git commit integration', () => {
	let root: string;
	let git: GitCliService;
	const run = async (...args: string[]) => (await git.execGit(root, args)).stdout.trim();
	const write = (file: string, value: string) => writeFile(join(root, file), value);
	const options = {
		message: 'test', amend: false, signOff: false, gpgSign: false, runGitHooks: true,
		optimizeImports: false, reformatCode: false, analyzeCode: false, checkTodo: false
	};

	beforeEach(async () => {
		root = await mkdtemp(join(tmpdir(), 'commitpro-'));
		git = new GitCliService();
		await run('init');
		await run('config', 'user.name', 'Test');
		await run('config', 'user.email', 'test@example.org');
		await run('config', 'commit.gpgSign', 'false');
		await run('config', 'core.hooksPath', '.git/no-hooks');
		await write('base', 'initial');
		await git.commit(root, options, ['base']);
	});

	afterEach(async () => {
		git.dispose();
		await rm(root, { recursive: true, force: true });
	});

	it('compares the root against an empty tree and merges against the first parent', async () => {
		expect(await git.getCommitChangedFiles(root, 'HEAD')).toEqual([{ status: 'A', relativePath: 'base' }]);
		await run('branch', 'side');
		await write('base', 'main change');
		await git.commit(root, options, ['base']);
		await run('checkout', 'side');
		await write('new.txt', 'side change');
		await git.commit(root, options, ['new.txt']);
		await run('checkout', '-');
		await run('merge', '--no-edit', 'side');
		expect(await git.getCommitChangedFiles(root, 'HEAD')).toEqual([{ status: 'A', relativePath: 'new.txt' }]);
	});

	it('keeps working edits out of an index commit', async () => {
		await write('base', 'staged');
		await git.stageFiles(root, ['base']);
		await write('base', 'unstaged');
		await git.commit(root, options);
		expect(await run('show', 'HEAD:base')).toBe('staged');
		expect(await readFile(join(root, 'base'), 'utf8')).toBe('unstaged');
	});

	it('selects a literal Unicode path and leaves unrelated staged files alone even during amend', async () => {
		const name = 'değişiklik [1].ts';
		await write(name, 'chosen');
		await write('değişiklik 1.ts', 'other');
		await write('base', 'pending');
		await git.stageFiles(root, ['base']);
		expect((await git.getRepositoryStatus(root)).changes.map(c => c.relativePath)).toContain(name);
		await git.commit(root, options, [name]);
		await git.commit(root, { ...options, amend: true, message: 'edited' }, []);
		expect(await run('show', 'HEAD:' + name)).toBe('chosen');
		expect(await run('diff', '--cached', '--name-only')).toBe('base');
		expect((await git.getRepositoryStatus(root)).changes.some(c => c.relativePath === 'değişiklik 1.ts')).toBe(true);
	});

	it('parses and commits both sides of a staged rename', async () => {
		await run('mv', 'base', 'yeni ad');
		const [change] = (await git.getRepositoryStatus(root)).changes;
		expect(change.originalRelativePath).toBe('base');
		expect(change.relativePath).toBe('yeni ad');
		await git.commit(root, options, ['base', 'yeni ad']);
		expect(await run('ls-tree', '--name-only', 'HEAD')).toBe('yeni ad');
		expect(await git.getCommitChangedFiles(root, 'HEAD')).toEqual([
			{ relativePath: 'yeni ad', oldRelativePath: 'base', status: 'R100' }
		]);
	});

	it('filters by SHA, literal text, regex, author and file path', async () => {
		await write('iş listesi.txt', 'new');
		await git.commit(root, { ...options, message: 'docs: [v1] usage' }, ['iş listesi.txt']);
		const head = await run('rev-parse', 'HEAD');
		expect((await git.getCommitLog(root, { searchPattern: head.slice(0, 8) })).map(c => c.hash)).toEqual([head]);
		expect(await git.getCommitLog(root, { searchPattern: '[v1]' })).toHaveLength(1);
		expect(await git.getCommitLog(root, { searchPattern: '^docs:', isRegex: true,
			user: 'Test', pathFilter: 'iş listesi.txt' })).toHaveLength(1);
		expect((await git.getCommitChangedFiles(root, head))[0].relativePath).toBe('iş listesi.txt');
	});

	it('keeps a rejected commit out of history and allows bypassing the hook explicitly', async () => {
		const hook = join(root, '.git', 'hooks', 'pre-commit');
		await run('config', 'core.hooksPath', '.git/hooks');
		await writeFile(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
		const head = await run('rev-parse', 'HEAD');
		await write('base', 'changed');
		await expect(git.commit(root, options, ['base'])).rejects.toThrow();
		expect(await run('rev-parse', 'HEAD')).toBe(head);
		await git.commit(root, { ...options, runGitHooks: false }, ['base']);
		expect(await run('show', 'HEAD:base')).toBe('changed');
	});
});
