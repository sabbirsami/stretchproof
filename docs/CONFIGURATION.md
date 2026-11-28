# Configuration

stretchproof works with no configuration: `npx stretchproof scan http://localhost:3000` discovers routes and sweeps 320 to 1920 px. Add a config file when you want the same routes, widths and exceptions on every run, for your whole team, and in CI.

- [The config file](#the-config-file)
- [Options](#options)
- [Width planning and presets](#width-planning-and-presets)
- [Precedence](#precedence)
- [Environment variables](#environment-variables)
- [Files stretchproof reads and writes](#files-stretchproof-reads-and-writes)

## The config file

`stretchproof.config.json` in the project root. Every key is optional.

```json
{
  "baseUrl": "http://localhost:3000",
  "routes": ["/", "/pricing", "/blog/hello-world"],
  "preset": "standard",
  "minWidth": 320,
  "maxWidth": 1920,
  "ignore": ["#intercom-container", ".cookie-consent"],
  "disableRules": ["small-text"],
  "failOn": "error",
  "storageState": "playwright/.auth/user.json"
}
```

In a monorepo, put the file in the app's folder and pass `--project <dir>` (or run from that folder).

The file is validated before every scan. Every invalid value is listed at once and the command exits with code 2:

```text
stretchproof: stretchproof.config.json: preset must be one of quick, standard, deep; minWidth must be a positive integer
```

Unknown keys are a warning, not an error, because they are usually a typo or an option from a newer version. `stretchproof doctor` reports both.

## Options

| Key | Type | Default | What it does |
|---|---|---|---|
| `baseUrl` | `http(s)` URL | last scanned URL | Site to scan when no URL is passed on the command line. The guard also uses it to find your dev server. |
| `routes` | array of paths starting with `/` | discovered | Pages to scan. Set this for repeatable CI runs. The guard also takes its session-start baseline of the first few of them. |
| `maxRoutes` | positive integer | `10` | Cap on discovered routes when `routes` is not set. |
| `preset` | `quick` \| `standard` \| `deep` | `standard` | How many widths to test. See [Width planning and presets](#width-planning-and-presets). |
| `minWidth` | positive integer (px) | `320` | Narrowest viewport. |
| `maxWidth` | positive integer (px) | `1920` | Widest viewport. Must not be below `minWidth`. |
| `touchThreshold` | positive integer (px) | `1024` | Below this width, pages run in a touch, mobile-viewport context. `viewport-meta`, `small-text` and `fixed-coverage` only apply there. |
| `settleMs` | integer ≥ 0 (ms) | `60` | Extra wait after each resize, on top of the built-in settling (fonts, images, animations). Raise it for pages that re-layout late. |
| `concurrency` | positive integer | `3` | Routes scanned in parallel. |
| `failOn` | `error` \| `warn` \| `info` \| `none` | `error` | Lowest severity that makes `scan` exit 1. Issues in the baseline or accepted list never do. |
| `ignore` | array of CSS selectors | `[]` | Elements never reported, with everything inside them. Use for third-party widgets (chat, consent, ads) and known exceptions. |
| `disableRules` | array of rule ids | `[]` | Rules to skip. Ids are listed in [rules.md](rules.md). |
| `storageState` | file path | none | Playwright storage state (cookies and local storage) for pages behind a login. Relative to the project root. |
| `$schema` | string | none | Allowed so editors can attach a schema; ignored by stretchproof. |

### Logged-in pages

Save a Playwright storage state once, then point `storageState` (or `--storage-state`) at it:

```bash
npx playwright codegen --save-storage=playwright/.auth/user.json http://localhost:3000/login
```

The file holds session cookies. Keep it out of git, and remember that screenshots and HTML reports of logged-in pages can show private data.

## Width planning and presets

Every preset tests `minWidth`, `maxWidth`, both sides of the touch threshold (1023 and 1024 px by default), and both sides of every width breakpoint declared by the page's own CSS. For a rule like `@media (max-width: 768px)`, that means 768 and 769 px. For `@media (min-width: 768px)`, it means 767 and 768 px. Tailwind v4's range syntax (`@media (width >= 48rem)`) is understood too. On top of that:

| Preset | Adds | Typical widths per route | Use for |
|---|---|---|---|
| `quick` | 320, 375, 768, 1280 | 7 to 15 | The guard, fast pull-request checks |
| `standard` | common device widths and a 40 px grid | 55 to 65 | Everyday scans and CI |
| `deep` | common device widths and an 8 px grid | about 210 | A thorough audit before a launch |

The common device widths are 320, 360, 375, 390, 393, 412, 414, 430, 768, 820, 834, 1024, 1180, 1280, 1366, 1440, 1536 and 1920 px.

Viewport heights follow the width: phone proportions below 600 px (568 to 932 px tall), tablet proportions below 1024 px, and 900 px for desktop widths.

## Precedence

For each setting, the first of these that is present wins:

1. Command-line flag (`--preset deep`).
2. `stretchproof.config.json`.
3. For the URL and routes only: the last run, stored in `.stretchproof/state.json`. A rescan of the same URL reuses its routes, so a final sweep covers what the first one did. Pass `--routes`, or delete the state file, to rediscover.
4. Built-in default.

`ignore` is the exception: selectors from the config and from `--ignore` are combined. `--rules` replaces `disableRules`.

Options that only exist as flags: `--format`, `--out`, `--min-severity`, `--only`, `--from`, `--rules`, `--reload`, `--no-screenshots`, `--no-save`, `--local-only` and `--project`. See [CLI-REFERENCE.md](CLI-REFERENCE.md#scan).

## Environment variables

| Variable | Read by | Effect |
|---|---|---|
| `STRETCHPROOF_BIN` | skill scripts, guard | Path to a `dist/cli.js` to use instead of searching. Handy for a local checkout. |
| `STRETCHPROOF_NO_INSTALL` | skill scripts | Any non-empty value (for example `1`): never download the CLI with `npx`; use only an installed or cached copy. The guard always sets it. |
| `STRETCHPROOF_GUARD` | guard | `off`: the guard does nothing. |
| `STRETCHPROOF_GUARD_ALLOW_REMOTE` | guard | `1`: allow the guard to scan a non-local `baseUrl`. Only your own environment can set this; a repository's config cannot. |
| `NO_COLOR` | CLI | Any value turns off colour in terminal output. |
| `PLAYWRIGHT_BROWSERS_PATH` | Playwright | Where Chromium is installed (standard Playwright variable). |

Agents set their own variables for hooks (`CLAUDE_PROJECT_DIR`, `CLAUDE_PLUGIN_DATA`, `CURSOR_PROJECT_DIR`, `GEMINI_PROJECT_DIR` and others). The guard reads them to find the project and a place for its session state. You never set them yourself.

## Files stretchproof reads and writes

| Path | Written by | Commit it? | Contents |
|---|---|---|---|
| `stretchproof.config.json` | you | yes | The options above. |
| `stretchproof.baseline.json` | `stretchproof baseline` | yes | Issues that existed when the baseline was taken. CI and the guard ignore them. |
| `stretchproof.accepted.json` | `stretchproof accept` | yes | Issues a person decided to keep, each with a reason and date. |
| `.stretchproof/` | every scan except `--no-save`, and `checkpoint save` | no (it ignores itself) | `state.json` (last URL and routes), `last/` (result.json, report.md, report.html, screenshots), `checkpoints/` (file copies made by the fix skill). |
| `--out <dir>` | `scan --out` | your choice | The same reports and screenshots as `.stretchproof/last/`, for CI artifacts or a client. |
| Agent integration files | `stretchproof setup <agent>` | yes | See [INSTALLATION.md](INSTALLATION.md#what-setup-writes). |
| Guard session state | the guard hooks | not in the project | The agent's plugin data folder, or `<temp dir>/stretchproof-guard-<uid>/<agent>/sessions/`. See [SECURITY.md](SECURITY.md#files-written). |

Whichever command creates `.stretchproof/` first also writes a `.gitignore` with `*` inside it, so the folder stays out of git even if your own `.gitignore` does not mention it.

Command-line numbers (`--min`, `--max`, `--touch`, `--concurrency`, `--settle`) are only checked to be non-negative numbers; the stricter rules in the table above apply to the config file.
