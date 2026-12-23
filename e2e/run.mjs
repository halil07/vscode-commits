import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import process from 'node:process';
import { createServer } from 'node:net';

const root = mkdtempSync(join(tmpdir(), 'commitpro-ui-'));
process.stdout.write(root + '\n');
const repo = join(root, 'repo');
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
		'editor.minimap.enabled': false
	})
);
const env = {
	...process.env,
	GIT_CONFIG_GLOBAL: join(root, 'gitconfig'),
	GIT_CONFIG_NOSYSTEM: '1',
	GNUPGHOME: join(root, 'keys'),
	CP_PORT: String(port),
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
git('init', '--bare', 'origin.git');
git('init', '-b', 'topic', 'repo');
git('-C', 'repo', 'config', 'user.name', 'UI Test');
git('-C', 'repo', 'config', 'user.email', 'ui@example.invalid');
git('-C', 'repo', 'remote', 'add', 'origin', join(root, 'origin.git'));
writeFileSync(join(repo, 'example.txt'), 'one\ntwo\nthree\n');
writeFileSync(join(repo, '.gitignore'), '.vscode/\n');
git('-C', 'repo', 'add', '.');
git('-C', 'repo', 'commit', '-m', 'Initial');
git('-C', 'repo', 'branch', 'main');
git('-C', 'repo', 'push', '-u', 'origin', 'topic');
const gpg = process.env.GPG_PATH || 'C:/Program Files/Git/usr/bin/gpg.exe';
env.GNUPGHOME = execFileSync('C:/Program Files/Git/usr/bin/cygpath.exe', ['-u', env.GNUPGHOME], {
	encoding: 'utf8'
}).trim();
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
git('-C', 'repo', 'config', 'gpg.program', gpg);
git('-C', 'repo', 'config', 'user.signingkey', 'ui@example.invalid');
const exe =
	process.env.VSCODE_PATH || join(process.env.LOCALAPPDATA, 'Programs', 'Microsoft VS Code', 'Code.exe');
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
			JSON.stringify(resolve('e2e/suite.cjs')) +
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
		'--disable-workspace-trust',
		'--skip-welcome',
		'--skip-release-notes',
		'--remote-debugging-port=' + port,
		repo
	],
	{ env, windowsHide: true, stdio: 'ignore' }
);
const exitCode = await new Promise((ok) => child.on('exit', ok));
const file = join(root, 'results.txt');
const report = existsSync(file) ? readFileSync(file, 'utf8') : 'No report';
process.stdout.write(report);
process.exitCode = exitCode || Number(!report.endsWith('PASS\n'));
