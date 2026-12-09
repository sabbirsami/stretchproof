---
name: stretchproof-scan
description: Check a website for responsive layout problems at every screen width and produce a report, without changing any code. Use when the user wants a responsive audit, a mobile/tablet layout check, a QA report for a client, or to know what breaks between breakpoints.
license: MIT
metadata:
  author: stretchproof
  version: "0.1.1"
---
<!-- Generated from plugin/skills/scan in the stretchproof repository (npm run skills). Edit the source, not this copy. -->

# stretchproof: responsive audit (read-only)

Run the CLI with `node scripts/sp.mjs <command>` (below: `sp`). The path is relative to this skill's directory: use its absolute path when your shell is in the project root. `sp` finds the project's stretchproof install, a global one, or falls back to `npx stretchproof@^0.1`; if it says Chromium is missing, run `npx playwright install chromium` once; if it says a sandbox blocks the browser or its network, rerun that command outside your sandbox (ask the user to approve it) instead of reinstalling anything; if anything else fails, run `sp doctor`. Do not edit project files in this skill.

1. Find the URL the same way as the fix skill: the user's argument, `stretchproof.config.json`, `.stretchproof/state.json`, a running dev server on a common port that belongs to this project (use it as it is: never stop or restart a server that answers), or, only when `sp doctor <url>` says the server is not reachable and reports no sandbox, start the dev script in the background (and stop it at the end). Run `sp doctor <url>` before deciding that nothing answers: a `sandbox:` line or `cannot be checked from inside the sandbox` means your shell cannot see the server, so start nothing and run the stretchproof commands outside the sandbox (ask the user to approve that).
2. Run `sp scan <url> --format agent --out stretchproof-report`. Leave out `<url>` when it came from `stretchproof.config.json` or `.stretchproof/state.json`: the CLI reads it from there. Add `--routes /,/about` (one comma-separated value) or `--preset` when the user asked for them.
3. Read two or three screenshots in `stretchproof-report/screenshots/` for the most severe issues so your summary describes what a visitor actually sees.
4. Summarise for the user:
   - Counts by severity, routes and widths covered. Name any route that failed (`! route … failed`, `PARTIAL`): it was not checked.
   - The top issues in plain language: what breaks, on which pages, at which widths (use the breakpoint names), and the likely file.
   - Which ones look like design decisions rather than bugs.
   - That `stretchproof-report/report.html` is a self-contained report they can send to a client or reviewer, and `report.md` fits a pull request.
5. Offer to fix the safe ones with the stretchproof fix skill: `/stretchproof:fix` in Claude Code and Gemini CLI, `fix` in Codex, `stretchproof-fix` in other agents.
