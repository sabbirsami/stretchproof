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
- **Product Contract preservation:** Product Contract unchanged by planning.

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

- R1. Sweep each target page across a width range (default 320–1920 CSS px) that includes both sides of every width breakpoint the page's own CSS declares.
- R2. Measure geometry and computed style from the rendered DOM, so the same page, widths, and version give the same findings every run.
- R3. Detect page-level horizontal overflow and name the element that causes it, not just the fact of overflow.
- R4. Detect content pushed out of reach, including overflow masked by `overflow-x: hidden` on the root and content beyond the left edge.
- R5. Detect text overlapping other text and text clipped inside its container.
- R6. Detect interactive targets smaller than 24×24 CSS px at touch widths (WCAG 2.5.8), honouring its spacing and inline-link exceptions; flag below 44 px as advisory.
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

- Detects at least 90% of planted bugs in the fixture site, with zero findings on the clean control pages.
- On a real Next.js 16 + Tailwind v4 site, a standard sweep of 10 routes finishes in under 2 minutes on a laptop, and at least 90% of reported issues are real on manual review.
- Three consecutive scans of the same build produce identical JSON apart from timing fields.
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

- KTD1. **TypeScript on Node 20+, ESM, Playwright Chromium as the only runtime dependency.** One engine keeps results deterministic and installs small; WebKit/Firefox are deferred (Scope Boundaries). CLI parsing uses `node:util` `parseArgs` to avoid extra dependencies.
- KTD2. **Detection runs in the page as one bundled script.** Browser-side code in `src/browser/` is bundled by esbuild into a single IIFE and injected with `page.evaluate`, returning plain JSON. Rules stay pure functions over a shared in-page context (visibility, scroll containers, viewport), so each rule is testable against fixture HTML.
- KTD3. **Two browser contexts per route, resized in place.** A touch context (`isMobile`, `hasTouch`) covers widths below the touch threshold (default 1024) so missing viewport meta behaves like a phone (R8); a desktop context covers the rest. Each context loads the page once and resizes with `setViewportSize`; `--reload` reloads per width for sites that only lay out on load.
- KTD4. **Settle deterministically before measuring.** Emulate `prefers-reduced-motion: reduce`, finish running Web Animations, inject a stylesheet that zeroes transitions and animations, scroll through the page once after load to trigger lazy and reveal content, wait for `document.fonts.ready` and two animation frames after every resize.
- KTD5. **Widths come from presets plus the page's own breakpoints.** The detector reads `@media` width conditions from the CSSOM (both `min-width`/`max-width` and range syntax such as `(width >= 40rem)`, which Tailwind v4 emits) and adds `bp - 1` and `bp` for each. Presets: `quick` (≈8 widths, for the guard), `standard` (device widths plus a 40 px grid, ≈45 widths), `deep` (8 px grid). Cross-origin stylesheets are skipped silently.
- KTD6. **Overflow is reported at its cause.** Among elements extending past the viewport, the culprit is the first overflowing element on each root-to-leaf path whose parent does not overflow; descendants of a culprit are suppressed. Elements inside a horizontal scroll container (`overflow-x` auto/scroll/hidden/clip on a non-root ancestor) are excluded (R9).
- KTD7. **Issue identity is a fingerprint of rule + route + stable selector.** The selector prefers a non-generated id, then tag plus up to three stable classes (CSS-module hashes and pure-utility noise filtered) anchored to the nearest stable ancestor. Findings with the same fingerprint across widths merge into ranges of consecutive tested widths (R10). Fingerprints drive the baseline, diff, and guard.
- KTD8. **Source location is layered and only ever a hint.** In-page adapters read React fiber owner names (plus `_debugSource` file and line on React 18 and earlier), Vue `__vueParentComponent.type.__file`, and Svelte `__svelte_meta`. Node-side, a ranked search over project source files matches distinctive class tokens and text snippets, skipping `node_modules`, build output, and gitignored directories (R11).
- KTD9. **Tailwind breakpoints are read for naming, not for sweeping.** Tailwind v4 `@theme` `--breakpoint-*` values and v3 `screens` (best-effort static parse) map a width range to names like `md`; CSSOM discovery in KTD5 already covers sweep coverage (R12).
- KTD10. **The fix loop lives in the skill; the CLI supplies deterministic primitives.** The agent decides edits; the CLI provides `scan`, targeted re-check (`scan --only <fingerprint>`), `diff` between two scan results, and `checkpoint save/restore` of files for reverting a fix without relying on git state (R13–R18).
- KTD11. **The plugin resolves the CLI at run time.** Order: `STRETCHPROOF_BIN` env var, the project's `node_modules/.bin/stretchproof`, then `npx -y stretchproof@1`. Local development before npm publication uses the env var.
- KTD12. **Skills are namespaced under the plugin.** `skills/fix/` becomes `/stretchproof:fix` (F1) and `skills/scan/` becomes `/stretchproof:scan` (F2), per the verified skill naming rules.
- KTD13. **The guard is three hooks sharing per-session state in `${CLAUDE_PLUGIN_DATA}`.** SessionStart (async) records a quick baseline when a dev server is reachable; PostToolUse on `Edit|Write` records edited UI file paths without launching a browser; Stop runs a quick scan of affected routes and returns `{"decision":"block","reason":…}` only for new error-level issues. It exits 0 when `stop_hook_active` is true or after its own cap of two blocks per session (R19, R20). Verified against the Claude Code hooks reference on 2026-11-23.
- KTD14. **Output is versioned JSON first; other formats render from it.** `schemaVersion: 1`; an `agent` format prints one compact line per issue to save context; HTML is a single self-contained file with up to 20 annotated screenshots embedded.
- KTD15. **Tests use static fixture pages served by a tiny local server.** Vitest drives one shared Chromium per test file. Each rule gets failing and passing fixtures. A benchmark site with planted bugs and a `BUGS.json` manifest computes recall and false positives (R26).

### High-Level Technical Design

Component flow of a scan:

```mermaid
flowchart LR
  CLI[CLI / plugin] --> CFG[Config + route discovery]
  CFG --> RUN[Sweep runner]
  RUN -->|per route, per context| PAGE[Chromium page]
  PAGE -->|inject| DET[Detector bundle]
  DET -->|breakpoints| RUN
  DET -->|findings per width| AGG[Aggregator]
  AGG --> LOC[Source locator]
  LOC --> RES[ScanResult JSON v1]
  RES --> REP[Reporters: terminal, agent, md, html]
  RES --> BASE[Baseline / diff]
```

Width planning per route: load at a preset width, collect CSSOM breakpoints, merge `preset ∪ {bp-1, bp}`, clamp to the range, split at the touch threshold into touch and desktop contexts.

Fix loop the skill drives (F1):

```mermaid
sequenceDiagram
  participant A as Claude (skill)
  participant C as stretchproof CLI
  participant F as Source files
  A->>C: scan --format json (all routes)
  C-->>A: issues grouped by culprit
  loop each safe issue
    A->>C: checkpoint save <files>
    A->>F: minimal edit at the failing breakpoint
    A->>C: scan --only <fingerprint>
    alt still failing after 3 attempts
      A->>C: checkpoint restore
    end
  end
  A->>C: scan touched routes (all widths)
  A->>C: diff before.json after.json
  alt new issues
    A->>C: checkpoint restore (offending fix)
  end
  A-->>A: write report
```

Guard state per session:

```mermaid
stateDiagram-v2
  [*] --> Idle: SessionStart (baseline if server up)
  Idle --> Dirty: PostToolUse edits UI file
  Dirty --> Checking: Stop
  Checking --> Idle: no new error issues
  Checking --> Blocked: new error issues and blocks < 2
  Blocked --> Dirty: Claude edits again
  Checking --> Idle: blocks >= 2 or stop_hook_active (allow with note)
```

### Output Structure

```text
stretchproof/
  package.json
  src/
    cli/            command entry, argument parsing, exit codes
    config/         config loading and defaults
    routes/         crawl and framework file-route discovery
    sweep/          width planning, browser contexts, runner
    browser/        in-page detector: context, rules, locator adapters
    aggregate/      fingerprints, ranges, severity
    locate/         source search and Tailwind breakpoint reader
    report/         terminal, agent, markdown, html
    baseline/       baseline, diff, checkpoint
    guard/          hook entry points and session state
  test/
    fixtures/       one HTML page per rule case
    *.test.ts
  bench/site/       planted-bug benchmark site + BUGS.json
  plugin/           Claude Code plugin (skills, hooks, scripts)
  .claude-plugin/marketplace.json
  docs/             plans, research, rule catalog
```

### Assumptions

- Chromium layout is representative enough for v1; Safari-only bugs (for example `100vh` on iOS) are out of reach until WebKit lands.
- Most target sites can be measured without logging in; a saved Playwright storage state covers the rest.
- Fingerprints may churn when DOM structure changes; baselines are cheap to regenerate.

### Risks & Dependencies

| Risk | Mitigation |
|---|---|
| Scroll-reveal libraries leave elements translated off-screen, producing false overflow | Reduced-motion emulation, scroll-through before measuring, and transparent elements count as invisible (KTD4, R9) |
| Text-overlap rule is noisy on intentional overlays | Only text-on-text intersections between non-ancestor elements, ignoring elements behind an opaque overlay is deferred; measured against clean fixtures and the dogfood site |
| Fix loop edits the wrong file | Locator is a ranked hint; the skill must confirm the class or text appears in the candidate before editing |
| Hook contract changes in Claude Code | Hooks are thin wrappers over CLI commands; contract facts are recorded in KTD13 with the verification date |
| Large sites make standard sweeps slow | Route cap (default 10), `quick` preset, and per-route timing in output |

---

## Implementation Units

| U-ID | Title | Key files | Depends on |
|---|---|---|---|
| U1 | Scaffold and toolchain | `package.json`, `tsconfig.json`, `scripts/build.mjs`, `test/helpers/` | — |
| U2 | Width planning and breakpoint discovery | `src/sweep/widths.ts`, `src/browser/breakpoints.ts` | U1 |
| U3 | Detector core and overflow rules | `src/browser/context.ts`, `src/browser/rules/overflow.ts` | U1 |
| U4 | Remaining detector rules | `src/browser/rules/*.ts` | U3 |
| U5 | Sweep runner | `src/sweep/runner.ts` | U2, U3 |
| U6 | Aggregation and fingerprints | `src/aggregate/*.ts` | U5 |
| U7 | Source locator and Tailwind reader | `src/browser/locator.ts`, `src/locate/*.ts` | U6 |
| U8 | Reporters | `src/report/*.ts` | U6 |
| U9 | CLI, config, routes, baseline, diff, checkpoint | `src/cli/*.ts`, `src/config/`, `src/routes/`, `src/baseline/` | U5–U8 |
| U10 | Claude Code plugin skills and marketplace | `plugin/`, `.claude-plugin/marketplace.json` | U9 |
| U11 | Guard hooks | `src/guard/*.ts`, `plugin/hooks/hooks.json` | U9, U10 |
| U12 | Benchmark, docs, dogfood | `bench/site/`, `docs/rules.md`, `README.md`, `CONTRIBUTING.md` | U4, U9 |

### Phase A — Engine

### U1. Scaffold and toolchain

**Goal:** A buildable, testable TypeScript package with a browser-bundle step and a fixture server.
**Requirements:** R21, R25.
**Dependencies:** none.
**Files:** `package.json`, `tsconfig.json`, `scripts/build.mjs`, `vitest.config.ts`, `test/helpers/server.ts`, `test/helpers/browser.ts`, `test/smoke.test.ts`.
**Approach:** esbuild builds `src/cli/index.ts` to `dist/cli.js` and `src/browser/index.ts` to `dist/detector.js` (IIFE exposing one global). Tests build the detector bundle once in global setup.
**Test scenarios:** Smoke: fixture server serves a page and Chromium loads it; detector bundle evaluates in the page and returns a version string.
**Verification:** `npm run build`, `npm run typecheck`, `npm test` pass on a clean checkout.

### U2. Width planning and breakpoint discovery

**Goal:** Compute the list of widths to test for a route.
**Requirements:** R1, R8.
**Dependencies:** U1.
**Files:** `src/sweep/widths.ts`, `src/browser/breakpoints.ts`, `test/widths.test.ts`, `test/breakpoints.test.ts`, `test/fixtures/breakpoints-*.html`.
**Approach:** Presets per KTD5; merge, dedupe, sort, clamp; split by touch threshold. Breakpoint parser handles `min-width`, `max-width`, range syntax with `<`, `<=`, `>`, `>=`, and units px, em, rem (16 px base).
**Test scenarios:**
- `(min-width: 768px)` yields 767 and 768 in the plan.
- `(width >= 40rem)` yields 639 and 640; `(max-width: 63.99em)` yields 1023 and 1024.
- Breakpoints outside the range are dropped; duplicates collapse.
- A cross-origin stylesheet does not throw.
- `quick` stays at or under 12 widths even with many breakpoints.
**Verification:** Widths plan for a Tailwind v4 fixture includes both sides of 640, 768, 1024, 1280.

### U3. Detector core and overflow rules

**Goal:** In-page context plus the rules for horizontal overflow, masked overflow, and off-left content.
**Requirements:** R3, R4, R9, AE1, AE2, AE3.
**Dependencies:** U1.
**Execution note:** Fixture first for every rule case.
**Files:** `src/browser/index.ts`, `src/browser/context.ts`, `src/browser/selector.ts`, `src/browser/rules/overflow.ts`, `test/rules-overflow.test.ts`, `test/fixtures/overflow-*.html`.
**Approach:** Context computes visibility (display, visibility, opacity chain, zero size, screen-reader-only clip) and scroll-container ancestry once per measurement. Culprit selection per KTD6. Masked overflow fires when root clips horizontally and visible content crosses the edge.
**Test scenarios:**
- Covers AE1. Wide heading at 360 reports one culprit, the heading, with overflow px.
- Covers AE2. Slides in an `overflow-x: auto` carousel are ignored.
- Covers AE3. Root `overflow-x: hidden` plus wide element reports `content-cut-off`.
- Nested overflow reports only the outermost cause, not its children.
- Off-canvas menu with `visibility: hidden` and transform is ignored; visible translated drawer is reported.
- Element with negative left offset is reported as unreachable content.
- Clean fixture reports nothing.
**Verification:** All overflow fixtures pass; clean fixture yields zero findings.

### U4. Remaining detector rules

**Goal:** Text overlap, clipped text, target size, image distortion, viewport meta, fixed coverage, small text.
**Requirements:** R5, R6, R7, AE4, AE8.
**Dependencies:** U3.
**Execution note:** Fixture first for every rule case.
**Files:** `src/browser/rules/text-overlap.ts`, `src/browser/rules/text-clipped.ts`, `src/browser/rules/target-size.ts`, `src/browser/rules/image-distortion.ts`, `src/browser/rules/viewport-meta.ts`, `src/browser/rules/fixed-coverage.ts`, `src/browser/rules/small-text.ts`, `test/rules-*.test.ts`, `test/fixtures/*.html`.
**Approach:** Text overlap intersects text client rects of visible, non-ancestor text-bearing elements, ignoring sub-2 px slivers. Clipped text flags `overflow: hidden|clip` boxes whose scroll size exceeds client size by more than 1 px; `text-overflow: ellipsis` is info-level. Target size implements WCAG 2.5.8 with the 24 px spacing circle and inline-in-sentence exception, touch widths only. Distortion compares rendered and natural ratio for `object-fit: fill` beyond 5%. Fixed coverage flags fixed or sticky layers over 35% of viewport height at touch widths. Small text flags body text under 12 px at touch widths.
**Test scenarios:**
- Two absolutely positioned headings overlapping report `text-overlap`; a badge over an image does not.
- A fixed-height card with overflowing paragraph reports `text-clipped`; a single-line ellipsis label reports info only.
- Covers AE8. Inline link in a paragraph is exempt; a 20×20 icon button is flagged; a 20×20 button with 24 px clear spacing is not.
- Stretched image (`width:100%; height:200px`) is flagged; `object-fit: cover` is not.
- Covers AE4. Missing viewport meta is an error; `user-scalable=no` or `maximum-scale=1` is a warning.
- Cookie banner covering half of a 375×667 viewport is flagged.
- 11 px paragraph at 375 flagged; 11 px legal text inside `<small>` flagged as info.
**Verification:** Each rule passes its fixtures; clean fixture still yields zero findings.

### U5. Sweep runner

**Goal:** Run the detector across the width plan for each route and collect raw findings and screenshots.
**Requirements:** R1, R2, R8.
**Dependencies:** U2, U3.
**Files:** `src/sweep/runner.ts`, `src/sweep/settle.ts`, `test/runner.test.ts`.
**Approach:** Contexts per KTD3; settle per KTD4; per-width timeout; failures to load a route become a route-level error, not a crash. Screenshots capture the worst width per culprit with an injected outline, capped.
**Test scenarios:**
- A page with a 767/768 breakpoint bug is caught at 767 only.
- A page without viewport meta overflows at touch widths but not desktop widths.
- An unreachable route yields a route error and the scan continues.
- Two consecutive runs over the same fixture produce identical findings.
**Verification:** Runner test suite passes; timing per route is reported.

### U6. Aggregation and fingerprints

**Goal:** Turn per-width findings into issues with ranges, severities, and stable fingerprints.
**Requirements:** R2, R10.
**Dependencies:** U5.
**Files:** `src/aggregate/fingerprint.ts`, `src/aggregate/merge.ts`, `src/types.ts`, `test/aggregate.test.ts`.
**Approach:** Merge by fingerprint; ranges are runs of consecutive tested widths; evidence and screenshot come from the worst width; issues sort by severity, then route, then first width.
**Test scenarios:**
- Failing at 320, 360, 375 and passing at 414 gives range 320–375.
- Failing at 320 and 1024 but not between gives two ranges in one issue.
- Fingerprint ignores CSS-module hash suffixes and is stable across runs.
**Verification:** Aggregate tests pass; JSON validates against `schemaVersion: 1` shape in `src/types.ts`.

### U7. Source locator and Tailwind reader

**Goal:** Attach source hints and breakpoint names to issues.
**Requirements:** R11, R12.
**Dependencies:** U6.
**Files:** `src/browser/locator.ts`, `src/locate/search.ts`, `src/locate/tailwind.ts`, `test/locate.test.ts`, `test/fixtures/project-*/`.
**Approach:** Per KTD8 and KTD9. Search ranks files by count of distinctive class tokens (long or arbitrary-value classes weigh more) and exact text snippet hits, returning up to three `file:line` candidates.
**Test scenarios:**
- A fixture project with the culprit's class string in one component ranks that file first with the right line.
- Text-only match works when classes are generic.
- `node_modules` and `.next` are never searched.
- Tailwind v4 `@theme { --breakpoint-tablet: 48rem }` names 768 as `tablet`; no Tailwind yields default names absent.
**Verification:** Locator tests pass; on the dogfood site at least half of issues get a correct top candidate.

### U8. Reporters

**Goal:** Render a scan result as terminal, agent, Markdown, and HTML output.
**Requirements:** R18, R22.
**Dependencies:** U6.
**Files:** `src/report/terminal.ts`, `src/report/agent.ts`, `src/report/markdown.ts`, `src/report/html.ts`, `test/report.test.ts`.
**Approach:** Pure functions from `ScanResult`. HTML is a single file with embedded screenshots and no external requests.
**Test scenarios:**
- Agent format prints one line per issue with fingerprint, rule, range, selector, evidence, top source hint.
- Markdown groups by route and severity, and states the scanned width count.
- HTML contains no external URLs other than the scanned page links.
- Empty result renders a clear pass message in every format.
**Verification:** Snapshot-free assertions on key content pass.

### U9. CLI, config, routes, baseline, diff, checkpoint

**Goal:** The user-facing CLI.
**Requirements:** R21, R22, R23, R24, F2, F4.
**Dependencies:** U5, U6, U7, U8.
**Files:** `src/cli/index.ts`, `src/cli/commands/*.ts`, `src/config/load.ts`, `src/routes/discover.ts`, `src/baseline/baseline.ts`, `src/baseline/diff.ts`, `src/baseline/checkpoint.ts`, `test/cli.test.ts`, `test/routes.test.ts`, `test/baseline.test.ts`.
**Approach:** Commands `scan <url>`, `diff <a> <b>`, `baseline`, `checkpoint save|restore`, `routes <url>`. Route discovery: config routes, else same-origin crawl from the base URL up to the cap, plus static routes from Next.js `app/` and `pages/`, SvelteKit, and Astro file layouts. Exit codes: 0 pass, 1 issues at or above `--fail-on` not in baseline, 2 usage or runtime error.
**Test scenarios:**
- `scan` against the fixture server writes JSON and exits 1 on an error-level issue, 0 with `--fail-on none`.
- Baseline then rescan exits 0; adding a new bug exits 1 and lists only the new issue.
- `diff` reports fixed, new, and unchanged sets.
- `checkpoint save` then edit then `restore` returns files byte-identical.
- Crawl stays same-origin, respects the cap, ignores hash and asset links.
- Next.js `app/(group)/about/page.tsx` maps to `/about`; dynamic segments are skipped.
**Verification:** CLI tests pass; `node dist/cli.js scan` works on the fixture site.

### Phase B — Claude Code plugin

### U10. Plugin skills and marketplace

**Goal:** Installable plugin with `/stretchproof:fix` and `/stretchproof:scan`.
**Requirements:** R13–R18, F1, F2, AE5.
**Dependencies:** U9.
**Files:** `.claude-plugin/marketplace.json`, `plugin/.claude-plugin/plugin.json`, `plugin/skills/fix/SKILL.md`, `plugin/skills/fix/references/fix-patterns.md`, `plugin/skills/scan/SKILL.md`, `plugin/scripts/sp.mjs`.
**Approach:** `sp.mjs` resolves the CLI per KTD11. The fix skill encodes the loop in the sequence diagram, the safe vs design-changing classification, the no-symptom-hiding rule, and the three-attempt limit. `fix-patterns.md` maps each rule to preferred fixes per styling approach (Tailwind, CSS modules, plain CSS).
**Test scenarios:** Test expectation: none -- prompt and packaging files; validated by the plugin validator and the dogfood run in U12.
**Verification:** `claude plugin validate` (if available) passes; skills appear under the plugin namespace after a local marketplace install.

### U11. Guard hooks

**Goal:** Automatic responsive check before Claude ends a turn that edited UI files.
**Requirements:** R19, R20, F3, AE6, AE7.
**Dependencies:** U9, U10.
**Files:** `src/guard/state.ts`, `src/guard/session-start.ts`, `src/guard/post-edit.ts`, `src/guard/stop.ts`, `src/guard/file-routes.ts`, `src/guard/server.ts`, `plugin/hooks/hooks.json`, `test/guard.test.ts`.
**Approach:** Per KTD13. Dev server detection: config base URL, else probe common local ports for an HTML response. UI files: `tsx jsx vue svelte astro html css scss` outside build and dependency folders. File-to-route mapping reuses U9 framework rules; shared components map to the baseline routes, capped at three plus `/`.
**Test scenarios:**
- Post-edit on `README.md` records nothing; on `app/page.tsx` records the file.
- Stop with no recorded edits exits 0 without launching a browser.
- Covers AE6. Stop with edits but no new issues exits 0 silently.
- Stop with a new error-level issue prints a block decision naming the issue and fix hint.
- Covers AE7. Third consecutive Stop, or `stop_hook_active: true`, exits 0 with a note.
- No reachable server: every hook exits 0 within one second.
**Verification:** Guard tests pass with stdin fixtures; manual run in a Claude Code session on the dogfood site.

### Phase C — Quality and open source

### U12. Benchmark, docs, dogfood

**Goal:** Prove detection quality and make the project approachable.
**Requirements:** R25, R26, success criteria.
**Dependencies:** U4, U9.
**Files:** `bench/site/*.html`, `bench/site/BUGS.json`, `bench/run.mjs`, `docs/rules.md`, `README.md`, `CONTRIBUTING.md`, `docs/ci.md`, `.github/workflows/ci.yml`, `examples/github-action.yml`.
**Approach:** At least 15 planted bugs across all rules plus clean control pages built with common patterns (flex, grid, carousel, off-canvas nav, sticky header). `bench/run.mjs` reports recall and false positives. Dogfood on a real Next.js 16 + Tailwind v4 site and record precision honestly in the README.
**Test scenarios:** Benchmark itself is the test: recall ≥ 90%, zero findings on control pages.
**Verification:** `npm run bench` meets the thresholds; README numbers match the latest bench output.

---

## Verification Contract

| Gate | Command | Pass condition |
|---|---|---|
| Types | `npm run typecheck` | No errors |
| Unit and fixture tests | `npm test` | All pass |
| Build | `npm run build` | `dist/cli.js` and `dist/detector.js` exist |
| Benchmark | `npm run bench` | Recall ≥ 90%, zero control-page findings |
| Determinism | Scan the bench site twice, then `diff` | No differences |
| Plugin packaging | `claude plugin validate plugin` when the CLI offers it | Valid |
| Dogfood | Scan a real Next.js + Tailwind site, review each issue | ≥ 90% precision recorded in README |

## Definition of Done

- Every unit's verification holds and all gates above pass.
- Every requirement R1–R26 is covered by a unit, or listed under Scope Boundaries with a reason.
- `docs/rules.md` documents every shipped rule.
- No dead or experimental code from abandoned approaches remains in the tree.
- Work is committed locally per unit; nothing is pushed until the owner connects a remote.
