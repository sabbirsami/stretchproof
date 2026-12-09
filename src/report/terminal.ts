import type { ScanResult, Severity } from '../types.ts';
import { coverage, groupIssues, partialText, rangeText, sourceText, widthSpan } from './group.ts';

const useColor = () => Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;

export function renderTerminal(r: ScanResult, opts: { min?: Severity; color?: boolean } = {}): string {
  const color = opts.color ?? useColor();
  const c = (code: string, s: string) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
  const sev: Record<Severity, string> = { error: c('31;1', 'ERROR'), warn: c('33;1', 'WARN '), info: c('36', 'INFO ') };
  const lines: string[] = [];
  lines.push(
    `${c('1', `stretchproof ${r.tool.version}`)} · ${r.baseUrl} · ${r.summary.routes} route${r.summary.routes === 1 ? '' : 's'} · ${r.summary.widths} widths (${widthSpan(r)}) · ${(r.durationMs / 1000).toFixed(1)}s`,
  );
  for (const route of r.routes) if (route.error) lines.push(c('31', `  route ${route.route} failed: ${route.error}`));
  const groups = groupIssues(r.issues, opts.min ?? 'warn');
  lines.push('');
  if (!groups.length) {
    const notes = r.summary.info ? ` (${r.summary.info} info notes)` : '';
    // A clean result with failed routes is not a pass: those routes were never measured.
    if (coverage(r).failed) lines.push(c('33;1', `! ${partialText(r)}${notes}. Re-scan the failed routes.`));
    else lines.push(c('32;1', `✓ No layout problems found${notes}.`));
    return lines.join('\n');
  }
  for (const g of groups) {
    const i = g.issue;
    const where = g.routes.length > 1 ? `${g.routes.length} routes (${g.routes.slice(0, 3).join(', ')}${g.routes.length > 3 ? ', …' : ''})` : i.route;
    const tag = i.known ? c('2', ` [${i.known}]`) : '';
    const many = g.elements > 1 ? c('2', ` ×${g.elements}`) : '';
    lines.push(`${sev[i.severity]}${tag} ${c('1', i.rule)}${many}  ${where}  ${rangeText(i.ranges)}${i.breakpoint ? ` (${i.breakpoint})` : ''}`);
    lines.push(`  ${c('2', i.selector)} — ${i.message}`);
    if (i.hints[0]) lines.push(`  ${c('2', 'hint:')} ${i.hints[0]}`);
    const src = sourceText(i);
    if (src) lines.push(`  ${c('2', 'source:')} ${src}`);
    lines.push(`  ${c('2', `id: ${i.fingerprint}`)}`);
    lines.push('');
  }
  const { error, warn, info } = r.summary;
  const known = r.issues.filter((i) => i.known && i.severity !== 'info').length;
  lines.push(
    `${c('31;1', `${error} error${error === 1 ? '' : 's'}`)}, ${c('33;1', `${warn} warning${warn === 1 ? '' : 's'}`)}, ${info} info${known ? c('2', ` (${known} accepted or in baseline)`) : ''}`,
  );
  return lines.join('\n');
}
