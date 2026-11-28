# Getting help

## Check these first

1. `npx stretchproof doctor http://localhost:3000` checks Node, Chromium, your config, the server and the state files, and prints a fix for each problem.
2. [Troubleshooting](docs/TROUBLESHOOTING.md) covers missing Chromium, unreachable servers, a guard that never speaks, skills that do not show up, and `setup` errors.
3. The guides: [installation](docs/INSTALLATION.md), [usage](docs/USAGE.md), the [CLI reference](docs/CLI-REFERENCE.md), [configuration](docs/CONFIGURATION.md), [AI agents](docs/AI-AGENTS.md) and the [security model](docs/SECURITY.md).

## Ask a question or report a problem

Use [GitHub issues](https://github.com/sabbirsami/stretchproof/issues/new/choose) and pick the form that fits:

- **Bug report:** something does not work as documented.
- **False positive:** stretchproof reports a problem that is not one.
- **Missed layout bug:** a real layout break that stretchproof did not report.
- **Agent integration:** a problem with an agent, or results from running the [verification checklist](docs/VERIFICATION.md).
- **Feature request:** an idea or a missing capability.

For usage questions, open a bug report and say it is a question; there is no separate forum yet.

Please include:

- `npx stretchproof --version`, your OS and Node version, and the agent and its version if one is involved;
- the output of `npx stretchproof doctor --format json`;
- the exact command and its full output;
- for detection problems, a minimal HTML page that reproduces it and the width where it happens. This is the fastest way to a fix.

## Security problems

Never report them in a public issue. Follow [SECURITY.md](SECURITY.md).

## Response times

stretchproof is maintained by volunteers, so answers can take a few days. Issues with a minimal reproduction get looked at first.
