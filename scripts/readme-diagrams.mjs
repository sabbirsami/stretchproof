// Renders the README's three diagrams (guard, fix loop, pipeline) to PNG in docs/assets/readme/.
// They were Mermaid blocks, which GitHub draws but npmjs.com shows as raw code, so the README ships them
// as images that look the same everywhere. Same look as the other README images: dark green ground,
// lime accent, square corners, Inter Tight (embedded from src/shared/fonts.ts).
//
//   node scripts/readme-diagrams.mjs        (needs Playwright's Chromium: npx playwright install chromium)
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = (name) => `${root}docs/assets/readme/${name}`;

// ---- tokens -------------------------------------------------------------------------------------
const C = {
  ink: '#f1f6ea', // primary text
  muted: '#a9bda3', // secondary text
  faint: 'rgba(214, 245, 190, 0.28)', // box outlines, lifelines
  lime: '#dbff83',
  red: '#f0705a',
  box: 'rgba(4, 18, 5, 0.55)',
  mono: "'SF Mono', ui-monospace, Menlo, Consolas, monospace",
};

const fontsTs = await readFile(`${root}src/shared/fonts.ts`, 'utf8');
const fontFaces = [400, 500, 600]
  .map((w) => {
    const b64 = fontsTs.match(new RegExp(`${w}: "([^"]+)"`))?.[1];
    if (!b64) throw new Error(`Inter Tight ${w} not found in src/shared/fonts.ts`);
    return `@font-face{font-family:'Inter Tight';font-weight:${w};src:url(data:font/woff2;base64,${b64}) format('woff2')}`;
  })
  .join('\n');

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---- SVG helpers --------------------------------------------------------------------------------
const defs = `
  <defs>
    <marker id="a-ink" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${C.ink}"/></marker>
    <marker id="a-lime" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${C.lime}"/></marker>
    <marker id="a-red" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${C.red}"/></marker>
    <marker id="a-muted" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${C.muted}"/></marker>
    <radialGradient id="glow" cx="0.85" cy="1.05" r="0.6"><stop offset="0" stop-color="#6f9a2a" stop-opacity="0.45"/><stop offset="1" stop-color="#6f9a2a" stop-opacity="0"/></radialGradient>
    <pattern id="hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="10" stroke="${C.red}" stroke-opacity="0.35" stroke-width="3"/></pattern>
  </defs>`;

const ground = (w, h) => `
  <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d5418"/><stop offset="0.45" stop-color="#0f300d"/><stop offset="1" stop-color="#071a07"/></linearGradient>
  <rect width="${w}" height="${h}" fill="url(#bg)"/><rect width="${w}" height="${h}" fill="url(#glow)"/>`;

/** Multi-line text; lines is an array of strings. */
function text(x, y, lines, { size = 17, weight = 400, fill = C.ink, anchor = 'middle', mono = false, lh = 1.3 } = {}) {
  const fam = mono ? C.mono : "'Inter Tight'";
  const arr = Array.isArray(lines) ? lines : [lines];
  const y0 = y - ((arr.length - 1) * size * lh) / 2;
  return arr
    .map(
      (l, i) =>
        `<text x="${x}" y="${y0 + i * size * lh}" font-family="${fam}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" dominant-baseline="central">${esc(l)}</text>`,
    )
    .join('');
}

function box(x, y, w, h, lines, { stroke = C.faint, fill = C.box, color = C.ink, size = 17, weight = 500, mono = false, sw = 1.5, dash = '' } = {}) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${dash ? `stroke-dasharray="${dash}"` : ''}/>${text(x + w / 2, y + h / 2, lines, { size, weight, fill: color, mono })}`;
}

/** Pill-shaped label (the README images use pills for tags). */
function pill(cx, cy, label, { fill = '#2a3d14', color = C.lime, size = 14, mono = true, pad = 14 } = {}) {
  const w = label.length * size * (mono ? 0.62 : 0.5) + pad * 2;
  const h = size * 2;
  return `<rect x="${cx - w / 2}" y="${cy - h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="${fill}"/>${text(cx, cy, label, { size, fill: color, mono })}`;
}

const line = (d, { color = C.ink, marker = 'a-ink', dash = '', sw = 1.8 } = {}) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${sw}" ${dash ? `stroke-dasharray="${dash}"` : ''} ${marker ? `marker-end="url(#${marker})"` : ''}/>`;

// ---- 1. the guard (sequence) --------------------------------------------------------------------
function guard() {
  const W = 1280, H = 740;
  const lanes = [
    { x: 170, label: 'You' },
    { x: 490, label: 'AI agent' },
    { x: 810, label: 'stretchproof guard', accent: true },
    { x: 1110, label: 'Local dev server' },
  ];
  let s = ground(W, H);
  for (const l of lanes) {
    s += `<line x1="${l.x}" y1="104" x2="${l.x}" y2="${H - 40}" stroke="${C.faint}" stroke-width="1.5" stroke-dasharray="4 6"/>`;
    s += box(l.x - 120, 44, 240, 60, l.label, {
      stroke: l.accent ? C.lime : C.faint,
      color: l.accent ? C.lime : C.ink,
      size: 19,
      weight: 600,
      sw: l.accent ? 2 : 1.5,
    });
  }
  const [you, agent, guardX, site] = lanes.map((l) => l.x);
  // note: session start
  s += box(guardX - 150, 132, site - guardX + 300, 48, 'Session start: a quick baseline of up to four routes', {
    fill: 'rgba(219,255,131,0.10)', stroke: 'rgba(219,255,131,0.45)', color: C.lime, size: 16, weight: 500,
  });
  const msg = (x1, x2, y, label, opts = {}) =>
    line(`M${x1 + (x2 > x1 ? 6 : -6)} ${y}H${x2 + (x2 > x1 ? -8 : 8)}`, opts) +
    text((x1 + x2) / 2, y - 18, label, { size: 16, fill: opts.labelColor ?? C.ink, mono: opts.mono });
  const self = (x, y, label, opts = {}) =>
    line(`M${x + 6} ${y - 14}H${x + 56}V${y + 14}H${x + 10}`, opts) +
    text(x + 70, y, label, { size: 16, anchor: 'start', fill: opts.labelColor ?? C.ink });

  s += msg(you, agent, 232, '“Make the pricing cards wider”');
  s += self(agent, 290, 'Edits UI files');
  s += msg(agent, guardX, 360, 'About to end the turn');
  s += msg(guardX, site, 420, 'Re-checks the affected routes at key widths', { color: C.lime, marker: 'a-lime', labelColor: C.lime });

  // alt frame
  const fx = agent - 110, fw = guardX - agent + 380, fy = 462, fh = 236;
  s += `<rect x="${fx}" y="${fy}" width="${fw}" height="${fh}" fill="rgba(0,0,0,0.12)" stroke="${C.faint}" stroke-width="1.5"/>`;
  s += pill(fx + 30, fy, 'alt', { size: 13 });
  s += text(guardX + 22, fy + 26, 'The edits introduced a break', { size: 15, anchor: 'start', fill: C.red, weight: 500 });
  s += msg(guardX, agent, 530, 'Blocks, with only the new issues', { color: C.red, marker: 'a-red', dash: '7 6', labelColor: C.red });
  s += self(agent, 590, 'Fixes them, then tries to finish again');
  s += `<line x1="${fx}" y1="626" x2="${fx + fw}" y2="626" stroke="${C.faint}" stroke-width="1.5" stroke-dasharray="6 6"/>`;
  s += text(guardX + 22, 648, 'Nothing new', { size: 15, anchor: 'start', fill: C.lime, weight: 500 });
  s += msg(guardX, agent, 680, 'Lets the turn end', { color: C.lime, marker: 'a-lime', dash: '7 6', labelColor: C.lime });
  return { W, H, svg: s };
}

// ---- 2. the fix loop (flowchart) ----------------------------------------------------------------
function fixLoop() {
  const W = 1280, H = 530;
  let s = ground(W, H);
  const y = 120, h = 92;
  const n1 = { x: 40, w: 200 }, n2 = { x: 290, w: 200 }, n3 = { x: 540, w: 160 };
  const d1 = { x: 760, w: 190 }, d2 = { x: 1010, w: 230 };
  const cy = y + h / 2;
  s += box(n1.x, y, n1.w, h, ['Scan every route,', 'checkpoint start'], { size: 19 });
  s += box(n2.x, y, n2.w, h, ['checkpoint save', 'for one root cause'], { size: 19 });
  s += box(n3.x, y, n3.w, h, 'Minimal edit', { size: 19 });
  // decisions: lime outline, mono label
  s += box(d1.x, y, d1.w, h, 'scan --only id', { stroke: C.lime, color: C.lime, mono: true, size: 19, sw: 2 });
  s += box(d2.x, y, d2.w, h, ['Re-scan every', 'route and diff'], { stroke: C.lime, color: C.lime, sw: 2, size: 19 });
  s += line(`M${n1.x + n1.w} ${cy}H${n2.x - 4}`);
  s += line(`M${n2.x + n2.w} ${cy}H${n3.x - 4}`);
  s += line(`M${n3.x + n3.w} ${cy}H${d1.x - 4}`);
  s += line(`M${d1.x + d1.w} ${cy}H${d2.x - 4}`, { color: C.lime, marker: 'a-lime' });
  s += text((d1.x + d1.w + d2.x) / 2, cy - 18, 'FIXED', { size: 15, mono: true, fill: C.lime });
  // retry loop above: d1 -> n3
  const n3c = n3.x + n3.w / 2, d1c = d1.x + d1.w / 2;
  s += line(`M${d1c} ${y}V${y - 60}H${n3c}V${y - 4}`, { color: C.muted, marker: 'a-muted' });
  s += pill((n3c + d1c) / 2, y - 60, 'STILL FAILING · up to 3 tries', { size: 15, fill: '#1c2a12', color: C.ink });

  // bottom row
  const by = 330, bh = 84;
  const restore = { x: 640, w: 260 }, keep = { x: 1030, w: 210 };
  s += box(restore.x, by, restore.w, bh, 'Restore the checkpoint', { size: 19, stroke: C.red, color: C.red, fill: 'url(#hatch)', sw: 2 });
  s += box(keep.x, by, keep.w, bh, 'Keep the fix', { size: 19, stroke: C.lime, color: '#0b1f08', fill: C.lime, weight: 600, sw: 2 });
  const rc = restore.x + restore.w / 2, d2c = d2.x + d2.w / 2;
  // d1 -> restore (still failing after 3 tries)
  s += line(`M${d1c} ${y + h}V${by - 4}`, { color: C.red, marker: 'a-red' });
  s += text(d1c - 14, (y + h + by) / 2, ['still failing', 'after 3 tries'], { size: 17, anchor: 'end', fill: C.red });
  // d2 -> restore (new issue)
  s += line(`M${d2.x + 40} ${y + h}V${by - 40}H${restore.x + restore.w - 40}V${by - 4}`, { color: C.red, marker: 'a-red' });
  s += text(d2.x + 26, y + h + 34, ['NEW issue or', 'BROKEN route'], { size: 17, anchor: 'end', fill: C.red, mono: true });
  // d2 -> keep (nothing new)
  s += line(`M${d2c + 30} ${y + h}V${by - 4}`, { color: C.lime, marker: 'a-lime' });
  s += text(d2c + 42, (y + h + by) / 2 + 22, 'nothing new', { size: 17, anchor: 'start', fill: C.lime });
  // next root cause: keep & restore -> n2 (dashed, along the bottom)
  const loopY = 475, n2c = n2.x + n2.w / 2;
  s += `<path d="M${keep.x + keep.w / 2} ${by + bh}V${loopY}H${n2c}" fill="none" stroke="${C.muted}" stroke-width="1.8" stroke-dasharray="6 6"/>`;
  s += `<path d="M${rc} ${by + bh}V${loopY}" fill="none" stroke="${C.muted}" stroke-width="1.8" stroke-dasharray="6 6"/>`;
  s += line(`M${n2c} ${loopY}V${y + h + 4}`, { color: C.muted, marker: 'a-muted', dash: '6 6' });
  s += pill((n2c + rc) / 2, loopY, 'next root cause', { size: 15, fill: '#1c2a12', color: C.ink });
  return { W, H, svg: s };
}

// ---- 3. how it works (pipeline) -----------------------------------------------------------------
function pipeline() {
  const W = 1280, H = 390;
  let s = ground(W, H);
  const steps = [
    ['Plan widths from', 'CSS breakpoints', '768px → 767, 768'],
    ['Resize', 'and settle', 'fonts · lazy content'],
    ['Measure the', 'real DOM', 'boxes · text · styles'],
    ['Merge by', 'root cause', 'one issue + its file'],
    ['Report', '', 'terminal · JSON · HTML'],
  ];
  const gap = 30, x0 = 40, w = (W - x0 * 2 - gap * 4) / 5, y = 50, h = 220;
  steps.forEach(([a, b, detail], i) => {
    const x = x0 + i * (w + gap);
    const last = i === steps.length - 1;
    s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${last ? 'rgba(219,255,131,0.10)' : C.box}" stroke="${last ? C.lime : C.faint}" stroke-width="${last ? 2 : 1.5}"/>`;
    s += text(x + 20, y + 38, String(i + 1).padStart(2, '0'), { size: 15, anchor: 'start', mono: true, fill: C.lime });
    s += text(x + 20, y + 104, b ? [a, b] : [a], { size: 20, weight: 600, anchor: 'start', lh: 1.25 });
    s += `<line x1="${x + 20}" y1="${y + h - 62}" x2="${x + w - 20}" y2="${y + h - 64}" stroke="${C.faint}" stroke-width="1"/>`;
    s += text(x + 20, y + h - 32, detail, { size: 12.5, anchor: 'start', mono: true, fill: C.muted });
    if (!last) s += line(`M${x + w + 6} ${y + h / 2}H${x + w + gap - 6}`, { color: C.lime, marker: 'a-lime' });
  });
  // the width ruler from the banner, under the cards
  const ry = 320, rx1 = x0, rx2 = W - x0;
  s += `<line x1="${rx1}" y1="${ry}" x2="${rx2}" y2="${ry}" stroke="${C.faint}" stroke-width="1.5"/>`;
  for (let i = 0; i <= 40; i++) {
    const tx = rx1 + ((rx2 - rx1) * i) / 40;
    s += `<line x1="${tx}" y1="${ry - (i % 10 ? 4 : 9)}" x2="${tx}" y2="${ry + (i % 10 ? 4 : 9)}" stroke="${i % 10 ? C.faint : C.lime}" stroke-width="1.5"/>`;
  }
  s += text(rx1, ry + 24, '320', { size: 13, anchor: 'start', mono: true, fill: C.muted });
  s += text(rx2, ry + 24, '1920px', { size: 13, anchor: 'end', mono: true, fill: C.muted });
  s += text(W / 2, ry + 24, 'about 60 widths per page', { size: 13, mono: true, fill: C.muted });
  return { W, H, svg: s };
}

// ---- render -------------------------------------------------------------------------------------
const diagrams = [
  ['diagram-guard.png', guard()],
  ['diagram-fix-loop.png', fixLoop()],
  ['diagram-pipeline.png', pipeline()],
];
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1280, height: 800 } });
for (const [file, { W, H, svg }] of diagrams) {
  await page.setViewportSize({ width: W, height: H });
  await page.setContent(
    `<!doctype html><meta charset="utf-8"><style>${fontFaces}html,body{margin:0;background:#071a07}</style>` +
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs}${svg}</svg>`,
  );
  await page.evaluate(() => document.fonts.ready);
  await page.locator('svg').screenshot({ path: out(file) });
  console.log(`wrote docs/assets/readme/${file} (${W * 2}×${H * 2})`);
}
await browser.close();
