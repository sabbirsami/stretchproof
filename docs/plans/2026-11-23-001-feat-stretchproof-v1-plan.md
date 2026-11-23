---
title: Stretchproof v1 - Plan
type: feat
date: 2026-11-23
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: ce-brainstorm
execution: code
---

# Stretchproof v1 - Plan

## Goal Capsule

- **Objective:** Ship an open-source scanner plus Claude Code plugin that measures responsive layout failures across a dense width sweep, fixes them at the source, and proves each fix did not break another width.
- **Product authority:** The project owner. Decisions taken while the owner was away are listed under Assumptions and can be overturned.
- **Open blockers:** None. Remaining questions are deferred and do not block planning.
- **Authority order:** Product Contract > Planning Contract KTDs > unit text > implementer judgment.
- **Stop conditions:** Stop and record an Open Question if a requirement proves unmeasurable from the DOM, or if the Claude Code hook contract differs from the verified facts in KTD13.
- **Execution profile:** Test-first for every detector rule (fixture page first, then rule); commit per unit on `main` locally; no remote push until the owner connects GitHub.
- **Product Contract preservation:** changed: R1 (guard may test fewer widths), R6 (target size applies at all widths, per WCAG), two success criteria (severity floor, same machine) — clarifications from the plan review on 2026-11-23, no scope change.

---

## Product Contract

### Summary

Stretchproof drags a page from phone to wide desktop like a rubber band, measuring the rendered DOM at every width, and reports each layout failure once with the width range where it happens and the element that causes it. The Claude Code plugin turns that report into a fix loop: fix one root cause, re-measure, re-sweep every width, keep the fix only if nothing else broke. The scanner also runs alone in a terminal or CI with no AI involved.

### Problem Frame

Sites built quickly, by people or by agents, look right at the two or three widths someone checked and break in between: a heading pushes the page sideways at 360px, a grid collapses into overlapping text at 900px, a menu button is too small to tap. Existing agent skills check a few fixed widths and judge screenshots by eye, so they miss between-breakpoint failures and cannot prove a fix did not break another width. Deterministic tools that measure layouts are either research prototypes or paid pixel-diff services that only catch changes against a baseline, not bugs already present. See `docs/research/2026-11-23-landscape.md`.

### Actors

- A1. Indie builder using Claude Code. Builds Next.js + Tailwind sites with little CSS depth; wants "make it work on phones" in one step and trusts the agent to do it safely.
- A2. Agency or freelance developer. Ships many client sites; needs a pre-delivery QA pass and a report to show the client, without changing the approved design.
- A3. Team running CI. Wants a deterministic pull-request gate with no AI cost and no flaky results, failing only on new problems.
- A4. Accessibility-minded developer. Cares about WCAG 2.2 Reflow (1.4.10, 320 CSS px) and Target Size (2.5.8).
- A5. Reviewer (designer, PM, client). Reads the report; never runs the tool.
- A6. Contributor. Adds or tunes a detection rule and needs fast fixture tests to prove it.
- A7. The coding agent. Consumes scan output inside a limited context window; needs compact, stable, actionable results.

### Key Flows

- F1. One-command fix
  - **Trigger:** A1 or A2 runs the plugin's main command in a web project.
  - **Steps:** Find or start the dev server; discover routes; sweep; group issues by root cause; fix safe issues one at a time with a targeted re-check after each; re-sweep every touched route at all widths; revert any fix that introduced a new issue.
  - **Outcome:** A report of fixed, reverted, and remaining issues, with design-changing proposals left for the human.
- F2. Report only
  - **Trigger:** A2 or A4 runs the scan command or CLI.
  - **Outcome:** Terminal summary plus Markdown and HTML reports with annotated screenshots that A5 can read.
- F3. Automatic guard
  - **Trigger:** Claude edited UI files during a turn and is about to finish.
  - **Steps:** Check affected routes at a few key widths; compare with the session's starting state.
  - **Outcome:** New issues go back to Claude to fix before it stops; otherwise nothing is said.
- F4. CI gate
  - **Trigger:** A pull request runs the CLI against a preview or local server.
  - **Outcome:** Fails only on issues absent from the committed baseline, with a Markdown summary.
- F5. Add a rule
  - **Trigger:** A6 wants a new check.
  - **Outcome:** One rule module plus fixture pages for pass and fail cases, documented in the rule catalog.

### Requirements

**Detection**

- R1. Sweep each target page across a width range (default 320–1920 CSS px) that includes both sides of every width breakpoint the page's own CSS declares. The guard's quick check (R19) may test fewer widths.
- R2. Measure geometry and computed style from the rendered DOM, so the same page, widths, and version give the same findings every run.
- R3. Detect page-level horizontal overflow and name the element that causes it, not just the fact of overflow.
- R4. Detect content pushed out of reach, including overflow masked by `overflow-x: hidden` on the root and content beyond the left edge.
- R5. Detect text overlapping other text and text clipped inside its container.
- R6. Detect interactive targets smaller than 24×24 CSS px (WCAG 2.5.8) at every width, honouring its spacing, inline, and user-agent-control exceptions; flag below 44 px at touch widths as advisory.
- R7. Detect images rendered off their natural aspect ratio, missing or zoom-blocking viewport meta, fixed or sticky layers covering too much of a small viewport, and body text below a readable size on phones.
- R8. Emulate a mobile browser at touch widths so that a missing viewport meta tag produces the same failure a phone would show.
- R9. Ignore what a user cannot see (hidden, fully transparent, screen-reader-only) and content inside deliberate horizontal scroll areas such as carousels and table wrappers.
- R10. Report each issue once, with the width range where it fails, the culprit element, a severity, and the measured evidence (for example, "extends 37 px past the viewport").

**Locating**

- R11. Point each issue at a likely source location: framework development metadata when available, otherwise files ranked by the element's classes and text.
- R12. Read Tailwind breakpoints (v3 config or v4 `@theme`) when present, so reports and fixes use the project's breakpoint names.

**Fixing (Claude Code plugin)**

- R13. One command runs F1 end to end.
- R14. Each fix targets one root cause with the smallest change in the project's existing styling approach, scoped to the breakpoint where it fails.
- R15. A fix never hides the symptom (root `overflow-x: hidden`, hiding the content) unless the report states why that is the right call.
- R16. After each fix, the failing widths are re-checked; before finishing, every touched route is re-swept at all widths and any fix that introduced a new issue is reverted.
- R17. Design-changing fixes (navigation pattern swaps, reordering content, removing elements) are proposed in the report, not applied.
- R18. The run ends with a report of fixed, reverted, and remaining issues, with before and after evidence.

**Automatic guard**

- R19. With the plugin enabled, when Claude edited UI files in a turn, check affected routes at a few key widths before the turn ends and send back only issues absent at the start of the session.
- R20. The guard returns immediately when no dev server is reachable or no UI files changed, and blocks a stop a bounded number of times before giving up with a note.

**CLI, CI, configuration**

- R21. The scanner runs as a standalone CLI with no AI and no Claude account.
- R22. Output formats: terminal summary, JSON for agents, Markdown for PRs and clients, HTML with annotated screenshots.
- R23. A baseline file records accepted issues; the exit code fails only on issues not in the baseline at or above a chosen severity.
- R24. A config file sets base URL, routes, width preset, ignored selectors, rule thresholds, and a saved login state.

**Open source**

- R25. MIT licence; every rule documented with what it measures, thresholds, related WCAG criterion, and fix patterns; a contribution guide for adding a rule with fixture tests.
- R26. A fixture site with planted bugs and clean control pages serves as the benchmark; the README reports the measured detection rate.

### Acceptance Examples

- AE1. **Covers R3, R10.** **Given** a hero heading 37 px wider than a 360 px viewport that fits from 420 px up, **when** scanned, **then** one overflow issue names the heading and a range ending below 420, not one issue per width.
- AE2. **Covers R9.** **Given** a carousel inside an `overflow-x: auto` container, **when** scanned, **then** no overflow issue is reported for its slides.
- AE3. **Covers R4.** **Given** `html { overflow-x: hidden }` and an element extending 50 px past the right edge, **when** scanned, **then** a cut-off-content issue is reported even though the page cannot scroll sideways.
- AE4. **Covers R7, R8.** **Given** a page with no viewport meta tag, **when** scanned at phone widths, **then** an error-level viewport issue is reported.
- AE5. **Covers R16.** **Given** a fix for overflow at 375 px that creates overlapping text at 900 px, **when** the full re-sweep runs, **then** the fix is reverted and the issue is listed as needing a human decision.
- AE6. **Covers R19.** **Given** a session that started with three known issues, **when** Claude edits a component without adding an issue, **then** the guard says nothing.
- AE7. **Covers R20.** **Given** the guard has already blocked the stop the maximum number of times, **when** Claude tries to stop again, **then** the stop is allowed with a note listing what remains.
- AE8. **Covers R6.** **Given** an 18 px tall text link inside a paragraph, **when** scanned at 375 px, **then** no target-size issue is reported.

### Success Criteria

- Detects at least 90% of planted bugs in the fixture site, with zero warning-or-error findings on the clean control pages.
- On a real Next.js 16 + Tailwind v4 site, a standard sweep of 10 routes finishes in under 2 minutes on a laptop, and at least 90% of reported issues are real on manual review.
- Three consecutive scans of the same build on the same machine produce identical JSON apart from timing fields.
- The guard adds under 15 s to a turn that edited UI files and under 1 s to one that did not.

### Scope Boundaries

**Deferred for later**

- MCP server packaging for other agents (the CLI already works from any shell).
- SARIF output and inline pull-request annotations.
- WebKit and Firefox engines.
- Login flows beyond loading a saved browser storage state.
- Text zoom (WCAG 1.4.4) and text spacing (1.4.12) sweep modes.
- Pixel-diff visual regression baselines.

**Outside this product's identity**

- Aesthetic critique or redesign (impeccable covers this; stretchproof stays on whether layout breaks).
- Native mobile app testing.
- Performance and full accessibility audits (Lighthouse and axe exist).
- Generating new designs or pages.

### Dependencies / Assumptions

Decided by the agent while the owner was away; each can be revisited.

- The guard and the full command both ship in v1 (option C from the design discussion): a cheap check on edited routes, plus the deep loop on command.
- The guard is on whenever the plugin is enabled, and stays inert unless a dev server is reachable and UI files changed.
- The name `stretchproof` was free on npm and GitHub on 2026-11-23.
- Node 20+ and Playwright's Chromium are acceptable runtime requirements.
- No telemetry.

### Outstanding Questions

- Q1. (Deferred) Which GitHub account or organisation hosts the repository, and who publishes to npm.
- Q2. (Deferred) Whether the guard should become opt-in after real-world feedback about noise.

### Sources

- `docs/research/2026-11-23-landscape.md`
- WCAG 2.2: Reflow (1.4.10), Target Size Minimum (2.5.8).
- Walsh, McMinn, Kapfhammer, "Automatic Detection of Potential Layout Faults Following Changes to Responsive Web Pages" (ReDeCheck), 2015.
- ReDeFix, arXiv 2511.00678.

---

## Planning Contract

### Key Technical Decisions

**Runtime and packaging**

- KTD1. **TypeScript on Node 20+, ESM, Playwright Chromium as the only runtime dependency.** One engine keeps results deterministic and installs small; WebKit and Firefox are deferred. CLI parsing uses `node:util` `parseArgs`; config is JSON only (`stretchproof.config.json`) so no loader dependency is needed.
- KTD2. **Detection runs in the page as one bundled script.** Browser-side code in `src/browser/` is bundled by esbuild into a single IIFE and injected with `page.evaluate`, returning plain JSON. Rules are pure functions over a shared in-page context (viewport, visibility, scroll containers, text rects), so each rule is testable against fixture HTML.

**Measuring**

- KTD3. **Two browser contexts per route, resized in place.** A touch context (`isMobile`, `hasTouch`) covers widths below the touch threshold (default 1024); a desktop context covers the rest. Each context loads the page once and resizes with `setViewportSize`; `--reload` reloads per width for sites that only lay out on load. Viewport width is always `documentElement.clientWidth`, never `innerWidth`.
- KTD4. **A missing viewport meta tag is reported, then neutralised.** Without the tag, Chromium lays a touch page out at 980 px and scales it down, which would mislabel every other finding. The runner reports `viewport-meta` first, then injects `width=device-width, initial-scale=1` and measures the other rules. Every measurement records `visualViewport.scale`; a scale other than 1 marks the width as unreliable in the result.
- KTD5. **Settle deterministically before measuring.** Emulate `prefers-reduced-motion: reduce`; inject a stylesheet that zeroes transition durations only; finish finite Web Animations and cancel infinite ones, each in try/catch; scroll through the page once (capped at 25 viewports) to trigger lazy and reveal content, then return to the top; wait for `document.fonts.ready`, image decoding (capped), two animation frames, and a configurable settle delay (default 60 ms) after every resize.
- KTD6. **Viewport height is a fixed function of width.** Below 600 px: `round(width × 2.165)` clamped to 568–932 (phone proportions). 600–1023 px: `round(width × 1.333)`. 1024 px and up: 900. Locale `en-US`, timezone `UTC`, `deviceScaleFactor` 1, all measured lengths rounded to integers.
- KTD7. **Widths come from presets plus the page's own breakpoints, with operator-aware sides.** Each media condition yields the first width where it flips; the plan adds that width and the one below it, so `(min-width: 768px)` adds 767/768 and `(max-width: 768px)` adds 768/769. Breakpoints come from the CSSOM, recursing through `@media`, `@layer`, `@supports`, `@import` sheets, and nested style rules (Tailwind v4 nests `@media` inside rules), skipping `@container`. Cross-origin sheets are returned as URLs and parsed from fetched text in Node. Presets: `quick` (320, 375, 768, 1280 plus breakpoint pairs; guard only), `standard` (device widths, a 40 px grid, breakpoint pairs; ≈60 widths), `deep` (8 px grid).

**Rules and identity**

- KTD8. **Severity is fixed per rule and documented.** Errors and warnings count for the guard, `--fail-on`, and success criteria; info never fails anything.

  | Rule | Severity |
  |---|---|
  | `page-overflow` (page scrolls sideways) | error |
  | `offscreen-left` (content past the left edge, unreachable) | error |
  | `content-cut-off` (partly visible content clipped by root overflow) | error |
  | `viewport-meta` missing or fixed width | error |
  | `viewport-meta` blocks zoom | warn |
  | `text-overlap` | error |
  | `text-clipped` | warn; info for ellipsis, line clamp, or ticker rows |
  | `target-size` under 24 px | warn; under 44 px at touch widths is info |
  | `image-distortion` | warn |
  | `fixed-coverage` | warn |
  | `small-text` | warn |

- KTD9. **Overflow is reported at its cause, with cause hints.** The culprit is the outermost element extending past the viewport whose parent does not; when two or more culprits share a parent, the parent is reported with the count. Elements inside a non-root horizontal clip or scroll container are excluded. Fixed elements entirely outside the viewport (closed drawers) are excluded; partly visible ones are `content-cut-off`. Invisible elements still count for `page-overflow`, because they still create scrolling. Each culprit carries hints such as `white-space: nowrap`, a long unbreakable word, `min-width: auto` inside flex or grid, or a fixed width wider than the viewport.
- KTD10. **Issue identity uses DOM structure, not classes.** `fingerprint` = hash of rule, route, and a structural path (tag plus `nth-of-type` from the nearest stable id or landmark), so editing classes during a fix keeps the identity. `groupKey` = hash of rule, structural path, and text snippet without the route, so a shared header broken on every route is fixed once. The readable selector (with up to three stable classes) is display-only. Baseline and diff match by fingerprint first, then fall back to rule, route, text snippet, and overlapping width range.
- KTD11. **Source location is layered and only a hint.** In-page adapters read React fiber owner names (plus `_debugSource` on React 18 and earlier), Vue `__vueParentComponent.type.__file`, Svelte `__svelte_meta`, and Astro `data-astro-source-file`. Node-side, a ranked search over project source files matches distinctive class tokens and text, skipping dependencies, build output, and gitignored folders.
- KTD12. **Tailwind breakpoints are read for naming, not sweeping.** Tailwind v4 `@theme` `--breakpoint-*` values and v3 `screens` (best-effort static parse) name a width range, such as `below md`; KTD7 already covers sweep coverage.

**Fix loop and plugin**

- KTD13. **The fix loop lives in the skill; the CLI supplies deterministic primitives.** The CLI offers `scan`, `scan --only <fingerprint>` (re-check one issue by structural path at its widths), `diff` between two results, and `checkpoint save|restore` of named files. After each fix the skill re-sweeps the issue's routes at the standard preset and diffs against the pre-fix result; a new warning or error reverts that fix immediately, so no end-of-run bisecting is needed. A final full sweep is a safety net whose surprises are reported, not auto-reverted.
- KTD14. **Issues left for a human are recorded.** The fix skill records them with `stretchproof accept`, which writes the committable `stretchproof.accepted.json` (with reason and date); the baseline lives beside it in `stretchproof.baseline.json`. The guard and `--fail-on` ignore both.
- KTD15. **The plugin resolves the CLI without downloading in hooks.** Order: `STRETCHPROOF_BIN`, the project's `node_modules/.bin/stretchproof`, then `npx -y stretchproof@1` for skills only. Hooks use `npx --no-install` and stay silent if the CLI is unavailable.
- KTD16. **Skills are namespaced under the plugin.** `skills/fix/` becomes `/stretchproof:fix` and `skills/scan/` becomes `/stretchproof:scan`. The fix skill finds a running dev server, or starts the project's dev script in the background, waits for it, records the URL in `.stretchproof/state.json`, and stops the server at the end if it started it.

**Guard**

- KTD17. **The guard is two hooks and a counter, with no per-edit hook.** SessionStart (async) records the session start time and, when a known dev server is up, a quick baseline. Stop finds UI files modified since the last check via file modification times (covering edits from Bash and subagents), maps them to routes, runs a quick scan, and blocks with `{"decision":"block","reason":…}` only for new error or warning issues not in the baseline or accepted list. With no baseline for a route, it reports only issues whose source hint points at an edited file. It keeps its own per-session block counter (cap 2) rather than exiting on `stop_hook_active`, which is true on every stop after a block; when the cap is hit it allows the stop and emits a `systemMessage`. Claude Code also caps consecutive stop-hook continuations at 8. Facts verified against the Claude Code hooks reference on 2026-11-23.
- KTD18. **The guard only checks a server it knows belongs to this project.** The URL comes from config or from `.stretchproof/state.json` recorded by a skill run; with neither, the guard stays inert and says once how to enable it. The early-exit path (no known URL, no changed UI files) is plain Node with no CLI resolution and finishes under a second.

**Output and tests**

- KTD19. **Output is versioned JSON first; other formats render from it.** `schemaVersion: 1`. The `agent` format prints one compact line per group (with route count) and caps the list with totals. HTML is one self-contained file with up to 20 annotated screenshots, clipped around the culprit even beyond the right edge.
- KTD20. **Routes are scanned in parallel.** Default concurrency 3 pages; text-overlap uses row bucketing instead of all-pairs comparison.
- KTD21. **Tests use static fixture pages served by a tiny local server.** Vitest drives one shared Chromium per test file; each rule gets failing and passing fixtures. A benchmark site with planted bugs and a `BUGS.json` manifest computes recall and false positives; dogfooding on a real site is the held-out check.

### High-Level Technical Design

Component flow of a scan:

```mermaid
flowchart LR
  CLI[CLI / plugin] --> CFG[Config + route discovery]
  CFG --> RUN[Sweep runner]
  RUN -->|per route, per context| PAGE[Chromium page]
  PAGE -->|inject| DET[Detector bundle]
  DET -->|breakpoints, cross-origin sheet URLs| RUN
  DET -->|findings per width| AGG[Aggregator]
  AGG --> LOC[Source locator]
  LOC --> RES[ScanResult JSON v1]
  RES --> REP[Reporters: terminal, agent, md, html]
  RES --> BASE[Baseline / diff / accepted]
```

Per route: load the desktop context at 1280 to collect breakpoints, build the width plan, then in each context settle, check viewport meta (touch only, injecting a tag if missing), and measure every width in order.

Fix loop the skill drives (F1):

```mermaid
sequenceDiagram
  participant A as Claude (skill)
  participant C as stretchproof CLI
  participant F as Source files
  A->>C: scan (all routes) → before.json
  C-->>A: issue groups with source hints
  loop each safe group
    A->>C: checkpoint save <files>
    A->>F: minimal edit at the failing breakpoint
    A->>C: scan --only <fingerprint>
    A->>C: scan affected routes (standard) → after.json
    A->>C: diff before.json after.json
    alt new warning/error or still failing after 3 tries
      A->>C: checkpoint restore
    else clean
      A->>A: after.json becomes the new before.json
    end
  end
  A->>C: final full scan (report surprises)
  A->>C: accept <id> --reason (human decisions)
```

Guard state per session:

```mermaid
stateDiagram-v2
  [*] --> Idle: SessionStart (time + baseline if server known)
  Idle --> Idle: Stop, no UI files changed (<1s, no browser)
  Idle --> Checking: Stop, UI files changed
  Checking --> Idle: no new warn/error issues
  Checking --> Blocked: new issues and blocks < 2
  Blocked --> Checking: Claude fixes, Stop again
  Checking --> Idle: blocks = 2 (allow, systemMessage)
```

### Output Structure

```text
stretchproof/
  package.json
  src/
    cli/            command entry, argument parsing, exit codes
    config/         config loading and defaults
    routes/         crawl and framework file-route discovery
    sweep/          width planning, contexts, settling, runner
    browser/        in-page detector: context, rules, selector, locator adapters
    aggregate/      fingerprints, group keys, ranges
    locate/         source search and Tailwind breakpoint reader
    report/         terminal, agent, markdown, html
    baseline/       baseline, accepted list, diff, checkpoint
    guard/          hook logic and session state
  test/
    fixtures/       one HTML page per rule case
    *.test.ts
  bench/site/       planted-bug benchmark site + BUGS.json
  plugin/           Claude Code plugin (skills, hooks, scripts)
  .claude-plugin/marketplace.json
  docs/             plans, research, rule catalog, CI guide
```

### Assumptions

- Chromium layout is representative enough for v1; Safari-only bugs are out of reach until WebKit lands.
- Most target sites can be measured without logging in; a saved Playwright storage state covers the rest.
- Structural paths churn only when markup structure changes; regenerating a baseline is cheap.
- Fonts differ between operating systems, so CI baselines must be generated in CI (documented in `docs/ci.md`).

### Risks & Dependencies

| Risk | Mitigation |
|---|---|
| Scroll-reveal content stays transparent and its bugs are missed | Reduced motion, scroll-through, finishing animations; `page-overflow` ignores visibility; document the limit |
| Text-overlap noise on tight leading and decorative text | Text-node rects, overlap threshold relative to the smaller rect, skip effective opacity under 0.35 and `aria-hidden` |
| Fix loop edits the wrong file | Locator is a ranked hint; the skill confirms the class or text exists in the file before editing |
| Hook contract changes in Claude Code | Hooks are thin wrappers over plain Node and CLI commands; facts recorded with verification date in KTD17 |
| Large sites make standard sweeps slow | Route cap (default 10), parallel routes, `quick` preset, per-route timing in output |
| Headless Chromium hides classic scrollbars, so `100vw` overflow on Windows is missed | Documented limitation; candidate rule deferred |

### Deferred to Follow-Up Work

- Binary-search exact failure boundaries between tested widths.
- React 19 `_debugStack` source-map resolution and server-component owners.
- Sticky-element coverage while stuck.
- A `100vw`-with-classic-scrollbar rule.

---

## Implementation Units

| U-ID | Title | Key files | Depends on |
|---|---|---|---|
| U1 | Scaffold and toolchain | `package.json`, `scripts/build.mjs`, `test/helpers/` | — |
| U2 | Width planning and breakpoint discovery | `src/sweep/widths.ts`, `src/browser/breakpoints.ts` | U1 |
| U3 | Detector core and overflow rules | `src/browser/context.ts`, `src/browser/rules/overflow.ts` | U1 |
| U4 | Remaining detector rules | `src/browser/rules/*.ts` | U3 |
| U5 | Sweep runner | `src/sweep/runner.ts`, `src/sweep/settle.ts` | U2, U3 |
| U6 | Aggregation, fingerprints, groups | `src/aggregate/*.ts`, `src/types.ts` | U5 |
| U7 | Source locator and Tailwind reader | `src/browser/locator.ts`, `src/locate/*.ts` | U6 |
| U8 | Reporters | `src/report/*.ts` | U6 |
| U9 | CLI core, config, scan, exit codes | `src/cli/*.ts`, `src/config/` | U5–U8 |
| U13 | Route discovery | `src/routes/*.ts` | U9 |
| U14 | Baseline, accepted list, diff, checkpoint | `src/baseline/*.ts` | U9 |
| U10 | Plugin skills and marketplace | `plugin/`, `.claude-plugin/marketplace.json` | U9, U13, U14 |
| U11 | Guard hooks | `src/guard/*.ts`, `plugin/hooks/hooks.json` | U10 |
| U12 | Benchmark, docs, dogfood | `bench/site/`, `docs/`, `README.md` | U4, U9 |

### Phase A — Engine

### U1. Scaffold and toolchain

**Goal:** A buildable, testable TypeScript package with a browser-bundle step and a fixture server.
**Requirements:** R21, R25.
**Dependencies:** none.
**Files:** `package.json`, `tsconfig.json`, `scripts/build.mjs`, `vitest.config.ts`, `test/helpers/global-setup.ts`, `test/helpers/server.ts`, `test/helpers/page.ts`, `test/smoke.test.ts`.
**Approach:** esbuild builds `src/cli/index.ts` to `dist/cli.js` and `src/browser/index.ts` to `dist/detector.js` (IIFE exposing one global). Tests build the detector once in global setup.
**Test scenarios:** Fixture server serves a page; Chromium loads it; the detector evaluates and returns its version.
**Verification:** `npm run build`, `npm run typecheck`, `npm test` pass on a clean checkout.

### U2. Width planning and breakpoint discovery

**Goal:** Compute the widths to test for a route.
**Requirements:** R1, R8.
**Dependencies:** U1.
**Files:** `src/sweep/widths.ts`, `src/browser/breakpoints.ts`, `src/sweep/media-parse.ts`, `test/widths.test.ts`, `test/breakpoints.test.ts`, `test/fixtures/breakpoints-*.html`.
**Approach:** Per KTD6 and KTD7. One media-condition parser shared by the CSSOM walker and the cross-origin text path.
**Test scenarios:**
- `(min-width: 768px)` adds 767 and 768; `(max-width: 768px)` adds 768 and 769; `(width > 40rem)` adds 640 and 641; `(width < 64rem)` adds 1023 and 1024.
- `@media` nested inside a style rule inside `@layer` is found.
- `@container` queries are ignored; height queries are ignored.
- Breakpoints outside 320–1920 are dropped; duplicates collapse; output is sorted.
- Heights follow KTD6 at 375, 768, 1280.
**Verification:** The width plan for a Tailwind v4 style fixture includes both sides of 640, 768, 1024, 1280, 1536.

### U3. Detector core and overflow rules

**Goal:** In-page context plus `page-overflow`, `content-cut-off`, and `offscreen-left`.
**Requirements:** R3, R4, R9, AE1, AE2, AE3.
**Dependencies:** U1.
**Execution note:** Fixture first for every rule case.
**Files:** `src/browser/index.ts`, `src/browser/context.ts`, `src/browser/selector.ts`, `src/browser/rules/overflow.ts`, `test/rules-overflow.test.ts`, `test/fixtures/overflow-*.html`.
**Approach:** Context computes visibility (`checkVisibility` with opacity and visibility, zero size, 1 px screen-reader clips) and clip-container ancestry once per measurement. Culprit selection and hints per KTD9.
**Test scenarios:**
- Covers AE1. Wide heading at 360 reports one culprit, the heading, with overflow px and a hint.
- Covers AE2. Slides in an `overflow-x: auto` carousel are ignored.
- Covers AE3. Root `overflow-x: hidden` plus a partly visible wide element reports `content-cut-off`.
- Three fixed-width grid children overflowing report one issue on the grid with count 3.
- A fixed drawer translated fully off-screen is ignored; a non-fixed element fully past the right edge without root clipping is `page-overflow`.
- A partly visible element past the left edge is `offscreen-left`; `left: -9999px` hiding is ignored.
- A long unbreakable word yields the long-word hint.
- Clean fixture reports nothing.
**Verification:** All overflow fixtures pass; the clean fixture yields zero findings.

### U4. Remaining detector rules

**Goal:** `text-overlap`, `text-clipped`, `target-size`, `image-distortion`, `viewport-meta`, `fixed-coverage`, `small-text`.
**Requirements:** R5, R6, R7, AE4, AE8.
**Dependencies:** U3.
**Execution note:** Fixture first for every rule case.
**Files:** `src/browser/rules/text-overlap.ts`, `src/browser/rules/text-clipped.ts`, `src/browser/rules/target-size.ts`, `src/browser/rules/image-distortion.ts`, `src/browser/rules/viewport-meta.ts`, `src/browser/rules/fixed-coverage.ts`, `src/browser/rules/small-text.ts`, `test/rules-*.test.ts`, `test/fixtures/*.html`.
**Approach:**
- `text-overlap` compares text-node client rects of visible, non-ancestor elements; an overlap counts when it covers at least 30% of the smaller rect's height and 4 px of width.
- `text-clipped` flags `overflow: hidden|clip` boxes whose descendant text rects extend past the padding box by more than a quarter line height.
- `target-size` implements WCAG 2.5.8: 24 px spacing circles, inline-in-text and native unstyled checkbox or radio exceptions, outermost interactive element only.
- `image-distortion` compares rendered and natural ratios for `object-fit: fill` beyond 5%, skipping SVG, unloaded, and tiny images.
- `fixed-coverage` flags fixed layers covering 35–90% of viewport height at touch widths that are hit-testable via `elementFromPoint`.
- `small-text` flags text-bearing elements with at least 30 characters of direct text under 12 px at touch widths.
**Test scenarios:**
- Two overlapping headings report `text-overlap`; a badge over an image does not; a heading with `line-height: 0.9` over two lines does not.
- A fixed-height card with an overflowing paragraph reports `text-clipped` warn; ellipsis and line clamp report info; a collapsed accordion reports nothing.
- Covers AE8. An inline link in a paragraph is exempt; a 20×20 icon button next to another is flagged; a lone 20×20 button with clear spacing is not; a native checkbox is exempt.
- A stretched photo is flagged; `object-fit: cover` and an SVG logo are not.
- Covers AE4. Missing viewport meta is an error; `maximum-scale=1` is a warning.
- A cookie banner covering half of a 375 px viewport is flagged; a `-z-10` fixed background and a full-screen modal are not.
- An 11 px paragraph at 375 is flagged; an 11 px two-word badge is not.
**Verification:** Each rule passes its fixtures; the clean fixture still yields zero findings.

### U5. Sweep runner

**Goal:** Run the detector across the width plan for each route; collect raw findings and screenshots.
**Requirements:** R1, R2, R8.
**Dependencies:** U2, U3.
**Files:** `src/sweep/runner.ts`, `src/sweep/settle.ts`, `src/sweep/detector-source.ts`, `test/runner.test.ts`.
**Approach:** Contexts per KTD3, viewport handling per KTD4, settling per KTD5, heights and determinism per KTD6, parallelism per KTD20. A route that fails to load becomes a route-level error and the scan continues.
**Test scenarios:**
- A 767/768 breakpoint bug is caught at 767 only.
- A page without viewport meta yields one `viewport-meta` error and its other findings are measured at the real phone width.
- An infinite CSS animation does not crash settling; fade-in content ends visible.
- An unreachable route yields a route error and the scan continues.
- Three consecutive runs over the same fixture produce identical findings.
**Verification:** Runner tests pass; per-route timing is in the result.

### U6. Aggregation, fingerprints, groups

**Goal:** Turn per-width findings into issues with ranges, severities, fingerprints, and group keys.
**Requirements:** R2, R10.
**Dependencies:** U5.
**Files:** `src/types.ts`, `src/aggregate/fingerprint.ts`, `src/aggregate/merge.ts`, `test/aggregate.test.ts`.
**Approach:** Per KTD10. Ranges are runs of consecutive tested widths; evidence and screenshot come from the worst width; issues sort by severity, route, first width.
**Test scenarios:**
- Failing at 320, 360, 375 and passing at 390 gives range 320–375.
- Failing at 320 and 1024 but not between gives two ranges in one issue.
- Changing an element's classes keeps its fingerprint.
- The same header issue on two routes shares a group key and has different fingerprints.
**Verification:** Aggregate tests pass; output matches the `ScanResult` type.

### U7. Source locator and Tailwind reader

**Goal:** Attach source hints and breakpoint names to issues.
**Requirements:** R11, R12.
**Dependencies:** U6.
**Files:** `src/browser/locator.ts`, `src/locate/search.ts`, `src/locate/tailwind.ts`, `test/locate.test.ts`, `test/fixtures/project-*/`.
**Approach:** Per KTD11 and KTD12. Search weights long and arbitrary-value classes higher than common utilities and returns up to three `file:line` candidates.
**Test scenarios:**
- A fixture project with the culprit's class string in one component ranks that file first with the right line.
- A text-only match works when classes are generic.
- `node_modules` and `.next` are never searched.
- Tailwind v4 `@theme { --breakpoint-tablet: 48rem }` names 768 `tablet`; a project without Tailwind gets no names.
**Verification:** Locator tests pass; on the dogfood site at least half the issues get a correct top candidate.

### U8. Reporters

**Goal:** Render a scan result as terminal, agent, Markdown, and HTML.
**Requirements:** R18, R22.
**Dependencies:** U6.
**Files:** `src/report/terminal.ts`, `src/report/agent.ts`, `src/report/markdown.ts`, `src/report/html.ts`, `test/report.test.ts`.
**Approach:** Pure functions from `ScanResult` per KTD19.
**Test scenarios:**
- Agent format prints one line per group with fingerprint, rule, range, selector, evidence, top source hint, route count, and caps at the limit with a total.
- Markdown groups by severity and states the width count.
- HTML makes no external requests.
- An empty result renders a clear pass message in every format.
**Verification:** Content assertions pass.

### U9. CLI core, config, scan, exit codes

**Goal:** The `scan` command and the CLI skeleton.
**Requirements:** R21, R22, R24, F2.
**Dependencies:** U5, U6, U7, U8.
**Files:** `src/cli/index.ts`, `src/cli/scan.ts`, `src/config/load.ts`, `test/cli.test.ts`.
**Approach:** `scan <url> [--routes] [--preset] [--format] [--out] [--fail-on] [--only] [--storage-state] [--reload] [--screenshots]`. Exit codes: 0 pass, 1 issues at or above `--fail-on` (default `error`) not in baseline or accepted, 2 usage or runtime error. A missing Chromium prints the install command instead of downloading.
**Test scenarios:**
- `scan` against the fixture server writes JSON and exits 1 on an error-level issue, 0 with `--fail-on none`.
- Config values apply and CLI flags override them.
- `--storage-state` loads cookies so a cookie-gated fixture page renders its content.
- `--only <fingerprint>` measures only that issue's route and widths.
**Verification:** CLI tests pass; `node dist/cli.js scan` works on the fixture site.

### U13. Route discovery

**Goal:** Find routes to scan when none are configured.
**Requirements:** R24, F1, F2.
**Dependencies:** U9.
**Files:** `src/routes/crawl.ts`, `src/routes/file-routes.ts`, `test/routes.test.ts`, `test/fixtures/project-*/`.
**Approach:** Same-origin crawl from the base URL up to the cap (default 10), merged with static routes from Next.js `app/` and `pages/`, SvelteKit `src/routes`, and Astro `src/pages`. The same file-to-route mapping serves the guard.
**Test scenarios:**
- Crawl stays same-origin, respects the cap, ignores hashes, assets, and `mailto:`.
- `app/(group)/about/page.tsx` maps to `/about`; dynamic segments are skipped; `pages/_app.tsx` is ignored.
- A shared component file maps to no specific route.
**Verification:** Route tests pass; `stretchproof routes <url>` lists routes.

### U14. Baseline, accepted list, diff, checkpoint

**Goal:** Deterministic primitives for CI and the fix loop.
**Requirements:** R16, R23, F4, AE5.
**Dependencies:** U9.
**Files:** `src/baseline/baseline.ts`, `src/baseline/match.ts`, `src/baseline/diff.ts`, `src/baseline/checkpoint.ts`, `test/baseline.test.ts`.
**Approach:** Matching per KTD10 (fingerprint, then fuzzy fallback). Checkpoints copy named files into `.stretchproof/checkpoints/<id>/` and restore them byte for byte. `scan --no-save` skips writing `.stretchproof/last` so the guard never clobbers a fix run's results.
**Test scenarios:**
- Baseline then rescan exits 0; a new bug exits 1 and lists only the new issue.
- `diff` reports fixed, new, and unchanged; an issue whose structural path changed but text and range match counts as unchanged.
- Accepted fingerprints never fail a scan.
- `checkpoint save`, edit, `restore` returns files byte-identical; restoring an unknown id exits 2.
**Verification:** Baseline tests pass.

### Phase B — Claude Code plugin

### U10. Plugin skills and marketplace

**Goal:** Installable plugin with `/stretchproof:fix` and `/stretchproof:scan`.
**Requirements:** R13–R18, F1, F2, AE5.
**Dependencies:** U9, U13, U14.
**Files:** `.claude-plugin/marketplace.json`, `plugin/.claude-plugin/plugin.json`, `plugin/skills/fix/SKILL.md`, `plugin/skills/fix/references/fix-patterns.md`, `plugin/skills/scan/SKILL.md`, `plugin/scripts/sp.mjs`.
**Approach:** `sp.mjs` resolves the CLI per KTD15. The fix skill encodes the sequence diagram, dev server handling per KTD16, safe versus design-changing classification, the no-symptom-hiding rule, the three-attempt limit, and `accepted.json` per KTD14. `fix-patterns.md` maps each rule and hint to preferred fixes for Tailwind, CSS modules, and plain CSS.
**Test scenarios:** Test expectation: none -- prompt and packaging files; validated by the plugin validator and the dogfood run in U12.
**Verification:** The plugin validator passes when available; skills appear under the plugin namespace after a local marketplace install.

### U11. Guard hooks

**Goal:** Automatic responsive check before Claude ends a turn that changed UI files.
**Requirements:** R19, R20, F3, AE6, AE7.
**Dependencies:** U10.
**Files:** `plugin/hooks/hooks.json`, `plugin/scripts/guard.mjs`, `src/guard/state.ts`, `src/guard/changed-files.ts`, `src/guard/decide.ts`, `test/guard.test.ts`.
**Approach:** Per KTD17 and KTD18. `guard.mjs` is dependency-free Node: it reads stdin, loads session state from `${CLAUDE_PLUGIN_DATA}`, exits early when nothing applies, and otherwise calls the CLI's quick scan and decides with the shared `decide` logic.
**Test scenarios:**
- No known URL: exits 0 in under a second with a one-time hint.
- No UI files changed since the last check: exits 0 without launching a browser.
- Covers AE6. Changed files but no new issues: exits 0 silently.
- A new error issue: prints a block decision naming the issue, its range, and the source hint.
- An issue in `accepted.json` or the baseline never blocks.
- Covers AE7. After two blocks in a session, the next stop is allowed with a `systemMessage`.
- `stop_hook_active: true` with a remaining budget still re-checks.
**Verification:** Guard tests pass with stdin fixtures; a manual session on the dogfood site blocks once on a planted bug and passes after the fix.

### Phase C — Quality and open source

### U12. Benchmark, docs, dogfood

**Goal:** Prove detection quality and make the project approachable.
**Requirements:** R25, R26, success criteria.
**Dependencies:** U4, U9.
**Files:** `bench/site/*.html`, `bench/site/BUGS.json`, `bench/run.mjs`, `docs/rules.md`, `docs/ci.md`, `README.md`, `CONTRIBUTING.md`, `.github/workflows/ci.yml`, `examples/github-action.yml`.
**Approach:** At least 15 planted bugs across all rules plus clean control pages using common patterns (flex, grid, carousel, off-canvas nav, sticky header, fade-in reveals). `bench/run.mjs` reports recall and false positives. Dogfood on a real Next.js 16 + Tailwind v4 site as the held-out check and record precision in the README.
**Test scenarios:** The benchmark is the test: recall ≥ 90%, zero warn-or-error findings on control pages.
**Verification:** `npm run bench` meets the thresholds; README numbers match the latest bench output.

---

## Verification Contract

| Gate | Command | Pass condition |
|---|---|---|
| Types | `npm run typecheck` | No errors |
| Unit and fixture tests | `npm test` | All pass |
| Build | `npm run build` | `dist/cli.js` and `dist/detector.js` exist |
| Benchmark | `npm run bench` | Recall ≥ 90%, zero warn-or-error findings on control pages |
| Determinism | Three scans of the bench site, JSON compared with timing fields removed | Byte-identical |
| Plugin packaging | `claude plugin validate plugin` when the CLI offers it | Valid |
| Dogfood | Scan a real Next.js + Tailwind site, review each warn-or-error issue | ≥ 90% precision recorded in README |

## Definition of Done

- Every unit's verification holds and all gates above pass.
- Every requirement R1–R26 is covered by a unit, or listed under Scope Boundaries or Deferred to Follow-Up Work with a reason.
- `docs/rules.md` documents every shipped rule with its severity.
- No dead or experimental code from abandoned approaches remains in the tree.
- Work is committed locally per unit; nothing is pushed until the owner connects a remote.
