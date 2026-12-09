---
name: stretchproof-fix
description: Find and fix responsive layout bugs across every screen width — horizontal scrolling on phones, content cut off, overlapping text, clipped text, tiny tap targets, stretched images, missing viewport meta — then prove each fix did not break another width. Use when the user asks to make a site responsive or mobile-friendly, fix the mobile layout, fix horizontal scroll or overflow, check a site on phones/tablets, or "make it work on every screen".
license: MIT
metadata:
  author: stretchproof
  version: "0.1.1"
---
<!-- Generated from plugin/skills/fix in the stretchproof repository (npm run skills). Edit the source, not this copy. -->

# stretchproof: fix responsive layout bugs

You measure, you fix one root cause at a time, you prove nothing else broke. Never claim a fix works without a stretchproof re-check that says so.

Run the CLI with `node scripts/sp.mjs <command>` (below written as `sp`). The path is relative to this skill's directory: use its absolute path when your shell is in the project root. `sp` finds the project's stretchproof install, a global one, or falls back to `npx stretchproof@^0.1`; if it says Chromium is missing, run `npx playwright install chromium` once; if it says a sandbox blocks the browser or its network, rerun that command outside your sandbox (ask the user to approve it) instead of reinstalling anything; if anything else fails, run `sp doctor`. Run every command from the project root.

## 1. Get a running site

1. URL from, in order: the user's argument, `stretchproof.config.json` `baseUrl`, `.stretchproof/state.json` `baseUrl`. When it comes from one of those files, leave `<url>` out of every command below: the CLI reads it from there.
2. Otherwise check common dev ports (3000, 5173, 4321, 8080, 4200, 8000) with `curl -s -o /dev/null -w '%{http_code}'` and confirm the page belongs to this project (title or a visible string from the code).
3. **Before you decide that nothing answers, run `sp doctor <url>`.** `server: … answered` means it is up. `cannot be checked from inside the sandbox` (or any `sandbox:` line) means your shell cannot see the server, not that it is down: start nothing, and run every stretchproof command outside the sandbox (ask the user to approve that). A failed `curl` from inside a sandbox proves nothing.
4. **If a server answers, use it exactly as it is.** Never stop, restart, or start a second dev server while one answers, at any point in this workflow: hot-reloading servers pick up edits on their own, and static servers need nothing. A restart is the user's call; ask them.
5. Only when `sp doctor` says the server is not reachable and reports no sandbox, start the project's dev script (`dev`, then `start`) as a background process, wait until the URL answers 200, and remember that you started it.
6. If Chromium is missing, the CLI says so: run `npx playwright install chromium` once.

## 2. Measure

```
sp scan <url> --format agent --fail-on none [--routes /,/about]
sp checkpoint start
```

`--routes` takes one comma-separated value with no spaces (`--routes /,/pricing.html`). Always run `checkpoint start`, whatever the scan found: `--fail-on none` keeps the scan's exit code at 0, so `sp scan … && sp checkpoint start` works. `checkpoint start` keeps this result as `.stretchproof/before.json` and starts the fix session. From then on, the CLI checks that every source file you change was checkpointed before you changed it (in OpenCode, a plugin refuses the edit outright).

**Every later scan leaves out the URL and `--routes`.** The CLI reuses this scan's URL and routes (`--only` re-checks keep them too). Some agents, Gemini CLI among them, refuse a shell command that repeats a URL or route copied from earlier output.

Each line is one issue group: severity, rule, `id=`, routes, failing width range (with Tailwind breakpoint names when the project uses Tailwind), selector, evidence, likely source file, a cause hint, and the message.

`! route … failed` lines and a `PARTIAL` line mean those routes were never measured (a crashed tab, a timeout). Never call them clean: find out why (a stopped server, a missing Chromium), then re-scan them.

- `(+N)` after a route: the same element fails on N more routes (shared layout). Fix it once.
- `xN` after the id: N elements with the same selector fail (a repeated component). Fix the component once.
- `[accepted]` / `[baseline]`: already decided; skip unless the user asks.

Screenshots of the worst width, with the culprit outlined and the screen edge dashed, are in `.stretchproof/last/screenshots/<id>.jpg`. Read one whenever the cause is not obvious from the evidence.

## 3. Triage

Work most severe first; within a severity, shared components first. Several groups can share one cause (one grid template makes two cards overflow; one table makes a code block look guilty): fix the outermost cause first, then re-check the others before touching them. Classify every group before editing:

- **Safe** (fix it): anything that keeps the approved design at wide widths and only changes how content fits when narrow. Examples: allowing wrapping, `min-width: 0` on flex/grid children, `max-width: 100%` on media, fluid widths instead of fixed px, wrapping a table in a horizontal scroll container, adding the viewport meta tag, letting a fixed height grow, enlarging hit areas with padding, `object-fit: cover`.
- **Design-changing** (do not apply): swapping a navigation pattern (inline links to a menu button), reordering or removing content, changing the type scale of headings, redesigning a section. Record it for the human (step 6).

## 4. Fix loop — one group at a time

For each safe group, with a counter `n` starting at 1:

1. **Locate.** Open the `src=` file. Confirm the culprit's classes or text appear there before you edit. If they do not, grep the project for the most distinctive class or the text snippet. Shared components live where the element is defined, not where it is used.
2. **Checkpoint, before the first edit.** `sp checkpoint save fix-<n> <every file you will touch>`. No exceptions, even for a one-line change: a checkpoint saved after an edit holds the edited file and cannot undo it.
3. **Edit minimally**, in the project's existing styling approach. See `references/fix-patterns.md` for each rule and hint.
   - Scope the fix to a real breakpoint of the project, never to a raw tested width: a range of `320–1000px` with the next tested width passing means "below the next breakpoint", not `max-width: 1000px`. `small-text`, `fixed-coverage` and `viewport-meta` are checked below the touch threshold (1024px), so scope those to below `lg` (or the project's 1024 breakpoint).
   - Tailwind is mobile-first: unprefixed classes apply to the smallest screens, `md:` and up restore the wide layout. "below md" means: change the base class, then restore the original at `md:`.
   - Keep the wide-screen result pixel-identical when the bug is only narrow. When it fails at every width, fix it everywhere while keeping the design's intent (position, hierarchy, look).
4. **Re-check the issue.** After a hot-reloading dev server picks up the edit (about 2 seconds; static servers need no wait), `sp scan --only <id> --from .stretchproof/before.json`. Exit 0 prints `FIXED`. Exit 2 means the route did not load (your edit broke the page, or the server stopped): find out why before going on, never treat it as fixed. If it prints `STILL FAILING`, adjust and re-check; after 3 failed attempts, `sp checkpoint restore fix-<n>` and treat the group as needing a human.
   - Exit 3 prints `FIXED` followed by `UNPROTECTED <file>` lines: you changed those files without a checkpoint saved first, so stretchproof cannot roll them back. Do not hide it. Tell the user which files (only git can undo them), and checkpoint before every further edit.
5. **Prove nothing else broke.** `sp scan --format agent --fail-on none` (no URL, no `--routes`: it re-scans every route from step 2), then `sp diff .stretchproof/before.json .stretchproof/last/result.json`.
   - A `BROKEN` route (it loaded before and fails now) is a regression: `sp checkpoint restore fix-<n>` unless the server itself stopped.
   - Any `NEW` warning or error that is not explained below: `sp checkpoint restore fix-<n>`, record why, move on.
   - A `NEW` line with the same rule, selector and evidence as a `FIXED` line in the same diff is the same issue under a new id (your edit shifted the DOM): not a regression.
   - The id you just fixed must not appear as `SAME`. If it does, the fix only covered part of the range: widen it to the right breakpoint and repeat from step 4.
6. `n = n + 1`.

## Never do this

- Never hide the symptom: no `overflow-x: hidden` (or `clip`) on `html`, `body`, or a page wrapper to stop sideways scrolling, no `display: none` or `visibility: hidden` on content, no shrinking text below 12px, no `transform: scale()` to squeeze content. If clipping really is the intended design, say so in the report and accept the issue with that reason.
- Never edit generated, vendored, or build output (`node_modules`, `.next`, `dist`).
- Never change behaviour or copy to make a layout fit.
- Never batch several groups into one edit: one root cause per checkpoint, so a regression is attributable.

## 5. Final sweep

```
sp scan --format agent --fail-on none
sp diff .stretchproof/before.json .stretchproof/last/result.json
```

With no URL and no `--routes`, the scan covers the same URL and routes as step 2. Anything `NEW` here is a surprise: report it with its id and do not auto-revert.

## 6. Hand off what needs a human

For design-changing groups and groups you reverted:

```
sp accept <id> --reason "needs design decision: <one line>"
```

The guard and CI then stop failing on them (scans still list them, labelled `[accepted]`) until someone decides. `stretchproof.accepted.json` is meant to be committed; tell the user.

## 7. Report

Tell the user, briefly:

- Fixed: rule, where, width range, file changed, one line on the change.
- Reverted: what broke and where.
- Needs a decision: the design-changing items with your recommendation.
- Before → after counts from the final diff, and where the HTML report is (`.stretchproof/last/report.html`).

Finish with `sp checkpoint clear`. It prints a line for the session, then any `UNPROTECTED` files, then ends the session; copy those lines into your report. If you started the dev server yourself (step 1.5), stop it; never stop one you did not start.
