# CLI reference

Every command, flag, exit code and environment variable of the `stretchproof` CLI, as implemented in `src/cli/` (version 0.1.0). For workflows and examples, see [USAGE.md](USAGE.md); for the config file, see [CONFIGURATION.md](CONFIGURATION.md).

- [Synopsis](#synopsis)
- [scan](#scan)
- [routes](#routes)
- [doctor](#doctor)
- [setup](#setup)
- [diff](#diff)
- [baseline](#baseline)
- [accept](#accept)
- [checkpoint](#checkpoint)
- [Exit codes](#exit-codes)
- [Environment variables](#environment-variables)
- [JSON output](#json-output)

## Synopsis

```text
stretchproof scan [url] [options]
stretchproof routes [url] [--max-routes <n>] [--local-only] [--project <dir>]
stretchproof doctor [url] [--format json] [--local-only] [--project <dir>]
stretchproof setup <agent> [--user] [--no-guard] [--remove] [--dry-run] [--force] [--project <dir>]
stretchproof diff <before.json> <after.json> [--format json] [--min-severity <s>]
stretchproof baseline [result.json] [--out <file>] [--project <dir>]
stretchproof accept <id...> --reason "<why>" [--from <result.json>] [--project <dir>]
stretchproof checkpoint start [--from <result.json>] | save <id> <files...> | restore <id> | status | list | clear  [--project <dir>]
stretchproof --version | -v
stretchproof --help | -h | help        (also: no arguments)
```

- `stretchproof <url> [options]` is short for `stretchproof scan <url> [options]`. Any first argument starting with `http` counts as a URL.
- Flags are parsed strictly: an unknown flag, or a flag missing its value, is a usage error (exit 2). So is a second positional argument to `scan`, `routes` or `doctor`, such as a second URL or a route written after `--routes` with a space (`--routes / /about`). The error suggests the comma-separated form.
- Paths given to `--out`, `--from` and the `diff`, `baseline` and `checkpoint save` arguments are relative to the current directory. `--storage-state` is relative to the project root (`--project`).
- Errors go to standard error, prefixed `stretchproof:`, as one line. A result, baseline or accepted file that is missing, is not valid JSON, is a folder, or is not a stretchproof file is reported that way (exit 2), never with a stack trace. An unexpected internal error prints its message and a hint; set `STRETCHPROOF_DEBUG=1` to get the stack trace for a bug report.

## scan

`stretchproof scan [url] [options]` loads each route in Chromium at every planned width and reports layout failures.

**The URL** is the first of: the `url` argument, `baseUrl` in `stretchproof.config.json`, the URL of the last run (`.stretchproof/state.json`). Without any of them the scan stops with `no URL` (exit 2).

**The routes** are the first of: `--routes`, `routes` in the config, the last run's routes when the URL is the same as last time (a `--only` re-check never replaces them), and discovery. Discovery returns `/`, the project's file routes (Next.js `app/` and `pages/`, SvelteKit, Astro) and same-origin links found by a crawl, up to `--max-routes`.

| Flag | Default | Effect |
|---|---|---|
| `--routes <list>` | see above | Comma-separated routes, for example `/,/about,/pricing`. |
| `--max-routes <n>` | config `maxRoutes`, else `10` | Cap on discovered routes. Has no effect when routes are given. |
| `--preset <p>` | config `preset`, else `standard` | `quick`, `standard` or `deep`. See [width planning](CONFIGURATION.md#width-planning-and-presets). |
| `--min <px>` | config `minWidth`, else `320` | Narrowest width tested. |
| `--max <px>` | config `maxWidth`, else `1920` | Widest width tested. |
| `--touch <px>` | config `touchThreshold`, else `1024` | Below this width, pages run in a touch context with mobile viewport behaviour. |
| `--format <f>` | `terminal` | What is printed on standard output: `terminal`, `agent` (one compact line per issue group, at most 40 groups), `json`, `md` or `html`. |
| `--out <dir>` | none | Also write `result.json`, `report.md`, `report.html` and the screenshots to this folder. |
| `--fail-on <s>` | config `failOn`, else `error` | `error`, `warn`, `info` or `none`: the lowest severity that makes the scan exit 1. |
| `--min-severity <s>` | `warn` | `error`, `warn` or `info`: the lowest severity shown in the terminal, agent, Markdown and HTML reports, including the ones written to `.stretchproof/last/` and `--out`. JSON always contains every issue. |
| `--only <id>` | none | Re-check one issue from a previous result. See [Re-checking one issue](#re-checking-one-issue). |
| `--from <result.json>` | `.stretchproof/last/result.json` in the project | The result `--only` reads the issue from. |
| `--rules <a,b>` | every rule not in config `disableRules` | Run only these rules. An unknown rule id is a usage error. Ids: `page-overflow`, `offscreen-left`, `content-cut-off`, `viewport-meta`, `text-overlap`, `text-clipped`, `target-size`, `image-distortion`, `fixed-coverage`, `small-text` ([rules.md](rules.md)). |
| `--ignore <selectors>` | none | Comma-separated CSS selectors never reported, with everything inside them. Added to config `ignore`. |
| `--storage-state <file>` | config `storageState` | Playwright storage state (cookies, local storage) for pages behind a login. |
| `--reload` | off | Reload the page at every width instead of only resizing it. Slower; for pages that lay out once on load. |
| `--settle <ms>` | config `settleMs`, else `60` | Extra wait after each resize, on top of the built-in settling. |
| `--concurrency <n>` | config `concurrency`, else `3` | Routes scanned in parallel. |
| `--project <dir>` | current directory | Project root: where the config, `.stretchproof/`, the baseline and accepted files are read, and where source hints are searched. |
| `--no-screenshots` | off | Skip the annotated screenshots. |
| `--no-save` | off | Write nothing to `.stretchproof/` (no `state.json`, no `last/`). Also turns off screenshots, so `--out` then gets reports without them. The guard uses this. |
| `--local-only` | off | Refuse a URL that is not local, and block every request to a non-local host, redirects included. Local means `localhost`, `*.localhost`, loopback, `0.0.0.0`/`::`, private IPv4 ranges and IPv6 unique-local addresses. |

Numeric flags must be non-negative numbers; the config file applies stricter checks ([CONFIGURATION.md](CONFIGURATION.md#options)).

**What a full scan writes** (unless `--no-save`):

- `.stretchproof/state.json`: the URL, the routes and the scan time, used by the next run.
- `.stretchproof/last/`: `result.json`, `report.md`, `report.html` (self-contained, screenshots embedded), and `screenshots/<id>.jpg`. The `screenshots/` folder is emptied at the start of each full scan.
- Screenshots: at most 20 per scan, for warnings and errors only (not `viewport-meta`), at each issue's worst width, with the culprit outlined and the screen edge marked.
- `.stretchproof/.gitignore` containing `*`, the first time the folder is created.

**Standard error.** With `--format terminal`, progress goes to standard error: `scanning N routes…`, one `✓`/`✖` line per route, a note when the last run's routes are reused, a warning for unknown config keys, and, when a baseline or accepted list exists, how many issues are outside it. Other formats print nothing on standard error except errors, so standard output can be piped.

A route that fails to load (`✖`) is listed with its error and has no issues. If every route fails, the scan exits 2; otherwise failed routes do not change the exit code. A result with failed routes is never reported as a pass: with no issues, the reports say `No layout problems found on N of M routes; K could not be scanned` (agent format: a `PARTIAL` line instead of `OK`), so re-scan those routes. Use [`diff`](#diff) to catch a route that stopped loading.

### Re-checking one issue

`stretchproof scan [url] --only <id> [--from <result.json>]`

- `<id>` is an issue's `fingerprint`; any unique prefix works.
- Only that issue's route and rule run, at the widths where it failed plus the nearest tested width on each side of every failing range. `--routes` and `--rules` are ignored.
- No screenshots and no `.stretchproof/last/` are written. `state.json` is still updated unless `--no-save`.
- Output on standard output: `FIXED <rule> id=<id> (checked N widths on <route>)` and exit 0, or `STILL FAILING <rule> id=<id> at <range>: <message>` and exit 1. With `--format json`: `{ id, fixed, issue, unprotected }` (see [JSON output](#json-output)).
- **Checkpoint audit.** During a fix session (after [`checkpoint start`](#checkpoint)), every source file changed since the session started must be listed in a checkpoint saved during the session and before the change. Each one that is not gets a line `UNPROTECTED <file>: changed during the fix with no checkpoint saved first (<reason>); only git can undo it` after the `FIXED` line, and the exit code is **3** instead of 0 (a `STILL FAILING` result stays 1). Outside a fix session, the same check runs against the time the `--from` file was written and only prints a note on standard error. "Source files" are markup, style, component and JS/TS files (`.html`, `.css`, `.scss`, `.tsx`, `.vue`, `.svelte`, `.astro`, `.mdx`, `.js`, `.ts` and similar) that git does not ignore, outside `node_modules`, build output, `.stretchproof/` and `stretchproof-report/`. A checkpoint saved up to 2 seconds after a change still counts, for file systems that store times in whole seconds.
- If the route does not load (a broken edit, a stopped server), it is never reported as fixed: the error goes to standard error and the exit code is 2. With `--format json`, standard output gets `{ id, fixed: false, error, issue: null }`.

## routes

`stretchproof routes [url] [--max-routes <n>] [--project <dir>]` prints the routes a scan would cover, one per line, and exits 0.

- The URL comes from the argument, config `baseUrl` or the last run, as for `scan`; without one it exits 2, even when the config lists routes.
- With `routes` in the config, it prints those without starting Chromium. Otherwise it runs discovery (`/`, file routes, crawl) up to `--max-routes` (default: config `maxRoutes`, else 10).
- Unlike `scan`, it does not reuse the last run's routes.
- `--local-only` works as for `scan`: a non-local URL is refused (exit 2) before Chromium starts, and the crawl blocks every request to a non-local host. Without it, the crawl follows same-origin links only, but does not block requests the page itself makes.

## doctor

`stretchproof doctor [url] [--format json] [--local-only] [--project <dir>]` checks the environment and prints one line per check, each with a fix when something is wrong. It writes nothing.

| Check | `fail` when | `warn` when |
|---|---|---|
| `node` | Node is older than 20 | |
| `stretchproof` | (always `ok`: prints the version) | |
| `chromium` | Playwright's Chromium is missing or cannot launch | |
| `config` | `stretchproof.config.json` is not valid JSON or has invalid values | it has unknown keys |
| `server` | `--local-only` and the URL, or a redirect it sends, is not local; the URL is not a URL | no URL is known, the URL does not answer within 3 seconds, it answers with a 5xx status, or it redirects somewhere doctor will not follow |
| `state-dir` | `.stretchproof/` (or the project folder that would hold it) is not writable | |
| `stretchproof.baseline.json`, `stretchproof.accepted.json` | the file is not valid JSON or has no `entries` array (checked only when the file exists) | |

The URL for the `server` check comes from the argument, config `baseUrl` or the last run. A URL from the argument is not repeated in the output (`server: the URL you passed answered 200`), because Gemini CLI refuses a later command that contains a URL seen in earlier output; one from the config or the last run is shown. The check requests it with a 3-second timeout and follows redirects itself, one hop at a time, at most 5:

- From a local address, it follows only redirects to other local addresses. A redirect to anywhere else is reported (`redirects to <url>, which is not local; not followed`) and not requested: `scan --local-only` and the guard would block it.
- From any other address, it follows only redirects within the same origin, so a remote URL can never send doctor into your local network.
- Cookies the server sets along the way are sent back on later hops to the same host, as a browser does, so a cookie handshake (a redirect to the same address that sets a cookie) is not mistaken for a loop.
- A followed chain is shown: `http://localhost:3000/ answered 200 after 1 redirect (http://localhost:3000/ → http://localhost:3000/en)`.
- A non-local URL that answers is marked `(not local: the guard and --local-only scans skip it)`.
- With `--local-only`, a non-local URL fails the check without any request being made, and a redirect to a non-local address is a failure instead of a warning.

`--format json` prints an array of `{ name, status, detail, fix? }` with `status` one of `ok`, `warn`, `fail`. Exit code: 1 if any check is `fail`, else 0.

## setup

`stretchproof setup <agent> [options]` installs, updates or removes the skills and the agent's own integration files in a project. `<agent>` is one of `cursor`, `copilot`, `gemini`, `opencode`, `generic`, `claude`, `codex`.

- `claude` and `codex` change nothing: they print the plugin install commands for that agent.
- The other agents get the two portable skills in `.agents/skills/` plus their hook and command files. The exact files are listed in [INSTALLATION.md](INSTALLATION.md#what-setup-writes).

| Flag | Effect |
|---|---|
| `--dry-run` | Print `dry run: nothing was written`, then what would change. |
| `--no-guard` | Skills (and commands) only. On a project that already has the guard, removes its hooks. For OpenCode, leaves out (or removes) the checkpoint gate plugin. |
| `--user` | Install the skills in `~/.agents/skills` for every project. No hooks and no commands. |
| `--remove` | Remove what stretchproof installed and nothing else; empty folders it leaves are removed too. |
| `--force` | Replace a `stretchproof-*` skill, a stretchproof command file, `.github/hooks/stretchproof.json` or `.opencode/plugins/stretchproof.js` that stretchproof did not install. |
| `--project <dir>` | Target this folder instead of the current one. |

Each change is printed as `write`, `remove` or `skip` followed by the path, then the next steps for that agent. A skipped file says why (`exists and was not installed by stretchproof (use --force)`). If a config file it would edit (`.cursor/hooks.json`, `.gemini/settings.json`) is not valid JSON, `setup` writes nothing and exits 2. Otherwise it exits 0.

## diff

`stretchproof diff <before.json> <after.json> [--format json] [--min-severity <s>]` compares two scan results.

- Lines are `FIXED`, `NEW` and `SAME` for issues at or above `--min-severity` (default `warn`; `info` notes are ignored by default), after a summary line `fixed N · new N · unchanged N`.
- `BROKEN <route>: <error>` is a route that loaded in the first result and failed in the second. Issues are compared only on routes that loaded in both.
- Two issues are the same when their fingerprints match (fingerprints ignore classes), or when rule and route match over overlapping widths with the same text or the same selector. An edit that shifts the DOM elsewhere therefore does not turn an old issue into a new one.
- `--format json` prints `{ fixed, new, unchanged, broken }` (see [JSON output](#json-output)).
- Exit code: 1 when anything is new or broken, else 0; 2 when an argument is missing or a file cannot be read: missing, not valid JSON, a folder, or not a stretchproof result. The error names the file in one line.

## baseline

`stretchproof baseline [result.json] [--out <file>] [--project <dir>]` records the current issues so that `scan` fails only on new ones.

- Reads `result.json` (default: `.stretchproof/last/result.json` in the project) and writes every warning and error in it to `stretchproof.baseline.json` in the project, or to `--out`.
- It replaces the file; it does not merge with an existing baseline.
- Prints `baseline: N issue(s) written to <path>`. Exit 2 when the result file cannot be read (one line naming the file and why).

## accept

`stretchproof accept <id...> --reason "<why>" [--from <result.json>] [--project <dir>]` records issues a person decided to keep.

- Each `<id>` is a fingerprint or a unique prefix, looked up in `--from` (default: `.stretchproof/last/result.json` in the project).
- `--reason` is required. Each entry stores the reason and the time it was accepted.
- Entries are added to `stretchproof.accepted.json` in the project. Accepting an id again replaces its entry.
- Exit 2 when the reason is missing, an id is not in the result (`no issue <id> in <file>`), or the result or the existing `stretchproof.accepted.json` cannot be read. A corrupt accepted list is reported and left as it is, never overwritten.

Accepted and baseline issues are still listed by `scan` (labelled `[accepted]` or `[baseline]`) but never change its exit code, and the guard ignores them.

## checkpoint

File copies that let a fix be undone exactly, without git. All checkpoints live in `.stretchproof/checkpoints/<id>/` in the project.

A **fix session** ties checkpoints to a fix, so a skipped checkpoint is caught: `checkpoint start` begins one, and `scan --only`, `checkpoint status` and `checkpoint clear` then report every source file changed during the session that was not listed in a checkpoint saved during the session and before the change ([the rule](#re-checking-one-issue)). The fix skill runs `start` after its first scan and `clear` at the end.

| Subcommand | Effect |
|---|---|
| `checkpoint start [--from <result.json>]` | Begin a fix session. Copies the result (default `.stretchproof/last/result.json`) to `.stretchproof/before.json` and writes `.stretchproof/fix-session.json` with the start time. Prints `fix session started: N issue(s) kept in .stretchproof/before.json…`. Exit 2 when the result cannot be read. Starting again replaces the session. |
| `checkpoint status` | Print `fix session since <time>: N checkpoint(s), N source file(s) changed`, then one `UNPROTECTED <file>: …` line per file changed without a checkpoint first, or `every changed file was checkpointed before it was edited`. Exit 3 when any file is unprotected, else 0. Without a session: `no fix session …`, exit 0. |
| `checkpoint save <id> <files...>` | Copy the files. Each must be a regular file inside the project, not reached through a symlink. A file that does not exist yet is recorded as absent. Saving an existing `<id>` replaces it. Prints `checkpoint <id>: saved N file(s)`. |
| `checkpoint restore <id>` | Put every saved file back, and delete the ones recorded as absent. All files are checked first, then restored together; if any step fails, none is changed. Prints `checkpoint <id>: restored <files>`. |
| `checkpoint list` | Print the checkpoint ids, one per line. |
| `checkpoint clear` | Delete every checkpoint and end the fix session. In a session, first prints the same report as `status`, then `checkpoints cleared; fix session ended`; otherwise prints `checkpoints cleared`. Always exit 0. |

`<id>` is 1 to 64 letters, digits, `_`, `.` or `-`. Exit code: 0 on success, 2 on a usage error or when a checkpoint cannot be saved or restored (unknown id, a path outside the project, a symlink, a malformed manifest, a missing file copy). [SECURITY.md](SECURITY.md#rollback-guarantees-and-limits) describes the guarantees and limits.

## Exit codes

| Command | `0` | `1` | `2` |
|---|---|---|---|
| `scan` | No issue at or above `--fail-on` outside the baseline and accepted list | At least one such issue | Usage error, invalid config, no URL, Chromium missing, every route failed to load, or an unexpected error |
| `scan --only` | The issue is fixed | The issue is still failing | Usage error, the issue is not in the result, or its route did not load |

`scan --only` also exits **3** when the issue is fixed but, during a fix session, a source file was changed without a checkpoint saved first. `checkpoint status` exits 3 in the same case.
| `routes` | Routes printed | | Usage error, no URL, Chromium missing |
| `doctor` | No check failed | A check failed | Usage error |
| `setup` | Done (including `--dry-run`) | | Usage error, unknown agent, or a config file that is not valid JSON |
| `diff` | Nothing new or broken | An issue is new, or a route broke | Usage error or unreadable result |
| `baseline`, `accept`, `checkpoint` | Done | | Usage error or the operation failed (including an unreadable result or list file) |

## Environment variables

The CLI itself reads only `NO_COLOR` and `STRETCHPROOF_DEBUG`. The other variables are read by the skill scripts (`scripts/sp.mjs`), the guard (`scripts/guard.mjs`) and the OpenCode checkpoint gate.

| Variable | Read by | Effect |
|---|---|---|
| `NO_COLOR` | CLI | Any value turns off colour. Colour is also off whenever standard output is not a terminal. |
| `STRETCHPROOF_DEBUG` | CLI | Any value: an unexpected internal error prints its stack trace instead of a one-line message. |
| `STRETCHPROOF_BIN` | skill scripts, guard | Path to a `dist/cli.js` to run with the current `node`, before any other lookup. Used as given, without a version check. |
| `STRETCHPROOF_NO_INSTALL` | skill scripts | Any non-empty value: the `npx` fallback runs `npx --no-install stretchproof@^0.1`, which uses only a copy already in the npx cache, instead of `npx -y`, which downloads. The guard always sets it for its own lookups. |
| `STRETCHPROOF_GUARD` | guard, OpenCode gate | `off`: both guard hooks exit at once and do nothing, and the OpenCode checkpoint gate loads without any hooks. |
| `STRETCHPROOF_GUARD_ALLOW_REMOTE` | guard | `1`: the guard may check a `baseUrl` that is not local, and its scans run without `--local-only`. Read only from the environment, never from a config file. |
| `CLAUDE_PROJECT_DIR` | skill scripts, guard | Project folder, when the agent sets it. |
| `CLAUDE_PLUGIN_DATA`, `PLUGIN_DATA` | guard | Folder for the guard's session state, when the agent provides one. |
| `CURSOR_PROJECT_DIR`, `GEMINI_PROJECT_DIR`, `GEMINI_SESSION_ID` | guard | Project folder and session id from Cursor and Gemini CLI hooks. |
| `PLAYWRIGHT_BROWSERS_PATH` | Playwright | Where Chromium is installed (a standard Playwright variable). |

How the skill scripts and the guard find the CLI is described in [INSTALLATION.md](INSTALLATION.md#how-skills-find-the-cli).

## JSON output

### Scan result

`scan --format json` and every `result.json` share one shape, marked `"schemaVersion": 1` (`ScanResult` in `src/types.ts`). Fields may be added within a schema version; renaming or removing one bumps it. There is no separate JSON Schema file.

```text
{
  schemaVersion: 1,
  tool: { name: "stretchproof", version },
  baseUrl, preset, range: [min, max], touchThreshold,
  startedAt,                 // ISO 8601
  durationMs,
  routes: [{ route, url, widths, flips, durationMs, error?, unreliableWidths? }],
  issues: [{
    fingerprint,             // the id: rule + route + structural path
    groupKey,                // identity across routes (shared components)
    rule, severity,          // severity: "error" | "warn" | "info"
    route, message,
    selector,                // readable selector, for display
    structural,              // class-independent path, used for identity
    domPath,                 // unique path, used for re-checks and screenshots
    tag, classes, text,
    ranges: [[from, to]],    // inclusive width ranges in px
    widths, worstWidth,
    evidence: { … }, hints: [ … ],
    source: [{ via, file?, line?, component?, score? }],   // via: react | vue | svelte | astro | search
    count?, related?, breakpoint?, screenshot?,
    known?                   // "baseline" | "accepted"
  }],
  summary: { error, warn, info, routes, widths }
}
```

- `flips` are the breakpoint widths found in the page's CSS.
- `unreliableWidths` are widths where the page was zoomed or laid out wider than the viewport, so measurements there are less certain.
- `screenshot` is a file name relative to the `screenshots/` folder next to the result.
- `summary` counts every issue, including known ones; `widths` is the number of distinct widths tested.

### Other JSON documents

```text
scan --only <id>:  { id, fixed: boolean, issue: <the issue, or null>, unprotected: [{ file, reason }],
                     error?: <set when the route did not load; then unprotected is absent> }
diff:              { fixed: [brief], new: [brief], unchanged: <count>, broken: [{ route, error }] }
                   brief = { id, rule, severity, route, ranges, selector, message }
doctor:            [{ name, status: "ok" | "warn" | "fail", detail, fix? }]
```

`stretchproof.baseline.json` and `stretchproof.accepted.json` are `{ schemaVersion: 1, createdAt, entries: [...] }`. Each entry holds `fingerprint`, `groupKey`, `rule`, `severity`, `route`, `structural`, `text`, `ranges` and `selector`; accepted entries add `reason` and `acceptedAt`.
