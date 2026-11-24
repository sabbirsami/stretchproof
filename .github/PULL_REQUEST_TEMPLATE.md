## Summary

<!-- What does this change, and why? -->

Closes #

## Checklist

- [ ] `npm run typecheck && npm test` pass locally
- [ ] Tests added or updated for the change (rule changes: a failing and a passing fixture in `test/fixtures/`)
- [ ] `npm run bench` still at ≥ 90% recall with 0 control-page findings (if rules, the runner or settling changed)
- [ ] `npm run skills` run after editing `plugin/skills/` or `plugin/scripts/`
- [ ] Docs updated (README, `docs/`, `docs/rules.md`) where behaviour changed
- [ ] A line under `## [Unreleased]` in `CHANGELOG.md` for anything users will notice
- [ ] No design-changing auto-fix introduced: the fix skill still only applies safe, mechanical fixes
- [ ] No compatibility claim without a test or a real install that shows it

## Notes for reviewers

<!-- Anything you are unsure about, trade-offs, screenshots, how you tested it. -->
