![CommitLoom — Git graph and changelists for VS Code](docs/images/commitloom.png)

[**Download VSIX**](https://github.com/halil07/vscode-commits/releases/latest) · [Install](#install) · [Documentation (Türkçe)](https://halil07.github.io/vscode-commits/) · [Türkçe kullanım rehberi](README.tr.md) · [Report an issue](https://github.com/halil07/vscode-commits/issues)

# One file, two changes. Commit just the fix.

You fixed a search bug halfway through a refactor. Both edits are in the same file. **CommitLoom** lets you stage the fix, review exactly what goes into Git, and leave the refactor open in your editor.

Press **Alt+0** to prepare a commit. Press **Alt+9** to follow it through your branches. On macOS, use **⌘0** and **⌘9**.

![CommitLoom’s Git graph showing a search feature, merged branches, a release tag and the files in the selected commit](docs/images/history.png)

## Install

You need Git on your PATH and VS Code 1.100 or later.

1. Download the `.vsix` file under **Assets** on the [latest release](https://github.com/halil07/vscode-commits/releases/latest).
2. In VS Code, open **Extensions → … → Install from VSIX…** and select the file.
3. Open a Git repository. Run **CommitLoom** commands from the Command Palette or open **Commits** in the status bar.

Upgrading from **CommitPro**? The extension ID is still `HalilCeyhan.commit-pro`. Your `commitPro.*` settings, shortcuts and saved changelists carry over.

## Keep Source Control visible with built-in Git off

![CommitLoom listing staged, modified and untracked files in the VS Code sidebar](docs/images/source-control.png)

The first time you open the Commit editor in a trusted workspace without an explicit Git preference, CommitLoom offers to manage Source Control. Dismiss the offer to keep your current setup.

Already using `"git.enabled": false`? Open **Source Control** with **Ctrl+Shift+G**. CommitLoom automatically lists changed, staged, untracked and conflicted files for each detected repository. With built-in Git enabled, its file list stays in place.

To switch, run **CommitLoom: Switch Source Control Provider…** from the Command Palette. Confirm **Use CommitLoom** to turn off built-in Git for this workspace. The same command offers **Use Built-in Git** to switch back. Git itself must remain installed.

- Click **+** to stage or **−** to unstage. A partially staged file appears in both groups. Click **Staged Changes** files to compare HEAD with the index and **Changes** files to compare the index with the working copy.
- Enter a message in the sidebar and click **✓** or press **Ctrl+Enter** (**⌘Enter** on macOS). This commits only staged changes, even when the separate Commit editor uses changelists.
- Click a conflict to open the three-pane editor. Use **Refresh** if an external tool changes the repository without a file event.

## Choose exactly what to commit

| Your changes | Choose | What goes into Git |
| --- | --- | --- |
| The fix and the refactor share a file | **Git Index** | All staged changes, including any lines you staged earlier |
| The fix spans several complete files | **Changelist** | The current on-disk contents of each checked file, including unstaged lines |

To try the first case, open **Commit**, switch to **Git Index**, select the fixed lines in the editor and run **CommitLoom: Stage Selected Lines**. Click the file in the panel to review the staged diff. Check the other staged files, write a message and press **Ctrl+Enter** or **⌘Enter**.

For the second case, use **+ List** to group related files. In this example the search changes are ready, while the README and keyboard shortcuts can wait.

![Commit panel with search files selected, documentation left out and local pre-commit checks enabled](docs/images/commit.png)

## Find the change that caused a regression

Suppose nearby places suddenly appear in the wrong order. Open **Commits** and search for `nearbyBonus` with **-S** to find when the identifier appeared or disappeared. If the name stayed the same but the value changed, try **-G** with `nearbyBonus.*=`.

- Click a commit to inspect its files. Right-click and choose **Show Changes** to review the full diff in one tab.
- Use **Bisect** to narrow a regression down to one commit when you know a working and a broken revision.
- After a reset or rebase, look in **Reflog**. Use **+Branch** to keep a previous revision while you investigate.

## Resolve a conflict without losing either change

One branch raises the result limit to **20**. Another raises the nearby bonus to **5**. Accepting either side wholesale would lose part of the change.

Open **Resolve Conflicts in 3-Pane Merge Editor…**. Compare your version on the left with the incoming version on the right. Choose a side for the conflict, then edit the center to keep both values. Review the result before **Apply Changes & Mark Resolved** stages the file.

![Three-pane merge in ranking.ts showing different result limits and nearby bonuses around an editable center](docs/images/merge.png)

## Switch tasks and keep your place

| When you need to… | Try this |
| --- | --- |
| Review another branch while your edits stay open | Click the branch name in the status bar and choose **New Worktree**. |
| Put a change aside | Preview a shelf patch or stash. **Apply Stash (Keep)** retains the entry. **Pop Stash** removes it after a successful apply. |
| Clean up a review fix | Create a **Fixup** commit, then use **Autosquash** on an unpublished branch. Rebase rewrites history. |
| Recall an unfamiliar Git command | Open **Git commands**, choose an example and review the arguments before running it. Pin commands you use often. |

![Branch picker with worktree, tag and branch actions in the Atlas example repository](docs/images/branches.png)

## Local checks and optional AI

**Local summary** drafts a message from filenames and Git status. The offline secret scanner flags common credential patterns as you type and before a commit. In Git Index mode, secret and TODO checks read staged content. Always review the diff, since pattern checks can miss secrets.

**VS Code language model** drafts and conflict explanations are optional. Review the excerpt and the selected provider before choosing **Send excerpt**. These features require a trusted workspace and a compatible model. You can use the Git tools without an AI account.

## Develop and test

Use Node.js 22 or 24 and pnpm 10. Run `pnpm install --frozen-lockfile` and `pnpm run compile`, then press **F5** in VS Code to launch the extension in a development window.

| Command | What it checks or creates |
| --- | --- |
| `pnpm run lint` | ESLint checks |
| `pnpm run test:coverage` | Vitest suites, including real temporary Git repositories |
| `pnpm run test:e2e` | A separate VS Code profile, local Git remotes and a temporary GPG key for signing tests |
| `pnpm run screenshots` | Rebuilds the graph, commit, branch and merge screenshots in `docs/images` using a disposable Atlas repository |
| `pnpm run package` | An installable VSIX |

Desktop tests require a graphical display and GPG. Set `VSCODE_PATH` to use a specific VS Code executable. The [desktop workflow](.github/workflows/vscode-e2e.yml) includes Linux and macOS setup.

[MIT license](LICENSE) · [Source](https://github.com/halil07/vscode-commits) · [Feedback and bugs](https://github.com/halil07/vscode-commits/issues)
