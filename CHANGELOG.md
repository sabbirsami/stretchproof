# Changelog

All notable changes to stretchproof are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html). While the version is 0.x, a minor release may change behaviour; patch releases only fix bugs.

## [Unreleased]

## [0.1.0] - unreleased

First public release.

### Engine and CLI
- Width sweep from 320 to 1920 px that includes both sides of every breakpoint the page's own CSS declares (`quick`, `standard`, `deep` presets).
- Ten DOM-measured rules: `page-overflow`, `content-cut-off`, `offscreen-left`, `text-overlap`, `viewport-meta`, `text-clipped`, `target-size`, `image-distortion`, `fixed-coverage`, `small-text`.
- One issue per root cause with its failing width range, Tailwind breakpoint names, culprit element, evidence, cause hint, likely source file and an annotated screenshot.
- Terminal, agent, JSON, Markdown and self-contained HTML reports.
- `baseline`, `accept`, `diff`, `scan --only` and `checkpoint save|restore|list|clear` for CI gates and verified fix loops.
- Route discovery from Next.js, SvelteKit and Astro file routes plus a same-origin crawl.
- `doctor` checks Node, Chromium, config, server reachability and state files.
- Config validation lists every invalid value.
- `scan --local-only` blocks every non-local request, redirects included.

### AI agent integrations
- Claude Code plugin with `/stretchproof:scan`, `/stretchproof:fix` and an automatic guard (Stop and SessionStart hooks).
- Codex plugin (portable Agent Plugins manifest and marketplace) with the same skills and guard hooks.
- Portable Agent Skills (`stretchproof-scan`, `stretchproof-fix`) for Cursor, GitHub Copilot, Gemini CLI, OpenCode and other Agent Skills clients.
- `stretchproof setup <agent>` installs, updates and removes skills, guard hooks (Cursor, Copilot, Gemini) and slash commands (Gemini, OpenCode).

### Safety
- Checkpoint restore is all or nothing and refuses symlinks, paths outside the project, malformed manifests and missing file copies.
- The guard only checks local dev servers and never follows redirects to other hosts.
- The CLI resolver runs local installs without a shell and reports version mismatches.

### Documentation
- Guides for installation, usage (with a command reference), configuration, AI agents, architecture, CI, troubleshooting and releasing.
- Each agent's integration level and exactly how it was verified; no agent has yet been verified in a live, logged-in session, and Cursor has not been tested.
- A live verification checklist per agent, with a small test project (`examples/live-check`) and a results log.
- Security policy with the security model, code of conduct, support guide, issue forms and pull request template.

### Project and release
- CI on Linux (Node 22 and 24), macOS and Windows; clean-install package checks on Node 20, 24 and Windows; benchmark, generated-skill, version and dependency audit checks; the official Claude Code and Agent Skills validators.
- CodeQL for the code and the workflows, dependency review on pull requests, and weekly Dependabot updates.
- A tag-triggered release workflow that verifies the release and creates a draft GitHub release; npm publishing is off until a maintainer enables trusted publishing.
- Every GitHub Action is pinned to a commit SHA, and every workflow defaults to read-only permissions; a test enforces both.

### Fixed during release preparation
- `npm run build` built nothing on Windows, and the build, skill and version scripts did nothing when run from a symlinked checkout.
- The test suite left temporary folders behind, and failed with dozens of errors instead of one clear instruction when Chromium was not installed.

[Unreleased]: https://github.com/sabbirsami/stretchproof/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/sabbirsami/stretchproof/releases/tag/v0.1.0
