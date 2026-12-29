const paths = {
	history: 'M3 11a9 9 0 119 10 9 9 0 01-8-5M3 4v7h7m2-4v5l4 2',
	search: 'M17 10A7 7 0 113 10a7 7 0 0114 0zm-2 5 6 6',
	pull: 'M12 3v14m-6-6 6 6 6-6M4 16v5h16v-5',
	merge: 'M6 3v6q0 4 6 4t6 5v3M18 3v15M3 6l3-3 3 3m6 0 3-3 3 3',
	check: 'M4 12l5 5L20 6',
	rebase: 'M3 7h17l-4-4M21 17H4l4 4',
	save: 'M4 3h12l5 5v13H4zM8 3v6h8V3M8 21v-8h9v8',
	play: 'M6 4v16l13-8z',

	repo: 'M5 18V5a2 2 0 012-2h12v18H7a3 3 0 010-6h12M9 3v12',
	branch: 'M6 3v12m0 0a3 3 0 100 6 3 3 0 000-6zm0 0c0-5 12 0 12-6m0 0a3 3 0 100-6 3 3 0 000 6z',
	commits: 'M2 12h6m8 0h6m-6 0a4 4 0 11-8 0 4 4 0 018 0z',
	terminal: 'm4 6 6 6-6 6m9 0h7',
	refresh: 'M20 10a8 8 0 10-1 6M20 4v6h-6',
	files: 'M8 3h8l4 4v10H8zM4 7v14h12M15 3v5h5',
	edit: 'M4 16 17 3l4 4-13 13-5 1zM14 6l4 4',
	options: 'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 11-4 0 2 2 0 014 0zm6 10a2 2 0 11-4 0 2 2 0 014 0z',
	checks: 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6',
	push: 'M12 17V3m-6 6 6-6 6 6M4 16v5h16v-5',
	empty: 'M5 5h9l4 4v10H5zM13 5v5h5M8 13l2 2 4-4',
};

export function icon(name: keyof typeof paths): string {
	return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name === 'empty' ? 1 : 1.7}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}

export const webviewStyles = `
	* { box-sizing: border-box; }
	[hidden] { display: none !important; }
	body {
		--bg: var(--vscode-editor-background);
		--fg: var(--vscode-foreground);
		--accent: var(--vscode-textLink-foreground);
		--muted: var(--vscode-descriptionForeground);
		--line: var(--vscode-contrastBorder, color-mix(in srgb, var(--fg) 17%, var(--bg)));
		--surface: color-mix(in srgb, var(--fg) 4%, var(--bg));
		--wash: color-mix(in srgb, var(--accent) 12%, transparent);
		--pad: clamp(14px, 2vw, 30px);
		font: var(--vscode-font-size, 13px)/1.45 var(--vscode-font-family, sans-serif);
		color: var(--fg);
		background: var(--bg);
		padding: 0;
		margin: 0;
		display: flex;
		flex-direction: column;
		height: 100vh;
	}

	svg[aria-hidden] { width: 16px; height: 16px; flex: none; pointer-events: none; }
	:where(button, input, select, textarea) {
		font: inherit;
		color: inherit;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 6px;
		padding: 6px 10px;
		min-width: 0;
	}
	:where(button) {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		background: transparent;
		cursor: pointer;
		font-size: 12px;
		font-weight: 500;
	}
	:where(button:enabled:hover) { background: var(--vscode-list-hoverBackground); }
	:where(button:disabled) { opacity: .55; cursor: default; }
	:where(button.primary, button.btn-primary) {
		color: var(--vscode-button-foreground);
		background: var(--vscode-button-background);
		border-color: var(--vscode-contrastBorder, transparent);
		font-weight: 600;
	}
	:is(button.primary, button.btn-primary):enabled:hover { background: var(--vscode-button-hoverBackground); }
	:focus-visible { outline: 2px solid var(--vscode-focusBorder); outline-offset: 1px; }
	option { background: var(--vscode-dropdown-background); color: var(--vscode-dropdown-foreground); }
	.page-bar, .action-bar, .page-title, .pill {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 9px;
	}
	.page-bar, .action-bar { background: var(--surface); padding: 13px var(--pad); }
	.page-bar { border-bottom: 1px solid var(--line); }
	.action-bar { justify-content: flex-end; border-top: 1px solid var(--line); }
	.action-bar button { min-height: 36px; padding-inline: 16px; font-size: 13px; }
	.page-title { margin: 0; font-size: 16px; font-weight: 600; }
	.page-title svg { width: 19px; height: 19px; color: var(--accent); }
	.pill { display: inline-flex; padding: 3px 10px; background: var(--wash); color: var(--accent); border-radius: 18px; font-size: 12px; font-weight: 500; overflow-wrap: anywhere; }
	.muted { font-size: 12px; color: var(--muted); }
	.sheet { border: 1px solid var(--line); border-radius: 10px; background: var(--surface); }
	:where(code, pre) { font-family: var(--vscode-editor-font-family, monospace); }
`;

export const rebaseStyles = `
	main { flex: 1; overflow: auto; padding: var(--pad); }
	.page-bar .muted { margin-left: auto; }
	select { font: 600 12px var(--vscode-editor-font-family, monospace); background: var(--bg); color: var(--accent); }
	[data-operation=drop] select { color: var(--vscode-errorForeground); }
	[data-operation=drop] .subject { text-decoration: line-through; opacity: .65; }
	:is([data-operation=squash], [data-operation=fixup]) select { color: var(--vscode-editorWarning-foreground); }
	[data-operation=reword] select { color: var(--vscode-gitDecoration-addedResourceForeground); }
	[data-operation]:hover { background: var(--vscode-list-hoverBackground); }
	[data-operation] button { width: 29px; padding: 4px; font-size: 15px; }
	code { color: var(--muted); }
`;
