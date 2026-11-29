# Working on stretchproof

- Read `docs/plans/2026-11-23-001-feat-stretchproof-v1-plan.md` before changing behaviour; requirements are R-IDs and decisions are KTDs. Agent integrations and release work follow `docs/plans/2026-11-23-002-feat-multi-agent-release-plan.md` (R27+, KTD22+).
- Browser code in `src/browser/` runs inside the page: no Node APIs, no imports outside `src/browser` and `src/shared`.
- Every rule change needs fixture tests (`test/fixtures/` + `test/rules-*.test.ts`) and must keep `npm run bench` at ≥90% recall with zero control-page findings.
- Run `npm run typecheck && npm test` before committing; run `npm run bench` when touching rules or the runner.
- `plugin/scripts/*.mjs` must stay dependency-free plain Node; the guard's early exit must stay under one second.
- `plugin/skills/` is the only place to edit skills, and `plugin/scripts/` the only place to edit their scripts. `skills/` and every `plugin/skills/*/scripts/` folder are generated: run `npm run skills` after editing, and the tests fail if you forget.
- Skills must pass the Agent Skills spec (`test/helpers/skill-spec.ts`); no host-specific frontmatter keys or `${CLAUDE_...}` variables.
- One version number: bump `package.json`, `plugin/.codex-plugin/plugin.json` and `plugin/.claude-plugin/plugin.json` together, run `npm run skills`, add a `CHANGELOG.md` section, then `npm run check:versions`.
- Run `npm run check:package` (network needed) before a release or when changing what ships in the npm package.
- Agent integration formats come from each platform's official docs; record the source and date in a comment, and do not claim support in docs that a test or a real install has not shown.
- Developing needs Node 22.12+ (Vitest 5); the package itself supports Node 20+, which CI proves with the clean-install package check.
- GitHub Actions must be pinned to a full commit SHA with a `# vX.Y.Z` comment, and workflows default to `permissions: contents: read`; `test/workflows.test.ts` enforces this. Shared job setup lives in `.github/actions/setup`.
- Every relative link and `#anchor` in Markdown must resolve (`test/docs.test.ts`). Keep `docs/AI-AGENTS.md` and `docs/VERIFICATION.md` honest about what each agent has been verified with.
- `examples/live-check` backs the manual verification checklist; `test/examples.test.ts` keeps `/` clean and `/pricing.html` at exactly one error.
- Release steps are in `docs/RELEASING.md`. Never push, tag, publish or create a release without the owner's approval.
