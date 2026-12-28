import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs/promises';
import { GitCliService } from '../../core/gitCliService';
import { CommitOptions, QualityGateResult, SecretFinding } from '../../core/types';
import { extractAddedLinesFromDiff, scanContentForSecrets, scanLinesForTodos } from './secretScanner';

/**
 * FR-3.3: Pre-Commit AST, LSP, Diff-TODO & Offline Secret Quality Gates Engine.
 * Executes Reformat Code, Optimize Imports, Static Code Analysis (Diagnostics),
 * Offline Secret Scanning, and TODO/FIXME verification on files targeted for commit.
 */
export class QualityGatesService {
	constructor(private readonly gitCli?: GitCliService) {}

	public async runPreCommitQualityGates(
		repoRoot: string,
		relativeFilePaths: string[],
		options: CommitOptions,
		indexMode = false
	): Promise<{ proceed: boolean; summary: QualityGateResult }> {
		const errors: string[] = [];
		const warnings: string[] = [];
		const todoItems: { file: string; line: number; text: string }[] = [];
		const secretFindings: SecretFinding[] = [];
		const analysisChangedFiles: string[] = [];
		const todoDiffOnly = vscode.workspace
			.getConfiguration('commitPro.qualityGates')
			.get<boolean>('todoDiffOnly', false);
		const checkSecrets = options.checkSecrets ?? vscode.workspace
			.getConfiguration('commitPro.qualityGates')
			.get<boolean>('checkSecrets', true);

		for (const relPath of relativeFilePaths) {
			const fullPath = path.join(repoRoot, relPath);
			const fileUri = vscode.Uri.file(fullPath);

			try {
				await fs.access(fullPath);
			} catch {
				if (!indexMode) {
					continue;
				}
			}
			const analysisBefore = options.analyzeCode && (options.reformatCode || options.optimizeImports)
				? await vscode.workspace.openTextDocument(fileUri).then(doc => ({ doc, text: doc.getText() }), () => undefined)
				: undefined;
			if (options.reformatCode) {
				await this.formatDocumentIfSupported(fileUri);
			}

			if (options.optimizeImports) {
				await this.optimizeImportsIfSupported(fileUri);
			}

			if (analysisBefore && analysisBefore.text !== analysisBefore.doc.getText()) {
				analysisChangedFiles.push(relPath);
			} else if (options.analyzeCode) {
				const diagnostics = vscode.languages.getDiagnostics(fileUri);
				for (const diag of diagnostics) {
					if (diag.severity === vscode.DiagnosticSeverity.Error) {
						errors.push(`${relPath}:${diag.range.start.line + 1} — ${diag.message}`);
					} else if (diag.severity === vscode.DiagnosticSeverity.Warning) {
						warnings.push(`${relPath}:${diag.range.start.line + 1} — ${diag.message}`);
					}
				}
			}

			if (options.checkTodo || checkSecrets) {
				try {
					let diffAddedLines: ReturnType<typeof extractAddedLinesFromDiff> | undefined;
					if (options.checkTodo && todoDiffOnly && this.gitCli) {
						const diffText = await this.gitCli.getFileDiff(repoRoot, relPath, indexMode, !indexMode);
						if (diffText.trim()) {
							diffAddedLines = extractAddedLinesFromDiff(diffText);
						}
					}

					let content = '';
					if (checkSecrets || !diffAddedLines) {
						if (indexMode && this.gitCli) {
							const staged = await this.gitCli.execGit(repoRoot, ['show', ':' + relPath.replace(/\\/g, '/')], {
								omitOutput: true, allowNonZeroExit: true
							});
							if (staged.exitCode !== 0) {
								continue;
							}
							content = staged.stdout;
						} else {
							content = await fs.readFile(fullPath, 'utf8');
						}
					}

					if (options.checkTodo) {
						if (diffAddedLines) {
							todoItems.push(...scanLinesForTodos(relPath, diffAddedLines));
						} else {
							const lines = content.split(/\r?\n/).map((text, idx) => ({ line: idx + 1, text }));
							todoItems.push(...scanLinesForTodos(relPath, lines));
						}
					}

					if (checkSecrets) {
						const found = scanContentForSecrets(relPath, content);
						secretFindings.push(...found);
					}
				} catch {
					// Ignore binary or unreadable files
				}
			}
		}
		if (analysisChangedFiles.length > 0) {
			const files = analysisChangedFiles.join(', ');
			warnings.push('Diagnostics may be stale after pre-commit edits: ' + files);
			await vscode.window.showWarningMessage(
				'Pre-commit edits changed ' + files + '. Diagnostics may be out of date. Review Problems and retry after they update.',
				{ modal: true }
			);
			return { proceed: false, summary: { passed: false, errors, warnings, todoItems, secretFindings } };
		}
		if (secretFindings.length > 0) {
			const first = secretFindings[0];
			const choice = await vscode.window.showWarningMessage(
				`Secret Scanner detected ${secretFindings.length} potential credential(s) (e.g. ${first.rule} in ${first.file}:${first.line}). Commit anyway?`,
				{ modal: true },
				'Commit Anyway',
			);
			if (choice !== 'Commit Anyway') {
				return {
					proceed: false,
					summary: { passed: false, errors, warnings, todoItems, secretFindings }
				};
			}
		}

		if (errors.length > 0) {
			const choice = await vscode.window.showWarningMessage(
				`Code Analysis found ${errors.length} error(s) in files being committed (e.g. ${errors[0]}). Commit anyway?`,
				{ modal: true },
				'Commit Anyway',
			);
			if (choice !== 'Commit Anyway') {
				return {
					proceed: false,
					summary: { passed: false, errors, warnings, todoItems, secretFindings }
				};
			}
		}

		if (todoItems.length > 0) {
			const firstTodo = `${todoItems[0].file}:${todoItems[0].line} (${todoItems[0].text.slice(0, 60)})`;
			const choice = await vscode.window.showWarningMessage(
				`Check TODO found ${todoItems.length} TODO/FIXME item(s) (e.g. ${firstTodo}). Proceed with commit?`,
				{ modal: true },
				'Commit Anyway',
			);
			if (choice !== 'Commit Anyway') {
				return {
					proceed: false,
					summary: { passed: false, errors, warnings, todoItems, secretFindings }
				};
			}
		}

		return {
			proceed: true,
			summary: { passed: true, errors, warnings, todoItems, secretFindings }
		};
	}

	private async formatDocumentIfSupported(fileUri: vscode.Uri): Promise<void> {
		try {
			const doc = await vscode.workspace.openTextDocument(fileUri);
			const edits = await vscode.commands.executeCommand<vscode.TextEdit[]>(
				'vscode.executeFormatDocumentProvider',
				fileUri,
				{ tabSize: 4, insertSpaces: true }
			);
			if (edits && edits.length > 0) {
				const workspaceEdit = new vscode.WorkspaceEdit();
				workspaceEdit.set(fileUri, edits);
				await vscode.workspace.applyEdit(workspaceEdit);
				await doc.save();
			}
		} catch {
			// Formatter not available for this file type
		}
	}

	private async optimizeImportsIfSupported(fileUri: vscode.Uri): Promise<void> {
		try {
			const doc = await vscode.workspace.openTextDocument(fileUri);
			const actions = await vscode.commands.executeCommand<(vscode.Command | vscode.CodeAction)[]>(
				'vscode.executeCodeActionProvider',
				fileUri,
				new vscode.Range(0, 0, doc.lineCount - 1, doc.lineAt(doc.lineCount - 1).text.length),
				vscode.CodeActionKind.SourceOrganizeImports.value, 1
			);
			if (actions && actions.length > 0) {
				const first = actions[0];
				if ('disabled' in first && first.disabled) { return; }
				if ('edit' in first && first.edit && !await vscode.workspace.applyEdit(first.edit)) { return; }
				const command = typeof first.command === 'string' ? first as vscode.Command : first.command;
				if (command) { await vscode.commands.executeCommand(command.command, ...(command.arguments ?? [])); }
				if (doc.isDirty) { await doc.save(); }
			}
		} catch {
			// Organize imports not supported for this language
		}
	}
}
