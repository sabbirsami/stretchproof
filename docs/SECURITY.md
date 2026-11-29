# Security model

What stretchproof reads, writes, runs and sends over the network, so you can judge the risk before you install it or let an agent use it. To report a vulnerability, follow the [security policy](../SECURITY.md) instead; never open a public issue.

This page describes version 0.1.0 as implemented in `src/` and `plugin/scripts/`.

- [The parts](#the-parts)
- [Files read](#files-read)
- [Files written](#files-written)
- [Programs run](#programs-run)
- [Network](#network)
- [Hooks and trust prompts](#hooks-and-trust-prompts)
- [Fixes made by agents](#fixes-made-by-agents)
- [Rollback guarantees and limits](#rollback-guarantees-and-limits)
- [Secrets and sensitive data](#secrets-and-sensitive-data)
- [No telemetry](#no-telemetry)
- [Hardening in 0.1.0](#hardening-in-010)

## The parts

| Part | What it is | Who starts it |
|---|---|---|
| CLI (`stretchproof`) | Node program that drives Playwright's Chromium | You, CI, or an agent through a skill |
| Skill scripts (`scripts/sp.mjs`) | Find the CLI and run it | The agent, when a skill tells it to |
| Guard (`scripts/guard.mjs`) | Re-checks pages after an agent's edits | The agent's hooks, automatically |
| `stretchproof setup` | Writes integration files into a project | You |

Everything runs locally with your user's permissions. None of it needs an account, a server or an API key.

## Files read

- **CLI:** `stretchproof.config.json`, `.stretchproof/state.json`, `stretchproof.baseline.json` and `stretchproof.accepted.json` in the project; the result files you name; the `storageState` file if configured. For source hints it reads the project's `.gitignore`, `package.json`, Tailwind config and up to 5,000 source files (`.tsx`, `.jsx`, `.ts`, `.js`, `.mjs`, `.vue`, `.svelte`, `.astro`, `.html`, `.mdx`, `.css`, `.scss`, `.php`, `.erb`, `.hbs`, `.liquid`), skipping `node_modules`, `.git`, build output and `public`. Route discovery lists the `app/`, `src/app/`, `pages/`, `src/pages/` and `src/routes/` folders.
- **Guard:** the same config, state, baseline and accepted files; the list of changed files from git; the modification times of UI files; the project's top-level `*.html` files and framework page folders, to choose routes; its own session state.
- **Skill scripts:** `package.json` of each stretchproof install they consider, to check its version.

## Files written

| What | Where | Written by |
|---|---|---|
| Last URL and routes | `.stretchproof/state.json` | every `scan` without `--no-save` |
| Last result, reports, screenshots | `.stretchproof/last/` | every full `scan` without `--no-save` |
| Reports you asked for | the `--out <dir>` folder | `scan --out` |
| Baseline and accepted lists | `stretchproof.baseline.json`, `stretchproof.accepted.json` (or `baseline --out`) | `baseline`, `accept` |
| File copies for rollback | `.stretchproof/checkpoints/<id>/` | `checkpoint save` |
| Fix session (start time) and the result it began from | `.stretchproof/fix-session.json`, `.stretchproof/before.json` | `checkpoint start` (`checkpoint clear` removes the session file) |
| Agent integration files | only the paths in [INSTALLATION.md](INSTALLATION.md#what-setup-writes), or `~/.agents/skills/stretchproof-{scan,fix}` with `--user` | `setup` |
| Guard session state | `<agent's plugin data folder>/sessions/<session>.json` when the agent provides one (`CLAUDE_PLUGIN_DATA` or `PLUGIN_DATA`), else `<temp dir>/stretchproof-guard-<uid>/<agent>/sessions/<session>.json` | the guard |
| The guard's last check, so `accept --from` can find the issue it reported | `.stretchproof/guard/result.json` | the guard, when it scans before a turn ends |

Notes:

- **`.stretchproof/` ignores itself.** Whichever command creates it first (`scan` or `checkpoint save`) writes `.stretchproof/.gitignore` containing `*`, so results, screenshots and file copies stay out of git even if your own `.gitignore` does not mention the folder. The `--out` folder gets no such file: add it to `.gitignore` yourself if it should not be committed.
- **The guard's temp folder** is per user (`<uid>` is `user` on Windows, where there is no numeric uid) and is created with mode `0700`. If it already exists, the guard uses it only when it is a real folder (not a symlink) owned by the current user, tightens a looser mode to `0700`, and writes its state files `0600`; otherwise it stays silent. In testing with Claude Code 2.1.76, `CLAUDE_PLUGIN_DATA` was not set for plugin hooks, so the guard used the temp folder. The state holds timestamps, a block counter and the baseline issues (rule, route, width ranges, selector and a short text snippet from the page).
- **`setup`** writes only inside the project (or `~/.agents/skills` with `--user`). It never rewrites a config file it cannot parse, keeps entries it did not create, and skips files with stretchproof's names that it did not write unless you pass `--force`. `--remove` deletes only its own entries and the folders that become empty.
- **`checkpoint`** writes only inside the project; see [Rollback guarantees and limits](#rollback-guarantees-and-limits).
- **`doctor`** writes nothing.
- **The OpenCode checkpoint gate** writes nothing. It reads `.stretchproof/` (checkpoints, the fix session, the last URL) and `stretchproof.config.json`.

## Programs run

- **The CLI** launches Playwright's Chromium (headless) and loads the pages you scan in it. It starts no other program and uses no shell.
- **The skill scripts** run the CLI as `node <path>/dist/cli.js …` with an argument list, not a shell command. They look for it in this order: `STRETCHPROOF_BIN`, the nearest `node_modules/stretchproof` walking up from the project, a global install on `PATH`, then `npx stretchproof@^0.1`, which downloads the package from npm on first use. On Windows the `npx` fallback runs npm's `npx-cli.js` with `node`; only if that file cannot be found does it run `npx.cmd` through `cmd.exe`, and then the skill script refuses arguments containing `"`, `%`, `!`, `^`, `&`, `|`, `<`, `>` or line breaks. The guard applies the same check to the URL and routes it reads from the project's config and to the project path, and skips the check rather than run them through `cmd.exe`.
- **The guard** runs:
  - `git ls-files -m -o --exclude-standard` in the project (3-second timeout) to find changed files, or walks the folder tree when git is not available;
  - the CLI it resolves the same way as the skill scripts, except that it never downloads anything (`npx --no-install`), and skips a CLI whose version is outside `^0.1`;
  - for agents whose session-start hooks block the session (Cursor, Copilot, Gemini CLI), a detached copy of itself with `node`, to take the session baseline in the background.

**Whose code runs.** The resolver prefers the project's own `node_modules/stretchproof`. When the guard is installed and you open a project, the guard runs that project's installed copy, just as `npm run` would. Treat installing the guard into an untrusted repository like running its npm scripts. `STRETCHPROOF_BIN` points the skills and guard at any file you choose and is trusted as given.

## Network

| Part | What it contacts |
|---|---|
| `scan` | The URL you give it and everything that page loads (scripts, styles, fonts, images, API calls), as a browser would. While discovering routes, it also crawls same-origin links. To read breakpoints from stylesheets the page cannot read itself (cross-origin), it requests up to 20 of those stylesheet URLs. |
| `scan --local-only` | Refuses a URL that is not local, and routes every request through a proxy setting that lets only local hosts through, so requests to any other host fail before leaving the machine, including redirects at any hop. Cross-origin stylesheet requests to non-local hosts are skipped. |
| `routes` | Like `scan` discovery: the URL, what its pages load, and same-origin links. `--local-only` works as for `scan`. |
| `doctor` | The URL (3-second timeout). It follows redirects itself, at most 5: from a local address only to local addresses, from any other address only within the same origin. Anything else is reported, not requested. With `--local-only`, a non-local URL is not requested at all. |
| Skill scripts | The npm registry, only when no local or global CLI exists and they fall back to `npx stretchproof@^0.1`. |
| Guard | Only the project's dev server: first a request that does not follow redirects (1.5-second timeout) to see whether it is up, then a scan with `--local-only`. Nothing at all when no URL is known. |
| OpenCode checkpoint gate | Only the project's dev server, when it is local, with a request that does not follow redirects (1.5-second timeout), and only when the agent is about to run a server start or stop command during a fix. |

"Local" means `localhost`, `*.localhost`, loopback (`127.0.0.0/8`, `::1`), `0.0.0.0` and `::`, the private IPv4 ranges (`10/8`, `172.16/12`, `192.168/16`), IPv6 unique-local addresses (`fc00::/7`), and IPv4-mapped forms of those. Link-local addresses such as `169.254.169.254` (cloud metadata services) are not local, and no host name other than `localhost` and `*.localhost` counts as local, whatever it resolves to.

The guard leaves local-only mode only when `STRETCHPROOF_GUARD_ALLOW_REMOTE=1` is set in the environment. stretchproof never reads that setting from `stretchproof.config.json`, so a repository's config cannot widen what the guard contacts. Some agents let a project's own settings file set environment variables for hooks (for example an `env` block in Claude Code's project settings), so review those as you would any other project configuration.

Installing Chromium (`npx playwright install chromium`) downloads it from Playwright's servers. That is a command you run, not something stretchproof does on its own.

## Hooks and trust prompts

Only the guard runs automatically. It runs when a session starts and when the agent is about to end a turn. It does nothing unless UI files (`.tsx`, `.jsx`, `.vue`, `.svelte`, `.astro`, `.html`, `.css`, `.scss`, `.sass`, `.less`, `.mdx`) changed and a local dev server is known. It never edits your files (it writes only its own `.stretchproof/guard/result.json`); it can only ask the agent to keep working, at most twice per session. It always exits with code 0, so a problem in the guard never breaks the agent session. `STRETCHPROOF_GUARD=off` turns it off.

| Agent | Where the hooks are | Consent |
|---|---|---|
| Claude Code | The plugin's `hooks/hooks.json`: `SessionStart` (asynchronous) and `Stop` | Installed with the plugin you chose to install. |
| Codex CLI | The same plugin hook file | Codex runs plugin hooks only after you review and trust them with `/hooks` (from Codex's documentation). |
| Cursor | `.cursor/hooks.json`: `sessionStart`, `stop` | Cursor runs project hooks only in a trusted workspace (from Cursor's documentation; not tested). |
| GitHub Copilot | `.github/hooks/stretchproof.json`: `sessionStart`, `agentStop` | A file in your repository; the cloud agent reads it from the default branch. Review it like any committed script. |
| Gemini CLI | `.gemini/settings.json`: `SessionStart`, `AfterAgent` | Gemini ignores project hooks in an untrusted folder and warns before running a new or changed hook. |
| OpenCode | `.opencode/plugins/stretchproof.js`: the checkpoint gate (refuses tool calls during a fix, never runs anything) | OpenCode loads project plugins on start; review the file like any committed script. |
| Other clients | none | No hooks are installed. |

What has and has not been verified for each agent is recorded in [AI-AGENTS.md](AI-AGENTS.md#how-it-was-verified).

## Fixes made by agents

The fix skill, the same text for every agent, tells the agent to:

- apply only **safe** fixes, which keep the approved design at wide widths and change only how content fits when narrow: allowing wrapping, `min-width: 0` on flex and grid children, `max-width: 100%` on media, fluid widths instead of fixed pixels, a scroll wrapper for tables, the viewport tag, letting a fixed height grow, larger hit areas, `object-fit: cover`;
- never apply **design-changing** fixes (swapping a navigation pattern for a menu button, reordering or removing content, changing the type scale, redesigning a section), but record them with `stretchproof accept <id> --reason "…"` and recommend them to you;
- never hide a symptom: no `overflow-x: hidden` or `clip` on the page, no `display: none` or `visibility: hidden` on content, no text below 12 px, no `transform: scale()`;
- never edit `node_modules` or build output;
- save a checkpoint before each fix, prove it with `scan --only <id>`, re-scan and `diff` the affected routes, and restore the checkpoint when anything else broke.

Most of these are instructions to an AI agent, not enforcement. An agent can still make mistakes or ignore them. The checkpoint rule is also checked:

- On every agent, `scan --only` and `checkpoint clear` report each file changed during a fix session without a checkpoint saved first (`UNPROTECTED`), and `scan --only` then exits 3. This happens after the edit: it makes a skipped checkpoint visible, it does not undo it.
- On OpenCode, the checkpoint gate refuses such an edit before it happens, and refuses dev-server restarts while the server is up. It only sees OpenCode's own file tools: a file written from a shell command (`sed -i`, `cat >`) is caught by the CLI report, not refused.

Review agent changes as you would any other change, and keep your work in version control.

## Rollback guarantees and limits

Checkpoints (`stretchproof checkpoint save|restore`) let the fix skill undo one fix exactly.

Guarantees:

- Only regular files inside the project can be saved. Paths outside it, paths through a symlink, and folders are refused.
- Restore validates the manifest, every path and every saved copy before it touches anything. It then stages all copies beside their targets and swaps them in. If any step fails, every file is put back as it was: all or nothing.
- A file that did not exist when the checkpoint was saved (one the fix created) is deleted on restore.
- Restore checks every path again just before writing, and refuses one that now goes through a symlink or is no longer a regular file, so it never writes through a link planted after the save.

Limits:

- Checkpoints are plain file copies in `.stretchproof/checkpoints/`, not git commits. They are not a substitute for version control.
- Only the files named at save time are covered. An edit to any other file is not undone.
- Restore does not detect a saved copy whose contents were edited by hand.
- Saving with an id that already exists replaces the old checkpoint, and `checkpoint clear` deletes them all.
- Folders created by a fix are not removed.

## Secrets and sensitive data

- **`storageState` files** contain session cookies and local storage for the site. Keep them out of git (Playwright's own convention, `playwright/.auth/`, is a good place) and out of CI logs.
- **Screenshots and reports** show the page as rendered. For logged-in pages they can show personal or confidential data. `report.html` embeds the screenshots, so treat it like the pages themselves before you email or attach it.
- **Results** (`result.json`, reports, the guard's session state) contain element text snippets, selectors, URLs and source file paths from your project.
- `.stretchproof/` stays out of git on its own (see [Files written](#files-written)); an `--out` folder does not.
- stretchproof does not log environment variables, cookies or request bodies.

## No telemetry

stretchproof sends no telemetry, analytics or crash reports, and has no server of its own. The only network requests in its own code are the `doctor` check, the guard's reachability check and the OpenCode gate's reachability check, all to the URL you configured. Everything else is Chromium loading the pages you asked it to scan, and the stylesheet requests described under [Network](#network).

## Hardening in 0.1.0

A security review before the first release found, and 0.1.0 fixes:

- **Resolver:** the skill script ran the CLI through a shell on Windows with agent-supplied arguments, ignored global installs and did not check versions. It now runs `node` directly, finds global installs, and checks the `^0.1` range.
- **Guard:** it would scan any URL in a committed config, including remote hosts, and kept state in a shared `/tmp/stretchproof-guard` folder. It now checks only local addresses (redirects included) unless `STRETCHPROOF_GUARD_ALLOW_REMOTE=1` is set in your environment, keeps per-user state, and never downloads the CLI.
- **Checkpoints:** save followed symlinks and restore trusted paths from the manifest. Both now refuse symlinks and paths outside the project, restore validates everything first and is all or nothing, and `checkpoint` honours `--project`.
- **Config:** values are validated before use, and `doctor` reports problems with Chromium, config, the server and state files.
