# Contributing

Thanks for helping make layouts hold up at every width. This guide covers how to set up, what makes a good contribution, and what a pull request needs to pass. By taking part you agree to follow the [Code of Conduct](../CODE_OF_CONDUCT.md).

## The most useful contributions

1. **Real-world false positives and misses.** Open an issue with the "False positive" or "Missed layout bug" form and a minimal HTML page that reproduces it. Each one becomes a test fixture or a benchmark page. This is the best way to make stretchproof more accurate.
2. **Live verification of an agent integration.** Run the [verification checklist](VERIFICATION.md) for an agent you use and report the results, good or bad.
3. **New rules.** Follow "Adding a rule" in [rules.md](rules.md#adding-a-rule).
4. **Fix patterns.** Better guidance for a framework or CSS approach in [`plugin/skills/fix/references/fix-patterns.md`](../plugin/skills/fix/references/fix-patterns.md).

For anything larger than a bug fix, open an issue first so we can agree on the approach before you write the code.

## Set up

You need Node.js **22.12 or newer** to develop (the test runner requires it), and git. Using the published CLI only needs Node 20.

```bash
git clone https://github.com/sabbirsami/stretchproof.git
cd stretchproof
npm ci
npx playwright install chromium      # Linux: npx playwright install --with-deps chromium
npm run typecheck
npm test                             # builds the detector bundle first
```

Try the CLI against any local site with `npm run build && node dist/cli.js scan http://localhost:3000`.

How the code is organised, and why skills are generated: [ARCHITECTURE.md](ARCHITECTURE.md). Every command and flag: [CLI-REFERENCE.md](CLI-REFERENCE.md).

## Commands

| Command | What it does | When to run it |
|---|---|---|
| `npm run typecheck` | TypeScript, no output | Before every commit |
| `npm test` | Unit, fixture, integration, docs-link and workflow-policy tests | Before every commit |
| `npm run bench` | Recall on planted bugs, findings on control pages | When you change a rule, the runner or settling |
| `npm run skills` | Regenerates `skills/` and every `plugin/skills/*/scripts/` | After editing `plugin/skills/` or `plugin/scripts/` |
| `npm run check:versions` | Version consistency across package, plugins, skills, resolver and changelog | When you bump a version |
| `npm run check:package` | Packs the tarball and installs it into fresh, existing and global projects (needs network) | When you change what ships, and before a release |
| `npm run build` | Builds `dist/` | Before trying the CLI by hand |

CI runs all of these on every pull request ([.github/workflows/ci.yml](../.github/workflows/ci.yml)).

## Ground rules

- **Rules measure the DOM.** They never guess from screenshots.
- **A false positive is worse than a miss.** People stop trusting a noisy tool. When in doubt, make it `info`.
- **Same input, same output.** Anything that makes results differ between runs is a bug.
- **One runtime dependency.** Keep the runtime dependency list at Playwright only. A new dev dependency needs a reason in the pull request.
- **Browser code stays in the browser.** `src/browser/` runs inside the page: no Node APIs, no imports outside `src/browser` and `src/shared`.
- **Plugin scripts stay plain.** `plugin/scripts/*.mjs` must stay dependency-free plain Node, and the guard's early exit must stay under one second.
- **Fixes stay safe.** The fix skill may apply only safe, mechanical fixes. Design-changing fixes are proposed, never applied. Nothing may weaken that.
- **Claims need evidence.** Do not claim an agent integration works in the docs unless a test or a real install has shown it. Record the source and date of any platform format you rely on in a code comment.

## Rule changes

Every rule change needs:

- a failing and a passing fixture in `test/fixtures/` and cases in `test/rules-*.test.ts`;
- `npm run bench` still at 90% recall or better, with zero findings on the control pages;
- an updated entry in [rules.md](rules.md).

## Skills and scripts

- Edit skills only in `plugin/skills/`, and their scripts only in `plugin/scripts/`.
- `skills/` and every `plugin/skills/*/scripts/` folder are generated. Run `npm run skills` after editing; the tests fail if you forget.
- Skills must pass the Agent Skills specification (`test/helpers/skill-spec.ts`, and the official `skills-ref` validator in CI). Do not use host-specific frontmatter keys or `${CLAUDE_...}` variables.

## Pull requests

- Keep each pull request to one change, with tests.
- Use [Conventional Commits](https://www.conventionalcommits.org/) style for commit messages: `fix: …`, `feat: …`, `docs: …`, `test: …`, `ci: …`, `build: …`, `chore: …`.
- Add a line under `## [Unreleased]` in [CHANGELOG.md](../CHANGELOG.md) for anything a user would notice.
- Fill in the pull request template. A maintainer reviews every pull request; CI must be green before it is merged.

## Versions

stretchproof has one version number for everything that ships. When it changes:

1. Bump `package.json`, `plugin/.codex-plugin/plugin.json` and `plugin/.claude-plugin/plugin.json` together (`npm version <x.y.z> --no-git-tag-version`, then edit the two plugin manifests).
2. For a new minor version, update `CLI_RANGE` in `plugin/scripts/sp.mjs` and the skills' `npx stretchproof@^0.x` fallback.
3. Run `npm run skills` so the generated skills carry the new version.
4. Add a `## [x.y.z]` section to [CHANGELOG.md](../CHANGELOG.md).
5. Run `npm run check:versions`.

Releases are made by maintainers; the full steps are in [RELEASING.md](RELEASING.md). Never push, tag or publish without the owner's approval.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](../LICENSE).
