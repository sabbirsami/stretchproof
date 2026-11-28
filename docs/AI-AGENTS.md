# AI agent integrations

Every integration runs the same engine: the stretchproof CLI. The agents differ only in how they find the two skills (`scan` and `fix`) and whether a hook can run the automatic guard. Nothing here re-implements detection or fixing per agent.

Installation, update and removal commands for each agent are in [INSTALLATION.md](INSTALLATION.md).

## Compatibility

There are four integration levels:

- **Native plugin.** The agent installs stretchproof from this repository as a plugin: skills and guard hooks in one step.
- **Skills + hooks via `setup`.** `npx stretchproof setup <agent>` copies the skills into the project and adds the guard to the agent's hook config.
- **Skills only.** The agent gets the scan and fix skills (and, where supported, slash commands), but no automatic guard.
- **CLI only.** No agent: run the CLI yourself or in CI.

| Agent | Level | Skills | Automatic guard | Install |
|---|---|---|---|---|
| Claude Code | Native plugin | `/stretchproof:scan`, `/stretchproof:fix` | Yes (`SessionStart` + `Stop` hooks) | `claude plugin marketplace add sabbirsami/stretchproof`<br>`claude plugin install stretchproof@stretchproof` |
| Codex CLI | Native plugin | `scan`, `fix` (by name or `/skills`) | Yes, once trusted with `/hooks` | `codex plugin marketplace add sabbirsami/stretchproof`<br>`codex plugin add stretchproof@stretchproof` |
| Cursor | Skills + hooks via `setup` | `/stretchproof-scan`, `/stretchproof-fix` | Yes (`.cursor/hooks.json` `stop` hook) | `npx stretchproof setup cursor` |
| GitHub Copilot (CLI, cloud agent, VS Code) | Skills + hooks via `setup` | `stretchproof-scan`, `stretchproof-fix` | Yes in Copilot CLI and the cloud agent (`.github/hooks` `agentStop`); VS Code hooks are in preview | `npx stretchproof setup copilot` |
| Gemini CLI | Skills + hooks via `setup` | `/stretchproof:scan`, `/stretchproof:fix` | Yes (`AfterAgent` hook), once the folder and hooks are trusted | `npx stretchproof setup gemini` |
| OpenCode | Skills only (+ commands) | `/stretchproof-scan`, `/stretchproof-fix` | No | `npx stretchproof setup opencode` |
| Other Agent Skills clients | Skills only | `stretchproof-scan`, `stretchproof-fix` in `.agents/skills` | No | `npx stretchproof setup generic` |
| Terminal, CI | CLI only | — | — | `npm install --save-dev stretchproof` |

Update and removal commands are in [INSTALLATION.md](INSTALLATION.md#ai-agents).

### How it was verified

stretchproof is pre-release. Three kinds of evidence exist:

1. **Automated tests (every agent).** The guard script is run as a real process with each platform's documented hook input, and its output is checked against that platform's documented format. This includes a real scan that blocks on a planted bug and passes once it is fixed. `setup` is tested against fresh and existing projects for every agent. The skills pass the official Agent Skills validator, and the plugin manifests pass Claude Code's validator and the Agent Plugins schema.
2. **Real installs (no agent session).** The agent's own CLI installed, listed and removed the integration.
3. **Live sessions.** A logged-in agent loaded the skills, ran the hooks, and acted on the guard's message. **Done for Claude Code (every check) and OpenCode (scan and fix; it has no guard). Not yet done for Codex, Cursor, Copilot or Gemini CLI.**

| Agent | Real install | Live session with guard | Notes |
|---|---|---|---|
| Claude Code | ✓ 2.1.76: plugin validated, installed, uninstalled | ✓ 2.1.76, 2026-11-28: baseline, block on a new issue only, silence on non-UI edits and with `STRETCHPROOF_GUARD=off`, the two-block cap, scan and fix skills | Claude Code did not set `CLAUDE_PLUGIN_DATA`, so the guard kept its state in the temp folder. |
| Codex CLI | ✓ 0.171.0: marketplace add, install, skills visible to the model, removal | not yet | Hooks not yet trusted and run in a session. |
| Cursor | **not tested** | not yet | No Cursor install was available. Skills and hooks follow Cursor's documentation; the hook input and output are tested against its documented contract only. |
| GitHub Copilot CLI | ✓ 1.0.114: skills listed, plugin installed and removed | not yet | Cloud agent and VS Code not tested. |
| Gemini CLI | ✓ 0.70.0: skills listed, both hooks registered, removal | not yet | A live session needs a Gemini API key or Vertex AI: on 2026-11-28, Gemini CLI 0.71.1 refused a personal Google login ("no longer supported for Gemini Code Assist for individuals"). |
| OpenCode | ✓ 1.19.3: skills and commands loaded, removal | — (no guard) | Live session 2026-11-28 with a free model: `/stretchproof-scan` found the known error and `/stretchproof-fix` fixed it (confirmed by a separate scan), though that model skipped the skill's checkpoint step. |
| Other Agent Skills clients | Skills pass `skills-ref` | — (no guard) | Antigravity CLI and others not tested. |

The step-by-step checklist for a live session, and its results log, are in [VERIFICATION.md](VERIFICATION.md). Until an agent's row there is complete, treat its guard as expected to work but unproven.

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

- **At session start** it takes a quick baseline of up to four routes: `/`, then the `routes` in `stretchproof.config.json`, then top-level `*.html` pages, then static routes from framework page folders (`app/`, `src/app/`, `pages/`, `src/pages/`, `src/routes/`). On agents whose session-start hook would hold up the session (Cursor, Copilot, Gemini CLI), the baseline runs in a background process. When Claude Code re-runs the session-start hook after compacting the conversation, the guard keeps the session's existing baseline and block count.
- **Before a turn ends** it looks for UI files (`.tsx`, `.jsx`, `.vue`, `.svelte`, `.astro`, `.html`, `.css`, `.scss`, `.sass`, `.less`, `.mdx`) changed since the last check. A changed page file is checked on its own route; any other change (a shared component or stylesheet) checks `/` and the baselined routes. At most four routes are scanned, with the `quick` preset.
- It compares against what it saw at the start of the session, and against your baseline and accepted lists. On a route with no session baseline, it reports only issues whose source hint points at a file edited in this turn.
- Only warnings and errors your edits introduced go back to the agent, which then keeps working.
- It blocks at most twice per session, then lets the turn end. Claude Code, Codex and Gemini CLI show a note when that happens; Cursor and Copilot hooks have no channel for one, so the guard just stays quiet there.
- It stays silent when no UI file changed or the dev server does not answer. When no dev server is known, or the known one is not local, Claude Code, Codex and Gemini CLI show a one-time note saying so.
- It never downloads the CLI and never scans a non-local address. Redirects to other hosts are blocked too.
- Turn it off with `STRETCHPROOF_GUARD=off` (see the Gemini note below), or run `setup <agent> --no-guard`, which installs or keeps the skills and removes the guard hooks.

The dev server it checks comes from `baseUrl` in `stretchproof.config.json`, or else from the last scan run in the project (`.stretchproof/state.json`), whether you or a skill ran it. Only `localhost`, `*.localhost`, loopback and private-network addresses count as local. To allow anything else, set `STRETCHPROOF_GUARD_ALLOW_REMOTE=1` in your own environment. A setting in the repository cannot do this.

## Per-agent notes

### Claude Code

The plugin contains the two skills and two hooks: `SessionStart` (asynchronous, records a baseline) and `Stop` (the check). Claude Code shows a `systemMessage` when the guard stops checking or is idle.

### Codex CLI

Codex reads the plugin's portable manifest (`plugin/plugin.json`, Agent Plugins 1.0.0) and the repository's `.agents/plugins/marketplace.json`. The hook file is the same one Claude Code uses.

- Codex runs plugin hooks only after you review and trust them with `/hooks`. A plugin update that changes a hook script asks again.
- Codex documents that it sets `CLAUDE_PLUGIN_ROOT` for plugin hooks, so the hook commands work unchanged. This is taken from Codex's documentation; no hook has run in a live Codex session yet.
- The hook file is shared with Claude Code and passes no `--agent`, so the guard runs with its Claude-compatible adapter (the input and output fields are the same). Its session state goes to the plugin data folder Codex provides, or else to `<temp dir>/stretchproof-guard-<uid>/claude/`.
- The session-start hook relies on `"async": true` so it does not delay the session. Whether Codex honours `async` is unverified; if it does not, starting a session can wait up to two minutes for the baseline scan.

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
- The Copilot CLI plugin install (`copilot plugin marketplace add sabbirsami/stretchproof`, then `copilot plugin install stretchproof@stretchproof`) brings the skills but not the guard.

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
