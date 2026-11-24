# Security policy

## Supported versions

stretchproof is pre-1.0. Security fixes go into the latest `0.x` minor release only.

| Version | Supported |
|---|---|
| latest `0.x` | ✓ |
| older | ✖ (please upgrade) |

## Reporting a vulnerability

**Please do not open a public issue, discussion or pull request for a security problem.**

Report it privately through GitHub: open the repository's **Security** tab, choose **Report a vulnerability**, and fill in the form ([direct link](https://github.com/sabbirsami/stretchproof/security/advisories/new)). Only the maintainers can see it.

Please include:

- the stretchproof version (`npx stretchproof --version`), your OS and Node version, and the agent, if one is involved;
- what an attacker controls (a web page being scanned, a repository's files or config, hook input, …) and what they gain;
- steps or a minimal proof of concept.

What to expect from us. stretchproof is maintained by a small team, so these are targets, not guarantees:

- an acknowledgement within **7 days**;
- an initial assessment, and a severity agreed with you, within **14 days**;
- a fix or mitigation as fast as the severity warrants, released with a GitHub security advisory that credits you, unless you prefer not to be named.

Please give us a reasonable time to release a fix before you disclose the problem publicly. We will keep you informed throughout.

## Scope

In scope: the `stretchproof` npm package (CLI and the skills it ships), the plugin in `plugin/` (skills, hook scripts and manifests), `stretchproof setup`, and this repository's release workflows. Examples:

- a scanned page, a repository's config, or hook input making stretchproof run commands, write files outside the project, or read files it should not;
- the guard contacting a non-local host without `STRETCHPROOF_GUARD_ALLOW_REMOTE=1`;
- `checkpoint restore` or `setup` writing outside their documented targets;
- secrets ending up in reports or logs that stretchproof writes.

Out of scope: vulnerabilities in Chromium, Playwright, Node or an AI agent itself (report those upstream), and the content of sites you choose to scan.

## Security model

What stretchproof does on your machine, so you can judge the risk.

### What runs

- **The CLI** launches Playwright's Chromium and loads the URL you give it. It runs no other programs and no shell.
- **The skill scripts** (`scripts/sp.mjs`) run the CLI with `node` directly. If no local or global install exists, skills fall back to `npx stretchproof@^0.1`, which downloads the package from npm. On Windows, when npm's `npx-cli.js` cannot be found, that fallback goes through a shell and refuses arguments containing `" % ! ^ & | < >`.
- **The guard** is a hook script your agent runs with your user permissions. It runs `git ls-files` to find changed files, the resolved CLI (never downloading it), and, for agents with synchronous start hooks, a detached copy of itself to take the session baseline.
- **Hooks need your consent** where the agent supports it. Codex asks you to trust them with `/hooks`, Gemini CLI asks for folder trust and approval of new hooks, and Cursor runs project hooks only in a trusted workspace. Claude Code installs them with the plugin you chose to install.

### Network

- A scan requests the URL you give it, everything that page loads, and, when it discovers routes, same-origin links.
- `--local-only` refuses non-local URLs and blocks every request to a non-local host, including redirects.
- The guard always scans in local-only mode, so it only contacts `localhost`, `*.localhost`, loopback and private-network addresses. Only `STRETCHPROOF_GUARD_ALLOW_REMOTE=1` in your own environment changes that; a setting in a repository cannot.
- `doctor` requests the URL once to see whether it answers.
- stretchproof sends no telemetry and has no account or server of its own.

### Files

| Writes | Where |
|---|---|
| Scan results, reports, screenshots, last URL and routes | `.stretchproof/` in the project (it contains its own `.gitignore`), and `--out <dir>` if you pass it |
| Baseline and accepted lists | `stretchproof.baseline.json`, `stretchproof.accepted.json` (when you run `baseline` or `accept`) |
| File copies for rollback | `.stretchproof/checkpoints/` |
| Agent integration files | Only the paths listed in [INSTALLATION.md](docs/INSTALLATION.md#what-setup-writes), or `~/.agents/skills` with `--user` |
| Guard session state | The agent's plugin data folder, or a per-user `stretchproof-guard-<uid>` folder (mode `0700`) in the system temp folder (`<uid>` is `user` on Windows) |

Safeguards:

- **Checkpoints** save only regular files inside the project. Restore verifies every file in a checkpoint first, then restores all of them or none. It refuses symlinks, paths that resolve outside the project, malformed manifests and missing file copies. It does not detect a copy whose contents were edited by hand. Checkpoints are file copies, not git commits, and are not a substitute for version control.
- **`setup`** never rewrites a config file it cannot parse, leaves entries it did not create untouched, and `--remove` deletes only its own entries.
- **Config files** are validated before use. A repository's config cannot widen what the guard may contact.

### Sensitive data

- `storageState` files contain session cookies. Keep them out of git.
- Screenshots and HTML reports show the page as rendered. For logged-in pages they can contain personal or confidential data; treat reports like the pages themselves.
- Scan results include element text snippets and selectors from the page.

### Fixes made by agents

The fix skill instructs agents to apply only safe, mechanical CSS fixes, to checkpoint before each edit, to verify each fix, and to restore the checkpoint when a fix breaks another width. Design-changing fixes are proposed, never applied. These are instructions to an AI agent, which can still make mistakes. Review agent changes as you would any other change, and keep your work in version control.
