# Troubleshooting

Start with `npx stretchproof doctor [url]`. It checks Node, Chromium, your config, the server, and the state files, and prints a fix for each problem it finds. Exit codes and error messages for every command are in [CLI-REFERENCE.md](CLI-REFERENCE.md).

## Chromium is not installed

`Chromium is not installed for Playwright. Run: npx playwright install chromium`

Run that command once per machine. On Linux (including CI), use `npx playwright install --with-deps chromium` to add the system libraries Chromium needs.

`Chromium could not start: …` means Chromium is installed but would not run. Outside an agent, that is almost always missing Linux libraries (the same `--with-deps` command). Inside a coding agent, the agent's sandbox is the usual cause: see the next section.

## Chromium cannot run inside the Codex sandbox

`Chromium cannot run inside the Codex sandbox on macOS (…). Run this command outside the sandbox: Codex asks you to approve that.`

Codex runs the agent's shell commands in a macOS sandbox that blocks a system service Chromium needs, so no browser can start there (checked with Codex CLI 0.172.0). The guard is not affected, because Codex runs hooks outside the sandbox. For the scan and fix skills, the agent asks to run the stretchproof command outside the sandbox and Codex shows *Would you like to run the following command?* Choose **Yes, and don't ask again for commands that start with `node …/sp.mjs`** to approve the stretchproof CLI; Codex saves that as a rule (`~/.codex/rules/default.rules`) for later sessions too. In `codex exec`, which cannot ask, use `--sandbox danger-full-access` only in a disposable environment.

When only network access is off (`the Codex sandbox has network access turned off`), the same approval works, or set `network_access = true` under `[sandbox_workspace_write]` in `~/.codex/config.toml`.

## "no URL"

Pass the URL (`stretchproof scan http://localhost:3000`) or set `baseUrl` in `stretchproof.config.json`. After the first scan, the CLI remembers the URL in `.stretchproof/state.json`.

## Invalid config

`stretchproof.config.json: preset must be one of quick, standard, deep; …`

Every invalid value is listed at once, and the scan exits with code 2. Unknown keys are only a warning (in the terminal and in `doctor`), because they are usually a typo. See [CONFIGURATION.md](CONFIGURATION.md).

## The server is not reachable

`doctor` reports the URL as not reachable, or every route fails with a connection error. Start your dev server first. For a production build, use the same port your config names.

## The guard never says anything

That is the normal state: it only speaks when your edits introduced a new warning or error. If you expected a check, look for one of these:

- **No known dev server.** Set `baseUrl` in `stretchproof.config.json`, or run a scan once so `.stretchproof/state.json` records the URL. Claude Code, Codex and Gemini CLI show a one-time note (`stretchproof guard is idle`) in this case.
- **The dev server is not running.** The guard checks whether it answers first, and stays silent when it does not.
- **The server is not local.** The guard checks only `localhost`, `*.localhost`, loopback and private-network addresses. To allow another host, set `STRETCHPROOF_GUARD_ALLOW_REMOTE=1` in your own environment. Claude Code, Codex and Gemini CLI show a one-time note when the guard skips a non-local URL.
- **No UI file changed.** Only `.tsx`, `.jsx`, `.vue`, `.svelte`, `.astro`, `.html`, `.css`, `.scss`, `.sass`, `.less` and `.mdx` edits trigger a check.
- **The scan cannot run.** Claude Code, Codex and Gemini CLI show a one-time note starting `stretchproof guard could not check your pages` with the reason. Cursor and Copilot hooks have no channel for it: run `npx stretchproof doctor` to see the same problems. The common ones:
  - **Chromium is not installed.** Run `npx playwright install chromium`.
  - **The CLI cannot be found without downloading.** The guard never downloads anything. Install stretchproof as a project dependency (`npm install --save-dev stretchproof`) or globally.
  - **The CLI version does not match.** The guard skips a CLI outside `^0.1` (a `STRETCHPROOF_BIN` path is used without a version check). Check with `node .agents/skills/stretchproof-fix/scripts/sp.mjs --which`.
- **It already blocked twice this session.** After two blocks it lets the turn end. Claude Code, Codex and Gemini CLI show a note once; Cursor and Copilot show nothing.
- **The agent has not allowed the hook yet.**
  - Codex: trust the hooks when Codex asks at the start of a session (*Hooks need review*), or later with `/hooks`. Codex asks again after every plugin update.
  - Copilot CLI: trust the folder (*Yes, and remember this folder*) the first time Copilot starts there. Headless `copilot -p` does not ask, and runs no project hooks in an untrusted folder.
  - Gemini CLI: trust the folder, then approve the new project hooks.
  - Cursor: trust the workspace.
- **It is turned off.** `STRETCHPROOF_GUARD=off` is set in the environment.

## Gemini CLI says "Tool execution denied by policy"

Gemini CLI treats a shell command as untrusted when it contains a URL or path-like word (one starting with `/`, `./` or `http`) that points outside the project and also appears in an earlier command's output. A route such as `/pricing.html` counts: Gemini reads it as a file at the root of the disk. In a headless run (`gemini -p`) it refuses the command, even with `--approval-mode yolo`. Interactively, it asks first. The fix skill's re-scans therefore pass no URL and no `--routes`, and the CLI reuses the first scan's URL and routes (checked with Gemini CLI 0.71.1). If it happens with your own commands, approve the command interactively, or leave out the URL and `--routes` the same way.

## A skill cannot find the CLI

Run the resolver directly. The path depends on where the skill is installed:

```bash
node .agents/skills/stretchproof-fix/scripts/sp.mjs --which
```

It prints where the CLI came from: `STRETCHPROOF_BIN`, `project`, `path`, `npx` or `npx-cache` (the guard's mode, which only uses a copy npx already downloaded). It also prints the version and whether that version is compatible. `npx` means no local or global install was found. Before stretchproof is published to npm, that fallback cannot work: see "Installing from a local checkout" in [INSTALLATION.md](INSTALLATION.md).

## The agent does not show the skills

- **Restart or reload the agent.** Use `/skills reload` in Copilot CLI and Gemini CLI, and start a new session in Codex.
- **Gemini CLI** ignores project skills in an untrusted folder.
- **Skill names must match their folder.** Check that `.agents/skills/stretchproof-fix/SKILL.md` exists and starts with `name: stretchproof-fix`. `setup` writes it that way, so a hand-copied skill is the usual cause.

## `setup` stopped with "is not valid JSON"

`setup` never rewrites a config file it cannot parse. Fix the JSON in the named file (for example `.cursor/hooks.json`), or run with `--no-guard` to install skills only.

## `setup` skipped a file

`exists and was not installed by stretchproof (use --force)`: a skill or command with a stretchproof name, or `.github/hooks/stretchproof.json`, already exists, and stretchproof did not write it. Keep yours, or pass `--force` to replace it.

## Results differ between machines or runs

- **Fonts differ between operating systems.** Generate CI baselines in CI ([CI.md](CI.md)).
- **Third-party widgets change between runs.** List chat, consent or ad containers under `ignore` in the config.
- **Guard checks run in local-only mode,** which blocks fonts and images served from other hosts. The guard compares against a baseline taken the same way, so this does not cause false alarms. Its numbers can still differ slightly from a normal scan.

## `UNPROTECTED <file>` or exit code 3

During a fix session (`checkpoint start`), `scan --only`, `checkpoint status` and `checkpoint clear` list every source file that changed without a checkpoint saved first. `scan --only` then exits 3 even though the issue is fixed. stretchproof cannot roll those files back: use git (`git diff <file>`, `git checkout -- <file>`). Checkpoint before the next edit. If the change was not made by the fix (you edited a file in your editor during the session), the line is expected and harmless.

## OpenCode refused an edit or a command

While the fix skill runs, the OpenCode checkpoint gate refuses:

- an edit to a file with no checkpoint (`stretchproof: save a checkpoint before editing …`). Run the command in the message, then retry.
- a server start or stop while the dev server answers (`stretchproof: the dev server at … is already running`).

To leave the fix mode, run `stretchproof checkpoint clear`. To turn the gate off, start OpenCode with `STRETCHPROOF_GUARD=off`, or run `npx stretchproof setup opencode --no-guard`.

## A stack trace, or "run again with STRETCHPROOF_DEBUG=1"

Expected problems (a missing or corrupt result file, a bad path) are one-line errors. Anything else is a bug: run the command again with `STRETCHPROOF_DEBUG=1` and include the stack trace in an issue.

## Windows

The resolver runs the CLI with `node` directly. It falls back to `npx.cmd` through a shell only when npm's `npx-cli.js` cannot be found next to `node.exe`. In that case, the skill scripts refuse arguments containing `"`, `%`, `!`, `^`, `&`, `|`, `<` or `>`, and the guard skips its check when the URL, routes or project path contain one; install stretchproof in the project to avoid the fallback.
