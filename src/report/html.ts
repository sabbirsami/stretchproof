import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ScanResult, Severity } from '../types.ts';
import { groupIssues, rangeText, sourceText, widthSpan } from './group.ts';

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

/** Bar from min to max width with the failing ranges highlighted. */
function rangeBar(ranges: Array<[number, number]>, [min, max]: [number, number]): string {
  const pct = (w: number) => ((w - min) / (max - min)) * 100;
  const segs = ranges
    .map(([a, b]) => `<span style="left:${pct(a).toFixed(2)}%;width:${Math.max(pct(b) - pct(a), 0.6).toFixed(2)}%"></span>`)
    .join('');
  return `<div class="bar" aria-hidden="true">${segs}</div><div class="axis"><span>${min}px</span><span>${max}px</span></div>`;
}

export function renderHtml(r: ScanResult, opts: { min?: Severity; screenshotDir?: string } = {}): string {
  const groups = groupIssues(r.issues, opts.min ?? 'warn');
  const shot = (file?: string) => {
    if (!file || !opts.screenshotDir) return '';
    const path = join(opts.screenshotDir, file);
    if (!existsSync(path)) return '';
    return `<img loading="lazy" alt="" src="data:image/jpeg;base64,${readFileSync(path).toString('base64')}">`;
  };
  const cards = groups
    .map(({ issue: i, routes }) => {
      const src = sourceText(i);
      return `<article class="card ${i.severity}">
<header><span class="chip">${i.severity}</span><code>${esc(i.rule)}</code><span class="where">${esc(routes.join(', '))}</span></header>
<p class="msg">${esc(i.message)}</p>
<p class="range">${esc(rangeText(i.ranges))}${i.breakpoint ? ` · ${esc(i.breakpoint)}` : ''}</p>
${rangeBar(i.ranges, r.range)}
<dl><dt>Element</dt><dd><code>${esc(i.selector)}</code></dd>
${i.text ? `<dt>Text</dt><dd>${esc(i.text.slice(0, 100))}</dd>` : ''}
${i.hints.length ? `<dt>Hint</dt><dd>${esc(i.hints[0])}</dd>` : ''}
${src ? `<dt>Source</dt><dd><code>${esc(src)}</code></dd>` : ''}
<dt>ID</dt><dd><code>${esc(i.fingerprint)}</code></dd></dl>
${shot(i.screenshot)}
</article>`;
    })
    .join('\n');
  const failed = r.routes.filter((x) => x.error).map((x) => `<li><code>${esc(x.route)}</code>: ${esc(x.error!)}</li>`).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Responsive check · ${esc(r.baseUrl)}</title>
<style>
:root{--bg:#fafaf9;--fg:#1c1917;--muted:#78716c;--card:#fff;--line:#e7e5e4;--err:#dc2626;--warn:#d97706;--info:#0891b2;--ok:#16a34a}
@media (prefers-color-scheme:dark){:root{--bg:#1c1917;--fg:#f5f5f4;--muted:#a8a29e;--card:#292524;--line:#44403c}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,-apple-system,sans-serif}
main{max-width:920px;margin:0 auto;padding:32px 16px}h1{font-size:24px;margin:0 0 4px}.sub{color:var(--muted);margin:0 0 24px}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:24px}.stat{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 16px}
.stat b{display:block;font-size:26px}.stat.e b{color:var(--err)}.stat.w b{color:var(--warn)}.stat.i b{color:var(--info)}
.card{background:var(--card);border:1px solid var(--line);border-left:4px solid var(--info);border-radius:10px;padding:16px;margin:0 0 16px;overflow-wrap:anywhere}
.card.error{border-left-color:var(--err)}.card.warn{border-left-color:var(--warn)}
.card header{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.chip{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.04em}
.error .chip{color:var(--err)}.warn .chip{color:var(--warn)}.info .chip{color:var(--info)}.where{color:var(--muted);font-size:13px}
.msg{font-weight:600;margin:8px 0 2px}.range{margin:0 0 8px;color:var(--muted);font-size:13px}
.bar{position:relative;height:8px;background:var(--line);border-radius:4px}.bar span{position:absolute;top:0;bottom:0;background:var(--err);border-radius:4px}
.warn .bar span{background:var(--warn)}.info .bar span{background:var(--info)}.axis{display:flex;justify-content:space-between;font-size:11px;color:var(--muted);margin-bottom:8px}
dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 12px;margin:8px 0 0;font-size:14px}dt{color:var(--muted)}dd{margin:0}
code{font:13px ui-monospace,SFMono-Regular,Menlo,monospace}img{display:block;max-width:100%;height:auto;margin-top:12px;border:1px solid var(--line);border-radius:6px}
.ok{color:var(--ok);font-weight:700;font-size:18px}
</style></head><body><main>
<h1>Responsive layout check</h1>
<p class="sub">${esc(r.baseUrl)} · ${r.summary.routes} route${r.summary.routes === 1 ? '' : 's'} · ${r.summary.widths} widths (${widthSpan(r)}) · stretchproof ${esc(r.tool.version)} · ${esc(r.startedAt.slice(0, 10))}</p>
<div class="stats"><div class="stat e"><b>${r.summary.error}</b>errors</div><div class="stat w"><b>${r.summary.warn}</b>warnings</div><div class="stat i"><b>${r.summary.info}</b>notes</div></div>
${failed ? `<p><strong>Routes that could not be scanned:</strong></p><ul>${failed}</ul>` : ''}
${cards || '<p class="ok">No layout problems found.</p>'}
</main></body></html>
`;
}
