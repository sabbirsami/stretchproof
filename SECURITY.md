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

The full security model is in [docs/SECURITY.md](docs/SECURITY.md): what stretchproof reads and writes, which programs it runs, which hosts it contacts, the hooks each agent runs and how it asks for consent, what the fix skill may change, the limits of checkpoint rollback, and how to handle secrets. In short:

- The CLI drives Playwright's Chromium against the URL you give it. It runs no shell and sends no telemetry.
- The guard hook only re-checks local dev servers (`localhost`, loopback, private networks), never downloads anything, and never edits files. Only `STRETCHPROOF_GUARD_ALLOW_REMOTE=1` in your own environment lets it contact another host.
- Results, screenshots and checkpoint copies go to `.stretchproof/` in your project, which ignores itself in git. `setup` writes only the files listed in [INSTALLATION.md](docs/INSTALLATION.md#what-setup-writes).
- Storage-state files hold session cookies, and screenshots of logged-in pages can show private data: keep both out of git.
- The fix skill tells agents to apply only safe CSS fixes and to checkpoint, verify and revert each one. Those are instructions to an AI, not enforcement: review agent changes and keep your work in version control.
