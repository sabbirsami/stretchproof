# Releasing

How a maintainer cuts a release, plus the one-time setup the repository needs before its first public release. The release workflow ([.github/workflows/release.yml](../.github/workflows/release.yml)) never publishes anything on its own:

- Pushing a version tag creates a **draft** GitHub release for you to review.
- The package reaches npm only once you have set up trusted publishing and turned it on.

## Versioning

stretchproof follows [Semantic Versioning](https://semver.org/). While the version is `0.x`, a minor release (`0.2.0`) may change behaviour and a patch release (`0.1.1`) only fixes bugs.

One version number covers everything that ships. These must always agree, and `npm run check:versions` fails when they do not:

- `package.json`
- `plugin/.codex-plugin/plugin.json` (Codex)
- `plugin/.claude-plugin/plugin.json` (Claude Code, Copilot CLI)
- the generated skills' metadata (`skills/*/SKILL.md`)
- `CLI_RANGE` in `plugin/scripts/sp.mjs`, which must accept the new version (update it, and the skills' `npx stretchproof@^0.x` fallback, when the minor changes)
- a `## [x.y.z]` section in `CHANGELOG.md`

## Cutting a release

1. **Start from a green `main`.** CI passes and the [Unreleased] section of `CHANGELOG.md` lists every user-visible change.
2. **Bump the version** on a release branch:

   ```bash
   npm version 0.2.0 --no-git-tag-version
   # edit plugin/.codex-plugin/plugin.json and plugin/.claude-plugin/plugin.json to 0.2.0
   # for a new minor: update CLI_RANGE in plugin/scripts/sp.mjs and the skills' npx fallback
   npm run skills
   ```

3. **Update `CHANGELOG.md`.** Rename `## [Unreleased]` to `## [0.2.0] - YYYY-MM-DD` (today's date), add a fresh empty `## [Unreleased]` above it, and update the comparison links at the bottom.
4. **Check everything locally:**

   ```bash
   npm run check:versions
   node scripts/check-versions.mjs v0.2.0     # tag mode: also needs the date and no launch placeholders
   npm run typecheck && npm test && npm run bench
   npm run check:package                      # needs network
   node scripts/release-notes.mjs 0.2.0       # preview the release notes
   ```

5. **Merge the release branch** through a pull request.
6. **Tag `main`** and push the tag:

   ```bash
   git tag -a v0.2.0 -m "v0.2.0"
   git push origin v0.2.0
   ```

7. **Review the draft.** The `Release` workflow verifies the tag (versions, dated changelog, tests, benchmark, clean-install package check), packs the tarball and creates a draft GitHub release with the changelog section and the tarball attached. Read it, then publish it on GitHub.
8. **npm.** If npm publishing is set up (below), the `publish to npm` job waits for approval in the `npm` environment. Approve it, and it publishes the same tarball the verify job tested, with provenance. If it is not set up, publish by hand from the verified tarball attached to the release: `npm publish stretchproof-0.2.0.tgz --access public`.
9. **Smoke-test the published package** in an empty folder:

   ```bash
   npx stretchproof@0.2.0 --version
   npx stretchproof@0.2.0 doctor
   ```

   Then reinstall one agent integration from the real sources (`claude plugin marketplace update stretchproof`, or `npx stretchproof@0.2.0 setup cursor` in a test project).

If verification fails after the tag is pushed, delete the tag (`git push --delete origin v0.2.0` and `git tag -d v0.2.0`), fix the problem on `main`, and tag again. Never reuse a version number that reached npm.

## Before the first public release

One-time setup, in this order:

- [ ] **Code of Conduct contact.** Replace `[MAINTAINER CONTACT: to be added before launch]` in `CODE_OF_CONDUCT.md` with a private address for conduct reports. Tag-mode `check-versions` refuses to release until this is done.
- [ ] **Push the repository** to `github.com/sabbirsami/stretchproof` and confirm the first CI and Security runs are green. Windows legs are marked experimental; once they pass, remove `experimental: true` from `ci.yml`.
- [ ] **Repository settings:**
  - enable **Private vulnerability reporting** (Settings → Security), which `SECURITY.md` relies on;
  - enable **Dependabot alerts** and **security updates**;
  - enable **CodeQL** results (default setup must be off, because `security.yml` runs advanced setup);
  - protect `main`: require pull requests and the CI checks, block force pushes;
  - create the issue labels the forms use: `bug`, `false-positive`, `missed-bug`, `accuracy`, `agents`, `enhancement`.
- [ ] **npm trusted publishing** (only when you want CI to publish):
  1. publish `0.1.0` once by hand if the package name does not exist yet on npm, or create it under your account;
  2. on npmjs.com, package settings → **Trusted publishing** → GitHub Actions, repository `sabbirsami/stretchproof`, workflow `release.yml`, environment `npm`;
  3. in GitHub, create the `npm` environment with yourself as required reviewer;
  4. set the repository variable `NPM_PUBLISH` to `true`.
- [ ] **Run the [live verification checklist](VERIFICATION.md)** for at least Claude Code and one other agent, and update the results log and [AI-AGENTS.md](AI-AGENTS.md#how-it-was-verified).
- [ ] **After publishing:** uncomment the npm badge in `README.md`, remove the pre-release notes from `README.md` and `docs/INSTALLATION.md`, and install each plugin from the real marketplace once.
