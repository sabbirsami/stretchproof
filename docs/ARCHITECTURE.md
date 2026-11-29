# Architecture

stretchproof is one engine, a Node CLI driving Playwright Chromium, plus thin integrations that let AI coding agents call it. Detection and fixing logic live in exactly one place each: the engine detects, and the shared `fix` skill describes how to fix. Agents differ only in how they install the skills and run the guard hook.

The design decisions are recorded as KTDs in [the v1 plan](plans/2026-11-23-001-feat-stretchproof-v1-plan.md) and [the multi-agent release plan](plans/2026-11-23-002-feat-multi-agent-release-plan.md).

## The scan pipeline

```mermaid
flowchart LR
  A[routes<br/>flags · config · file routes · crawl] --> B[width plan<br/>preset + CSS breakpoint pairs]
  B --> C[for each width:<br/>resize · settle · run detector in page]
  C --> D[raw findings]
  D --> E[aggregate<br/>fingerprint · merge widths into ranges]
  E --> F[enrich<br/>source hints · Tailwind names]
  F --> G[mark baseline / accepted]
  G --> H[reports<br/>terminal · agent · json · md · html]
```

1. **Routes** come from `--routes`, the config, or discovery: file-system routes for Next.js, SvelteKit and Astro, plus a same-origin crawl.
2. **Width plan.** The detector first reads the page's `@media` width conditions. The plan is the preset's widths, the minimum and maximum width, and both sides of every breakpoint and of the touch threshold (`src/sweep/widths.ts`, `src/shared/media.ts`).
3. **Measurement.** For each width the runner resizes the page (touch context below the touch threshold) and settles it: reduced motion, finished animations, lazy content, fonts and images. Then it runs the detector, a single IIFE bundle injected into the page (`dist/detector.js`). The rules measure geometry and computed styles and return raw findings.
4. **Aggregation.** Findings with the same fingerprint (rule, route and the element's structural path, ignoring classes) merge into one issue with width ranges. Repeated elements and shared components are grouped.
5. **Enrichment.** Source hints come from framework dev metadata or a search of the project; Tailwind breakpoint names are added to ranges.
6. **Known issues.** Entries in `stretchproof.baseline.json` and `stretchproof.accepted.json` are matched by rule, route and structure, and marked.

Determinism is a requirement: the same build must give the same JSON apart from timings. Anything that makes results vary between runs is a bug.

## The agent integrations

```text
                       stretchproof CLI (the engine)
                                   ▲
                 scripts/sp.mjs: finds the CLI, runs it without a shell
           ▲                          ▲                          ▲
   skills: scan, fix         guard.mjs --agent <name>        you, CI
   (one source, copied       (one script; per-agent
    per agent)                input/output adapters)
```

- **Skills.** `plugin/skills/{scan,fix}` is the single source. The Claude Code and Codex plugins use those folders as they are. `scripts/sync-skills.mjs` generates portable copies named `stretchproof-scan` and `stretchproof-fix` in `skills/`, with the scripts each needs, and ships them in the npm package. `stretchproof setup <agent>` installs those copies. CI fails if the generated copies are stale.
- **Resolver (`sp.mjs`).** It finds the CLI in this order: `STRETCHPROOF_BIN`, the nearest `node_modules/stretchproof`, a global install, then `npx stretchproof@^0.1`. A local install runs through `node` directly, never a shell. A version outside the supported range is reported by skills and skipped by the guard (`STRETCHPROOF_BIN` is trusted as given, without a version check).
- **Guard.** `guard.mjs` is one script for every hook platform. Claude Code and Codex share the plugin's `hooks.json`, which passes no `--agent`, so both use the default Claude-compatible adapter (Codex's hook fields are the same). `guard-agents.mjs` turns each platform's hook input into a session id and project folder, and writes the output in that platform's format (`decision: "block"` or Cursor's `followup_message`). `guard-lib.mjs` holds the logic: at session start, baseline up to four routes (`/`, the config's `routes`, top-level HTML pages, framework page routes); before a turn ends, find changed UI files, map them to routes, scan locally at the `quick` preset, compare with the session baseline, and block on new issues at most twice. What the guard reads, runs and contacts is in [SECURITY.md](SECURITY.md).
- **Fix sessions and the checkpoint gate.** `fix-session.mjs` holds the rule for "this edit was checkpointed first": a file changed during the session must be listed in a checkpoint saved during the session and before the change. The CLI bundles it for `scan --only` and `checkpoint start|status|clear`. `opencode-gate.mjs` uses it in OpenCode, where `tool.execute.before` can refuse an edit before it happens; `setup opencode` installs a one-export shim in `.opencode/plugins/` that loads the gate from the installed fix skill (KTD34).
- **Manifests.** `plugin/.claude-plugin/plugin.json` (Claude Code, Copilot CLI) and `plugin/.codex-plugin/plugin.json` (Codex) describe the same plugin folder. There is deliberately no root `plugin/plugin.json`: Codex CLI 0.172.0 prefers that Agent Plugins manifest over the others but does not load hooks from it, so the guard would never run. `.claude-plugin/marketplace.json` and `.agents/plugins/marketplace.json` make the repository installable as a marketplace.
- **`setup`.** It writes skills, hooks and commands per agent, merges into existing config without touching other entries, and removes only its own entries (`src/cli/setup.ts`).

Scripts under `plugin/scripts/` must stay dependency-free plain Node, because they run inside other projects and agent hooks, before any install. The guard's early exit must stay under one second.

## Source layout

| Path | What lives there |
|---|---|
| `src/browser/` | The in-page detector: context, rules, selectors, framework source hints. Bundled into one IIFE; imports only from `src/browser` and `src/shared`. |
| `src/sweep/` | Width planning, Playwright contexts, settling, the runner. |
| `src/aggregate/` | Fingerprints, group keys, width ranges. |
| `src/locate/` | Source search and Tailwind breakpoint names. |
| `src/report/` | Terminal, agent, Markdown and HTML output. |
| `src/baseline/` | Baseline, accepted list, diff, checkpoints. |
| `src/routes/` | File-system routes and the crawler. |
| `src/config/` | Config loading and validation. |
| `src/cli/` | Commands and flags, `doctor`, `setup`. |
| `plugin/` | The plugin: canonical skills, hooks, the resolver, guard, fix-session and OpenCode gate scripts, both manifests. |
| `skills/` | Generated portable skills (do not edit; run `npm run skills`). |
| `scripts/` | Build, skill generation, version and package checks, release notes. |
| `bench/` | The planted-bug benchmark and its control pages. |
| `test/` | Unit, fixture, integration and policy tests (`test/fixtures/` holds the HTML fixtures). |
| `examples/` | A CI workflow example and the `live-check` project for manual verification. |
| `docs/plans/` | Requirements (R-IDs) and key technical decisions (KTDs). |
