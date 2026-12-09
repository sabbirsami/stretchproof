import type { ScanResult, Severity } from '../types.ts';
import { coverage, groupIssues, partialText, rangeText, sourceText } from './group.ts';

const q = (s: string, max = 90) => JSON.stringify(s.length > max ? `${s.slice(0, max)}…` : s);

/** One compact line per issue group, for coding agents with limited context. */
export function renderAgent(r: ScanResult, opts: { min?: Severity; limit?: number } = {}): string {
  const min = opts.min ?? 'warn';
  const limit = opts.limit ?? 40;
  const groups = groupIssues(r.issues, min);
  const out: string[] = [];
  const known = r.issues.filter((i) => i.known && i.severity !== 'info').length;
  const hidden = min === 'info' ? '' : ` (${r.summary.info} info hidden)`;
  // No URL here: Gemini CLI treats a later command that repeats text from this output (the skills re-run
  // `scan <url>`) as untrusted and refuses it in headless runs. The agent already knows the URL it passed.
  out.push(`# stretchproof ${r.summary.error} error, ${r.summary.warn} warn${known ? ` (${known} accepted/baseline)` : ''}${hidden} · ${r.summary.routes} routes · ${r.summary.widths} widths`);
  for (const route of r.routes) if (route.error) out.push(`! route ${route.route} failed: ${route.error}`);
  for (const g of groups.slice(0, limit)) {
    const i = g.issue;
    const routes = g.routes.length > 1 ? `${g.routes[0]}(+${g.routes.length - 1})` : i.route;
    const ev = Object.entries(i.evidence)
      .filter(([k]) => k !== 'viewportWidth')
      .slice(0, 3)
      .map(([k, v]) => `${k}:${v}`)
      .join(',');
    const parts = [
      i.known ? `${i.severity[0].toUpperCase()}[${i.known}]` : i.severity[0].toUpperCase(),
      i.rule,
      `id=${i.fingerprint}`,
      g.elements > 1 && `x${g.elements}`,
      `route=${routes}`,
      `w=${rangeText(i.ranges)}${i.breakpoint ? `(${i.breakpoint})` : ''}`,
      `sel=${q(i.selector, 70)}`,
      ev && `ev=${ev}`,
      sourceText(i) && `src=${q(sourceText(i), 70)}`,
      i.hints[0] && `hint=${q(i.hints[0], 80)}`,
      `msg=${q(i.message)}`,
    ].filter(Boolean);
    out.push(parts.join(' '));
  }
  if (groups.length > limit) out.push(`… ${groups.length - limit} more groups (use --format json for all)`);
  if (!groups.length) {
    const { scanned, failed, total } = coverage(r);
    out.push(failed ? `PARTIAL no issues at or above ${min} on ${scanned} of ${total} routes; ${failed} not scanned (! lines above): re-scan them` : 'OK no issues at or above ' + min);
  }
  return out.join('\n');
}
