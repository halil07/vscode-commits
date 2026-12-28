import * as path from 'node:path';
import * as vscode from 'vscode';
import { GitFileChange } from '../../core/types';

type Group = 'merge' | 'index' | 'working' | 'untracked';
type Revision = (root: string, file: string, ref: string) => vscode.Uri;

const labels = {
	merge: 'Merge Changes',
	index: 'Staged Changes',
	working: 'Changes',
	untracked: 'Untracked Files'
} as const;

const statusNames: Record<string, string> = {
	M: 'Modified', A: 'Added', D: 'Deleted', R: 'Renamed', C: 'Copied', T: 'Type changed',
	U: 'Conflict', '?': 'Untracked'
};

/** One native Source Control entry per repository, only when built-in Git is off. */
export class RepositorySourceControl implements vscode.Disposable, vscode.FileDecorationProvider {
	readonly source: vscode.SourceControl;
	private readonly groups = new Map<Group, vscode.SourceControlResourceGroup>();
	private readonly changed = new vscode.EventEmitter<vscode.Uri[]>();
	readonly onDidChangeFileDecorations = this.changed.event;
	private readonly decorations = new Map<string, vscode.FileDecoration>();
	private readonly registration: vscode.Disposable;

	constructor(root: vscode.Uri, private readonly revision: Revision) {
		this.source = vscode.scm.createSourceControl('commitPro', 'CommitLoom', root);
		this.registration = vscode.window.registerFileDecorationProvider(this);
		this.source.acceptInputCommand = {
			command: 'commitPro.commitStaged', title: 'Commit Staged Changes', arguments: [root.fsPath]
		};
		this.source.quickDiffProvider = {
			provideOriginalResource: uri => {
				const file = path.relative(root.fsPath, uri.fsPath);
				if (uri.scheme !== 'file' || file === '..' || file.startsWith('..' + path.sep) || path.isAbsolute(file)) {
					return undefined;
				}
				return revision(root.fsPath, file, ':0');
			}
		};
		for (const id of Object.keys(labels) as Group[]) {
			const group = this.source.createResourceGroup(id, labels[id]);
			group.hideWhenEmpty = true;
			this.groups.set(id, group);
		}
	}

	provideFileDecoration(uri: vscode.Uri): vscode.FileDecoration | undefined {
		return this.decorations.get(uri.toString());
	}

	update(changes: GitFileChange[]): void {
		const rows: Record<Group, vscode.SourceControlResourceState[]> = {
			merge: [], index: [], working: [], untracked: []
		};
		const invalidated = new Map<string, vscode.Uri>();
		for (const group of this.groups.values()) {
			for (const row of group.resourceStates) { invalidated.set(row.resourceUri.toString(), row.resourceUri); }
		}
		this.decorations.clear();
		for (const change of changes) {
			const key = change.uri.toString();
			invalidated.set(key, change.uri);
			const status = change.isModifiedInWorkTree ? change.workTreeStatus : change.indexStatus;
			const color = change.isConflicted ? 'gitDecoration.conflictingResourceForeground'
				: change.isUntracked ? 'gitDecoration.untrackedResourceForeground'
				: status === 'D' ? 'gitDecoration.deletedResourceForeground'
				: status === 'A' ? 'gitDecoration.addedResourceForeground' : 'gitDecoration.modifiedResourceForeground';
			this.decorations.set(key, {
				badge: change.isConflicted ? '!' : change.isUntracked ? 'U' : status,
				tooltip: statusNames[status], color: new vscode.ThemeColor(color), propagate: true
			});
			if (change.isConflicted) {
				rows.merge.push(this.row(change, 'merge'));
			} else if (change.isUntracked) {
				rows.untracked.push(this.row(change, 'untracked'));
			} else {
				if (change.isStaged) { rows.index.push(this.row(change, 'index')); }
				if (change.isModifiedInWorkTree) { rows.working.push(this.row(change, 'working')); }
			}
		}
		for (const [id, group] of this.groups) {
			group.resourceStates = rows[id];
		}
		this.source.count = changes.length;
		this.source.inputBox.placeholder = rows.index.length ? 'Commit staged changes ({0})'
			: changes.length ? 'Stage files with + to commit' : 'No changes';
		this.changed.fire([...invalidated.values()]);
	}

	private row(change: GitFileChange, group: Group): vscode.SourceControlResourceState {
		const { uri, repoRoot, relativePath, originalRelativePath } = change;
		const staged = group === 'index';
		const status = staged ? change.indexStatus : change.workTreeStatus;
		const name = path.basename(relativePath);
		const tooltip = statusNames[status] ?? status;
		const icon = group === 'merge' ? 'warning' : status === 'D' ? 'diff-removed'
			: status === 'R' ? 'diff-renamed' : status === 'A' || status === '?' ? 'diff-added' : 'diff-modified';
		let command: vscode.Command;
		if (group === 'merge') {
			command = { title: 'Resolve Conflict', command: 'commitPro.openThreeWayMerge', arguments: [uri] };
		} else if (group === 'untracked') {
			command = { title: 'Open File', command: 'vscode.open', arguments: [uri] };
		} else {
			const before = this.revision(repoRoot, staged ? originalRelativePath ?? relativePath : relativePath,
				staged ? 'HEAD' : ':0');
			const after = staged ? this.revision(repoRoot, relativePath, ':0')
				: status === 'D' ? this.revision(repoRoot, relativePath, 'EMPTY') : uri;
			const title = name + (staged ? ' (HEAD ↔ Index)' : ' (Index ↔ Working Tree)');
			command = { title, command: 'vscode.diff', arguments: [before, after, title] };
		}
		return {
			resourceUri: uri, contextValue: group, command,
			decorations: { tooltip, strikeThrough: status === 'D', iconPath: new vscode.ThemeIcon(icon) }
		};
	}

	dispose(): void {
		this.registration.dispose();
		this.changed.dispose();
		this.source.dispose();
	}
}

/** Offer the switch once, without interrupting startup or overriding explicit choices. */
export async function offerSourceControl(state: vscode.Memento): Promise<void> {
	const key = 'commitPro.sourceControlOffered';
	if (!vscode.workspace.isTrusted || state.get(key, false)) { return; }
	const git = vscode.workspace.getConfiguration('git');
	const preference = git.inspect<boolean>('enabled');
	if (!git.get('enabled', true) || preference?.workspaceValue !== undefined ||
		preference?.globalValue !== undefined || preference?.workspaceFolderValue !== undefined) {
		return;
	}
	await state.update(key, true);
	const choice = await vscode.window.showInformationMessage(
		'Use CommitLoom for Source Control? This turns off built-in Git in this workspace only ("git.enabled": false).',
		'Use CommitLoom', 'Keep Built-in Git'
	);
	if (choice === 'Use CommitLoom' && vscode.workspace.getConfiguration('git').get('enabled', true)) {
		await setBuiltInGit(false);
	}
}

async function setBuiltInGit(enabled: boolean): Promise<void> {
	await vscode.workspace.getConfiguration('git').update('enabled', enabled, vscode.ConfigurationTarget.Workspace);
	await vscode.commands.executeCommand('workbench.view.scm');
}

/** Use the configuration API so comments and other workspace preferences survive. */
export async function chooseSourceControl(): Promise<void> {
	const config = vscode.workspace.getConfiguration('git');
	const builtIn = config.get('enabled', true);
	const action = builtIn ? 'Use CommitLoom' : 'Use Built-in Git';
	const choice = await vscode.window.showInformationMessage(
		`${action} for Source Control in this workspace?`,
		{
			modal: true,
			detail: `This writes "git.enabled": ${!builtIn} to workspace settings. ` +
				(builtIn ? 'CommitLoom will show changes and commit staged files. Features from the built-in Git extension will be unavailable.'
					: 'VS Code Git will show changes. CommitLoom’s commit editor and history will stay available.')
		},
		action
	);
	if (choice === action) {
		await setBuiltInGit(!builtIn);
	}
}
