<a href="#quick-start"><img src="docs/assets/readme/banner.jpg" width="100%" alt="stretchproof. Your website shouldn't break, however far you stretch it. A responsive layout checker for people and AI agents: npx stretchproof scan http://localhost:3000. 10 layout rules, about 60 widths per page. CLI, CI and agent skills. MIT, Node 20 or newer." /></a>

<div align="center">

[![CI](https://github.com/sabbirsami/stretchproof/actions/workflows/ci.yml/badge.svg)](https://github.com/sabbirsami/stretchproof/actions/workflows/ci.yml)
[![Security](https://github.com/sabbirsami/stretchproof/actions/workflows/security.yml/badge.svg)](https://github.com/sabbirsami/stretchproof/actions/workflows/security.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%E2%89%A520-339933.svg)](docs/INSTALLATION.md#requirements)
[![npm](https://img.shields.io/npm/v/stretchproof.svg)](https://www.npmjs.com/package/stretchproof)

</div>

<div align="center">
  <a href="#quick-start"><img src="docs/assets/readme/btn-start.jpg" width="32.6%" alt="Quick start" /></a>
  <a href="#documentation"><img src="docs/assets/readme/btn-docs.jpg" width="32.6%" alt="Documentation" /></a>
  <a href="https://www.npmjs.com/package/stretchproof"><img src="docs/assets/readme/btn-npm.jpg" width="32.6%" alt="stretchproof on npm" /></a>
</div>

<br />

stretchproof resizes your site from 320 to 1920 px, measures the real DOM at every width, and reports each responsive layout break once: where it happens, at which widths, which element causes it, and which file to fix. AI coding agents can then fix each break and prove the fix didn't break another width.

<img src="docs/assets/readme/demo-scan.gif" width="100%" alt="A terminal runs npx stretchproof scan on the benchmark's landing page. It checks 57 widths in 6.3 seconds and prints 4 errors and 3 warnings, one block per issue: page-overflow at 320px, offscreen-left at 320 to 767px, page-overflow at 360 to 480px, page-overflow at 640 to 767px, text-clipped at all widths, viewport-meta below 1024px and fixed-coverage at 430 to 1023px. Each block names the element, a cause hint, the source file and an id." />

<sub>A real scan of the benchmark's [landing page](bench/site/landing.html), replayed. How to read it: [docs/USAGE.md](docs/USAGE.md#reading-the-output).</sub>

<details>
<summary>The same output as text</summary>

```text
$ npx stretchproof scan http://127.0.0.1:4878 --routes /landing.html
scanning 1 route of http://127.0.0.1:4878 (standard)…
  ✓ /landing.html 57 widths, 7 issues (6.3s)
stretchproof 0.1.0 · http://127.0.0.1:4878 · 1 route · 57 widths (320–1920px) · 6.3s

ERROR page-overflow  /landing.html  320px
  main.wrap > section:nth-of-type(1) > div.cta-row — 2 children of <div> extend up to 200px past the 320px viewport
  hint: white-space: nowrap keeps text on one line
  id: 69f043353ca6

ERROR offscreen-left  /landing.html  320–767px
  main.wrap > section:nth-of-type(3) > blockquote.quote — <blockquote> starts 24px left of the viewport, where users cannot scroll
  hint: negative horizontal margin
  source: landing.html:19
  id: e2c48ea60428

ERROR page-overflow  /landing.html  360–480px
  main.wrap > section:nth-of-type(1) > div.cta-row > a.btn — <a> extends 160px past the 360px viewport
  hint: white-space: nowrap keeps text on one line
  source: control-home.html:24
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

</details>

> **Version 0.1.** The CLI is on npm (`npx stretchproof`) and is covered by tests, a benchmark and a clean-install package check on Linux, macOS and Windows. The agent integrations have been installed with each agent's own CLI (except Cursor). Claude Code has passed the full live checklist in a logged-in session, and Gemini CLI checks 2 to 9, guard included; Codex CLI and Copilot CLI have passed the scan, fix and guard checks live; OpenCode's scan, fix and checkpoint gate ran live. **Cursor is implemented but has not been run in a live session.** See [what has been verified](docs/AI-AGENTS.md#how-it-was-verified).

## Contents

- [Why](#why)
- [What it catches](#what-it-catches)
- [Quick start](#quick-start)
- [AI agents](#ai-agents)
- [How fixes stay safe](#how-fixes-stay-safe)
- [How it works](#how-it-works)
- [Frameworks and breakpoints](#frameworks-and-breakpoints)
- [Accuracy](#accuracy)
- [Limitations](#limitations)
- [Compared to other tools](#compared-to-other-tools)
- [Documentation](#documentation)
- [Roadmap](#roadmap)
- [Contributing](#contributing)

## Why

Most layouts look right at the two or three widths someone checked and break in between. A heading pushes the page sideways at 360 px. A nav overflows only from 640 to 767 px. A card's text gets cut off on a tablet.

<img src="docs/assets/readme/demo-sweep.gif" width="100%" alt="The benchmark landing page stretched from 320 to 1920 pixels, one frame per tested width. Above it, seven lanes show where each issue from the scan fails: offscreen-left from 320 to 767 pixels, page-overflow at 320, at 360 to 480 and at 640 to 767, text-clipped at every width, viewport-meta below 1024 and fixed-coverage from 430 to 1023. A playhead moves across the lanes as the page widens. Past the screen edge, overflowing content is hatched in red, and culprit elements are outlined in red for errors and amber for warnings." />

<sub>The same landing page at each of the 57 widths that scan tested. Every lane is one issue from the scan's JSON, drawn over the widths where it fails; the outlines come from each issue's selector. A nav that breaks only between 640 and 767 px is exactly the kind of bug a spot check at 375 and 1440 misses.</sub>

- **Every width that matters.** About 60 widths per page, including both sides of every breakpoint your own CSS declares, so the 1 px gap between two media queries gets tested.
- **Measured, not guessed.** Rules run inside the page against bounding boxes, text rectangles and computed styles. Screenshots are evidence for humans, never the detector.
- **One issue per root cause.** Findings merge across widths, routes and repeated components, so a broken shared header is one issue, not forty.
- **Deterministic.** The same build gives the same result, so the CLI can gate CI and an agent can prove a fix worked.
- **No account, no AI required.** The engine is a local CLI built on Playwright. The agent integrations are thin layers over it.

## What it catches

<img src="docs/assets/readme/rules.png" width="100%" alt="Ten cards, one per rule, each with a small phone sketch of the problem. Errors: page-overflow (the page scrolls sideways), content-cut-off (past the edge, and hidden), offscreen-left (starts left of the screen), text-overlap (text drawn on text), viewport-meta (no viewport tag, or zoom blocked). Warnings: text-clipped (text cut off by its box), target-size (tap targets under 24 by 24 pixels), image-distortion (image stretched or squashed), fixed-coverage (a fixed sheet hides the page), small-text (body text under 12 pixels on phones)." />

| Rule | Severity | What it means |
|---|---|---|
| `page-overflow` | error | The page scrolls sideways. Reports the element that causes it, not just the symptom. |
| `content-cut-off` | error | Content is past the edge, but `overflow-x: hidden` stops users from scrolling to it. |
| `offscreen-left` | error | Content starts left of the screen, where nobody can scroll. |
| `text-overlap` | error | Text drawn on top of other text. |
| `viewport-meta` | error / warn | Missing or fixed-width viewport tag; zoom blocked. |
| `text-clipped` | warn | Text cut off by a box with hidden overflow (ellipsis and line clamp are info). |
| `target-size` | warn | Tap targets under 24×24 px without spacing (WCAG 2.5.8); under 44 px on touch is info. |
| `image-distortion` | warn | Images stretched or squashed away from their natural ratio. |
| `fixed-coverage` | warn | A fixed banner or sheet covering 35–90% of a phone screen. |
| `small-text` | warn | Paragraph text under 12 px on phones. |

Thresholds and exceptions for each rule: [docs/rules.md](docs/rules.md).

Each issue comes with the width range where it fails, Tailwind breakpoint names when the project uses Tailwind, the culprit element, measured evidence, a cause hint, the likely source file, and (for up to 20 warnings and errors per scan) a screenshot with the culprit outlined and the screen edge marked.

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/assets/example-overflow.jpg" alt="Annotated screenshot at 640 px: the nav's last link, About us, is outlined in red beyond a dashed red line marking the 640 px screen edge." /></td>
    <td width="50%" valign="top"><img src="docs/assets/example-report.png" alt="The top of a generated report.html: a dark side panel with 4 errors, 3 warnings and 6 notes across 57 widths and a chart of where each issue breaks, beside the first issue, page-overflow on /landing.html at 320 px, with its width ruler, element, hint, id and an annotated screenshot that boxes the overflowing buttons and hatches the area past the screen edge." /></td>
  </tr>
  <tr>
    <td><sub>The screenshot stretchproof took of the nav issue at 640 px.</sub></td>
    <td><sub>The HTML report from <code>scan --out report</code>, ready to send to a client.</sub></td>
  </tr>
</table>

## Quick start

Requires Node.js 20 or newer (22+ recommended).

### CLI

```bash
npm install --save-dev stretchproof
npx playwright install chromium          # once per machine
npx stretchproof scan http://localhost:3000
```

```bash
npx stretchproof scan --only <id>              # re-check one issue (exit 0 = fixed)
npx stretchproof diff before.json after.json   # fixed / new / unchanged
npx stretchproof baseline                      # record existing issues; CI fails only on new ones
npx stretchproof accept <id> --reason "…"      # keep an intentional one, with a reason
npx stretchproof scan --out report             # self-contained HTML + Markdown report
npx stretchproof doctor                        # check Node, Chromium, config and server
```

Routes come from `--routes`, the config file, or discovery (file-system routes plus a same-origin crawl, 10 pages by default). Exit code `0` means nothing new at or above `--fail-on` (default `error`), `1` means new issues, and `2` means a usage or runtime error. Workflows: [docs/USAGE.md](docs/USAGE.md). Every command, flag and exit code: [docs/CLI-REFERENCE.md](docs/CLI-REFERENCE.md).

### With an AI agent

```bash
# Claude Code
claude plugin marketplace add sabbirsami/stretchproof
claude plugin install stretchproof@stretchproof

# Codex CLI
codex plugin marketplace add sabbirsami/stretchproof
codex plugin add stretchproof@stretchproof

# Cursor, GitHub Copilot, Gemini CLI, OpenCode, any Agent Skills client
npx stretchproof setup cursor        # or: copilot | gemini | opencode | generic
```

Then ask the agent to use the **fix** skill (`/stretchproof:fix` in Claude Code). It scans, fixes one root cause at a time, re-checks each fix, and reverts any fix that breaks another width. The **scan** skill gives a read-only audit with a report you can send to a client.

## AI agents

Every agent runs the same CLI and the same two skills. They differ only in how the skills are installed and whether a hook can run the automatic guard.

| Agent | Integration | Automatic guard | Real install tested | Live session verified |
|---|---|---|---|---|
| Claude Code | Native plugin | Yes | ✓ | ✓ (2.1.76, guard included) |
| Codex CLI | Native plugin | Yes, once its hooks are trusted | ✓ | ✓ (0.172.0: scan, fix, guard) |
| Cursor | Skills + hooks via `setup` | Yes, expected (not yet shown) | **not tested** | **not yet**: implemented, not live-verified |
| GitHub Copilot | Skills + hooks via `setup` | Yes (CLI and cloud agent; VS Code in preview) | ✓ (CLI) | ✓ (CLI 1.0.117: scan, fix, guard) |
| Gemini CLI | Skills + hooks via `setup` | Yes, after trusting the folder | ✓ | ✓ (0.71.1: checks 2 to 9, guard included) |
| OpenCode | Skills + commands via `setup`, plus a checkpoint gate | No | ✓ | ✓ (1.19.3: scan, fix, checkpoint gate) |
| Other Agent Skills clients | Skills via `setup generic` | No | spec-validated | — |

Details, caveats and the verification evidence for each agent: [docs/AI-AGENTS.md](docs/AI-AGENTS.md). Install, update and removal commands: [docs/INSTALLATION.md](docs/INSTALLATION.md). The manual checklist for live verification: [docs/VERIFICATION.md](docs/VERIFICATION.md).

### The guard

Where a platform supports it, the guard re-checks the pages your agent's edits affect, at a few key widths, before the agent finishes a turn. It reports only problems those edits introduced, compared with the start of the session and with your baseline. The agent then keeps working to fix them.

- It runs only after UI files changed, and only against a local dev server.
- It never downloads anything, and blocks at most twice per session.
- Turn it off with `STRETCHPROOF_GUARD=off`, or with `setup <agent> --no-guard`.

<img src="docs/assets/readme/diagram-guard.png" width="100%" alt="Sequence diagram of the guard. At session start the stretchproof guard takes a quick baseline of up to four routes. You ask the AI agent to make the pricing cards wider; the agent edits UI files and is about to end the turn; the guard re-checks the affected routes at key widths on the local dev server. If the edits introduced a break, the guard blocks with only the new issues and the agent fixes them, then tries to finish again. If nothing is new, the guard lets the turn end." />

## How fixes stay safe

The fix skill is the same text for every agent, so these rules cannot drift between them:

<img src="docs/assets/readme/diagram-fix-loop.png" width="100%" alt="Flowchart of the fix loop. Scan every route and run checkpoint start, then checkpoint save for one root cause, then make a minimal edit and run scan --only with the issue id. If it is still failing, edit again, up to 3 tries; still failing after 3 tries restores the checkpoint. If FIXED, re-scan every route and diff: a NEW issue or BROKEN route restores the checkpoint, nothing new keeps the fix. Either way, move on to the next root cause." />

- **One root cause at a time,** each with a checkpoint of the files it touches.
- **A skipped checkpoint is never silent.** During a fix, `scan --only` exits 3 and names every file changed without a checkpoint first. On OpenCode, a plugin refuses that edit before it happens, and refuses dev-server restarts.
- **Proof, not claims.** Each fix is confirmed with `scan --only <id>`, then the affected routes are re-scanned and diffed. A fix that breaks another width is restored from its checkpoint.
- **Safe fixes only.** Wrapping, `min-width: 0`, fluid widths, `max-width: 100%` on media, scroll wrappers for tables, the viewport tag. Design-changing fixes (a nav becoming a menu button, reordered content, a new type scale) are proposed and recorded with `accept`, never applied silently.
- **No hiding the symptom.** No `overflow-x: hidden` on the page, no hidden content, no text below 12 px.
- **All-or-nothing restore.** Checkpoint restore validates every file first and refuses symlinks, paths outside the project, malformed manifests and missing file copies.

The same loop by hand, on the landing page from the scan above:

<img src="docs/assets/readme/demo-fix.gif" width="100%" alt="A terminal fixes one issue. It runs checkpoint start, then checkpoint save nav landing.html. A comment says the fix adds flex-wrap: wrap to the nav rule for 640 to 767 pixels. scan --only a7ac6127cb33 prints FIXED, checked 7 widths. A full re-scan finds 6 issues, and diff prints fixed 1, new 0, unchanged 6." />

<sub>Real commands and output, replayed. The fix skill runs the same steps for an agent and restores the checkpoint when the diff shows anything new.</sub>

What stretchproof reads, writes, runs and sends over the network: [docs/SECURITY.md](docs/SECURITY.md).

## How it works

<img src="docs/assets/readme/diagram-pipeline.png" width="100%" alt="Five steps from left to right across a 320 to 1920 pixel ruler: 1, plan widths from your CSS breakpoints (768px adds 767 and 768); 2, resize and settle (fonts, lazy content); 3, measure the real DOM (boxes, text, styles); 4, merge by root cause (one issue plus its file); 5, report (terminal, JSON, HTML)." />

1. **Breakpoints from your CSS.** The detector reads every `@media` width condition in the page's stylesheets, including Tailwind v4's range syntax (`@media (width >= 48rem)`), and tests both sides of each boundary. `max-width: 768px` adds 768 and 769 px; `min-width: 768px` adds 767 and 768 px.
2. **Real mobile emulation.** Below 1024 px the page runs in a touch context with mobile viewport behaviour. A missing viewport tag is reported, then neutralised, so the other rules measure at the real phone width instead of a shrunken 980 px layout.
3. **Deterministic settling.** Reduced motion, finished animations, lazy content scrolled into view, fonts and nearby images loaded, and page scale reset before every measurement. Three consecutive scans of the same build give identical JSON apart from timings.
4. **Measured, not guessed.** Invisible elements, closed drawers, carousels and scroll containers are handled explicitly, so they do not produce false alarms.
5. **Identity that survives a fix.** An issue's id comes from its rule, route and DOM structure, not its classes. Editing classes to fix it keeps the id, so `--only` and `diff` can tell "fixed" from "moved".

## Frameworks and breakpoints

- **Any site Chromium can load:** static HTML, server-rendered or single-page apps, local or remote.
- **Route discovery** from Next.js (`app/` and `pages/`), SvelteKit and Astro file routes, plus a same-origin crawl.
- **Source hints** from React, Vue, Svelte and Astro dev metadata, or a search for the element's classes and text.
- **Tailwind CSS v3 and v4** breakpoint names in ranges (`below md`, `sm to below lg`, `xl and up`).
- **Presets:** `quick` (about 10 widths, used by the guard), `standard` (about 60, the default) and `deep` (an 8 px grid, about 210). See [docs/CONFIGURATION.md](docs/CONFIGURATION.md#width-planning-and-presets).

A config file is optional:

```json
{
  "baseUrl": "http://localhost:3000",
  "routes": ["/", "/pricing", "/blog/hello-world"],
  "ignore": ["#intercom-container"],
  "failOn": "error"
}
```

Every option: [docs/CONFIGURATION.md](docs/CONFIGURATION.md). CI setup with a committed baseline: [docs/CI.md](docs/CI.md).

## Accuracy

- **Benchmark** (`npm run bench`): 19 bugs planted across 4 pages, plus 3 control pages built from patterns that commonly fool checkers (off-canvas drawers, carousels, scroll-wrapped tables, fade-in reveals, ellipsis, line clamp, slim fixed navs). Current result: **19/19 detected, 0 findings on control pages**. The authors wrote these bugs, so treat this as a regression suite, not proof. Real-world bug reports are the most useful contribution you can make.
- **Real site:** on a production Next.js 16 + Tailwind v4 site (10 routes, 62 widths, about a minute against the dev server), the final run reported 2 warnings, both genuine WCAG 2.5.8 spacing failures, each with the right source component. That dogfooding removed three sources of noise: cookie banners counted as text overlap, cropped decorative wordmarks counted as clipped text, and one issue per link in a crowded list.

## Limitations

- **Chromium only for now.** Safari-specific bugs (iOS `100vh`, WebKit flex quirks) are out of reach until WebKit support lands.
- **Hidden scrollbars.** Headless Chromium hides classic scrollbars, so `100vw` overflow that only appears on Windows or Linux desktops is not detected.
- **Late-revealing content.** Content still fully transparent after settling (some scroll-reveal libraries ignore reduced motion) is invisible to the rules that need visibility. It still counts for `page-overflow`.
- **Source hints are ranked guesses.** The fix skill confirms them before editing.
- **Fonts differ between operating systems,** so generate CI baselines in CI.
- **Agent integrations are new (0.1).** Cursor's has not been run live. See [AI agents](#ai-agents) for exactly what has been verified.

## Compared to other tools

| | Detects | Fixes | Verifies other widths | Deterministic | Free |
|---|---|---|---|---|---|
| stretchproof | DOM measurement across ~60 widths incl. breakpoint pairs | yes, via AI agents | re-sweep + diff + revert per fix | yes | yes |
| Screenshot-judging agent skills | 3–4 fixed widths, by eye | some | compare screenshots | no | yes |
| Pixel-diff services (Percy, Chromatic, Applitools) | changes vs a baseline | some (beta) | baseline only | yes | paid |
| impeccable | design quality and AI-look patterns | yes | no width sweep | partly | yes |

stretchproof answers "does the layout break?". [impeccable](https://github.com/pbakaus/impeccable) answers "does it look good?". They work well together.

## Documentation

| Guide | What it covers |
|---|---|
| [Installation](docs/INSTALLATION.md) | Requirements, the CLI, every agent, installing from a checkout |
| [Usage](docs/USAGE.md) | Reading output, fixing by hand or with an agent, baselines, reports |
| [CLI reference](docs/CLI-REFERENCE.md) | Every command and flag, defaults, exit codes, environment variables, JSON output |
| [Configuration](docs/CONFIGURATION.md) | Config file, presets, precedence, environment variables, files written |
| [AI agents](docs/AI-AGENTS.md) | Integration levels, the guard, per-agent notes, verification status |
| [Live verification](docs/VERIFICATION.md) | Manual checklist per agent and its results log |
| [Rules](docs/rules.md) | What each rule measures, ignores and hints |
| [CI](docs/CI.md) | Failing pull requests only on new layout breaks |
| [Troubleshooting](docs/TROUBLESHOOTING.md) | Chromium, servers, a silent guard, skills not showing |
| [Architecture](docs/ARCHITECTURE.md) | How the engine and the integrations fit together |
| [Security model](docs/SECURITY.md) | What stretchproof reads, writes, runs and contacts; hooks; rollback limits; secrets |
| [Contributing](docs/CONTRIBUTING.md) | Setting up, tests, rule and skill changes, version bumps |
| [Releasing](docs/RELEASING.md) | How a maintainer cuts a release |

## Roadmap

- Live verification of every agent integration ([checklist](docs/VERIFICATION.md)).
- WebKit and Firefox.
- A guard for OpenCode, and native plugins for Cursor and Gemini CLI.
- The OpenCode checkpoint gate for the other agents' pre-tool hooks (Claude Code, Codex, Cursor, Copilot, Gemini CLI).
- SARIF output for code scanning.
- An MCP server.
- Text zoom and text spacing modes (WCAG 1.4.4 and 1.4.12).
- Exact failure boundaries by binary search between tested widths.

## Contributing

Bug reports with a minimal HTML page are the most valuable contribution: each one becomes a test fixture. See [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md), and please follow the [Code of Conduct](CODE_OF_CONDUCT.md). Questions go to [SUPPORT.md](SUPPORT.md); security issues to [SECURITY.md](SECURITY.md), never a public issue.

## License

[MIT](LICENSE)
