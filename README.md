# stretchproof

**Stretch your site from 320px to 1920px and catch every responsive layout break, measured from the real DOM rather than eyeballed from screenshots. Then let Claude Code fix each one without breaking another width.**

```
$ npx stretchproof scan http://localhost:3000

ERROR page-overflow  /  320–412px (below sm)
  header > h1.hero-title — <h1> extends 37px past the 360px viewport
  hint: white-space: nowrap keeps text on one line
  source: app/page.tsx:8
```

Most layouts look right at the two or three widths someone checked and break in between: a heading pushes the page sideways at 360px, a nav overflows only from 640 to 767px, a card's text gets cut off on a tablet. stretchproof resizes the page through ~60 widths, including both sides of every breakpoint your own CSS declares. At each width it measures geometry and computed styles in the DOM, so the same page always gives the same result.

> Status: pre-release (0.1). The CLI and plugin work end to end. The npm package and plugin marketplace are not published yet.

## What it catches

| Rule | Severity | What it means |
|---|---|---|
| `page-overflow` | error | The page scrolls sideways. Reports the element that causes it, not just the symptom. |
| `content-cut-off` | error | Content is past the edge but `overflow-x: hidden` stops users scrolling to it. |
| `offscreen-left` | error | Content starts left of the screen, where nobody can scroll. |
| `text-overlap` | error | Text drawn on top of other text. |
| `viewport-meta` | error / warn | Missing or fixed-width viewport tag; zoom blocked. |
| `text-clipped` | warn | Text cut off by a box with hidden overflow (ellipsis and line clamp are info). |
| `target-size` | warn | Tap targets under 24×24px without spacing (WCAG 2.5.8); under 44px on touch is info. |
| `image-distortion` | warn | Images stretched or squashed away from their natural ratio. |
| `fixed-coverage` | warn | A fixed banner or sheet covering 35–90% of a phone screen. |
| `small-text` | warn | Paragraph text under 12px on phones. |

Details, thresholds and exceptions: [docs/rules.md](docs/rules.md).

Each issue is reported **once**, with the width range where it fails (`320–412px`), Tailwind breakpoint names when your project uses Tailwind (`below sm`), the culprit element, measured evidence, a cause hint, the likely source file, and a screenshot with the culprit outlined and the screen edge marked.

## Quick start

### Claude Code plugin

```
/plugin marketplace add sabbirsami/stretchproof
/plugin install stretchproof@stretchproof
```

Then, in a web project with its dev server running (or not; the skill starts it):

- `/stretchproof:fix`: find responsive bugs, fix them one root cause at a time, and prove each fix with a re-check and a full re-sweep. Fixes that break another width are reverted. Design-changing fixes (like swapping a nav for a menu button) are proposed, never applied silently.
- `/stretchproof:scan`: read-only audit with a self-contained HTML report you can send to a client.
- **Guard (automatic):** when Claude edits UI files in a turn, the pages those files render are checked at a few key widths before Claude finishes. Only *new* problems are sent back, at most twice per session. It stays silent when no dev server is known or nothing changed. Turn it off with `STRETCHPROOF_GUARD=off`.

### CLI (no AI needed)

```bash
npx playwright install chromium   # once
npx stretchproof scan http://localhost:3000
```

Routes come from `--routes`, your config, or discovery (Next.js, SvelteKit and Astro file routes plus a same-origin crawl, 10 by default).

```bash
stretchproof scan [url]          # terminal report; --format agent|json|md|html; --out dir
stretchproof scan --only <id>    # re-check one issue (exit 0 = fixed)
stretchproof diff before.json after.json
stretchproof baseline            # accept current issues for CI (stretchproof.baseline.json)
stretchproof accept <id> --reason "pull quote bleeds by design"
stretchproof checkpoint save <id> <files...> | restore <id>
```

Exit codes: `0` nothing new at or above `--fail-on` (default `error`), `1` new issues, `2` usage or runtime error. Every run also writes `.stretchproof/last/` (result.json, report.md, report.html, screenshots).

### Config

`stretchproof.config.json` in your project root (all optional):

```json
{
  "baseUrl": "http://localhost:3000",
  "routes": ["/", "/pricing", "/blog/hello-world"],
  "preset": "standard",
  "minWidth": 320,
  "maxWidth": 1920,
  "ignore": ["#intercom-container", ".third-party-widget"],
  "disableRules": ["small-text"],
  "failOn": "error",
  "storageState": "playwright/.auth/user.json"
}
```

Presets: `quick` (≈10 widths, used by the guard), `standard` (device widths, a 40px grid and every breakpoint pair, ≈60), `deep` (8px grid).

### CI

Fail pull requests only on *new* layout breaks. See [docs/CI.md](docs/CI.md) and [examples/github-action.yml](examples/github-action.yml).

## How it works

1. **Breakpoints from your CSS.** The detector reads every `@media` width condition from the page's stylesheets, including Tailwind v4's nested range syntax (`@media (width >= 48rem)`). For each one it adds the widths on both sides of the boundary, so the operator decides the sides: `max-width: 768px` adds 768/769, `min-width: 768px` adds 767/768.
2. **Real mobile emulation.** Below 1024px the page runs in a touch context with mobile viewport behaviour. A missing viewport tag is reported, then neutralised so the other rules measure at the real phone width instead of a shrunken 980px layout.
3. **Deterministic settling.** Reduced motion, finished animations, lazy content scrolled into view, fonts and nearby images loaded, page scale reset, before every measurement. Three consecutive scans of the same build give identical JSON apart from timings.
4. **Measured, not guessed.** Rules run inside the page against bounding boxes, text rects and computed styles. Invisible elements, closed drawers, carousels and scroll containers are handled explicitly.
5. **Identity that survives a fix.** An issue's id comes from its rule, route and DOM structure, not its classes. Editing classes to fix it keeps the id, so `--only` and `diff` can tell "fixed" from "moved".

## Accuracy

- **Benchmark** (`npm run bench`): 19 bugs planted across 4 pages, plus 3 control pages built from patterns that commonly fool checkers (off-canvas drawers, carousels, scroll-wrapped tables, fade-in reveals, ellipsis, line clamp, slim fixed navs). Current result: **19/19 detected, 0 findings on control pages**. These bugs were written by the authors, so treat this as a regression suite, not proof. Real-world bug reports are the most useful contribution you can make.
- **Real site**: on a production Next.js 16 + Tailwind v4 site (10 routes, 62 widths, ~1 minute against the dev server), the final run reported 2 warnings, both genuine WCAG 2.5.8 spacing failures, each with the right source component. That dogfooding removed three sources of noise: cookie banners counted as text overlap, cropped decorative wordmarks counted as clipped text, and one issue per link in a crowded list.

## Limitations

- Chromium only for now. Safari-specific bugs (iOS `100vh`, WebKit flex quirks) are out of reach until WebKit support lands.
- Headless Chromium hides classic scrollbars, so `100vw` overflow that only appears on Windows or Linux desktops is not detected.
- Content that is still fully transparent after settling (some scroll-reveal libraries ignore reduced motion) is invisible to the rules that need visibility. It still counts for `page-overflow`.
- Source hints are ranked guesses, from framework dev metadata or a class and text search. The fix skill confirms them before editing.
- Fonts differ between operating systems, so generate CI baselines in CI.

## Compared to other tools

| | Detects | Fixes | Verifies other widths | Deterministic | Free |
|---|---|---|---|---|---|
| stretchproof | DOM measurement across ~60 widths incl. breakpoint pairs | yes, via Claude Code | re-sweep + diff + revert per fix | yes | yes |
| Screenshot-judging agent skills | 3–4 fixed widths, by eye | some | compare screenshots | no | yes |
| Pixel-diff services (Percy, Chromatic, Applitools) | changes vs a baseline | some (beta) | baseline only | yes | paid |
| impeccable | design quality and AI-look patterns | yes | no width sweep | partly | yes |

stretchproof answers "does the layout break?". [impeccable](https://github.com/pbakaus/impeccable) answers "does it look good?". They work well together.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Adding a rule means one browser-side module, a failing and a passing fixture page, and an entry in [docs/rules.md](docs/rules.md).

## License

MIT
