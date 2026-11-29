# Installation

stretchproof is one command-line tool (the engine) plus thin integrations for AI coding agents. Install the CLI first, then add the integration for the agent you use. Each agent's setup, including what runs automatically, is described in [AI-AGENTS.md](AI-AGENTS.md).

> **Pre-release note.** Version 0.1.0 is not on npm yet, and the GitHub repository has not been published. Until then, the `npx stretchproof` and `sabbirsami/stretchproof` commands below will not resolve. Use [Installing from a local checkout](#installing-from-a-local-checkout) instead.

## Requirements

- Node.js 20 or newer (22 or newer recommended).
- Chromium for Playwright, installed once per machine:

  ```bash
  npx playwright install chromium
  # Linux CI or a fresh Linux machine also needs system libraries:
  npx playwright install --with-deps chromium
  ```

- macOS, Linux or Windows. The resolver, guard and setup scripts are plain Node with no dependencies.

Check the environment at any time:

```bash
npx stretchproof doctor http://localhost:3000
```

`doctor` checks Node, Chromium (by launching it), your `stretchproof.config.json`, whether the URL answers, and the baseline and accepted files. It writes nothing and exits 1 only on a real failure.

## The CLI

| Method | Install | Update | Remove |
|---|---|---|---|
| Project dependency (recommended) | `npm install --save-dev stretchproof` | `npm install --save-dev stretchproof@latest` | `npm uninstall stretchproof` |
| One-off, no install | `npx stretchproof scan http://localhost:3000` | runs the latest published version (npx may reuse a copy it cached earlier; `npx stretchproof@latest` forces a check) | nothing to remove |
| Global | `npm install --global stretchproof` | `npm install --global stretchproof@latest` | `npm uninstall --global stretchproof` |

A project dependency pins the version for your whole team and CI, and it is what the automatic guard uses without downloading anything. Run it with `npx stretchproof …` or from an npm script.

## AI agents

| Agent | Install | Update | Remove |
|---|---|---|---|
| Claude Code | `claude plugin marketplace add sabbirsami/stretchproof`<br>`claude plugin install stretchproof@stretchproof` | `claude plugin marketplace update stretchproof`<br>`claude plugin update stretchproof@stretchproof` | `claude plugin uninstall stretchproof@stretchproof`<br>`claude plugin marketplace remove stretchproof` |
| Codex CLI | `codex plugin marketplace add sabbirsami/stretchproof`<br>`codex plugin add stretchproof@stretchproof` | `codex plugin marketplace upgrade stretchproof` | `codex plugin remove stretchproof@stretchproof`<br>`codex plugin marketplace remove stretchproof` |
| Cursor | `npx stretchproof setup cursor` | run the same command again | `npx stretchproof setup cursor --remove` |
| GitHub Copilot | `npx stretchproof setup copilot` | run the same command again | `npx stretchproof setup copilot --remove` |
| Gemini CLI | `npx stretchproof setup gemini` | run the same command again | `npx stretchproof setup gemini --remove` |
| OpenCode | `npx stretchproof setup opencode` | run the same command again | `npx stretchproof setup opencode --remove` |
| Any Agent Skills client | `npx stretchproof setup generic` | run the same command again | `npx stretchproof setup generic --remove` |

Inside a Claude Code session you can install with `/plugin marketplace add sabbirsami/stretchproof` and `/plugin install stretchproof@stretchproof` instead. `npx stretchproof setup claude` and `setup codex` print the install commands without changing anything.

Copilot CLI can also install the plugin, which brings the two skills but not the guard: `copilot plugin marketplace add sabbirsami/stretchproof`, then `copilot plugin install stretchproof@stretchproof`. Use `setup copilot` when you want the guard too.

### What `setup` writes

`setup` copies the two portable skills into `.agents/skills/` and adds the agent's own integration files:

| Agent | Files |
|---|---|
| Cursor | `.agents/skills/stretchproof-{scan,fix}/`, guard hooks in `.cursor/hooks.json` |
| GitHub Copilot | `.agents/skills/stretchproof-{scan,fix}/`, `.github/hooks/stretchproof.json` |
| Gemini CLI | `.agents/skills/stretchproof-{scan,fix}/`, guard hooks in `.gemini/settings.json`, `.gemini/commands/stretchproof/{scan,fix}.toml` |
| OpenCode | `.agents/skills/stretchproof-{scan,fix}/`, `.opencode/commands/stretchproof-{scan,fix}.md`, checkpoint gate plugin `.opencode/plugins/stretchproof.js` ([what it does](AI-AGENTS.md#opencode)) |
| generic | `.agents/skills/stretchproof-{scan,fix}/` |

Commit these files so your team and CI get the same setup.

| Option | Effect |
|---|---|
| `--dry-run` | List what would change and write nothing. |
| `--no-guard` | Install skills and commands only. On a project that already has the guard, removes its hooks. For OpenCode, leaves out the checkpoint gate plugin (or removes it). |
| `--user` | Install skills to `~/.agents/skills` for every project on this machine. No hooks or commands. |
| `--remove` | Remove what stretchproof installed and nothing else. |
| `--force` | Overwrite a `stretchproof-*` skill or command file, `.github/hooks/stretchproof.json` or `.opencode/plugins/stretchproof.js`, that stretchproof did not install. |
| `--project <dir>` | Target another directory instead of the current one. |

`setup` is safe to run on an existing project:

- It merges into existing `.cursor/hooks.json` and `.gemini/settings.json` and leaves every other entry as it was.
- Running it again updates stretchproof's entries in place; it never duplicates them.
- If a config file it needs is not valid JSON, it stops before writing anything.
- `--remove` deletes only stretchproof's entries. It deletes a config file only when nothing else is left in it, and removes empty folders it created.

## Installing from a local checkout

Use this to try an unreleased version, or to work on stretchproof itself.

```bash
git clone https://github.com/sabbirsami/stretchproof.git
cd stretchproof
npm install
npx playwright install chromium
npm run build
```

Then choose one:

- **Point agents and skills at the checkout.** Export `STRETCHPROOF_BIN=/path/to/stretchproof/dist/cli.js`. The skill and guard scripts use it before anything else. Some agents start hooks with a reduced environment (Gemini CLI does), so prefer the next option for hooks.
- **Install the build into a project.** Run `npm pack` in the checkout, then `npm install --save-dev /path/to/stretchproof-0.1.0.tgz` in your project.
- **Install the plugins from the checkout.**
  - Claude Code: `claude plugin marketplace add /path/to/stretchproof`
  - Codex: `codex plugin marketplace add /path/to/stretchproof`
  - Then install the plugin as in the table above.
- **Run `setup` from the checkout.** `node /path/to/stretchproof/dist/cli.js setup cursor` (or any other agent), run from your project.

## How skills find the CLI

The skill scripts (`scripts/sp.mjs`) and the guard look for the CLI in this order:

1. `STRETCHPROOF_BIN`, a path to `dist/cli.js`.
2. The nearest `node_modules/stretchproof`, walking up from the project. This covers monorepos.
3. A global install on `PATH`.
4. `npx stretchproof@^0.1`. Skills download it on first use. The guard never downloads anything: it uses a copy already in the npx cache, or does not check (Claude Code, Codex and Gemini CLI show a one-time note saying the CLI is not installed).

A local or global CLI runs through `node` directly, never through a shell. If the version it finds is outside `^0.1`, skills print a warning and the guard skips it. A `STRETCHPROOF_BIN` path is trusted as given, without a version check. Run `node <skill-dir>/scripts/sp.mjs --which` to see what was found.

## Troubleshooting

See [TROUBLESHOOTING.md](TROUBLESHOOTING.md). The usual causes are a missing Chromium, a dev server that is not running, or a hook the agent has not been allowed to run yet (Codex's *Hooks need review* prompt or `/hooks`, Gemini's trust prompt, Cursor's workspace trust). In Codex, the skills' scans also need your approval to run outside Codex's sandbox.
