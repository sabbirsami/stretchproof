# Usage

This guide covers the CLI on its own and with an AI agent. To install either, see [INSTALLATION.md](INSTALLATION.md). Every option is described in [CONFIGURATION.md](CONFIGURATION.md).

- [Your first scan](#your-first-scan)
- [Reading the output](#reading-the-output)
- [Fixing issues with an AI agent](#fixing-issues-with-an-ai-agent)
- [Fixing issues by hand](#fixing-issues-by-hand)
- [Baselines and accepted issues](#baselines-and-accepted-issues)
- [Reports for reviewers and clients](#reports-for-reviewers-and-clients)
- [Logged-in pages, monorepos and remote sites](#logged-in-pages-monorepos-and-remote-sites)
- [Command reference](#command-reference)
- [Exit codes](#exit-codes)
- [JSON output](#json-output)

## Your first scan

Start your dev server, then:

```bash
npx playwright install chromium        # once per machine
npx stretchproof scan http://localhost:3000
```

Without `--routes` or a config file, stretchproof scans `/`, the routes it finds in your file system (Next.js `app/` and `pages/`, SvelteKit, Astro), and same-origin links it can crawl, up to 10 pages. To see the list without scanning, run `npx stretchproof routes http://localhost:3000`.

If something is wrong with the setup, `npx stretchproof doctor http://localhost:3000` checks Node, Chromium, the config, the server and the state files, and prints a fix for each problem.

## Reading the output

This is an excerpt of real output from the benchmark page in this repository (`bench/site/landing.html`); the full run lists seven issues:

```text
stretchproof 0.1.0 · http://127.0.0.1:4877 · 1 route · 57 widths (320–1920px) · 6.3s

ERROR offscreen-left  /landing.html  320–767px
  main.wrap > section:nth-of-type(3) > blockquote.quote — <blockquote> starts 24px left of the viewport, where users cannot scroll
  hint: negative horizontal margin
  id: e2c48ea60428

ERROR page-overflow  /landing.html  640–767px
  nav.nav-links > a:nth-of-type(6) — <a> extends 130px past the 640px viewport
  hint: white-space: nowrap keeps text on one line
  id: a7ac6127cb33

WARN  text-clipped  /landing.html  320–1920px
  main.wrap > section.features > div.feature — text in <div> is cut off by 123px (overflow: hidden)
  hint: fixed height with hidden overflow; let the height grow (min-height) at this width
  id: 9265a7061624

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
cp .stretchproof/last/result.json before.json

# edit your CSS, then re-check just that issue
npx stretchproof scan --only a7ac6127cb33 --from before.json
#   FIXED page-overflow id=a7ac6127cb33 (checked 6 widths on /landing.html)
#   or STILL FAILING … (exit 1)

# make sure nothing else broke
npx stretchproof scan http://localhost:3000 --fail-on none
npx stretchproof diff before.json .stretchproof/last/result.json
#   fixed 1 · new 0 · unchanged 6
```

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

`stretchproof-report/report.html` is a single file with the screenshots embedded, which you can email or attach to a ticket. `report.md` fits a pull request description or a CI job summary. `--format md|html|json|agent` prints a format to standard output instead of the terminal report.

## Logged-in pages, monorepos and remote sites

- **Behind a login:** pass a Playwright storage state with `--storage-state auth.json`, or set `storageState` in the config. See [CONFIGURATION.md](CONFIGURATION.md#logged-in-pages).
- **Monorepos:** `--project apps/web` reads that app's config and searches its source for hints. The skill scripts and the guard find the nearest `node_modules/stretchproof` by walking up from the project.
- **Staging or production URLs:** the CLI scans any URL Chromium can load. The guard is different: it only checks local addresses unless you set `STRETCHPROOF_GUARD_ALLOW_REMOTE=1`. `--local-only` makes a CLI scan refuse non-local URLs and block every non-local request, including redirects.

## Command reference

```text
stretchproof scan [url]                  scan routes at every width
stretchproof routes [url]                list the routes a scan would cover
stretchproof doctor [url]                check Node, Chromium, config, server and state files
stretchproof setup <agent>               install skills and hooks for an agent
stretchproof diff <before.json> <after.json>
stretchproof baseline [result.json]      accept current issues as the CI baseline
stretchproof accept <id...> --reason ""  record issues left for a human
stretchproof checkpoint save <id> <files...> | restore <id> | list | clear
stretchproof --version | --help             (also -v, -h, help)
```

`stretchproof <url>` is short for `stretchproof scan <url>`.

### scan

| Flag | Default | Effect |
|---|---|---|
| `--routes /,/about` | config, else discovered | Routes to scan. |
| `--max-routes <n>` | `10` | Cap for discovered routes. |
| `--preset quick\|standard\|deep` | `standard` | How many widths to test. |
| `--min <px>`, `--max <px>` | `320`, `1920` | Width range. |
| `--touch <px>` | `1024` | Touch and mobile emulation below this width. |
| `--format terminal\|agent\|json\|md\|html` | `terminal` | Output format on standard output. `agent` is one compact line per issue, for AI agents. |
| `--out <dir>` | none | Also write `result.json`, `report.md`, `report.html` and screenshots to this folder. |
| `--fail-on error\|warn\|info\|none` | `error` | Lowest severity that makes the scan exit 1. |
| `--min-severity error\|warn\|info` | `warn` | Lowest severity shown in the terminal, agent, Markdown and HTML reports (including those written to `.stretchproof/last/` and `--out`). JSON output always contains every issue. |
| `--only <id>` | none | Re-check one issue from a previous result. Exit 0 when fixed. An id prefix is enough. |
| `--from <result.json>` | `.stretchproof/last/result.json` | The result `--only` reads. |
| `--rules a,b` | all | Run only these rules. |
| `--ignore <selectors>` | none | Comma-separated selectors never reported, added to the config's `ignore`. |
| `--storage-state <file>` | none | Playwright storage state for logged-in pages, relative to the project root (`--project`). |
| `--reload` | off | Reload the page at every width instead of resizing it. Slower; for pages that only lay out on load. |
| `--settle <ms>` | `60` | Extra wait after each resize. |
| `--concurrency <n>` | `3` | Routes scanned in parallel. |
| `--project <dir>` | current folder | Project root for the config, state and source hints. |
| `--no-screenshots` | off | Skip annotated screenshots. |
| `--no-save` | off | Do not write `.stretchproof/last` or `state.json` (the guard uses this). |
| `--local-only` | off | Refuse a non-local URL and block every non-local request, redirects included. |

### routes

`stretchproof routes [url] [--max-routes n] [--project dir]` prints one route per line. With `routes` in the config, it prints those.

### doctor

`stretchproof doctor [url] [--format json] [--project dir]` writes nothing. It exits 1 only when a check fails (Node too old, Chromium cannot start, invalid config, unwritable state folder, broken baseline or accepted file). An unreachable server or an unknown config key is a warning.

### setup

`stretchproof setup <cursor|copilot|gemini|opencode|generic|claude|codex>` with `--dry-run`, `--no-guard`, `--user`, `--remove`, `--force` and `--project <dir>`. `claude` and `codex` print the plugin install commands and change nothing. Details: [INSTALLATION.md](INSTALLATION.md#what-setup-writes).

### diff

`stretchproof diff before.json after.json [--format json] [--min-severity s]` lists `FIXED`, `NEW` and `SAME` issues at or above `--min-severity` (default `warn`), and `BROKEN` for a route that loaded in the first scan but failed in the second. It exits 1 when anything is new or broken. Issues on a route that failed in the first scan are not compared.

### baseline and accept

- `stretchproof baseline [result.json] [--out file] [--project dir]` writes every warning and error of the last result to `stretchproof.baseline.json`.
- `stretchproof accept <id...> --reason "…" [--from result.json] [--project dir]` adds issues to `stretchproof.accepted.json`. A reason is required.

### checkpoint

`stretchproof checkpoint save <id> <files...> | restore <id> | list | clear [--project dir]`. See [Fixing issues by hand](#fixing-issues-by-hand).

## Exit codes

| Code | Meaning |
|---|---|
| `0` | Nothing at or above `--fail-on` outside the baseline and accepted list. `--only`: the issue is fixed. `diff`: nothing new or broken. |
| `1` | New issues at or above `--fail-on`. `--only`: still failing. `diff`: something new, or a route broke. `doctor`: a check failed. |
| `2` | Usage error, invalid config, Chromium missing, or every route failed to load. `--only`: the issue's route did not load, so nothing could be re-checked. |

## JSON output

`--format json` and `result.json` share one shape, marked `"schemaVersion": 1`. Fields may be added within a schema version; renaming or removing one bumps it.

```text
{
  schemaVersion: 1,
  tool: { name: "stretchproof", version },
  baseUrl, preset, range: [min, max], touchThreshold, startedAt, durationMs,
  routes: [{ route, url, widths, flips, durationMs, error?, unreliableWidths? }],
  issues: [{
    fingerprint,            // the id
    groupKey,               // identity across routes (shared components)
    rule, severity, route, message,
    selector, structural, domPath, tag, classes, text,
    ranges: [[from, to]], widths, worstWidth,
    evidence: { … }, hints: [ … ],
    source: [{ via, file?, line?, component?, score? }],   // via: react | vue | svelte | astro | search
    count?, related?, breakpoint?, screenshot?,
    known?                  // "baseline" | "accepted"
  }],
  summary: { error, warn, info, routes, widths }
}
```

`flips` are the breakpoint widths found in the page's CSS. `unreliableWidths` are widths where the page was zoomed or laid out wider than the viewport, so measurements there are less certain.

Two commands print smaller JSON documents with `--format json`:

```text
scan --only <id>:  { id, fixed: boolean, issue: <the issue, or null>, error?: <set when the route did not load> }
diff:              { fixed: [brief], new: [brief], unchanged: <count>, broken: [{ route, error }] }
                   brief = { id, rule, severity, route, ranges, selector, message }
```
