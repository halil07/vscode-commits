import { execFileSync, spawn } from 'node:child_process';
import {
	realpathSync,
	cpSync,
	mkdtempSync,
	mkdirSync,
	writeFileSync,
	readFileSync,
	existsSync
} from 'node:fs';
import { join, resolve } from 'node:path';
import { downloadAndUnzipVSCode } from '@vscode/test-electron';
import { tmpdir } from 'node:os';
import process from 'node:process';
import { setInterval, clearInterval } from 'node:timers';
import { createServer } from 'node:net';

const windows = process.platform === 'win32';
const screenshots = process.argv.includes('--screenshots');
const root = realpathSync(mkdtempSync(join(tmpdir(), 'commitpro-ui-')));
process.stdout.write(root + '\n');
if (process.env.GITHUB_OUTPUT) {
	writeFileSync(process.env.GITHUB_OUTPUT, 'results=' + root + '\n', { flag: 'a' });
}
const repo = join(root, screenshots ? 'atlas' : 'repo');
const profile = join(root, 'profile');
const server = createServer();
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const port = server.address().port;
server.close();
mkdirSync(join(profile, 'User'), { recursive: true });
writeFileSync(
	join(profile, 'User', 'settings.json'),
	JSON.stringify({
		'workbench.startupEditor': 'none',
		'window.dialogStyle': 'custom',
		'files.simpleDialog.enable': true,
		'git.enabled': true,
		'extensions.autoUpdate': false,
		'workbench.colorTheme': 'Default Dark Modern',
		'commitPro.autoFetchIntervalMinutes': 0,
		'workbench.tips.enabled': false,
		'telemetry.telemetryLevel': 'off',
		'editor.minimap.enabled': false,
		...(screenshots ? { 'workbench.secondarySideBar.defaultVisibility': 'hidden', 'git.autofetch': false } : {})
	})
);
const env = {
	...process.env,
	GIT_CONFIG_GLOBAL: join(root, 'gitconfig'),
	GIT_CONFIG_NOSYSTEM: '1',
	GNUPGHOME: join(root, 'keys'),
	CP_PORT: String(port),
	CP_IMAGES: resolve('docs/images'),
	CP_ROOT: root
};
delete env.ELECTRON_RUN_AS_NODE;
for (const key of Object.keys(env)) {
	if (/^GIT_CONFIG_(COUNT|KEY_|VALUE_|PARAMETERS)/i.test(key)) {
		delete env[key];
	}
}
mkdirSync(env.GNUPGHOME, { mode: 0o700 });
const git = (...args) => execFileSync('git', args, { cwd: root, env, stdio: 'pipe' });
if (screenshots) {
	git('init', '-b', 'main', repo);
} else {
	git('init', '--bare', 'origin.git');
	git('init', '-b', 'topic', repo);
	git('-C', repo, 'config', 'user.name', 'UI Test');
	git('-C', repo, 'config', 'user.email', 'ui@example.invalid');
	git('-C', repo, 'remote', 'add', 'origin', join(root, 'origin.git'));
	writeFileSync(join(repo, 'example.txt'), 'one\ntwo\nthree\n');
	writeFileSync(join(repo, '.gitignore'), '.vscode/\n');
	git('-C', repo, 'add', '.');
	git('-C', repo, 'commit', '-m', 'Initial');
	git('-C', repo, 'branch', 'main');
	git('-C', repo, 'push', '-u', 'origin', 'topic');
	const gpg = process.env.GPG_PATH || (windows ? 'C:/Program Files/Git/usr/bin/gpg.exe' : 'gpg');
	if (windows) {
		env.GNUPGHOME = execFileSync('C:/Program Files/Git/usr/bin/cygpath.exe', ['-u', env.GNUPGHOME], {
			encoding: 'utf8'
		}).trim();
	}
	execFileSync(
		gpg,
		[
			'--batch',
			'--pinentry-mode',
			'loopback',
			'--passphrase',
			'',
			'--quick-generate-key',
			'UI Test <ui@example.invalid>',
			'ed25519',
			'sign',
			'1d'
		],
		{ env, stdio: 'pipe' }
	);
	git('-C', repo, 'config', 'gpg.program', gpg);
	git('-C', repo, 'config', 'user.signingkey', 'ui@example.invalid');
}
const exe =
	process.env.VSCODE_PATH ||
	(windows
		? join(process.env.LOCALAPPDATA, 'Programs', 'Microsoft VS Code', 'Code.exe')
		: await downloadAndUnzipVSCode('stable'));
const driver = join(root, 'extensions', 'commitpro-test');
mkdirSync(driver, { recursive: true });
writeFileSync(
	join(driver, 'package.json'),
	JSON.stringify({
		name: 'commitpro-test',
		publisher: 'local',
		version: '0.0.1',
		engines: { vscode: '^1.100.0' },
		main: './driver.js',
		activationEvents: ['onStartupFinished']
	})
);
writeFileSync(
	join(driver, 'driver.js'),
	[
		"const vscode=require('vscode');",
		'exports.activate=()=>{',
		'if(vscode.workspace.workspaceFolders?.[0]?.uri.fsPath.toLowerCase()!==' +
			JSON.stringify(repo.toLowerCase()) +
			')return;',
		'require(' +
			JSON.stringify(resolve(screenshots ? 'e2e/showcase.cjs' : 'e2e/suite.cjs')) +
			").run().catch(()=>{}).finally(()=>vscode.commands.executeCommand('workbench.action.closeWindow'));",
		'};'
	].join('\n')
);
const installed = join(root, 'extensions', 'commit-pro');
mkdirSync(installed);
for (const entry of ['out', 'package.json', 'resources']) {
	cpSync(resolve(entry), join(installed, entry), { recursive: true });
}
const child = spawn(
	exe,
	[
		'--user-data-dir=' + profile,
		'--extensions-dir=' + join(root, 'extensions'),
		...(process.platform === 'linux' && process.env.GITHUB_ACTIONS ? ['--no-sandbox', '--disable-gpu'] : []),
		'--disable-workspace-trust',
		'--skip-welcome',
		'--skip-release-notes',
		'--remote-debugging-port=' + port,
		repo
	],
	{ env, windowsHide: true, stdio: ['ignore', 'ignore', 'inherit'] }
);
const start = Date.now();
const exitCode = await new Promise((ok, fail) => {
	child.once('error', fail);
	child.once('exit', ok);
	// macOS keeps Electron running after its last window closes.
	const timer = setInterval(() => {
		if (Date.now() - start > 360000) {
			clearInterval(timer);
			child.kill();
			ok(1);
		} else if (existsSync(join(root, 'finished'))) {
			clearInterval(timer);
			child.kill();
			ok(0);
		}
	}, 1000);
	timer.unref();
});
// Git for Windows can keep the test runner's output pipe open through its agent.
if (windows && !screenshots && !process.env.GPG_PATH) {
	execFileSync('C:/Program Files/Git/usr/bin/gpgconf.exe', ['--homedir', env.GNUPGHOME, '--kill', 'gpg-agent'], {
		env, stdio: 'pipe', timeout: 10000
	});
}
const file = join(root, 'results.txt');
const report = existsSync(file) ? readFileSync(file, 'utf8') : 'No report';
process.stdout.write(report);
process.exitCode = exitCode || Number(!report.endsWith('PASS\n'));
