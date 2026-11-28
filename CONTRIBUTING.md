# Contributing

The contributing guide is in [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md): how to set up, what makes a useful contribution, the commands a pull request must pass, the rules for changing rules and skills, and how versions are bumped.

The short version:

- Bug reports with a minimal HTML page are the most valuable contribution. Use the "False positive" or "Missed layout bug" issue form.
- Run `npm run typecheck && npm test` before every commit, and `npm run bench` when you change a rule or the runner.
- Edit skills only in `plugin/skills/` and their scripts only in `plugin/scripts/`, then run `npm run skills`.
- Follow the [Code of Conduct](CODE_OF_CONDUCT.md). Report security problems privately as described in [SECURITY.md](SECURITY.md).
