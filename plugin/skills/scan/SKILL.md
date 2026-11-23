---
name: scan
description: Check a website for responsive layout problems at every screen width and produce a report, without changing any code. Use when the user wants a responsive audit, a mobile/tablet layout check, a QA report for a client, or to know what breaks between breakpoints.
argument-hint: "[url] [--routes /,/about] [--preset quick|standard|deep]"
---

# stretchproof: responsive audit (read-only)

Run the CLI as `node "${CLAUDE_PLUGIN_ROOT}/scripts/sp.mjs" <command>` (below: `sp`). If that path does not resolve, use `npx -y stretchproof@^0.1 <command>`. Do not edit project files in this skill.

1. Find the URL the same way as the fix skill: the user's argument, `stretchproof.config.json`, `.stretchproof/state.json`, a running dev server on a common port that belongs to this project, or start the dev script in the background (and stop it at the end).
2. Run `sp scan <url> --format agent --out stretchproof-report` (add `--routes` or `--preset` when the user asked for them).
3. Read two or three screenshots in `stretchproof-report/screenshots/` for the most severe issues so your summary describes what a visitor actually sees.
4. Summarise for the user:
   - Counts by severity, routes and widths covered.
   - The top issues in plain language: what breaks, on which pages, at which widths (use the breakpoint names), and the likely file.
   - Which ones look like design decisions rather than bugs.
   - That `stretchproof-report/report.html` is a self-contained report they can send to a client or reviewer, and `report.md` fits a pull request.
5. Offer `/stretchproof:fix` to fix the safe ones.
