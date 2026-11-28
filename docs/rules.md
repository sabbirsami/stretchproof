# Rules

Every rule runs inside the page at each tested width. Findings for the same element merge into one issue with the width ranges where it fails. Severity decides what fails CI (`--fail-on`, default `error`) and what the guard blocks on (warn and error). Info fails a scan only with `--fail-on info`, and the guard never blocks on it.

Fix patterns for each rule live in [plugin/skills/fix/references/fix-patterns.md](../plugin/skills/fix/references/fix-patterns.md).

## page-overflow — error

**Measures:** the document scrolls horizontally (`scrollWidth > clientWidth`, root not clipping). It reports the cause, not the symptom. The culprit is the outermost element extending past the viewport whose parent does not. Text that spills out of a block box through its text rects counts too (long URLs, emails, SKUs).

**Grouping:** when two or more children of the same flex or grid container overflow together, the container is reported once with `count`, because its layout is the cause.

**Ignores:** content inside a non-root horizontal clip or scroll container (carousels, scroll-wrapped tables). Also fixed-position layers, which never scroll the page.

**Includes invisible elements:** a `visibility: hidden` or transparent element still creates scrolling, so it still counts.

**Hints:** `white-space: nowrap`, long unbreakable words, flex items with `min-width: auto`, grid templates, `min-width` wider than the viewport, unconstrained media, wide tables, preformatted text, transforms, absolute offsets, negative margins.

## content-cut-off — error

**Measures:** visible content partly past the right edge while the root clips horizontal overflow (`overflow-x: hidden` on `html` or `body`). Users cannot scroll to it, so it is lost. It also covers fixed layers that are partly off-screen.

**Ignores:** elements entirely outside the viewport (closed drawers), and fixed layers while the page already scrolls sideways (mobile browsers stretch them; the real culprit is reported as `page-overflow`).

## offscreen-left — error

**Measures:** visible content starting left of the viewport (negative margins, `left`, `translateX`). Nobody can scroll left to reach it.

**Ignores:** elements entirely off-screen to the left, the standard visually-hidden pattern (`left: -9999px`).

## viewport-meta — error / warn (touch widths only)

- **error:** no `<meta name="viewport">`, or one without `width=device-width`. Phones then lay the page out at 980px and shrink it.
- **warn:** `user-scalable=no` or `maximum-scale` below 2, which blocks zoom (WCAG 1.4.4).

After reporting a missing or fixed-width tag, the scanner injects `width=device-width, initial-scale=1`, so every other rule measures what a phone shows once the tag is fixed.

## text-overlap — error

**Measures:** text-node rects of two unrelated visible elements intersecting by at least 30% of the smaller line's height and 4px of width. Only the glyph core band of each line is compared (22% inset top and bottom), so tight leading does not count.

**Ignores:** text under an effective opacity of 0.35 (decorative watermarks), `aria-hidden` text, text clipped away by an overflow-hiding ancestor, and pairs where one element sits in a fixed layer and the other does not (a cookie banner over page copy is an overlay; see `fixed-coverage`).

## text-clipped — warn / info

**Measures:** a box with `overflow: hidden|clip` whose descendant text extends past its padding box by more than a quarter of a line.

- **info** when intentional: `text-overflow: ellipsis`, `-webkit-line-clamp`, or a nowrap row more than 1.5× its width (tickers).
- Ignores form controls, invisible content, `aria-hidden` text (cropped decorative wordmarks) and collapsed containers.
- Reports the innermost clipping container.

## target-size — warn / info (WCAG 2.5.8)

**Measures:** interactive elements (links, buttons, inputs, ARIA widget roles), using the outermost one when they nest.

- **warn:** smaller than 24×24px **and** a 24px circle centred on it intersects another target or another undersized target's circle. Checked at every width.
- **info:** under 44px on touch widths (advisory).
- **Exceptions:** inline links inside a sentence, unstyled native checkboxes and radios (user-agent controls), disabled or `inert` elements.
- **Grouping:** crowded targets in the same list (`ul`, `ol`, `nav`, menus, tab lists) are reported once on the list.

## image-distortion — warn

**Measures:** raster images with `object-fit: fill` whose rendered content box ratio differs from the natural ratio by more than 5%.

**Ignores:** SVG (its `preserveAspectRatio` letterboxes instead of stretching), images that have not loaded, images under 24px.

## fixed-coverage — warn (touch widths only)

**Measures:** outermost fixed layers covering 35–90% of the viewport height and at least half its width, that are actually on top (hit-tested at three points).

**Ignores:** full-screen overlays (over 90%, typically intentional modals), negative z-index or `pointer-events: none` layers, layers without content.

## small-text — warn (touch widths only)

**Measures:** elements with at least 30 characters of their own text under 12px. Short labels and badges are not body text.

## Adding a rule

1. Add `src/browser/rules/<rule>.ts` exporting `(ctx: Ctx) => RawFinding[]`, and register it in `src/browser/measure.ts`.
2. Add the id to `RuleId` in `src/shared/types.ts` and `ALL_RULES` in `src/config/load.ts`.
3. Add failing and passing fixture pages under `test/fixtures/` and tests in `test/rules-*.test.ts`. The clean fixture must stay free of warnings.
4. Document it here, with its severity and exceptions, and add fix patterns.
5. Run `npm run bench`: recall must stay at or above 90% with zero control-page findings.
