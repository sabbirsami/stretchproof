# AI agent integrations

Every integration runs the same engine: the stretchproof CLI. The agents differ only in how they find the two skills (`scan` and `fix`) and whether a hook can run the automatic guard. Nothing here re-implements detection or fixing per agent.

Installation, update and removal commands for each agent are in [INSTALLATION.md](INSTALLATION.md).

## Compatibility

There are four integration levels:

- **Native plugin.** The agent installs stretchproof from this repository as a plugin: skills and guard hooks in one step.
- **Skills + hooks via `setup`.** `npx stretchproof setup <agent>` copies the skills into the project and adds the guard to the agent's hook config.
- **Skills only.** The agent gets the scan and fix skills (and, where supported, slash commands), but no automatic guard. OpenCode also gets a checkpoint gate plugin.
- **CLI only.** No agent: run the CLI yourself or in CI.

| Agent | Level | Skills | Automatic guard | Install |
|---|---|---|---|---|
| Claude Code | Native plugin | `/stretchproof:scan`, `/stretchproof:fix` | Yes (`SessionStart` + `Stop` hooks) | `claude plugin marketplace add sabbirsami/stretchproof`<br>`claude plugin install stretchproof@stretchproof` |
| Codex CLI | Native plugin | `scan`, `fix` (by name or `/skills`) | Yes, once trusted (Codex asks when a session starts, or use `/hooks`) | `codex plugin marketplace add sabbirsami/stretchproof`<br>`codex plugin add stretchproof@stretchproof` |
| Cursor | Skills + hooks via `setup` | `/stretchproof-scan`, `/stretchproof-fix` | Yes (`.cursor/hooks.json` `stop` hook) | `npx stretchproof setup cursor` |
| GitHub Copilot (CLI, cloud agent, VS Code) | Skills + hooks via `setup` (or the plugin, in Copilot CLI) | `stretchproof-scan`, `stretchproof-fix` (plugin: `scan`, `fix`) | Yes in Copilot CLI and the cloud agent (`.github/hooks` `agentStop`); VS Code hooks are in preview | `npx stretchproof setup copilot` |
| Gemini CLI | Skills + hooks via `setup` | `/stretchproof:scan`, `/stretchproof:fix` | Yes (`AfterAgent` hook), once the folder and hooks are trusted | `npx stretchproof setup gemini` |
| OpenCode | Skills only (+ commands, checkpoint gate) | `/stretchproof-scan`, `/stretchproof-fix` | No (the checkpoint gate enforces the fix skill's safety rules instead) | `npx stretchproof setup opencode` |
| Other Agent Skills clients | Skills only | `stretchproof-scan`, `stretchproof-fix` in `.agents/skills` | No | `npx stretchproof setup generic` |
| Terminal, CI | CLI only | — | — | `npm install --save-dev stretchproof` |

Update and removal commands are in [INSTALLATION.md](INSTALLATION.md#ai-agents).

### How it was verified

stretchproof is at version 0.1. Four kinds of evidence exist, from weakest to strongest:

1. **Automated tests (every agent).** The guard script is run as a real process with each platform's documented hook input, and its output is checked against that platform's documented format. This includes a real scan that blocks on a planted bug and passes once it is fixed. `setup` is tested against fresh and existing projects for every agent. The skills pass the official Agent Skills validator, and the plugin manifests pass Claude Code's validator.
2. **Real installs (no agent session).** The agent's own CLI installed, listed and removed the integration.
3. **Real agent, scripted model.** The agent's real binary ran with its own provider override pointed at a local stand-in for the model that replays fixed tool calls. No account and no AI is involved, so this proves the agent's side (it loads the skills and hooks, runs them, honours a block and hands the guard's reason back) but not that a real model follows the skills. `test/agents-live.test.ts` (Codex, Copilot CLI, Gemini CLI) and `test/opencode-live.test.ts` (OpenCode) repeat the core of it, opt-in.
4. **Live sessions.** A logged-in agent with a real model loaded the skills, ran the hooks, and acted on the guard's message. **Done for Claude Code (every check), Gemini CLI (checks 2 to 9, guard included), Codex CLI and Copilot CLI (scan, fix and guard), and OpenCode (scan, fix and its checkpoint gate; it has no guard). Not yet done for Cursor.**

| Agent | Real install | Real agent, scripted model (2026-11-29) | Live session with a real model | Notes |
|---|---|---|---|---|
| Claude Code | ✓ 2.1.76: plugin validated, installed, uninstalled | — | ✓ 2.1.76, 2026-11-28: every check, see [VERIFICATION.md](VERIFICATION.md#results-log) | Claude Code did not set `CLAUDE_PLUGIN_DATA`, so the guard kept its state in the temp folder. |
| Codex CLI | ✓ 0.172.0: marketplace add, install, skills in the model's prompt, hook trust prompt, removal | ✓ 0.172.0: guard (baseline, block, fix, silence, two-block cap, `STRETCHPROOF_GUARD=off`); scan and fix skills with checkpoint, `FIXED`, rollback and `UNPROTECTED`; the fix skill in the interactive TUI with the default sandbox and one approval | ✓ 0.172.0, 2026-11-29 (GPT-6-Luna): checks 2 to 8, see [VERIFICATION.md](VERIFICATION.md#results-log) | Before 2026-11-29 the plugin used a root Agent Plugins manifest, whose hooks Codex ignores: the guard never ran. Fixed. |
| Cursor | ✓ Agent CLI 2026.11.22-e9042b2 installed | not possible: Cursor's model API is not open to a stand-in | not yet: implemented, not live-verified. On macOS the Cursor Agent CLI keeps its sign-in only in the login keychain, so it reported "Not logged in" in the isolated test home, and no session was run against a real home directory. | The hook contract was read from the shipped CLI's code: its hook runner sends `conversation_id`, `session_id` (falling back to `conversation_id`) and `workspace_roots`, applies `loop_limit` to `stop` hooks, and continues the agent with `followup_message` (it also turns `decision: "block"` into one). Its code refers to `.agents/skills`; that it loads them is unverified. |
| GitHub Copilot CLI | ✓ 1.0.117: `setup`, plugin from a marketplace, skills in the model's prompt, removal | ✓ 1.0.117 (BYOK, offline): every guard, scan and fix check, through `setup` and through the plugin | ✓ 1.0.117, 2026-11-29 (default model, Copilot Free): checks 2 to 7 once the folder was trusted | Cloud agent and VS Code not tested. |
| Gemini CLI | ✓ 0.71.1: skills listed, hooks registered (with Gemini's project-hook warning), removal | ✓ 0.71.1: every guard, scan and fix check, `STRETCHPROOF_GUARD=off` reached the hook | ✓ 0.71.1, 2026-11-29 (API key, free tier; `gemini-3-flash-preview` and `gemini-3.5-flash-lite`): checks 2 to 9, see [VERIFICATION.md](VERIFICATION.md#results-log) | The live runs found that Gemini refuses a command repeating a route or a URL from earlier output, which blocked the fix skill's re-scans and its first scan after `doctor <url>`, and that the fix skill's `scan && checkpoint start` skipped the checkpoint. All fixed (see [Gemini CLI](#gemini-cli)). The free tier's limits (about 5 requests a minute, 20 a day per model) are too low for a fix session without waiting between requests. |
| OpenCode | ✓ 1.19.3: skills and commands loaded, removal | ✓ 1.19.3: the checkpoint gate refused an unprotected edit and a server restart | ✓ 1.19.3, 2026-11-29 (Google `gemini-3.5-flash` and `gemini-3.1-flash-lite`): scan, fix with checkpoint first, the gate's edit and restart refusals, removal | The 2026-11-28 live run with a free model skipped the checkpoint and restarted the server; the gate added since then refuses both. A 2026-11-29 run showed `pkill -f serve.mjs` stopping other projects' servers; the gate now refuses `pkill` and `killall` during a fix. |
| Other Agent Skills clients | Skills pass `skills-ref` | — | — | Antigravity CLI and others not tested. |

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
  - Never stop or restart a dev server that is already running.
  - Never hide the symptom.
  - Propose design-changing fixes instead of applying them.
- **Checks on the safety rules.** Skill text is an instruction, and a weak model can skip a step. So the checkpoint rule is also checked by the tools:
  - **Every agent:** the fix skill starts a fix session with `stretchproof checkpoint start`. From then on, `scan --only` exits 3 and prints `UNPROTECTED <file>` for any source file changed without a checkpoint saved first, and `checkpoint clear` prints the same at the end. An agent can still skip the step, but not silently. See [CLI-REFERENCE.md](CLI-REFERENCE.md#checkpoint).
  - **OpenCode:** a plugin refuses the edit before it happens, and refuses dev-server restarts (see [OpenCode](#opencode)).
  - Claude Code, Codex, Cursor, Copilot and Gemini CLI also have hooks that run before a tool call. A gate like OpenCode's is not built for them yet.

## The automatic guard

When the agent edited UI files during a turn, the guard re-checks the affected pages at a few key widths before the turn ends.

- **At session start** it takes a quick baseline of up to four routes: `/`, then the `routes` in `stretchproof.config.json`, then top-level `*.html` pages, then static routes from framework page folders (`app/`, `src/app/`, `pages/`, `src/pages/`, `src/routes/`). On agents whose session-start hook would hold up the session (Cursor, Copilot, Gemini CLI), the baseline runs in a background process. When Claude Code re-runs the session-start hook after compacting the conversation, or Claude Code or Gemini CLI re-runs it for a resumed session, the guard keeps the session's existing baseline and block count.
- **Before a turn ends** it looks for UI files (`.tsx`, `.jsx`, `.vue`, `.svelte`, `.astro`, `.html`, `.css`, `.scss`, `.sass`, `.less`, `.mdx`) changed since the last check. A changed page file is checked on its own route; any other change (a shared component or stylesheet) checks `/` and the baselined routes. At most four routes are scanned, with the `quick` preset.
- It compares against what it saw at the start of the session, and against your baseline and accepted lists. On a route with no session baseline, it reports only issues whose source hint points at a file edited in this turn.
- Only warnings and errors your edits introduced go back to the agent, which then keeps working.
- It blocks at most twice per session, then lets the turn end. Claude Code, Codex and Gemini CLI show a note when that happens; Cursor and Copilot hooks have no channel for one, so the guard just stays quiet there.
- It stays silent when no UI file changed or the dev server does not answer. When no dev server is known, or the known one is not local, Claude Code, Codex and Gemini CLI show a one-time note saying so.
- When a scan cannot run (Chromium is not installed, the CLI is not installed in the project, a scan times out), Claude Code, Codex and Gemini CLI show a one-time note with the reason, for example `stretchproof guard could not check your pages, so it did not block: Chromium is not installed for Playwright. Run: npx playwright install chromium`. The edits stay unchecked, so the next turn checks them again.
- It never downloads the CLI and never scans a non-local address. Redirects to other hosts are blocked too.
- Turn it off with `STRETCHPROOF_GUARD=off` (see the Gemini note below), or run `setup <agent> --no-guard`, which installs or keeps the skills and removes the guard hooks.

The dev server it checks comes from `baseUrl` in `stretchproof.config.json`, or else from the last scan run in the project (`.stretchproof/state.json`), whether you or a skill ran it. Only `localhost`, `*.localhost`, loopback and private-network addresses count as local. To allow anything else, set `STRETCHPROOF_GUARD_ALLOW_REMOTE=1` in your own environment. A setting in the repository cannot do this.

## Per-agent notes

### Claude Code

The plugin contains the two skills and two hooks: `SessionStart` (asynchronous, records a baseline) and `Stop` (the check). Claude Code shows a `systemMessage` when the guard stops checking or is idle.

### Codex CLI

Codex reads the plugin's `plugin/.codex-plugin/plugin.json` and the repository's `.agents/plugins/marketplace.json`. The hook file is the same one Claude Code uses. Checked with Codex CLI 0.172.0 on 2026-11-29:

- **Trust.** Codex runs plugin hooks only after you trust them. It asks when a session starts (*Hooks need review*: review, trust all, or continue without them), and `/hooks` lists and trusts them later. It asks again after every plugin update.
- **Manifest.** Codex prefers a root Agent Plugins `plugin.json` over `.codex-plugin/plugin.json` but does not load hooks from it, even though OpenAI's build guide describes `extensions["com.openai"].hooks`. stretchproof therefore ships no root `plugin.json`.
- **Environment.** Codex sets `CLAUDE_PLUGIN_ROOT` and `PLUGIN_DATA` for plugin hooks, so the hook commands work unchanged and the guard keeps its state in `~/.codex/plugins/data/stretchproof-stretchproof/`. The hooks pass no `--agent`, so the guard uses its Claude-compatible adapter (Codex sends the same fields).
- **Async.** Codex honours `"async": true`: `/hooks` shows the session-start hook as *Async*, so the baseline does not hold up the session.
- **Sandbox.** Codex runs the agent's shell commands in a macOS sandbox in which Chromium cannot start. The guard is not affected (hooks run outside the sandbox). The scan and fix skills are: their first scan stops with a message asking to run outside the sandbox, the agent asks, and Codex shows an approval prompt. *Yes, and don't ask again for commands that start with `node …/sp.mjs`* saves a rule in `~/.codex/rules/default.rules`, so later sessions do not ask again. In a live session (GPT-6-Luna, 2026-11-29) the model ran `sp doctor`, read the sandbox message, asked for the approval itself, and then ran the scan and fix skills end to end. `codex exec` cannot ask, so its runs need `--sandbox danger-full-access` (only in a disposable environment). See [TROUBLESHOOTING.md](TROUBLESHOOTING.md#chromium-cannot-run-inside-the-codex-sandbox).

### Cursor

`setup cursor` writes the skills and two entries in `.cursor/hooks.json`:

- `sessionStart` records the session start and starts the baseline scan in the background.
- `stop` runs the check. Its `loop_limit` of 2 matches the guard's own cap.

Cursor runs project hooks from the project root, and only in a trusted workspace. The guard keys both hooks on `conversation_id`, which every Cursor hook carries. The Cursor Agent CLI (2026.11.22-e9042b2) code confirms the `stop` hook's `followup_message` and `loop_limit` handling; no Cursor session has run the hooks yet.

### GitHub Copilot

`setup copilot` writes `.github/hooks/stretchproof.json` with `sessionStart` and `agentStop` entries, each with `bash` and `powershell` commands and `cwd: "."`.

- **Copilot CLI loads a project's hooks only in a trusted folder.** It asks *Do you trust the files in this folder?* the first time it starts there; choose *Yes, and remember this folder*. `copilot -p` (headless) does not ask, and without that trust it runs no hooks and the guard stays silent. Checked live with Copilot CLI 1.0.117.
- The cloud agent reads hooks only from the default branch, so commit the file there.
- Copilot ends a turn after 8 consecutive blocks whatever the hook says; the guard's own cap is 2.
- VS Code reads the same file. Its hook support is in preview.
- In Copilot CLI you can install the plugin instead (`copilot plugin marketplace add sabbirsami/stretchproof`, then `copilot plugin install stretchproof@stretchproof`). Copilot CLI 1.0.117 reads its `.claude-plugin/plugin.json` and runs its Claude-format hooks too, so the plugin brings the skills (as `scan` and `fix`) **and** the guard, with state in `~/.copilot/plugin-data/`. Use either the plugin or `setup copilot`, not both: with both, each turn is scanned twice (Copilot still passes on one block).

### Gemini CLI

`setup gemini` writes:

- the skills;
- `SessionStart` and `AfterAgent` entries in `.gemini/settings.json`, named `stretchproof-guard`;
- `/stretchproof:scan` and `/stretchproof:fix` commands in `.gemini/commands/stretchproof/`.

Things to know:

- Gemini skips project skills and hooks until the folder is trusted.
- It warns before running a new or changed project hook.
- Gemini's documentation describes a reduced environment for hooks. In Gemini CLI 0.71.1, `STRETCHPROOF_GUARD=off` did reach the guard; still install the CLI as a project dependency rather than relying on `STRETCHPROOF_BIN`, and use `setup gemini --no-guard` or `--remove` to turn the guard off for good.
- Gemini refuses (in headless `gemini -p` runs) or asks about (interactively, even in YOLO mode) a shell command containing a URL or path-like word that points outside the project and appeared in an earlier command's output. Routes count: `/pricing.html` looks like a file at the root of the disk. So the agent report does not print the scanned URL, and the fix skill's re-scans pass no URL and no `--routes` (the CLI reuses the first scan's). A live run with Gemini CLI 0.71.1 found the route case after the URL case was fixed.
- Google moved free-tier and Google One users from Gemini CLI to Antigravity CLI on 2026-06-18. Antigravity reads `.agents/skills` too, but stretchproof has not been tested there.

### OpenCode

`setup opencode` writes the skills, `/stretchproof-scan` and `/stretchproof-fix` commands in `.opencode/commands/`, and a checkpoint gate plugin in `.opencode/plugins/stretchproof.js`.

**No guard.** OpenCode's hooks are JavaScript plugins, and their API has no way to make the agent continue after a check. So stretchproof does not ship an OpenCode guard: run the scan skill after UI changes.

**The checkpoint gate.** A plugin can refuse a tool call before it runs (`tool.execute.before`), and the gate uses that to make two of the fix skill's rules hard rules while the fix is running:

- **An edit or write to a source file is refused until a checkpoint lists that file.** Only checkpoints saved after the fix started count. The refusal reaches the model with the exact command to run, for example `node ".../stretchproof-fix/scripts/sp.mjs" checkpoint save fix-1 pricing.html`.
- **A shell command that would stop, restart or start a dev server is refused while the project's known local dev server answers.** This covers `kill`, `pkill`, `npx kill-port`, `npm run dev`, `vite`, `next dev`, `node serve.mjs` and similar. A server the agent started itself, because none was running, can still be stopped.
- **`pkill` and `killall` are refused for the whole fix**, whatever the server's state. They match processes by name, so they can stop other projects' servers: in a live run, `pkill -f serve.mjs` stopped five. A server the agent started is stopped by its PID instead.

The gate switches on when the fix skill is in use in an OpenCode session: the `/stretchproof-fix` command, the skill being loaded or its `SKILL.md` read, the skill's `sp.mjs` being run, or a `checkpoint start` during the session. It switches off after `checkpoint clear`, the skill's last step. Outside a fix it does nothing.

Some details:

- It never edits files.
- Its only network request is to the project's local dev server (1.5 s, no redirects), made only when a server command is about to run during a fix.
- `STRETCHPROOF_GUARD=off` turns it off; `setup opencode --no-guard` leaves it out.
- OpenCode adds its own `.opencode/package.json`, `node_modules/` and `.gitignore` the first time it loads a project plugin. `setup --remove` leaves those files alone.

The hook names and arguments come from OpenCode's plugin types (`@opencode-ai/plugin` 1.19.3), and loading from `.opencode/plugins/` from OpenCode's plugin docs, both checked 2026-11-29. Refusal by throwing was confirmed against OpenCode 1.19.3.

### Other Agent Skills clients

`setup generic` (or `--user` for all projects) puts the skills in `.agents/skills`, which many clients read. Copy `skills/stretchproof-scan` and `skills/stretchproof-fix` from the npm package anywhere your agent loads skills from. Each skill runs `node scripts/sp.mjs` relative to its own folder.

## Using the CLI without an agent

The engine needs no AI and no account: `npx stretchproof scan http://localhost:3000`. See [USAGE.md](USAGE.md) and [CI.md](CI.md).
