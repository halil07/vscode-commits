// Command names grouped from https://git-scm.com/docs/git#_git_commands.
// Descriptions are supplied by the user's Git build, not a copied manual.
export const documented = {
	Everyday:
		'add am archive backfill bisect branch bundle checkout cherry-pick citool clean clone commit describe diff fetch format-patch gc grep gui history init log maintenance merge mv notes pull push range-diff rebase reset restore revert rm shortlog show sparse-checkout stash status submodule switch tag worktree',
	'Repository tools':
		'config fast-export fast-import filter-branch mergetool pack-refs prune reflog refs remote repack replace annotate blame bugreport count-objects diagnose difftool fsck help instaweb merge-tree rerere show-branch verify-commit verify-tag version whatchanged',
	Collaboration:
		'archimport cvsexportcommit cvsimport cvsserver imap-send p4 quiltimport request-pull send-email svn',
	'Object and index tools':
		'apply checkout-index commit-graph commit-tree hash-object index-pack merge-file merge-index mktag mktree multi-pack-index pack-objects prune-packed read-tree replay symbolic-ref unpack-objects update-index update-ref write-tree',
	Inspection:
		'cat-file cherry diff-files diff-index diff-pairs diff-tree for-each-ref for-each-repo format-rev get-tar-commit-id last-modified ls-files ls-remote ls-tree merge-base name-rev pack-redundant repo rev-list rev-parse show-index show-ref unpack-file var verify-pack',
	Transport:
		'daemon fetch-pack http-backend send-pack update-server-info http-fetch http-push receive-pack shell upload-archive upload-pack',
	Helpers:
		'check-attr check-ignore check-mailmap check-ref-format column credential credential-cache credential-store fmt-merge-msg hook interpret-trailers mailinfo mailsplit merge-one-file patch-id sh-i18n sh-setup stripspace url-parse'
};

const examples: Record<string, string[]> = {
	status: ['--short --branch', '--ignored', '--porcelain=v2'],
	log: ['--oneline --graph --decorate -30', '-10 --stat', '--all --oneline -50'],
	diff: ['--stat', '--cached', '--check', 'HEAD --'],
	branch: ['-avv', '--merged', '--no-merged'],
	stash: ['list', 'show --stat', 'push -u', 'apply', 'pop'],
	reflog: ['show -20', 'show --all'],
	remote: ['-v', 'show origin'],
	tag: ['--list', '--sort=-creatordate'],
	show: ['--stat HEAD', 'HEAD'],
	worktree: ['list', 'prune --dry-run'],
	clean: ['-nd', '-ndX'],
	fetch: ['--all --prune', '--dry-run'],
	push: ['--dry-run', '--follow-tags'],
	pull: ['--ff-only', '--rebase'],
	rebase: ['--continue', '--abort', '--skip'],
	merge: ['--continue', '--abort'],
	'cherry-pick': ['--continue', '--abort'],
	bisect: ['start', 'good', 'bad', 'reset'],
	switch: ['-', '--detach HEAD'],
	submodule: ['status', 'update --init --recursive'],
	config: ['--list --show-origin', '--get user.name'],
	add: ['--patch', '--dry-run --all'],
	commit: ['--dry-run', '--verbose'],
	restore: ['--staged -- .'],
	'ls-files': ['--modified', '--others --exclude-standard'],
	'ls-remote': ['--heads origin'],
	'count-objects': ['-vH'],
	'rev-parse': ['--show-toplevel', '--short HEAD'],
	'verify-commit': ['HEAD'],
	fsck: ['--full'],
	shortlog: ['-sn HEAD'],
	'sparse-checkout': ['list'],
	describe: ['--tags --always'],
	grep: ['-n "TODO"'],
	reset: ['--soft HEAD~1'],
	gc: ['--auto'],
	maintenance: ['run --auto']
};

export function buildCatalog(help: string, installed: string) {
	const categories = new Map<string, string>();
	for (const [category, names] of Object.entries(documented)) {
		for (const name of names.split(' ')) {
			categories.set(name, category);
		}
	}
	const local = new Set(installed.split(/\s+/).filter((name) => /^[a-z][a-z0-9-]*$/.test(name)));
	const descriptions = new Map<string, string>();
	for (const line of help.split(/\r?\n/)) {
		if (/^(User-facing|Developer-facing)/.test(line)) {
			break;
		}
		const match = /^\s+([a-z][a-z0-9-]*)\s+(.+)$/.exec(line);
		if (match) {
			descriptions.set(match[1], match[2]);
		}
	}
	if (!local.size) {
		descriptions.forEach((_, name) => local.add(name));
	}
	for (const name of local) {
		if (!categories.has(name)) {
			categories.set(name, 'Local tools');
		}
	}
	return [...categories].map(([name, group]) => ({
		name,
		group,
		available: local.has(name),
		description: descriptions.get(name) ?? group,
		presets: examples[name] ?? []
	}));
}

// ProcessExecution takes an argument vector. Quotes group words only, no shell expansion.
export function parseArguments(input: string): string[] {
	if (/[\0\r\n]/.test(input)) {
		throw new Error('Use a single line of arguments.');
	}
	const args: string[] = [];
	let value = '';
	let quote = '';
	let started = false;
	for (let i = 0; i < input.length; i++) {
		const ch = input[i];
		if (quote && ch === quote) {
			quote = '';
		} else if (!quote && (ch === '"' || ch === "'")) {
			quote = ch;
			started = true;
		} else if (!quote && /\s/.test(ch)) {
			if (started) {
				args.push(value);
			}
			started = false;
			value = '';
		} else {
			if (ch === '\\' && input[i + 1] === '"' && quote !== "'") {
				i++;
			}
			started = true;
			value += input[i];
		}
	}
	if (quote) {
		throw new Error('Close the quoted argument before running Git.');
	}
	if (started) {
		args.push(value);
	}
	return args;
}
