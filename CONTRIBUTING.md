# Contributing

Thanks for helping make layouts hold up at every width.

## Setup

```bash
npm install
npx playwright install chromium
npm test           # unit and fixture tests (builds the detector bundle first)
npm run typecheck
npm run bench      # recall on planted bugs, false positives on control pages
```

Try the CLI against any local site with `npm run build && node dist/cli.js scan http://localhost:3000`.

## Layout

| Path | What lives there |
|---|---|
| `src/browser/` | The in-page detector: context, rules, selectors, framework source hints. Bundled into one IIFE. |
| `src/sweep/` | Width planning, Playwright contexts, settling, the runner. |
| `src/aggregate/` | Fingerprints, group keys, width ranges. |
| `src/locate/` | Source search and Tailwind breakpoint names. |
| `src/report/` | Terminal, agent, Markdown and HTML output. |
| `src/baseline/` | Baseline, accepted list, diff, checkpoints. |
| `src/cli/` | Commands and flags. |
| `plugin/` | The Claude Code plugin: skills, guard hooks, CLI resolver. |
| `bench/` | Planted-bug benchmark. |
| `docs/plans/` | The design plan with requirements (R-IDs) and decisions (KTDs). |

## The most useful contributions

1. **Real-world false positives or misses.** Open an issue with a minimal HTML page that reproduces it. We turn it into a fixture or a benchmark page.
2. **New rules.** Follow "Adding a rule" in [docs/rules.md](docs/rules.md). Each rule needs a failing and a passing fixture, and the clean fixture must stay free of warnings.
3. **Fix patterns.** Better guidance for a framework or CSS approach in `plugin/skills/fix/references/fix-patterns.md`.

## Ground rules

- Rules measure the DOM; they never guess from screenshots.
- A false positive is worse than a miss: people stop trusting a noisy tool. When in doubt, make it `info`.
- Keep the runtime dependency list at Playwright only.
- Same input, same output: anything that makes results differ between runs is a bug.
