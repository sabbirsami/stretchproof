# AI agent integrations

Every integration runs the same engine: the stretchproof CLI. The agents differ only in how they find the two skills (`scan` and `fix`) and whether a hook can run the automatic guard. Nothing here re-implements detection or fixing per agent.

Installation, update and removal commands for each agent are in [INSTALLATION.md](INSTALLATION.md).

## Compatibility

| Agent | Integration | Skills | Automatic guard | Slash commands | How it was verified |
|---|---|---|---|---|---|
| Claude Code | Native plugin | `scan`, `fix` (plugin) | Yes: `SessionStart` + `Stop` hooks | `/stretchproof:scan`, `/stretchproof:fix` | Claude Code 2.1.76: plugin validated, installed, uninstalled |
| Codex CLI | Native plugin | `scan`, `fix` (plugin) | Yes: plugin hooks, once trusted with `/hooks` | skills by name, or `/skills` | Codex 0.171.0: marketplace add, install, skills visible to the model, removal |
| Cursor | Agent Skills + project hooks | `stretchproof-scan`, `stretchproof-fix` | Yes: `.cursor/hooks.json` `stop` hook | `/stretchproof-scan`, `/stretchproof-fix` (skills) | Documented, untested in Cursor. Hook input and output tested against Cursor's documented contract |
| GitHub Copilot (CLI, cloud agent, VS Code) | Agent Skills + repository hooks | `stretchproof-scan`, `stretchproof-fix` | Yes in Copilot CLI and the cloud agent: `.github/hooks` `agentStop`. VS Code hooks are in preview | skills by name | Copilot CLI 1.0.114: skills listed, plugin installed and removed |
| Gemini CLI | Agent Skills + settings hooks + commands | `stretchproof-scan`, `stretchproof-fix` | Yes: `AfterAgent` hook, once the folder and hooks are trusted | `/stretchproof:scan`, `/stretchproof:fix` | Gemini CLI 0.70.0: skills listed, both hooks registered, removal |
| OpenCode | Agent Skills + commands | `stretchproof-scan`, `stretchproof-fix` | No | `/stretchproof-scan`, `/stretchproof-fix` | OpenCode 1.19.3: skills and commands loaded, removal |
| Other Agent Skills clients | Agent Skills | `stretchproof-scan`, `stretchproof-fix` from `.agents/skills` | No | per client | Skills pass the official `skills-ref` validator |
| Any terminal, CI | CLI only | — | — | — | Test suite, benchmark and clean-install package check |

In the "How it was verified" column:

- **Untested** means no real installation was run for that agent.
- **Hooks** were never run inside a live, logged-in agent session for any platform. The guard's behaviour is tested by running the real hook script with each platform's documented input and checking its output, including a real scan that blocks on a planted bug and passes once it is fixed. The first live session on each platform should be treated as the final check.

## How the pieces fit

```text
                     stretchproof CLI (Playwright engine)
                                  ▲
                 scripts/sp.mjs (finds the CLI, no shell)
          ▲                       ▲                        ▲
   skills: scan, fix        guard.mjs --agent <name>     you, CI
   (one source, copied      (one script; adapters for
    per agent)               each hook format)
```

- **Skills.** `plugin/skills/{scan,fix}` is the single source. The Claude Code and Codex plugins use those directories as they are. Every other agent gets generated copies named `stretchproof-scan` and `stretchproof-fix`. The prefix keeps them from colliding with other skills in a shared `.agents/skills`. The instructions are identical in both forms, and each skill carries the small scripts it needs.
- **Guard.** `guard.mjs` reads each platform's hook input (session id and project folder) and answers in that platform's format. Cursor expects `followup_message`; the other hook platforms accept `decision: "block"` with a `reason`. The guard logic is the same for every agent.
- **Safety rules.** These live in the shared `fix` skill, so they cannot drift between agents:
  - Fix one root cause at a time.
  - Checkpoint before every edit, and revert any fix that breaks another width.
  - Never hide the symptom.
  - Propose design-changing fixes instead of applying them.

## The automatic guard

When the agent edited UI files during a turn, the guard re-checks the affected pages at a few key widths before the turn ends.

- It compares against what it saw at the start of the session, and against your baseline and accepted lists.
- Only issues your edits introduced go back to the agent, which then keeps working.
- It blocks at most twice per session, then lets the turn end with a note.
- It stays silent when no UI file changed, or when no local dev server is known.
- It never downloads the CLI and never scans a non-local address. Redirects to other hosts are blocked too.
- Turn it off with `STRETCHPROOF_GUARD=off` (see the Gemini note below), or run `setup <agent> --no-guard`, which installs or keeps the skills and removes the guard hooks.

The dev server it checks comes from `baseUrl` in `stretchproof.config.json`, or from the last scan a skill ran. Only `localhost`, `*.localhost`, loopback and private-network addresses count as local. To allow anything else, set `STRETCHPROOF_GUARD_ALLOW_REMOTE=1` in your own environment. A setting in the repository cannot do this.

## Per-agent notes

### Claude Code

The plugin contains the two skills and two hooks: `SessionStart` (asynchronous, records a baseline) and `Stop` (the check). Claude Code shows a `systemMessage` when the guard stops checking or is idle.

### Codex CLI

Codex reads the plugin's portable manifest (`plugin/plugin.json`, Agent Plugins 1.0.0) and the repository's `.agents/plugins/marketplace.json`. The hook file is the same one Claude Code uses.

- Codex runs plugin hooks only after you review and trust them with `/hooks`. A plugin update that changes a hook script asks again.
- Codex sets `CLAUDE_PLUGIN_ROOT` for plugin hooks, so the hook commands work unchanged.

### Cursor

`setup cursor` writes the skills and two entries in `.cursor/hooks.json`:

- `sessionStart` records the session start and starts the baseline scan in the background.
- `stop` runs the check. Its `loop_limit` of 2 matches the guard's own cap.

Cursor runs project hooks from the project root, and only in a trusted workspace. It keys both hooks on `conversation_id`, which every Cursor hook carries.

### GitHub Copilot

`setup copilot` writes `.github/hooks/stretchproof.json` with `sessionStart` and `agentStop` entries, each with `bash` and `powershell` commands and `cwd: "."`.

- The cloud agent reads hooks only from the default branch, so commit the file there.
- Copilot ends a turn after 8 consecutive blocks whatever the hook says; the guard's own cap is 2.
- VS Code reads the same file. Its hook support is in preview.
- The Copilot CLI plugin install (`copilot plugin install stretchproof@stretchproof`) brings the skills but not the guard.

### Gemini CLI

`setup gemini` writes:

- the skills;
- `SessionStart` and `AfterAgent` entries in `.gemini/settings.json`, named `stretchproof-guard`;
- `/stretchproof:scan` and `/stretchproof:fix` commands in `.gemini/commands/stretchproof/`.

Things to know:

- Gemini skips project skills and hooks until the folder is trusted.
- It warns before running a new or changed project hook.
- It runs hooks with a reduced environment, so variables such as `STRETCHPROOF_BIN` or `STRETCHPROOF_GUARD` may not reach the guard. Install the CLI as a project dependency, and use `setup gemini --no-guard` or `--remove` to turn the guard off.
- Google moved free-tier and Google One users from Gemini CLI to Antigravity CLI on 2026-06-18. Antigravity reads `.agents/skills` too, but stretchproof has not been tested there.

### OpenCode

`setup opencode` writes the skills and `/stretchproof-scan` and `/stretchproof-fix` commands in `.opencode/commands/`. OpenCode's only hook mechanism is a JavaScript plugin, and its documented API has no way to make the agent continue after a check. So stretchproof does not ship an OpenCode guard: run the scan skill after UI changes.

### Other Agent Skills clients

`setup generic` (or `--user` for all projects) puts the skills in `.agents/skills`, which many clients read. Copy `skills/stretchproof-scan` and `skills/stretchproof-fix` from the npm package anywhere your agent loads skills from. Each skill runs `node scripts/sp.mjs` relative to its own folder.

## Using the CLI without an agent

The engine needs no AI and no account: `npx stretchproof scan http://localhost:3000`. See [USAGE.md](USAGE.md) and [CI.md](CI.md).
