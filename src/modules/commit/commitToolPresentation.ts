import { webviewStyles } from '../../webview';

export const commitToolStyles = `
	${webviewStyles}
	.header, .identity, .tools, .section-heading, .changelist-bar, .conv-bar, .editor-footer, footer, .btn-row {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.header, .tools, .section-heading, .conv-bar, .editor-footer, footer, .btn-row { flex-wrap: wrap; }
	.header, footer { padding: 13px var(--pad); background: var(--surface); }
	.header { border-bottom: 1px solid var(--line); }
	.identity { flex: 1 1 220px; font-size: 15px; font-weight: 600; min-width: 0; }
	.identity > svg, h2 svg, summary svg { color: var(--accent); width: 19px; height: 19px; }
	#repoLabel, #branch { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.branch, .badge {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 2px 9px;
		border-radius: 20px;
		background: var(--wash);
		color: var(--accent);
		font-size: 12px;
		font-weight: 500;
	}
	.branch { max-width: 50%; }
	#repoSelect { flex: 0 1 auto; max-width: min(230px, 100%); }
	button, select, input[type=text], textarea {
		font: inherit;
		min-width: 0;
		border-radius: 6px;
		padding: 6px 10px;
		color: var(--fg);
		background: var(--surface);
		border: 1px solid var(--line);
	}
	select { flex: 1; text-overflow: ellipsis; height: 34px; }
	option { background: var(--vscode-dropdown-background); color: var(--vscode-dropdown-foreground); }
	button {
		display: inline-flex;
		justify-content: center;
		align-items: center;
		gap: 6px;
		cursor: pointer;
		font-size: 12px;
		font-weight: 500;
		background: var(--vscode-button-background);
		color: var(--vscode-button-foreground);
		border-color: transparent;
	}
	button.secondary { background: transparent; color: var(--fg); border-color: var(--line); }
	.tools button { border-color: transparent; }
	.tools { gap: 2px; }
	#draftBtn { color: var(--accent); background: var(--wash); }
	button:enabled:hover { background: var(--vscode-button-hoverBackground); }
	button.secondary:enabled:hover, #draftBtn:enabled:hover, summary:hover { background: var(--vscode-list-hoverBackground); }
	button:disabled { opacity: .58; cursor: default; }
	:focus-visible { outline: 2px solid var(--vscode-focusBorder); outline-offset: 1px; }
	input[type=checkbox] { width: 15px; height: 15px; margin: 0; accent-color: var(--vscode-button-background); cursor: inherit; }
	main { display: grid; grid-template-columns: minmax(300px, 37%) 1fr; flex: 1; min-height: 0; }
	section { min-height: 0; min-width: 0; display: flex; flex-direction: column; }
	.changes, .form { padding: var(--pad); overflow: auto; }
	.changes { border-right: 1px solid var(--line); }
	.section-heading { min-height: 32px; margin-bottom: 16px; }
	h2, summary, #selection, .options-grid label { display: flex; align-items: center; gap: 9px; }
	h2 { margin: 0 auto 0 0; font-size: 1.25em; font-weight: 600; }
	#selection { cursor: pointer; padding: 16px 2px 10px; color: var(--muted); }
	.files-box { flex: 1; min-height: 160px; overflow: auto; border-top: 1px solid var(--line); padding-top: 6px; }
	.empty { height: 100%; display: grid; place-content: center; justify-items: center; gap: 6px; text-align: center; }
	.empty svg { width: 64px; height: 64px; color: var(--accent); margin-bottom: 8px; }
	.empty strong { font-size: 1.12em; font-weight: 600; }
	.hint, #feedback, .editor-footer { color: var(--muted); font-size: 12px; }
	.hint { margin: 10px 0 0; }
	.section-title { margin: 12px 0 4px; color: var(--muted); font-weight: 600; }
	button.file-name, button.folder-row, button.history-item { background: transparent; color: inherit; justify-content: start; text-align: left; }
	button.folder-row, button.history-item { width: 100%; display: block; }
	button:is(.file-name, .folder-row, .history-item):enabled:hover { background: var(--vscode-list-hoverBackground); }
	.form { flex: 1; }
	.editor, details { border-radius: 10px; border: 1px solid var(--line); background: var(--surface); }
	.editor:focus-within { border-color: var(--vscode-focusBorder); }
	.conv-bar { padding: 10px 14px; border-bottom: 1px solid var(--line); }
	.chip { color: var(--fg); background: var(--bg); border-color: var(--line); padding: 4px 9px; font-family: var(--vscode-editor-font-family, monospace); }
	.chip::before { content: ""; width: 7px; height: 7px; background: var(--dot); border-radius: 50%; }
	.chip[data-prefix^=feat] { --dot: #4dc69b; }
	.chip[data-prefix^=fix] { --dot: #f28080; }
	.chip[data-prefix^=refactor] { --dot: #b192f7; }
	.chip[data-prefix^=docs] { --dot: #61aff4; }
	.chip[data-prefix^=test] { --dot: #e6b358; }
	.chip[data-prefix^=chore] { --dot: #93a4b8; }
	.chip:enabled:hover, .chip[aria-pressed=true] { background: var(--wash); border-color: var(--accent); }
	textarea {
		display: block;
		width: 100%;
		height: clamp(120px, 23vh, 400px);
		min-height: 80px;
		line-height: 1.6;
		padding: 15px;
		resize: vertical;
		border: 0;
		border-radius: 0;
		background: transparent;
		font-family: var(--vscode-editor-font-family, monospace);
	}
	textarea:focus { outline: none; }
	.editor-footer { justify-content: space-between; padding: 8px 15px 12px; }
	kbd { font: inherit; border-radius: 4px; border: 1px solid var(--line); padding: 1px 5px; }
	#charCount.long { color: var(--vscode-editorWarning-foreground); }
	details { margin-top: 16px; }
	summary { cursor: pointer; list-style: none; padding: 13px 16px; font-size: 1.06em; font-weight: 600; border-radius: 9px; }
	summary::after { content: ""; width: 6px; height: 6px; border: solid var(--muted); border-width: 0 1.5px 1.5px 0; transform: rotate(-45deg); margin: 0 4px 0 auto; }
	details[open] summary::after { transform: rotate(45deg); }
	.options-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(155px, 100%), 1fr));
		gap: 10px;
		padding: 4px 16px 16px;
	}
	.options-grid label { cursor: pointer; min-height: 24px; }
	.options-grid label:has(:disabled) { opacity: .65; cursor: default; }
	.author-row { padding: 0 16px 16px; }
	.author-row input { width: 100%; background: var(--bg); }
	#indexHint { margin: 0 16px 10px; }
	footer { border-top: 1px solid var(--line); }
	#feedback { flex: 1 1 140px; }
	#feedback:empty { display: none; }
	.btn-row { margin-left: auto; }
	.btn-row button { min-height: 37px; font-size: 13px; padding-inline: 18px; font-weight: 600; }
	#suggestion { background: var(--wash); padding: 12px; margin-bottom: 10px; border-left: 2px solid var(--accent); overflow-wrap: anywhere; }
	#suggestion p { margin: 0 0 8px; white-space: pre-wrap; }
	.op-banner {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
		padding: 8px 16px;
		background: var(--vscode-inputValidation-warningBackground, rgba(229, 192, 123, 0.16));
		border-bottom: 1px solid var(--vscode-inputValidation-warningBorder, #e5c07b);
		font-size: 12px;
	}
	.op-banner strong { flex: 1; }
	.op-banner button { padding: 4px 8px; font-size: 11px; }
	.file-row {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 5px;
		border-radius: 3px;
		cursor: pointer;
	}
	.file-row:hover { background: var(--vscode-list-hoverBackground); }
	.folder-row {
		overflow-wrap: anywhere;
		padding: 4px 6px;
		font-size: 12px;
		font-weight: 600;
		opacity: 0.85;
		cursor: pointer;
		user-select: none;
	}
	.folder-row:hover { background: var(--vscode-list-hoverBackground); border-radius: 3px; }
	.file-name {
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 13px;
	}
	button.file-name { display: block; padding: 4px; }
	.file-name:hover { text-decoration: underline; }
	.history-dropdown {
		border: 1px solid var(--vscode-panel-border);
		border-radius: 4px;
		background: var(--vscode-menu-background, var(--vscode-editor-background));
		margin-bottom: 8px;
		max-height: 140px;
		overflow-y: auto;
	}
	.history-item {
		padding: 5px 8px;
		font-size: 12px;
		cursor: pointer;
		border-bottom: 1px solid var(--vscode-panel-border);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.history-item:last-child { border-bottom: none; }
	.history-item:hover { background: var(--vscode-list-hoverBackground); }
	.file-ctx-menu {
		position: fixed;
		display: none;
		z-index: 9999;
		min-width: 175px;
		background: var(--vscode-menu-background, #252526);
		color: var(--vscode-menu-foreground, #ccc);
		border: 1px solid var(--vscode-menu-border, #454545);
		border-radius: 4px;
		box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
		padding: 4px 0;
	}
	.file-ctx-item {
		padding: 6px 12px;
		font-size: 12px;
		cursor: pointer;
	}
	.file-ctx-item:hover {
		background: var(--vscode-menu-selectionBackground, #094771);
		color: var(--vscode-menu-selectionForeground, #fff);
	}
	.file-ctx-sep { height: 1px; background: var(--vscode-menu-separatorBackground, #454545); margin: 4px 0; }
	body[class*="high-contrast"] :is(button, textarea, input, select, .files-box) {
		border: 1px solid var(--vscode-contrastBorder, currentColor);
	}

	@media (max-width: 739px), (max-height: 400px) {
		main { flex: none; }
		.form, .changes { overflow: visible; }
		.files-box { max-height: 38vh; flex: auto; }
	}
	@media (max-width: 739px) {
		main { display: block; }
		.identity { flex-basis: 100%; }
		.files-box { min-height: 0; }
		.empty { padding: 20px 0; }
		.changes { border-right: 0; border-bottom: 1px solid var(--line); }
		textarea { height: 135px; }
		.tools button, .btn-row button { padding-inline: 7px; }
	}
`;
