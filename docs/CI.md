# Running stretchproof in CI

Goal: fail a pull request only when it introduces a new layout break. Existing issues live in a committed baseline until someone fixes or accepts them.

## 1. Generate the baseline in CI

Fonts and text rendering differ between macOS, Windows and Linux, so a baseline made on a laptop can disagree with CI by a few pixels. Generate it on the same runner image CI uses. Run the workflow once with `--fail-on none` and download the `stretchproof` artifact. Unzip it into `stretchproof-report/` (the artifact holds that folder's contents, including `result.json`), turn it into the baseline with `npx stretchproof baseline stretchproof-report/result.json`, and commit `stretchproof.baseline.json`. Or run this on a Linux machine:

```bash
npx stretchproof scan http://localhost:3000 --fail-on none
npx stretchproof baseline
git add stretchproof.baseline.json
```

## 2. Scan on every pull request

See [examples/github-action.yml](../examples/github-action.yml). The steps:

1. Install dependencies and Chromium (`npx playwright install --with-deps chromium`).
2. Build and start the app (a production build is faster and closer to what users get).
3. `npx stretchproof scan http://localhost:3000 --format md --out stretchproof-report --fail-on error`
4. Append `stretchproof-report/report.md` to the job summary and upload the folder as an artifact. The HTML report inside is self-contained.

Exit code 1 means at least one issue at or above `--fail-on` is in neither `stretchproof.baseline.json` nor `stretchproof.accepted.json`. Exit code 2 means the scan could not run (for example, no route loaded). All exit codes: [CLI-REFERENCE.md](CLI-REFERENCE.md#exit-codes).

## 3. Accept intentional ones

```bash
npx stretchproof accept <id> --reason "full-bleed hero image crops on purpose"
```

Commit `stretchproof.accepted.json`. Every entry carries its reason and date.

## Tips

- Pin routes in `stretchproof.config.json` so CI scans the same pages every time.
- Use `--preset quick` for fast PR checks and `standard` nightly.
- Third-party widgets (chat, consent managers) can change between runs. List them in `ignore`.
- Install stretchproof as a devDependency so CI, your team and the guard all use the version in your lockfile. If you call it with `npx` instead, pin the range (`npx stretchproof@^0.1`) so a new minor release cannot change results under you.
- Pin the actions in your workflow to commit SHAs, as the example does, and let Dependabot update them.
