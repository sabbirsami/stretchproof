# Fix patterns by rule

Prefer the first pattern that fits. Tailwind examples assume v3/v4 defaults; adapt names to the project's breakpoints (the scan prints them).

## page-overflow / content-cut-off — something is wider than the screen

Read the hint first; it names the usual cause.

| Hint | Fix | Tailwind |
|---|---|---|
| `white-space: nowrap keeps text on one line` | Allow wrapping below the failing breakpoint | `whitespace-normal md:whitespace-nowrap` |
| `long unbreakable word` (URLs, emails, compound words) | Let long words break | `break-words` or `[overflow-wrap:anywhere]`; for German compounds also `hyphens-auto` with `lang` set |
| `flex item with min-width: auto` | Let the flex child shrink | `min-w-0` on the child (and `truncate`/`break-words` inside if needed) |
| `grid item; parent grid-template-columns: …px` | Fewer or fluid columns when narrow | `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`, or `grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))]` |
| `min-width: Npx is wider than the viewport` | Remove or scope the min-width | `md:min-w-[600px]` instead of `min-w-[600px]` |
| `img/video/iframe without max-width: 100%` | Constrain media | `max-w-full h-auto` (iframes: `w-full aspect-video`) |
| `table wider than the viewport` | Scroll container around the table | wrapper `overflow-x-auto` (keeps the table readable) |
| `preformatted text (white-space: pre)` | Scroll container or wrap | `overflow-x-auto` on `pre`, or `whitespace-pre-wrap` |
| `table cells use white-space: nowrap` | Keep the table, add a scroll wrapper (or allow wrapping in long cells) | wrapper `overflow-x-auto`; or `whitespace-normal` on text cells |
| `width Npx exceeds its parent` | Fluid width capped at the original | `w-full max-w-[Npx]` instead of `w-[Npx]` |
| `negative horizontal margin` | Scope the bleed to wide screens or contain it | `md:-mx-8`; or add matching padding on the parent |
| `absolutely positioned; check left/right offsets` | Keep it inside the screen when narrow | clamp offsets (`right-0` instead of `-right-12` below md) |
| `element is transformed` | Off-screen state of a drawer or animation | hide closed drawers with `invisible`/`hidden` or make them `fixed`; check the animation's start state |

`count` on an overflow issue means several children overflow together: fix the parent's layout (columns, wrap), not each child.

Never: `overflow-x-hidden` on `html`/`body`/layout wrappers to hide the scroll. That turns `page-overflow` into `content-cut-off` and users lose the content.

## offscreen-left — content starts left of the screen

Usually a negative margin, `left: -…`, or `translateX(-…)` meant for wide screens. Scope it: `md:-ml-12`, or remove it below the breakpoint.

## text-overlap — text drawn on top of other text

Usually absolute positioning or negative margins that assumed a wide layout. Return the element to normal flow when narrow (`static md:absolute`), or stack with `flex-col` and a gap below the breakpoint. Check `leading-*` values under 1 on multi-line headings.

## text-clipped — text cut off by `overflow: hidden`

| Cause | Fix |
|---|---|
| fixed height (`h-24`) on a box whose text wraps more when narrow | `min-h-24` instead of `h-24`, or remove the height below the breakpoint |
| fixed width on a single-line label | allow wrapping, or make the truncation explicit with `truncate` plus a `title` |

Ellipsis, line clamp and ticker rows are reported as info only: they are intentional.

## target-size — taps land on the wrong thing

WCAG 2.5.8 wants 24×24px or 24px of clear spacing; 44×44px is the touch recommendation.

- Enlarge the hit area without changing the look: padding plus negative margin (`p-2 -m-2`), or `min-h-11 min-w-11 inline-flex items-center justify-center` on icon buttons.
- In vertical link lists, add vertical padding to each link (`py-1.5`) rather than gaps between them, so the hit area grows.
- Inline links in sentences are exempt; do not pad them.

## image-distortion — stretched or squashed images

Set one dimension and let the other follow (`h-auto`), or keep both and add `object-cover` (or `object-contain` for logos). With Next.js `<Image fill>`, add `className="object-cover"`.

## viewport-meta

Missing or fixed width: add `<meta name="viewport" content="width=device-width, initial-scale=1">` (Next.js App Router does this by default; check for an overriding `viewport` export). Zoom blocked: remove `maximum-scale` below 2 and `user-scalable=no`.

## fixed-coverage — a fixed layer covers too much of a phone screen

Make the layer shorter on small screens (less copy, smaller padding), dismissible, or non-fixed below the breakpoint. Do not hide legally required notices; shrink them.

## small-text — paragraph text under 12px on phones

Raise it to at least 12px (16px for body copy) below the breakpoint: `text-sm md:text-xs` style inversions are usually the culprit.
