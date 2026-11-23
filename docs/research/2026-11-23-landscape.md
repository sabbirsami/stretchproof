---
title: Responsive detect / fix / verify tooling - Landscape
date: 2026-11-23
---

# Responsive detect / fix / verify tooling - Landscape

Snapshot taken 2026-11-23, before writing any code. Star counts and activity are as seen that day; items marked *unverified* were not confirmed against source.

## Short answer

Many tools cover one or two of detect → fix → verify. Several community agent skills claim all three, but they are prompt-only and judge layouts from screenshots. Nothing well-adopted combines deterministic DOM measurement across a dense width sweep, source-located fixes, and a regression re-sweep of every width after each fix. The one tool attempting that (responsive-modernize) has 0 stars and calls itself alpha.

## Agent skills and plugins

| Name | Detect / Fix / Verify | How it detects | Main limitation |
|---|---|---|---|
| jezweb `responsiveness-check` (skills.sh, ~1.9K installs) | D | Screenshots while resizing, compares adjacent widths | Report only |
| github/awesome-copilot `web-design-reviewer` | D F V | Screenshots, optional DOM snapshot; 375/768/1280/1920 | Pure prompt; verify = compare screenshots |
| garrytan/gstack `design-review` | D F V | Vision first, some in-page JS; 375/768/1440 | General design QA; one commit per fix, reverts but no cross-width re-sweep |
| pbakaus/impeccable (`adapt`, `detect`) | D (deterministic rules) F | ~60 mostly aesthetic rules, default single 1280×800 viewport | Not a width-sweep layout checker; only 3-4 responsive rules |
| phrazzld `visual-qa` | D F (trivial only) | Screenshots of diff-touched routes | Small fixes only |
| vannifr `responsive-visual-review` | D | Screenshots + `scrollWidth` at 3 widths | Report only, not CI |
| kylezantos `responsive-craft` | D F | Code audit, iframe previews at 4 widths | No measured verification |
| nikolasdehor `visual-eyes` | D F V | Vision + pixel diff | No DOM measurement |
| beemusicco `responsive-modernize` | D F V + CI | Playwright `evaluate` per width, codemods, re-audit | 0 stars, alpha, inconsistent docs |
| Anthropic `frontend-design` | — | Generation guidance | No auditing; deprecated in favour of impeccable |

## MCP servers (building blocks)

- Playwright MCP and Chrome DevTools MCP can resize, evaluate JS and screenshot, but ship no responsive heuristics.
- Applitools MCP: visual tests and diff explanation, no fixing.
- BrowserStack/Percy MCP + Percy Visual Testing Plugin (beta): pixel diff vs baseline, AI triage, fix-and-retry loop. Paid for bug flagging; baseline-based, so it catches regressions, not pre-existing bugs; not responsive-specific.

## Non-agent detectors

- Polypane (paid): multi-viewport browser with live overflow detection; no fixing.
- BackstopJS, Chromatic, Percy, Applitools: pixel diffs at fixed widths against a baseline.
- axe-core has the WCAG 2.2 `target-size` rule; Lighthouse's tap-target and content-width audits were reduced in recent versions (*unverified*).
- Galen Framework: layout-spec DSL per browser size; maintenance status *unverified*.

## Research

- ReDeCheck (Walsh, McMinn, Kapfhammer, 2015): samples a width range and detects responsive layout failures from DOM geometry; ~91% detection of seeded faults.
- Layout DR (Althomali et al., ICST 2022): automated repair of responsive layout failures.
- ReDeFix (arXiv 2511.00678, ICSME 2025 NIER): localizes the faulty element and CSS property, LLM proposes a CSS patch, re-verifies; 38/43 repaired on 13 pages.

## Gaps stretchproof targets

1. Deterministic detection across a dense width sweep, including the widths between preset devices and both sides of every breakpoint the page declares.
2. Mapping a finding to source (component, file, class list) instead of leaving the agent to grep blind.
3. Framework breakpoint awareness (Tailwind v3 config, v4 `@theme`) for both sweep widths and fix style.
4. Re-sweeping every width after a fix and reverting fixes that create new issues.
5. A free, deterministic CI mode with baselines.
6. Separating safe fixes from design-changing ones.

## Positioning

impeccable is where many Claude Code users already are, and it judges how a design looks. stretchproof measures whether a layout breaks. They complement each other; stretchproof should hand aesthetic concerns off rather than duplicate them.
