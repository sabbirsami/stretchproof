# Usage

This guide covers the CLI on its own and with an AI agent. To install either, see [INSTALLATION.md](INSTALLATION.md). Every command and flag is listed in [CLI-REFERENCE.md](CLI-REFERENCE.md), and every config option in [CONFIGURATION.md](CONFIGURATION.md).

- [Your first scan](#your-first-scan)
- [Reading the output](#reading-the-output)
- [Fixing issues with an AI agent](#fixing-issues-with-an-ai-agent)
- [Fixing issues by hand](#fixing-issues-by-hand)
- [Baselines and accepted issues](#baselines-and-accepted-issues)
- [Reports for reviewers and clients](#reports-for-reviewers-and-clients)
- [Logged-in pages, monorepos and remote sites](#logged-in-pages-monorepos-and-remote-sites)
- [Command reference](#command-reference)

## Your first scan

Start your dev server, then:

```bash
npx playwright install chromium        # once per machine
npx stretchproof scan http://localhost:3000
```

Without `--routes` or a config file, stretchproof scans `/`, the routes it finds in your file system (Next.js `app/` and `pages/`, SvelteKit, Astro), and same-origin links it can crawl, up to 10 pages. To see the list without scanning, run `npx stretchproof routes http://localhost:3000`.

If something is wrong with the setup, `npx stretchproof doctor http://localhost:3000` checks Node, Chromium, the config, the server and the state files, and prints a fix for each problem.

## Reading the output

This is real, unedited output for the benchmark page in this repository ([bench/site/landing.html](../bench/site/landing.html)), which has bugs planted on purpose. The page was served by a small static server and scanned from its own folder, so source hints point at `landing.html`. The first two lines are progress on standard error; the report is on standard output.

```text
$ stretchproof scan http://127.0.0.1:4877 --routes /landing.html
scanning 1 route of http://127.0.0.1:4877 (standard)…
  ✓ /landing.html 57 widths, 7 issues (6.1s)
stretchproof 0.1.0 · http://127.0.0.1:4877 · 1 route · 57 widths (320–1920px) · 6.1s

ERROR page-overflow  /landing.html  320px
  main.wrap > section:nth-of-type(1) > div.cta-row — 2 children of <div> extend up to 200px past the 320px viewport
  hint: white-space: nowrap keeps text on one line
  source: landing.html:17
  id: 69f043353ca6

ERROR offscreen-left  /landing.html  320–767px
  main.wrap > section:nth-of-type(3) > blockquote.quote — <blockquote> starts 24px left of the viewport, where users cannot scroll
  hint: negative horizontal margin
  source: landing.html:19
  id: e2c48ea60428

ERROR page-overflow  /landing.html  360–480px
  main.wrap > section:nth-of-type(1) > div.cta-row > a.btn — <a> extends 160px past the 360px viewport
  hint: white-space: nowrap keeps text on one line
  source: landing.html:17
  id: d9abf8e2f1fb

ERROR page-overflow  /landing.html  640–767px
  nav.nav-links > a:nth-of-type(6) — <a> extends 130px past the 640px viewport
  hint: white-space: nowrap keeps text on one line
  source: landing.html:15
  id: a7ac6127cb33

WARN  text-clipped  /landing.html  320–1920px
  main.wrap > section.features > div.feature — text in <div> is cut off by 123px (overflow: hidden)
  hint: fixed height with hidden overflow; let the height grow (min-height) at this width
  source: landing.html:18
  id: 9265a7061624

WARN  viewport-meta  /landing.html  320–1023px
  head > meta:nth-of-type(2) — viewport meta blocks pinch zoom (width=device-width, initial-scale=1, maximum-scale=1); WCAG 1.4.4 requires zoom to 200%
  hint: remove user-scalable=no and maximum-scale below 2
  id: af7da0852419

WARN  fixed-coverage  /landing.html  430–1023px
  div.consent — fixed <div> covers 60% of the 520×932 screen
  hint: shrink it on small screens, make it dismissible, or let it scroll with the page
  source: landing.html:21
  id: ce1d7132fefa

4 errors, 3 warnings, 6 info
```

Each block is one root cause:

- **Severity and rule.** `ERROR` and `WARN` lines are printed by default; `info` is counted but hidden (`--min-severity info` shows it). Each rule is explained in [rules.md](rules.md).
- **Route and width range.** `640–767px` is every tested width where the problem appeared. When the project uses Tailwind, the range is also named with its breakpoints, for example `below sm`, `sm to below md` or `lg and up`.
- **Culprit.** A CSS selector for the element that causes the problem, followed by the measured evidence.
- **`hint:`** The likely CSS cause.
- **`source:`** When stretchproof can find it, the file and line that render the element (from framework dev metadata, or a search for its classes and text).
- **`id:`** A stable identity. It is built from the rule, the route and the element's position in the DOM, not its classes, so it survives the class edits that fix it. Use it with `--only`, `accept` and `diff`.

The same element failing on several routes (a shared header, say) is reported once, as `3 routes (/, /about, /pricing)`. Several identical elements failing together (a repeated card) show `×N` after the rule. In the compact `--format agent` output, the same two cases appear as `route=/(+2)` and `xN`.

Every full scan also writes `.stretchproof/last/` (not with `--no-save`, and not for `--only` re-checks): `result.json`, `report.md`, a self-contained `report.html`, and screenshots of up to 20 warnings and errors at their worst width, with the culprit outlined and the screen edge marked.

This is the screenshot for `a7ac6127cb33` above: at 640 px, the last link of the nav (outlined) sits past the screen edge (dashed line).

![A 640 px wide screenshot of the benchmark landing page. The nav's last link, "About us", is outlined in red to the right of a dashed red line labelled "640px screen edge", showing that it overflows the viewport.](assets/example-overflow.jpg)

## Fixing issues with an AI agent

With an integration installed (see [AI-AGENTS.md](AI-AGENTS.md)), ask the agent to use the fix skill:

| Agent | How to start it |
|---|---|
| Claude Code | `/stretchproof:fix` |
| Codex CLI | ask for the `fix` skill, or pick it from `/skills` |
| Gemini CLI | `/stretchproof:fix` |
| OpenCode, Cursor | `/stretchproof-fix` |
| GitHub Copilot and others | ask for the `stretchproof-fix` skill |

The skill follows the same procedure in every agent:

1. Find or start your dev server, then scan.
2. Sort issues into **safe** fixes (wrapping, `min-width: 0`, fluid widths, `max-width: 100%` on media, a scroll wrapper for tables, the viewport tag) and **design-changing** ones (swapping a nav for a menu button, reordering content, changing the type scale).
3. For each safe issue: save a checkpoint of the files it will touch, make the smallest edit in your project's styling approach, scoped to one of your project's breakpoints, then confirm it with `scan --only <id>`.
4. Re-scan the affected routes and diff against the first scan. If the fix broke anything at another width, it restores the checkpoint and moves on.
5. Record design-changing issues with `stretchproof accept <id> --reason "…"` instead of applying them, and tell you what it recommends.

It never hides a symptom (no `overflow-x: hidden` on the page, no hidden content, no text below 12 px), and never edits `node_modules` or build output.

The scan skill (`/stretchproof:scan`, `stretchproof-scan`) is read-only: it scans, looks at the worst screenshots, and summarises what breaks where.

### The automatic guard

On Claude Code, Codex, Cursor, GitHub Copilot and Gemini CLI, an installed guard re-checks the pages your agent's edits affect before the agent finishes a turn. If the edits introduced a new layout problem, the agent is told and keeps working. How it decides, and when it stays silent, is described in [AI-AGENTS.md](AI-AGENTS.md#the-automatic-guard).

## Fixing issues by hand

The same loop works without an agent:

```bash
npx stretchproof scan http://localhost:3000
npx stretchproof checkpoint start            # keeps this result as .stretchproof/before.json

# save the files you are about to edit, edit your CSS, then re-check just that issue
npx stretchproof checkpoint save landing-fix landing.html styles.css
npx stretchproof scan --only a7ac6127cb33 --from .stretchproof/before.json
#   FIXED page-overflow id=a7ac6127cb33 (checked 7 widths on /landing.html)
#   or STILL FAILING … (exit 1)

# make sure nothing else broke
npx stretchproof scan http://localhost:3000 --fail-on none
npx stretchproof diff .stretchproof/before.json .stretchproof/last/result.json
#   fixed 1 · new 0 · unchanged 6

npx stretchproof checkpoint clear            # reports any file edited without a checkpoint, ends the session
```

`checkpoint start` is optional by hand, but it is what makes `scan --only` check that every file you changed was checkpointed first: a file that was not is listed as `UNPROTECTED` and the exit code is 3. The fix skill always runs it.

`--only` scans the one route the issue is on, at the widths where it failed plus the tested widths on each side of every failing range. It exits 0 once the issue is gone.

`checkpoint` gives you the same safety net the fix skill uses:

```bash
npx stretchproof checkpoint save nav-fix src/components/Nav.tsx src/styles/nav.css
npx stretchproof checkpoint restore nav-fix    # put both files back exactly
npx stretchproof checkpoint clear
```

Checkpoints are copies of the files inside `.stretchproof/checkpoints/`, not git commits. Restore checks every file first and then restores all or nothing. It refuses symlinks, paths outside the project, malformed manifests and missing file copies.

## Baselines and accepted issues

An existing site usually has some issues already. Record them, and from then on fail only on new ones:

```bash
npx stretchproof scan http://localhost:3000 --fail-on none
npx stretchproof baseline                       # writes stretchproof.baseline.json
npx stretchproof accept 9265a7061624 --reason "feature cards crop their teaser text by design"
```

Commit both files. Scans still list known issues, labelled `[baseline]` or `[accepted]`, but they never change the exit code, and the guard ignores them. Accepted entries keep their reason and date for the next person. Issues are matched by rule, route and DOM structure, so a known issue that moves a little is still recognised.

For CI, see [CI.md](CI.md).

## Reports for reviewers and clients

```bash
npx stretchproof scan http://localhost:3000 --out stretchproof-report
```

`stretchproof-report/report.html` is a single file with the screenshots embedded, which you can email or attach to a ticket. Treat it like the pages it shows: for logged-in pages it can contain private data. `report.md` fits a pull request description or a CI job summary. `--format md|html|json|agent` prints a format to standard output instead of the terminal report.

![The top of a generated report.html: a dark side panel says "4 errors, 3 warnings and 6 notes across 57 widths", lists the site, routes, widths and date, and charts where each issue breaks between 320 and 1920 px. Beside it, the first issue, page-overflow on /landing.html at 320 px, shows its width ruler, element, text, hint and id, and an annotated screenshot with the overflowing buttons boxed and the area past the screen edge hatched.](assets/example-report.png)

## Logged-in pages, monorepos and remote sites

- **Behind a login:** pass a Playwright storage state with `--storage-state auth.json`, or set `storageState` in the config. See [CONFIGURATION.md](CONFIGURATION.md#logged-in-pages).
- **Monorepos:** `--project apps/web` reads that app's config and searches its source for hints. The skill scripts and the guard find the nearest `node_modules/stretchproof` by walking up from the project.
- **Staging or production URLs:** the CLI scans any URL Chromium can load. The guard is different: it only checks local addresses unless you set `STRETCHPROOF_GUARD_ALLOW_REMOTE=1`. `--local-only` makes a CLI scan refuse non-local URLs and block every non-local request, including redirects.

## Command reference

Every command, flag, default, exit code and environment variable, and the JSON result format, are in [CLI-REFERENCE.md](CLI-REFERENCE.md). The essentials:

- `stretchproof <url>` is short for `stretchproof scan <url>`.
- Exit code `0`: nothing at or above `--fail-on` (default `error`) outside the baseline and accepted list. `1`: new issues. `2`: a usage error, an invalid config, missing Chromium, or no route could be loaded.
- `--format json` and `.stretchproof/last/result.json` share one documented shape, marked `"schemaVersion": 1`.
