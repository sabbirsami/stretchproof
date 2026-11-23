---
title: Stretchproof v1 - Plan
type: feat
date: 2026-11-23
artifact_contract: ce-unified-plan/v1
artifact_readiness: requirements-only
product_contract_source: ce-brainstorm
---

# Stretchproof v1 - Plan

## Goal Capsule

- **Objective:** Ship an open-source scanner plus Claude Code plugin that measures responsive layout failures across a dense width sweep, fixes them at the source, and proves each fix did not break another width.
- **Product authority:** The project owner. Decisions taken while the owner was away are listed under Assumptions and can be overturned.
- **Open blockers:** None. Remaining questions are deferred and do not block planning.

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
