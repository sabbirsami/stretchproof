---
name: fix
description: Find and fix responsive layout bugs across every screen width — horizontal scrolling on phones, content cut off, overlapping text, clipped text, tiny tap targets, stretched images, missing viewport meta — then prove each fix did not break another width. Use when the user asks to make a site responsive or mobile-friendly, fix the mobile layout, fix horizontal scroll or overflow, check a site on phones/tablets, or "make it work on every screen".
argument-hint: "[url] [--routes /,/about] [--preset quick|standard|deep]"
---

# stretchproof: fix responsive layout bugs

You measure, you fix one root cause at a time, you prove nothing else broke. Never claim a fix works without a stretchproof re-check that says so.

Run the CLI as `node "${CLAUDE_PLUGIN_ROOT}/scripts/sp.mjs" <command>` (below written as `sp`). If that path does not resolve, use `npx -y stretchproof@^0.1 <command>`. Run every command from the project root.

## 1. Get a running site

1. URL from, in order: the user's argument, `stretchproof.config.json` `baseUrl`, `.stretchproof/state.json` `baseUrl`.
2. Otherwise check common dev ports (3000, 5173, 4321, 8080, 4200, 8000) with `curl -s -o /dev/null -w '%{http_code}'` and confirm the page belongs to this project (title or a visible string from the code).
3. Otherwise start the project's dev script (`dev`, then `start`) in the background with the Bash tool's background option, wait until the URL answers 200, and remember that you started it.
4. If Chromium is missing, the CLI says so: run `npx playwright install chromium` once.

## 2. Measure

```
sp scan <url> --format agent [--routes …]
cp .stretchproof/last/result.json .stretchproof/before.json
```

Each line is one issue group: severity, rule, `id=`, routes, failing width range (with Tailwind breakpoint names when the project uses Tailwind), selector, evidence, likely source file, a cause hint, and the message. `(+N)` after a route means the same element fails on N more routes — usually a shared component, so fix it once.

Screenshots of the worst width, with the culprit outlined and the screen edge dashed, are in `.stretchproof/last/screenshots/<id>.jpg`. Read one whenever the cause is not obvious from the evidence.

## 3. Triage

Work most severe first; within a severity, shared components first. Classify every group before editing:

- **Safe** (fix it): anything that keeps the approved design at wide widths and only changes how content fits when narrow. Examples: allowing wrapping, `min-width: 0` on flex/grid children, `max-width: 100%` on media, fluid widths instead of fixed px, wrapping a table in a horizontal scroll container, adding the viewport meta tag, letting a fixed height grow, enlarging hit areas with padding, `object-fit: cover`.
- **Design-changing** (do not apply): swapping a navigation pattern (inline links to a menu button), reordering or removing content, changing the type scale of headings, redesigning a section. Record it for the human (step 6).

## 4. Fix loop — one group at a time

For each safe group, with a counter `n` starting at 1:

1. **Locate.** Open the `src=` file. Confirm the culprit's classes or text appear there before you edit. If they do not, grep the project for the most distinctive class or the text snippet. Shared components live where the element is defined, not where it is used.
2. **Checkpoint.** `sp checkpoint save fix-<n> <every file you will touch>`
3. **Edit minimally**, in the project's existing styling approach, scoped to the failing range. See `references/fix-patterns.md` for each rule and hint.
   - Tailwind is mobile-first: unprefixed classes apply to the smallest screens, `md:` and up restore the wide layout. A range "below md" means: change the base class, then restore the original at `md:`.
   - Keep the wide-screen result pixel-identical whenever the bug is only narrow.
4. **Re-check the issue.** Wait about 2 seconds for hot reload, then `sp scan --only <id> --from .stretchproof/before.json`. Exit 0 prints `FIXED`. If it prints `STILL FAILING`, adjust and re-check; after 3 failed attempts, `sp checkpoint restore fix-<n>` and treat the group as needing a human.
5. **Prove nothing else broke.** `sp scan <url> --routes <every route the edited file affects> --format agent --fail-on none`, then `sp diff .stretchproof/before.json .stretchproof/last/result.json`. If it lists any `NEW` warning or error, `sp checkpoint restore fix-<n>`, record why, and move on. Shared component edits affect every route in that group's route list.
6. `n = n + 1`.

## Never do this

- Never hide the symptom: no `overflow-x: hidden` (or `clip`) on `html`, `body`, or a page wrapper to stop sideways scrolling, no `display: none` or `visibility: hidden` on content, no shrinking text below 12px, no `transform: scale()` to squeeze content. If clipping really is the intended design, say so in the report and accept the issue with that reason.
- Never edit generated, vendored, or build output (`node_modules`, `.next`, `dist`).
- Never change behaviour or copy to make a layout fit.
- Never batch several groups into one edit: one root cause per checkpoint, so a regression is attributable.

## 5. Final sweep

```
sp scan <url> --format agent --fail-on none
sp diff .stretchproof/before.json .stretchproof/last/result.json
```

Anything `NEW` here is a surprise: report it with its id and do not auto-revert.

## 6. Hand off what needs a human

For design-changing groups and groups you reverted:

```
sp accept <id> --reason "needs design decision: <one line>"
```

The guard and CI then stop flagging them until someone decides.

## 7. Report

Tell the user, briefly:

- Fixed: rule, where, width range, file changed, one line on the change.
- Reverted: what broke and where.
- Needs a decision: the design-changing items with your recommendation.
- Before → after counts from the final diff, and where the HTML report is (`.stretchproof/last/report.html`).

If you started the dev server, stop it.
