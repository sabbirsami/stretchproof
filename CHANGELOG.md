# Changelog

All notable changes to stretchproof are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html). While the version is 0.x, a minor release may change behaviour; patch releases only fix bugs.

## [Unreleased]

### Fixed
- A scan whose routes partly failed (a crashed browser tab, a timeout) no longer reports a pass. With no issues, every format now says how many routes were scanned and how many were not (`No layout problems found on 30 of 32 routes; 2 could not be scanned`), the agent format prints `PARTIAL` instead of `OK`, and the HTML report drops its green "no problems" line. The exit code is unchanged: 2 only when every route fails.
- `doctor` keeps cookies across the redirects it follows, as a browser does. A server that sets a cookie and redirects to the same address (WordPress Playground's auto-login, consent or session handshakes) answered "redirected more than 5 times" although scans worked.

## [0.1.1] - 2026-12-02

### Changed
- Redesigned HTML report: a side panel with the summary and a "Where it breaks" chart of every issue across the width range, a width ruler on each issue, and Inter Tight embedded so the report keeps its typeface offline.
- Sharper, clearer annotated screenshots: captured at 2x, cropped around the element, with a labelled box, a labelled screen-edge line and the off-screen area hatched.
- The README displays the same on npmjs.com as on GitHub: its three diagrams are images (drawn by `scripts/readme-diagrams.mjs`) instead of Mermaid blocks, which npm showed as raw code, and the version note no longer uses GitHub-only alert syntax.

## [0.1.0] - 2026-11-29

First public release.

### Engine and CLI
- Width sweep from 320 to 1920 px that includes both sides of every breakpoint the page's own CSS declares (`quick`, `standard`, `deep` presets).
- Ten DOM-measured rules: `page-overflow`, `content-cut-off`, `offscreen-left`, `text-overlap`, `viewport-meta`, `text-clipped`, `target-size`, `image-distortion`, `fixed-coverage`, `small-text`.
- One issue per root cause with its failing width range, Tailwind breakpoint names, culprit element, evidence, cause hint, likely source file and an annotated screenshot.
- Terminal, agent, JSON, Markdown and self-contained HTML reports.
- `baseline`, `accept`, `diff`, `scan --only` and `checkpoint start|save|restore|status|list|clear` for CI gates and verified fix loops.
- `diff` reports a route that stopped loading as `BROKEN` (exit 1), and `scan --only` exits 2 instead of reporting `FIXED` when the issue's route no longer loads.
- Route discovery from Next.js, SvelteKit and Astro file routes plus a same-origin crawl.
- `doctor` checks Node, Chromium, config, server reachability and state files. It follows redirects itself: from a local address only to local addresses, from any other address only within the same origin. `doctor --local-only` and `routes --local-only` refuse non-local URLs.
- Fix sessions: `checkpoint start` keeps the current result and starts a session. Then `scan --only` (exit 3), `checkpoint status` and `checkpoint clear` name every source file changed without a checkpoint saved first.
- A missing, corrupt or wrong result, baseline or accepted file is a one-line error naming the file (exit 2), not a stack trace, in `diff`, `accept`, `baseline`, `scan` and `checkpoint`. Unexpected errors print a stack trace only with `STRETCHPROOF_DEBUG=1`.
- Config validation lists every invalid value.
- `scan`, `routes` and `doctor` refuse a second URL or a stray route (`--routes / /about`) instead of silently ignoring it.
- `scan --local-only` blocks every non-local request, redirects included.
- `text-overlap` ignores text an element hides itself (a line clamp, or `max-height` with `overflow: hidden`). Its hidden lines were measured, which gave a false overlap with the next paragraph on Windows, where font metrics differ (found in the first Windows CI run).

### AI agent integrations
- Claude Code plugin with `/stretchproof:scan`, `/stretchproof:fix` and an automatic guard (Stop and SessionStart hooks).
- Codex plugin (`.codex-plugin/plugin.json` and marketplace) with the same skills and guard hooks. Codex CLI 0.172.0 ignored the hooks of the portable Agent Plugins manifest used earlier, so its guard never ran; a scripted-model run of the real Codex binary now checks it (`test/agents-live.test.ts`).
- Portable Agent Skills (`stretchproof-scan`, `stretchproof-fix`) for Cursor, GitHub Copilot, Gemini CLI, OpenCode and other Agent Skills clients.
- `stretchproof setup <agent>` installs, updates and removes skills, guard hooks (Cursor, Copilot, Gemini) and slash commands (Gemini, OpenCode).
- OpenCode checkpoint gate (`.opencode/plugins/stretchproof.js`). While the fix skill runs, it refuses edits to files with no checkpoint and dev-server restarts while the server answers. It was added after a live OpenCode run in which a free model skipped the checkpoint step and restarted the server. During a fix it also refuses `pkill` and `killall`, which match by name and can stop other projects' servers.
- The fix and scan skills never stop or restart a dev server that is already answering, and start one only when nothing answers.
- The guard's session baseline covers `/`, the routes in `stretchproof.config.json` and the project's page files, top-level `*.html` included, so an issue that was there before the session is never blamed on the agent.
- The guard keeps its session state when Claude Code re-runs `SessionStart` after compacting, and when Claude Code or Gemini CLI re-runs it for a resumed session (found in a live Gemini run), so issues introduced earlier are still caught and the two-block cap still holds.
- The guard's block message gives a working accept command (`accept <id> --from .stretchproof/guard/result.json`), and says when the quick check skipped widths above a failing range (`passes from 768px; widths in between were not checked`), so an agent's fix covers the whole range. Both came from a live Codex session.
- The fix skill's re-scans pass no URL and no `--routes`, and `scan --only` no longer replaces the saved route list, so a re-scan after it still covers every route. Gemini CLI 0.71.1 refused re-scans that repeated a route from the scan's output (`--routes /pricing.html`). The skill also measures with `--fail-on none`: every model in the live checks chained `scan && checkpoint start`, and the scan's exit 1 skipped `checkpoint start`.
- `doctor <url>` no longer prints the URL it was given (`server: the URL you passed answered 200`). In a live Gemini CLI run, `doctor` echoed the URL and Gemini then refused every scan of it, so the model edited without the fix skill. The skills also leave out a URL that `stretchproof.config.json` or the last run already provides.
- The guard says when it cannot scan instead of going quiet. A live Gemini CLI check ran with Chromium missing: every scan failed, the baseline stayed empty, and nothing said the guard was off. Claude Code, Codex and Gemini CLI now show a one-time note with the reason (for example `Chromium is not installed for Playwright. Run: npx playwright install chromium`, or that the CLI is not installed in the project), and the edits are checked again on the next turn.
- Inside a known sandbox, `doctor` no longer reports the dev server as down or suggests starting one, and the skills run `sp doctor <url>` before deciding nothing answers: in a live Codex session a sandboxed `curl` failed and the model tried to start a second server.
- The agent report no longer repeats the scanned URL. Gemini CLI 0.71.1 refuses (in headless runs) or asks about (interactively, even in YOLO mode) a command that reuses text from an earlier command's output, which blocked the fix skill's re-scans.
- Inside the Codex sandbox on macOS, where Chromium cannot start, `scan`, `routes` and `doctor` say so and ask for the command to run outside the sandbox (Codex's approval prompt), instead of reporting Chromium as not installed. Any other launch failure is reported with its cause; only a missing browser is called "not installed".

### Safety
- Checkpoint restore is all or nothing and refuses symlinks, paths outside the project, malformed manifests and missing file copies.
- `checkpoint save` reads each file once through a descriptor opened without following symlinks, so a file swapped between the check and the copy cannot be saved in its place (flagged by CodeQL).
- The guard's fallback state folder in the shared temp dir (`stretchproof-guard-<uid>`) must be a real folder owned by the current user, not a symlink: another user on the machine can no longer create it first to read the state or redirect its writes. A folder with a loose mode is tightened to `0700`, and state files are written `0600` (flagged by CodeQL).
- The guard only checks local dev servers and never follows redirects to other hosts.
- The CLI resolver runs local installs without a shell and reports version mismatches. On the Windows `npx.cmd` fallback, neither the skill scripts nor the guard pass `cmd.exe` arguments it would interpret, including a config's `baseUrl` and `routes`.

### Documentation
- Guides for installation, usage, the CLI reference, configuration, AI agents, architecture, CI, troubleshooting, the security model, contributing and releasing, with real scan output and screenshots.
- Each agent's integration level and exactly how it was verified: Claude Code passed the full live checklist, guard included; Gemini CLI passed checks 2 to 9 live, guard included (its install and trust prompt were checked in scripted runs only); Codex CLI and Copilot CLI passed the scan, fix and guard checks in live, logged-in sessions; OpenCode's scan, fix and checkpoint gate ran live; Codex, Copilot CLI and Gemini CLI also ran every check in their real binaries with a scripted model (no account); Cursor's hook contract was checked against its shipped CLI only, with no live session.
- A live verification checklist per agent, with a small test project (`examples/live-check`) and a results log.
- Security policy, code of conduct, support guide, issue forms and pull request template.

### Project and release
- CI on Linux, macOS and Windows: typecheck, the full test suite and the benchmark on Node 22 and 24, and a clean-install package check on Node 20 and 24 (install, `--version`, `doctor`, a real scan, agent setup, re-running setup to update, `--remove`, and a global install); generated-skill, version and dependency audit checks; the official Claude Code and Agent Skills validators.
- CodeQL for the code and the workflows, dependency review on pull requests, and weekly Dependabot updates.
- A tag-triggered release workflow that verifies the release and creates a draft GitHub release; npm publishing is off until a maintainer enables trusted publishing.
- Every GitHub Action is pinned to a commit SHA, and every workflow defaults to read-only permissions; a test enforces both.

[Unreleased]: https://github.com/sabbirsami/stretchproof/compare/v0.1.1...HEAD
[0.1.1]: https://github.com/sabbirsami/stretchproof/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/sabbirsami/stretchproof/releases/tag/v0.1.0
