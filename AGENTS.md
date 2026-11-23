# Working on stretchproof

- Read `docs/plans/2026-11-23-001-feat-stretchproof-v1-plan.md` before changing behaviour; requirements are R-IDs and decisions are KTDs.
- Browser code in `src/browser/` runs inside the page: no Node APIs, no imports outside `src/browser` and `src/shared`.
- Every rule change needs fixture tests (`test/fixtures/` + `test/rules-*.test.ts`) and must keep `npm run bench` at ≥90% recall with zero control-page findings.
- Run `npm run typecheck && npm test` before committing; run `npm run bench` when touching rules or the runner.
- `plugin/scripts/*.mjs` must stay dependency-free plain Node; the guard's early exit must stay under one second.
