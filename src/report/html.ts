import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ScanResult, Severity } from '../types.ts';
import { INTER_TIGHT } from '../shared/fonts.ts';
import { coverage, groupIssues, type IssueGroup, partialText, rangeText, sourceText } from './group.ts';

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

const LABEL: Record<Severity, string> = { error: 'Error', warn: 'Warning', info: 'Note' };
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "4 errors, 3 warnings and 6 notes", leaving out the zeros. */
function tally(r: ScanResult): string {
  const parts = [
    r.summary.error ? plural(r.summary.error, 'error') : '',
    r.summary.warn ? plural(r.summary.warn, 'warning') : '',
    r.summary.info ? plural(r.summary.info, 'note') : '',
  ].filter(Boolean);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] ?? '';
}

/** Tablet and laptop widths marked on every axis, so a range reads as "phones" or "desktops" at a glance. */
const MARKS = [768, 1280];

const scale = ([min, max]: [number, number]) => (w: number) => ((w - min) / (max - min)) * 100;

function segments(ranges: Array<[number, number]>, range: [number, number]): string {
  const pct = scale(range);
  return ranges.map(([a, b]) => `<span style="left:${pct(a).toFixed(2)}%;width:${Math.max(pct(b) - pct(a), 0.5).toFixed(2)}%"></span>`).join('');
}

function axis(range: [number, number]): string {
  const [min, max] = range;
  const pct = scale(range);
  const marks = MARKS.filter((w) => w - min > (max - min) * 0.06 && max - w > (max - min) * 0.06)
    .map((w) => `<span style="left:${pct(w).toFixed(2)}%">${w}</span>`)
    .join('');
  return `<div class="marks"><span class="end">${min}</span>${marks}<span class="end">${max}px</span></div>`;
}

/** A width ruler from min to max with the failing ranges laid on it. */
function ruler(ranges: Array<[number, number]>, range: [number, number]): string {
  const [min, max] = range;
  const pct = scale(range);
  const ticks: string[] = [];
  for (let w = Math.ceil(min / 80) * 80; w < max; w += 80) if (w > min) ticks.push(`<i style="left:${pct(w).toFixed(2)}%"></i>`);
  return `<div class="ruler" aria-hidden="true"><div class="track">${segments(ranges, range)}</div><div class="ticks">${ticks.join('')}</div>${axis(range)}</div>`;
}

/** Every listed issue as one line on the same width axis: where the page breaks, at a glance. */
function overview(groups: IssueGroup[], range: [number, number]): string {
  if (!groups.length) return '';
  const max = 24;
  const rows = groups
    .slice(0, max)
    .map(({ issue: i }) => `<div class="line ${i.severity}" title="${esc(`${i.rule} · ${rangeText(i.ranges)}`)}">${segments(i.ranges, range)}</div>`)
    .join('');
  const more = groups.length > max ? `<p class="more">+ ${groups.length - max} more</p>` : '';
  const pct = scale(range);
  const guides = MARKS.filter((w) => w > range[0] && w < range[1]).map((w) => `<i style="left:${pct(w).toFixed(2)}%"></i>`).join('');
  return `<section class="where" aria-label="Where it breaks"><h2>Where it breaks</h2><div class="plot" aria-hidden="true">${guides}${rows}</div>${axis(range)}${more}</section>`;
}

const fontFaces = ([400, 500, 600] as const)
  .map((w) => `@font-face{font-family:"Inter Tight";font-weight:${w};font-display:block;src:url(data:font/woff2;base64,${INTER_TIGHT[w]}) format("woff2")}`)
  .join('\n');

/** Brand mark: a width being stretched between two edges. */
const MARK = `<svg viewBox="0 0 24 16" width="22" height="15" aria-hidden="true"><path d="M1.5 1v14M22.5 1v14" stroke="currentColor" stroke-width="2" stroke-linecap="square"/><path d="M5.5 8h13M9 4.5 5.5 8 9 11.5M15 4.5 18.5 8 15 11.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square"/></svg>`;

export function renderHtml(r: ScanResult, opts: { min?: Severity; screenshotDir?: string } = {}): string {
  const groups = groupIssues(r.issues, opts.min ?? 'warn');
  const shot = (route: string, width: number, file?: string) => {
    if (!file || !opts.screenshotDir) return '';
    const path = join(opts.screenshotDir, file);
    if (!existsSync(path)) return '';
    return `<figure class="shot"><figcaption><i></i><i></i><i></i><span>${esc(route)}</span><b>${width}px</b></figcaption><img loading="lazy" alt="" src="data:image/jpeg;base64,${readFileSync(path).toString('base64')}"></figure>`;
  };
  const cards = groups
    .map(({ issue: i, routes }) => {
      const src = sourceText(i);
      return `<article class="issue ${i.severity}">
<div class="body">
<header><span class="sev">${LABEL[i.severity]}</span><code class="rule">${esc(i.rule)}</code><span class="route">${esc(routes.join(', '))}</span></header>
<h3>${esc(i.message)}</h3>
<p class="range"><b>${esc(rangeText(i.ranges))}</b>${i.breakpoint ? `<span>${esc(i.breakpoint)}</span>` : ''}</p>
${ruler(i.ranges, r.range)}
<dl><dt>Element</dt><dd><code>${esc(i.selector)}</code></dd>
${i.text ? `<dt>Text</dt><dd>${esc(i.text.slice(0, 100))}</dd>` : ''}
${i.hints.length ? `<dt>Hint</dt><dd>${esc(i.hints[0])}</dd>` : ''}
${src ? `<dt>Source</dt><dd><code>${esc(src)}</code></dd>` : ''}
<dt>ID</dt><dd><code>${esc(i.fingerprint)}</code></dd></dl>
</div>
${shot(i.route, i.worstWidth, i.screenshot)}
</article>`;
    })
    .join('\n');
  const failed = r.routes.filter((x) => x.error).map((x) => `<li><code>${esc(x.route)}</code><span>${esc(x.error!)}</span></li>`).join('');
  const total = r.summary.error + r.summary.warn + r.summary.info;
  const widths = `${r.summary.widths} widths`;
  const partial = coverage(r).failed > 0;
  const headline = total ? `${esc(tally(r))} <em>across ${widths}.</em>` : partial ? `${esc(partialText(r))} <em>across ${widths}.</em>` : `No layout problems found <em>across ${widths}.</em>`;
  const scanned = partial ? ' on the routes that were scanned' : '';
  const hidden = total && !groups.length ? `<p class="empty">No errors or warnings${scanned}. Pass <code>--min info</code> to list the notes.</p>` : '';
  const clean = partial ? `<p class="empty">${esc(partialText(r))}. Re-scan the routes listed above.</p>` : '<p class="ok">No layout problems found.</p>';

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Responsive check · ${esc(r.baseUrl)}</title>
<style>
${fontFaces}
:root{
  --font:"Inter Tight","Inter",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;
  --mono:ui-monospace,"SF Mono",SFMono-Regular,Menlo,Consolas,monospace;
  --lime:#dbff83;--green:#3f9a1c;--ink:#0b130b;
  --paper:#f5f7f2;--text:#0d140c;--muted:#566051;--line:#dde3d6;--track:#e3e8dc;--tick:#b9c2ae;--frame:#ccd4c3;--bar:#e9ede4;
  --err:#c8281b;--warn:#a54d07;--info:#0b6d86;
  --err-bg:rgba(209,41,27,.1);--warn-bg:rgba(196,98,10,.12);--info-bg:rgba(14,116,144,.1);
  /* the ink panel */
  --p-text:#eef5ea;--p-muted:#9fb19a;--p-line:#223322;--p-err:#ff6b5b;--p-warn:#ffb547;--p-info:#5cc8e0;
}
@media (prefers-color-scheme:dark){:root{
  --paper:#0f1a10;--text:#ecf2e8;--muted:#9eab98;--line:#213321;--track:#1f311f;--tick:#45603f;--frame:#2b412b;--bar:#172617;
  --err:#ff7b6b;--warn:#f0a54a;--info:#56c2db;
  --err-bg:rgba(255,107,91,.14);--warn-bg:rgba(255,181,71,.14);--info-bg:rgba(92,200,224,.14);
}}
*{box-sizing:border-box}
html{background:var(--paper);scrollbar-color:var(--tick) transparent}
body{margin:0;background:var(--paper);color:var(--text);font:400 15px/1.5 var(--font);-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
::selection{background:var(--lime);color:#0b130b}
code{font:12.5px/1.5 var(--mono)}

.page{display:grid;grid-template-columns:minmax(300px,360px) minmax(0,1fr);min-height:100vh}

/* ink panel: what was checked and where it breaks */
.panel{background:var(--ink);color:var(--p-text);padding:28px 32px 36px}
.panel>div{position:sticky;top:28px}
.brand{display:flex;align-items:center;gap:10px;font-size:17px;font-weight:500;letter-spacing:-.01em}
.brand svg{color:var(--lime);flex:none}
.chip{display:inline-block;margin-top:44px;background:var(--lime);color:#0b130b;font-size:12.5px;font-weight:500;line-height:1;padding:7px 12px 6px;border-radius:999px}
h1{margin:16px 0 0;font-size:31px;line-height:1.12;font-weight:400;letter-spacing:-.015em;text-wrap:balance}
h1 em{font-style:normal;color:var(--lime)}
.facts{margin:24px 0 0;display:grid;grid-template-columns:max-content minmax(0,1fr);gap:7px 16px;font-size:13.5px;font-variant-numeric:tabular-nums}
.facts dt{color:var(--p-muted)}.facts dd{margin:0;overflow-wrap:anywhere}
.where{margin-top:30px;padding-top:22px;border-top:1px solid var(--p-line)}
.where h2{margin:0 0 14px;font-size:13.5px;font-weight:500;color:var(--p-muted)}
.plot{position:relative;display:grid;gap:5px;padding:2px 0}
.plot>i{position:absolute;top:0;bottom:0;width:1px;background:var(--p-line)}
.line{position:relative;height:4px}
.line span{position:absolute;top:0;bottom:0;background:var(--p-err)}
.line.warn span{background:var(--p-warn)}.line.info span{background:var(--p-info)}
.where .marks{color:var(--p-muted);margin-top:8px}
.more{margin:8px 0 0;font-size:12px;color:var(--p-muted)}

/* issues */
main{padding:12px 48px 72px;min-width:0;container-type:inline-size}
.issue{display:grid;gap:22px 32px;padding:32px 0 34px;border-bottom:1px solid var(--line);overflow-wrap:anywhere}
@container (min-width:720px){.issue:has(.shot){grid-template-columns:minmax(0,1fr) minmax(260px,38%)}}
.issue header{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px}
.sev{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:500;line-height:1;padding:6px 10px 5px 9px;border-radius:999px}
.sev::before{content:"";width:6px;height:6px;border-radius:999px;background:currentColor}
.error .sev{color:var(--err);background:var(--err-bg)}.warn .sev{color:var(--warn);background:var(--warn-bg)}.info .sev{color:var(--info);background:var(--info-bg)}
.rule{font-size:13px}
.route{font-size:13px;color:var(--muted)}
h3{margin:14px 0 0;font-size:20px;line-height:1.3;font-weight:500;letter-spacing:-.01em;text-wrap:pretty}
.range{margin:16px 0 8px;display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;font-size:13px;font-variant-numeric:tabular-nums}
.range b{font-weight:600}.error .range b{color:var(--err)}.warn .range b{color:var(--warn)}.info .range b{color:var(--info)}
.range span{color:var(--muted)}

.ruler{max-width:560px}
.track{position:relative;height:8px;background:var(--track)}
.track span{position:absolute;top:0;bottom:0;background:var(--err)}
.warn .track span{background:var(--warn)}.info .track span{background:var(--info)}
.ticks{position:relative;height:6px;border-inline:1px solid var(--tick)}
.ticks i{position:absolute;top:0;width:1px;height:4px;background:var(--tick)}
.marks{position:relative;height:16px;margin-top:2px;font-size:11px;line-height:16px;color:var(--muted);font-variant-numeric:tabular-nums}
.marks span{position:absolute;top:0;transform:translateX(-50%)}
.marks .end{transform:none;left:0}.marks .end:last-child{left:auto;right:0}

.issue dl{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:6px 18px;margin:20px 0 0;font-size:14px}
.issue dt{color:var(--muted)}.issue dd{margin:0}

/* screenshot in a plain square browser frame */
.shot{margin:0;align-self:start;border:1px solid var(--frame);background:var(--bar)}
.shot figcaption{display:flex;align-items:center;gap:5px;height:28px;padding:0 10px;border-bottom:1px solid var(--frame);font-size:11.5px;color:var(--muted);font-variant-numeric:tabular-nums}
.shot figcaption i{width:7px;height:7px;border-radius:999px;background:var(--tick)}
.shot figcaption span{margin-left:8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.shot figcaption b{margin-left:auto;font-weight:600;color:var(--text)}
.shot img{display:block;width:100%;height:auto}

.notice{margin:28px 0 0;padding:0 0 26px;border-bottom:1px solid var(--line)}
.notice h3{margin:12px 0 10px;font-size:17px}
.notice ul{margin:0;padding:0;list-style:none;display:grid;gap:6px;font-size:14px}
.notice li{display:flex;flex-wrap:wrap;gap:4px 12px}.notice li span{color:var(--muted)}
.notice .sev{color:var(--text);background:var(--line)}
.empty{margin:40px 0 0;font-size:16px;color:var(--muted)}
.ok{margin:40px 0 0;font-size:20px;font-weight:500;color:var(--green)}
@media (prefers-color-scheme:dark){.ok{color:var(--lime)}}

@media (max-width:900px){
  .page{grid-template-columns:minmax(0,1fr)}
  .panel{padding:20px 16px 26px}.panel>div{position:static}
  .chip{margin-top:28px}
  h1{font-size:28px}
  main{padding:4px 16px 56px}
}
@media (max-width:560px){
  .issue{padding:26px 0 28px}
  h3{font-size:18px}
  .issue dl{grid-template-columns:minmax(0,1fr);gap:0}.issue dt{margin-top:8px}
}
@media print{.panel{-webkit-print-color-adjust:exact;print-color-adjust:exact}.panel>div{position:static}.issue{break-inside:avoid}}
</style></head><body><div class="page">
<aside class="panel"><div>
<span class="brand">${MARK}stretchproof</span>
<span class="chip">Responsive layout check</span>
<h1>${headline}</h1>
<dl class="facts"><dt>Site</dt><dd>${esc(r.baseUrl)}</dd><dt>Routes</dt><dd>${r.summary.routes}</dd><dt>Widths</dt><dd>${r.summary.widths}, ${r.range[0]}–${r.range[1]}px</dd><dt>Checked</dt><dd>${esc(r.startedAt.slice(0, 10))}, stretchproof ${esc(r.tool.version)}</dd></dl>
${overview(groups, r.range)}
</div></aside>
<main>
${failed ? `<section class="notice"><span class="sev">Not scanned</span><h3>Routes that could not be scanned</h3><ul>${failed}</ul></section>` : ''}
${cards || hidden || clean}
</main>
</div></body></html>
`;
}
