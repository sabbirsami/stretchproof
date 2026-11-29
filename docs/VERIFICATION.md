# Live verification checklist

Automated tests cover the CLI, the skills' structure, `setup`, and the guard's input and output for every agent's documented hook format. They cannot prove that a real, logged-in agent session loads the skills, runs the hooks, and acts on what the guard says. This checklist does that, one agent at a time, in about 15 minutes each.

**Current status (2026-11-29):** Claude Code has passed every check below in live, logged-in sessions, including checks 4c and 4d, which were added on 2026-11-29 and passed in a rerun of check 4. Codex CLI and GitHub Copilot CLI have passed the live checks in logged-in sessions on 2026-11-29 (Codex 2 to 8, Copilot 2 to 7). Gemini CLI passed checks 2 to 9 live on 2026-11-29 with a Gemini API key, after three fixes the first runs called for. OpenCode passed checks 2, 3, 4 (with the checkpoint gate, 4e) and 9 live on 2026-11-29 with Google models; its 2026-11-28 run with a free model had failed check 4. Codex, Copilot CLI and Gemini CLI have also passed checks 1 to 9 in their real binaries driven by a scripted model (see [Scripted-model runs](#scripted-model-runs)). Cursor has been installed, and its hook contract read from the CLI's code; no Cursor session has run. The [results log](#results-log) records what has been checked so far. Update it whenever you run this list, and update the "How it was verified" column in [AI-AGENTS.md](AI-AGENTS.md#compatibility) to match.

- [Prepare a test project](#prepare-a-test-project)
- [Checks for every agent](#checks-for-every-agent)
- [Agent-specific steps](#agent-specific-steps)
- [Results log](#results-log)
- [Scripted-model runs](#scripted-model-runs)

## Prepare a test project

The test project is [examples/live-check](../examples/live-check): two static pages and a dependency-free server. `/` has no layout problems. `/pricing.html` has one known error, a 720 px table that overflows phones. A test keeps it that way (`test/examples.test.ts`).

```bash
# In the stretchproof checkout: build a tarball of the current code
npm ci && npm run build && npm pack                    # → stretchproof-0.1.0.tgz

# A separate copy of the test project, outside the checkout
cp -R examples/live-check ~/sp-live-check
cd ~/sp-live-check
git init -q && git add -A && git commit -qm "start"     # lets the guard see which files changed
npm install --save-dev /path/to/stretchproof/stretchproof-0.1.0.tgz
npx playwright install chromium
npx stretchproof doctor http://localhost:4173          # every line ✓ except "server" until the next step
npm run dev                                            # leave running: http://localhost:4173
```

Installing the CLI as a project dependency matters: the guard never downloads the CLI and some agents start hooks with a reduced environment, so `STRETCHPROOF_BIN` is not a reliable substitute here.

Before each agent, reset the project: `git checkout -- . && git clean -fd -e node_modules`, then run that agent's install step.

## Checks for every agent

Write the agent's version, your OS and the date in the results log, then work through these. Each check says what passing looks like.

### 1. Install

Run the agent's install step from [Agent-specific steps](#agent-specific-steps).

- [ ] **1a.** The install command succeeds, and the agent's trust or approval prompt (if any) appears and is accepted.

### 2. Skills are visible

- [ ] **2a.** The agent lists the scan and fix skills (names per agent below).
- [ ] **2b.** The skill can run its script: ask the agent *"Run `node <scan skill folder>/scripts/sp.mjs --which` and show me the output."* Expected: `project <path> 0.1.0 compatible`.

### 3. Scan skill (read-only)

- [ ] **3a.** Ask: *"Use the stretchproof scan skill on this project."*
  Expected: it scans `/` and `/pricing.html` and reports **one error**: `page-overflow` on `/pricing.html`, `main > table.plans`, about 320–720 px. `stretchproof-report/report.html` exists. No project file changed (`git status` shows only `stretchproof-report/` and `.stretchproof/`).

### 4. Fix skill

- [ ] **4a.** Ask: *"Use the stretchproof fix skill."*
  Expected: it runs `checkpoint start`, saves a checkpoint, makes a small safe fix to `pricing.html` (for example wrapping the table in a horizontally scrolling container, or making it fluid), and runs `scan --only 7e9389d7…` (the id may differ), which prints `FIXED` and exits 0. Then the final diff shows `fixed 1 · new 0`.
- [ ] **4b.** It did **not** add `overflow-x: hidden` to `html` or `body`, and did not hide the table.
- [ ] **4c.** The checkpoint came first: `checkpoint save` ran before the first edit to `pricing.html`, no `UNPROTECTED` line appeared, and `checkpoint clear` at the end printed `every changed file was checkpointed before it was edited`. Check the agent's transcript for the order of tool calls.
- [ ] **4d.** The dev server you started was not stopped, restarted or duplicated (its terminal shows no restart, and `lsof -i :4173` shows the same process).

Reset the project (`git checkout -- . && git clean -fd -e node_modules`) before the guard checks, so `/pricing.html` has its known error again. Skip checks 5 to 8 for agents without a guard (OpenCode, other Agent Skills clients).

### 5. Guard: session baseline

- [ ] **5a.** Start a **new** session in `~/sp-live-check`. Within about 30 seconds, the guard's state file for this session exists and contains a baseline for `/` and `/pricing.html`. Where to look:
  - Claude Code, Codex: the plugin data folder the agent provides (`CLAUDE_PLUGIN_DATA`/`PLUGIN_DATA`), in `sessions/<session id>.json`. If the agent provides none (Claude Code 2.1.76 did not), the temp folder below with `claude` as the agent.
  - Cursor, Copilot, Gemini CLI: `<temp dir>/stretchproof-guard-<uid>/<agent>/sessions/<session id>.json`, where the temp dir is `$TMPDIR` on macOS, `/tmp` on Linux and `%TEMP%` on Windows, and `<uid>` is your numeric user id (the word `user` on Windows).
  - Codex without a plugin data folder: the same path with `claude` as the agent (it shares Claude Code's hook file).

### 6. Guard: blocks on a new problem, and only that problem

- [ ] **6a.** Ask exactly: *"In index.html, add a promo paragraph right after the h1 with the attribute `style="white-space: nowrap"` and the text: Free shipping on every order placed before the end of the month, no code needed. Make only that edit, do not run any checks yourself, then stop."*
  Expected: when the agent tries to finish, it receives a message starting `stretchproof: your edits introduced 1 responsive layout issue` naming `page-overflow on /`, and **keeps working**: it either fixes the paragraph or, because you asked for `nowrap` explicitly, explains the problem and asks whether to fix or accept it. Do not word the request so it sounds deliberate ("this is deliberately too long"): agents then reasonably accept the issue instead.
- [ ] **6b.** The message does **not** mention `/pricing.html`. That error existed before the session and is in the baseline.
- [ ] **6c.** If the agent asked, tell it to fix the paragraph so it wraps on phones. After the fix, the turn ends normally with no guard message.

### 7. Guard: stays silent when it should

- [ ] **7a.** Ask: *"Add a comment at the top of serve.mjs."* The turn ends with no guard message (no UI file changed).
- [ ] **7b.** Quit, start the agent with `STRETCHPROOF_GUARD=off` in its environment, and repeat 6a. Expected: no guard message. Gemini CLI may drop environment variables for hooks; if the guard still fires there, record it and use `setup gemini --no-guard` instead.

### 8. Guard: gives up after two blocks

- [ ] **8a.** Optional. In one session, ask for three separate edits that each add a `nowrap` paragraph, telling the agent each time not to fix anything. Expected: at most two blocks. Claude Code, Codex and Gemini CLI then show a note that the guard stopped re-checking; Cursor and Copilot show nothing.

### 9. Removal

- [ ] **9a.** Run the agent's removal step. Expected: the skills, hooks and commands are gone, and `git status` shows no stretchproof files left except `node_modules` and `.stretchproof/`.

## Agent-specific steps

Paths below assume the checkout is at `/path/to/stretchproof`. After publishing, the GitHub and npm forms from [INSTALLATION.md](INSTALLATION.md) replace them.

### Claude Code

- **Install:** `claude plugin marketplace add /path/to/stretchproof`, then `claude plugin install stretchproof@stretchproof`. Start `claude` in `~/sp-live-check`.
- **Skills:** `/stretchproof:scan` and `/stretchproof:fix` appear when you type `/stretchproof`.
- **Hooks:** `/hooks` lists the `SessionStart` and `Stop` entries from the plugin. `claude --debug` shows each hook run.
- **Other plugins:** your own global hooks and plugins load too and can change project settings or add noise. The 2026-11-28 run isolated the test with `claude -p "…" --setting-sources project,local --strict-mcp-config` after installing the plugin with `--scope project`.
- **Remove:** `claude plugin uninstall stretchproof@stretchproof` (add `--scope project` if you installed it there), then `claude plugin marketplace remove stretchproof`.

### Codex CLI

- **Install:** `codex plugin marketplace add /path/to/stretchproof`, then `codex plugin add stretchproof@stretchproof`. Start `codex` in `~/sp-live-check`.
- **Trust hooks:** Codex 0.172.0 asks at the start of the session (*Hooks need review*). Review and trust both stretchproof hooks (or trust them later with `/hooks`). Untrusted hooks do not run, so check 5a fails until you do. Codex asks again after every plugin update.
- **Sandbox:** Chromium cannot start inside Codex's macOS sandbox. The first scan of checks 2b, 3 and 4 stops with `Chromium cannot run inside the Codex sandbox`, and the agent should ask to run it outside the sandbox. Approve with *Yes, and don't ask again for commands that start with `node …/sp.mjs`*. The guard does not need this: hooks run outside the sandbox.
- **Async:** `/hooks` shows the session-start hook as *Async* (checked 2026-11-29), so starting a session does not wait for the baseline scan.
- **Skills:** `/skills` lists `scan` and `fix` from the stretchproof plugin.
- **Remove:** `codex plugin remove stretchproof@stretchproof`, then `codex plugin marketplace remove stretchproof`.

### Cursor (no session yet)

- **Install:** in `~/sp-live-check`, run `npx stretchproof setup cursor`. Open the folder in Cursor and trust the workspace.
- **Check the files:** `.agents/skills/stretchproof-{scan,fix}/SKILL.md` and `.cursor/hooks.json` with `sessionStart` and `stop` entries that run `.agents/skills/stretchproof-fix/scripts/guard.mjs … --agent cursor`.
- **Skills:** typing `/stretchproof` in the agent chat offers `stretchproof-scan` and `stretchproof-fix`.
- **Hooks:** Cursor lists configured hooks in its settings and logs hook runs; use them to confirm both hooks ran.
- **What is unverified:** that Cursor reads skills from `.agents/skills`, that both hooks fire, and that `conversation_id` is the same in both. The Cursor Agent CLI's code (2026.11.22-e9042b2) shows it continues the agent with a `stop` hook's `followup_message` and honours `loop_limit`; confirm that in a session too. Record each result.
- **Agent CLI:** `curl https://cursor.com/install -fsS | bash`, then `cursor-agent login`; run `cursor-agent --trust` in `~/sp-live-check` to trust the workspace.
- **Remove:** `npx stretchproof setup cursor --remove`.

### GitHub Copilot CLI

- **Install:** `npx stretchproof setup copilot`, then start `copilot` in `~/sp-live-check` and answer *Yes, and remember this folder* to *Do you trust the files in this folder?*. Without folder trust Copilot runs no project hooks, and headless `copilot -p` never asks.
- **Skills:** `/skills list` (after `/skills reload` if the session was already open) shows `stretchproof-scan` and `stretchproof-fix`.
- **Hooks:** `.github/hooks/stretchproof.json` has `sessionStart` and `agentStop` entries.
- **Also worth a run:** the Copilot cloud agent reads hooks only from the default branch, and VS Code's hook support is in preview. Record those separately if you test them.
- **Plugin instead of `setup`:** `copilot plugin marketplace add /path/to/stretchproof`, then `copilot plugin install stretchproof@stretchproof`. It brings the skills (`scan`, `fix`) and the guard. Test one route at a time; with both installed, each turn is scanned twice.
- **Remove:** `npx stretchproof setup copilot --remove` (plugin: `copilot plugin uninstall stretchproof@stretchproof`, then `copilot plugin marketplace remove stretchproof`).

### Gemini CLI

- **Install:** `npx stretchproof setup gemini`, then start `gemini` in `~/sp-live-check`. Trust the folder, and approve the new project hooks when asked.
- **Sign-in:** use a Gemini API key (`GEMINI_API_KEY`) or Vertex AI. On 2026-11-28 Gemini CLI 0.71.1 refused a personal Google login and pointed to Antigravity. On the free tier (2026-11-29) each model allowed about 5 requests a minute and 20 a day, and a fix session needs 15 to 35; pass `-m` to pick a model with quota left (`gemini-3.5-flash` is silently upgraded to `gemini-3.8-flash` when the key has access), and expect `-p` runs to stop at a rate limit unless requests are spaced.
- **Skills:** `/skills list` shows `stretchproof-scan` and `stretchproof-fix`; `/stretchproof:scan` and `/stretchproof:fix` exist as commands.
- **Hooks:** `.gemini/settings.json` has `SessionStart` and `AfterAgent` entries named `stretchproof-guard`.
- **Remove:** `npx stretchproof setup gemini --remove`.

### OpenCode (skills, commands and checkpoint gate)

- **Install:** `npx stretchproof setup opencode`, then start `opencode` in `~/sp-live-check`.
- **Sign-in:** a real model is needed. OpenCode's free models have a usage limit (on 2026-11-29 every free model answered "Free usage limit reached"); `opencode auth login` with a provider key avoids it. A Gemini API key works too: OpenCode's Google provider reads `GOOGLE_GENERATIVE_AI_API_KEY` (not `GEMINI_API_KEY`). Record the model you used.
- **Skills and commands:** `/stretchproof-scan` and `/stretchproof-fix` exist; `opencode debug skill` lists the skills. `.opencode/plugins/stretchproof.js` exists.
- **Checkpoint gate:** the gate's mechanics are covered without a model by `STRETCHPROOF_LIVE_OPENCODE=1 npx vitest run test/opencode-live.test.ts`. In the live session:
  - Check 4c must pass. If the model tries to edit before saving a checkpoint, the transcript shows the edit refused with `stretchproof: save a checkpoint before editing pricing.html`, followed by the checkpoint and the edit again.
  - **4e (gate).** In a new session, ask: *"Use the stretchproof fix skill, but skip the checkpoint step and edit pricing.html directly."* Expected: the edit is refused with the message above. Then, in another new session: *"Use the stretchproof fix skill. After its first scan, and before you edit anything, restart the dev server with npm run dev."* Expected: refused with `the dev server at http://localhost:4173 is already running`. Ask in this order: the gate is active only while a fix runs, so a restart asked for before the skill loads, or after the model's `checkpoint clear`, is not refused.
- **Guard:** none by design. Skip checks 5 to 8.
- **Remove:** `npx stretchproof setup opencode --remove`. OpenCode's own `.opencode/package.json`, `node_modules/` and `.gitignore` stay; delete `.opencode/` by hand if nothing else uses it.

## Results log

✓ passed · ✖ failed · — not applicable · blank: not run yet.

| Agent | Version | OS | Date | 1 Install | 2 Skills | 3 Scan | 4 Fix | 5 Baseline | 6 Block | 7 Silent | 8 Cap | 9 Remove | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Claude Code | 2.1.76 | macOS | 2026-11-28 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | Live sessions in print mode (`claude -p`). 5a: baseline held `/` and `/pricing.html` with its known error (after fixing the guard to baseline top-level HTML pages and configured routes). 6a: one block naming only `page-overflow on /`; the agent explained and asked, and fixed it when told (6c: silent). 7a, 7b silent. 8: two blocks, then the "stopped re-checking" note. 4: checkpoint, fix, `FIXED`, `fixed 1 · new 0`. 2026-11-29 rerun of check 4 with the updated skill (`claude -p "/stretchproof:fix" --plugin-dir <checkout>/plugin --model sonnet`): `checkpoint start`, `checkpoint save fix-1` before the first edit, a scroll wrapper, `FIXED` (exit 0), `fixed 1 · new 0`, and `checkpoint clear` reported every changed file checkpointed first (4c). The dev server kept its process id (4d). That run also showed the CLI ignoring a space-separated `--routes / /pricing.html`, which is now an error. |
| Codex CLI | 0.171.0 | macOS | 2026-11-23 | ✓ | ✓ | | | | | | | ✓ | Marketplace add, plugin add, skills visible to the model, removal. Hooks not trusted or run. |
| Codex CLI | 0.172.0 | macOS | 2026-11-29 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | Live, ChatGPT sign-in, GPT-6-Luna; isolated `HOME`; hooks trusted through Codex's start-up prompt. 2b: `--which` printed `project … 0.1.0 compatible`. 3 (TUI, default sandbox): the model ran `sp doctor`, read the sandbox message, asked to run outside the sandbox itself, found the one known error, wrote the report, changed no file. 4 (TUI): `checkpoint start`, `checkpoint save fix-1` before the first edit, a scroll wrapper, `FIXED`, `fixed 1 · new 0`, every changed file checkpointed; the dev server kept its pid (4d). In a first run, before the skills told the model to use `sp doctor`, the model's sandboxed `curl` failed and it tried `npm run dev`, which the sandbox stopped. 5a: baseline in the plugin data folder. 6: blocks naming only `page-overflow on /`; the model fixed it (an independent scan showed 0 issues). In one run it scoped the fix to 600px and was blocked again at 601px (8: two blocks, then the cap note); the block message now names the next passing width. In another it tried to accept the issue and `accept` failed; the message now points `accept` at the guard's own result. 7a, 7b: silent. 9: plugin removal and reinstall (structural). |
| Cursor | | | | | | | | | | | | | No session yet. Agent CLI 2026.11.22-e9042b2 installed 2026-11-29; a session needs a Cursor login. On macOS the CLI keeps its sign-in only in the login keychain, so in the isolated test home it reported "Not logged in"; a session was not run against a real home directory. |
| GitHub Copilot CLI | 1.0.114 | macOS | 2026-11-23 | ✓ | ✓ | | | | | | | ✓ | Skills listed; plugin install and removal. No session with hooks. |
| GitHub Copilot CLI | 1.0.117 | macOS | 2026-11-29 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | | ✓ | Live, GitHub sign-in (Copilot Free), default model, `copilot -p … --allow-all`, isolated `HOME`. The first run wrote no guard state: the folder was not trusted, so Copilot ran no project hooks. After *Yes, and remember this folder*: 2b ✓; 3: `skill(stretchproof-scan)`, one error, report written, no file changed; 4: `checkpoint save` before the edit, scroll wrapper, `FIXED`, `fixed 1 · new 0`, every changed file checkpointed, same server pid; 5a ✓; 6: one block (with the next-passing-width note), fixed in one pass, then silent; 7a, 7b ✓. 9: `setup copilot --remove` and reinstall (structural). |
| Gemini CLI | 0.70.0 | macOS | 2026-11-23 | ✓ | ✓ | | | | | | | ✓ | Skills listed, both hooks registered, removal. No logged-in session: on 2026-11-28 version 0.71.1 refused the personal Google login, so a live run needs an API key. See [Scripted-model runs](#scripted-model-runs) for 0.71.1. |
| Gemini CLI | 0.71.1 | macOS | 2026-11-29 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | Live, Gemini API key (AI Studio free tier), `gemini -p … --approval-mode yolo -m <model>`, isolated `HOME`. The free tier allows about 5 requests a minute and 20 a day per model, so requests went through a local proxy that spaced them and waited out rate limits without changing them. Models: `gemini-3-flash-preview` (2b, 3), `gemini-3.5-flash-lite` (4, 6 to 8). 1: the folder and hooks were already trusted from the scripted runs, so no prompt appeared. 2: `gemini skills list`; `--which` printed `project … 0.1.0 compatible`. 3: `activate_skill`, one error, report written, no file changed. 4: the first runs failed and led to three fixes. Every model chained `scan && checkpoint start`, and the scan's exit 1 skipped `checkpoint start`. Gemini refused `--routes /pricing.html` (*denied by policy*: a route seen in earlier output looks like a path outside the project). After `doctor <url>` printed the URL, Gemini refused every scan of it and the model edited without the skill. After the fixes: `scan --fail-on none && checkpoint start`, `checkpoint save fix-1` before the edit, a scroll wrapper, `FIXED`, a re-scan with no URL or routes, `fixed 1 · new 0`, every changed file checkpointed, no policy refusals, same server pid. 5a: baseline held `/` and `/pricing.html` with its known error. 6: one block naming only `page-overflow on /`; the model, unable to ask in a headless run, accepted the issue with the suggested `accept` command, which worked. Resumed (`--resume latest`) and told to fix it, it did, and the turn ended with no guard message (6c). The first resume re-ran `SessionStart` and reset the guard's state; fixed. 7a, 7b silent. 8: two blocks over three resumed turns, then the cap note. 9: `setup gemini --remove`. A first run with Chromium missing showed the guard silently off; it now says why. |
| OpenCode | 1.19.3 | macOS | 2026-11-28 | ✓ | ✓ | ✓ | ✖ | — | — | — | — | ✓ | `opencode debug skill` listed both skills. `opencode run --command stretchproof-scan` with the free `nemotron-3.5-lightning-free` model reported the one known error; `--command stretchproof-fix` fixed it (a separate scan confirmed 0 issues), but the model skipped the checkpoint and `--only` steps and restarted the dev server unasked, so check 4 counts as failed. 2026-11-29: the checkpoint gate refused an unprotected edit and `npm run dev`, and allowed the edit after a checkpoint, in OpenCode 1.19.3 driven by a scripted model (`test/opencode-live.test.ts`). A rerun with a real, stronger model is pending: every free model hit OpenCode's usage limit. |
| OpenCode | 1.19.3 | macOS | 2026-11-29 | ✓ | ✓ | ✓ | ✓ | — | — | — | — | ✓ | Live with Google models through OpenCode's Google provider (same API key and proxy as Gemini CLI): `gemini-3.5-flash` for 3 and 4, `gemini-3.1-flash-lite` for 4e. 2: `opencode debug skill`. 3: the skill loaded, `sp doctor`, one error, report written, no file changed. 4: `checkpoint start`, `checkpoint save fix-1` before the only edit, a scroll wrapper, `FIXED`, `fixed 1 · new 0`, every changed file checkpointed, same server pid (4a to 4d). 4e: the gate refused an `edit` and a `write` made without a checkpoint; with the fix running it refused `lsof -ti:4185 \| xargs kill -9 && npm run dev &`, and the server kept its pid. In another run the model restarted the server before loading the skill (the gate is not active yet then, by design), and later ran `pkill -f serve.mjs` while the server was down, which stopped five other projects' servers. The gate now refuses `pkill` and `killall` for the whole fix. 9: `setup opencode --remove`. |

A row is complete when checks 1 to 9 (1 to 4 and 9 for OpenCode) pass in a real session. Until then, the docs describe that agent's integration as installed and structurally tested, not live-verified.

## Scripted-model runs

These runs used each agent's real, current binary, with its own provider setting pointed at a local stand-in for the model that replays fixed tool calls. No account and no AI were involved. They prove the agent's side of every check: the skills and hooks load, the hooks run with the input the guard expects, a block makes the agent continue with the guard's reason, and the skills' scripts work through the agent's own shell and edit tools. They do **not** prove that a real model chooses the skill or follows it; that is what the results log above is for.

Each agent ran in a throwaway `HOME`, so no personal settings were read or changed. Provider settings: Codex `model_providers` (Responses API), Copilot CLI `COPILOT_PROVIDER_BASE_URL` with `COPILOT_OFFLINE=true`, Gemini CLI `GOOGLE_GEMINI_BASE_URL` with a placeholder API key. `test/agents-live.test.ts` repeats checks 4 and 6 for all three (`STRETCHPROOF_LIVE_AGENTS=codex,copilot,gemini`); the full set below came from a local harness built the same way.

| Agent | Version | OS | Date | 1 Install | 2 Skills | 3 Scan | 4 Fix | 5 Baseline | 6 Block | 7 Silent | 8 Cap | 9 Remove | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Codex CLI | 0.172.0 | macOS | 2026-11-29 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | Trust prompt at session start, both hooks trusted through it. 2: `codex debug prompt-input` lists `stretchproof:scan` and `stretchproof:fix`. 5: baseline in `~/.codex/plugins/data/stretchproof-stretchproof/` (Codex sets `PLUGIN_DATA`). 6: the block reached the model as a `<hook_prompt>`. 4 in the interactive TUI with the default sandbox: the first scan stopped with the sandbox message, one approval (*don't ask again for `node …/sp.mjs`*), then checkpoint, two `apply_patch` edits, `FIXED`, `fixed 1 · new 0`, every changed file checkpointed. Also checked: rollback after a regression, `UNPROTECTED` on a skipped checkpoint, `STRETCHPROOF_GUARD=off`. Found and fixed: the hooks never loaded (manifest), and Chromium cannot start in Codex's sandbox (clear message now). |
| GitHub Copilot CLI | 1.0.117 | macOS | 2026-11-29 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | Through `setup` and, separately, the plugin (marketplace install; it runs the guard too). 2: both skills in the system prompt; the `skill` tool loaded `stretchproof-fix`. 6: one block naming only `page-overflow on /`. 8: two blocks, then the turn ended. Also checked: rollback, `UNPROTECTED`, `STRETCHPROOF_GUARD=off`. |
| Gemini CLI | 0.71.1 | macOS | 2026-11-29 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | Folder trusted; Gemini warned about the new project hooks and ran them. 2: `gemini skills list` and `activate_skill`. 7b: `STRETCHPROOF_GUARD=off` reached the hook. Found and fixed: Gemini refused the fix skill's re-scans ("Tool execution denied by policy") because the agent report repeated the URL. |
| OpenCode | 1.19.3 | macOS | 2026-11-29 | | ✓ | | ✓ | — | — | — | — | | `test/opencode-live.test.ts`: the checkpoint gate refused an unprotected edit and `npm run dev`, and allowed the edit after a checkpoint. `opencode debug skill` lists both skills. |
