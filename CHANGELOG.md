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
- Checkpoint restore is all or nothing and refuses symlinks, paths outside the project and tampered checkpoints.
- The guard only checks local dev servers and never follows redirects to other hosts.
- The CLI resolver runs local installs without a shell and reports version mismatches.

[Unreleased]: https://github.com/sabbirsami/stretchproof/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/sabbirsami/stretchproof/releases/tag/v0.1.0
