import { SecretFinding } from '../../core/types';

interface SecretRule {
	readonly name: string;
	readonly pattern: RegExp;
}

const SECRET_RULES: readonly SecretRule[] = [
	{ name: 'AWS Access Key', pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
	{ name: 'GitHub Token', pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{22,}\b/ },
	{ name: 'Stripe Secret Key', pattern: /\b(?:sk|rk)_live_[0-9a-zA-Z]{20,}\b/ },
	{ name: 'Slack Token', pattern: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/ },
	{ name: 'Private Key Block', pattern: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/ },
	{ name: 'Google API Key', pattern: /\bAIza[0-9A-Za-z_-]{35}\b/ },
	{
		name: 'Hardcoded Secret Assignment',
		pattern: /\b(?:api[_-]?key|secret[_-]?key|access[_-]?token|private[_-]?key|client[_-]?secret)\s*[:=]\s*['"][A-Za-z0-9_\-./+=]{16,}['"]/i
	}
];

export interface LineEntry {
	readonly line: number;
	readonly text: string;
}

/**
 * Extracts newly added lines (1-based target line numbers) from a unified diff (`git diff -U0`).
 */
export function extractAddedLinesFromDiff(diffText: string): LineEntry[] {
	const added: LineEntry[] = [];
	let currentNewLine = 0;

	for (const rawLine of diffText.split(/\r?\n/)) {
		const hunkMatch = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(rawLine);
		if (hunkMatch) {
			currentNewLine = parseInt(hunkMatch[1], 10);
			continue;
		}
		if (currentNewLine <= 0) {
			continue;
		}
		if (rawLine.startsWith('+++') || rawLine.startsWith('---')) {
			continue;
		}
		if (rawLine.startsWith('+')) {
			added.push({ line: currentNewLine, text: rawLine.slice(1) });
			currentNewLine++;
		} else if (!rawLine.startsWith('-') && !rawLine.startsWith('\\')) {
			currentNewLine++;
		}
	}

	return added;
}

/**
 * Masks sensitive values so previews never expose full credentials in UI dialogs or logs.
 */
function maskPreview(lineText: string): string {
	const trimmed = lineText.trim();
	const masked = trimmed.replace(/([A-Za-z0-9_\-./+=]{6})[A-Za-z0-9_\-./+=]{8,}/g, '$1…');
	return masked.length > 72 ? masked.slice(0, 72) + '…' : masked;
}

/**
 * Scans lines for suspected secrets or credentials completely offline.
 */
export function scanLinesForSecrets(file: string, lines: readonly LineEntry[]): SecretFinding[] {
	const findings: SecretFinding[] = [];
	for (const entry of lines) {
		if (/commitpro-ignore-secret/i.test(entry.text)) {
			continue;
		}
		for (const rule of SECRET_RULES) {
			if (rule.pattern.test(entry.text)) {
				findings.push({
					file,
					line: entry.line,
					rule: rule.name,
					preview: maskPreview(entry.text)
				});
				break;
			}
		}
	}
	return findings;
}

export function scanContentForSecrets(file: string, content: string): SecretFinding[] {
	const entries: LineEntry[] = content.split(/\r?\n/).map((text, idx) => ({ line: idx + 1, text }));
	return scanLinesForSecrets(file, entries);
}

export function scanLinesForTodos(file: string, lines: readonly LineEntry[]): { file: string; line: number; text: string }[] {
	const items: { file: string; line: number; text: string }[] = [];
	for (const entry of lines) {
		if (/\b(TODO|FIXME)\b/i.test(entry.text)) {
			items.push({ file, line: entry.line, text: entry.text.trim() });
		}
	}
	return items;
}
