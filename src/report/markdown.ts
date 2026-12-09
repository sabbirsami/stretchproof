import type { ScanResult, Severity } from '../types.ts';
import { coverage, groupIssues, partialText, rangeText, sourceText, widthSpan } from './group.ts';

const TITLE: Record<Severity, string> = { error: 'Errors', warn: 'Warnings', info: 'Notes' };

export function renderMarkdown(r: ScanResult, opts: { min?: Severity; screenshotBase?: string } = {}): string {
  const min = opts.min ?? 'warn';
  const groups = groupIssues(r.issues, min);
  const out: string[] = [];
  out.push(`# Responsive layout check`);
  out.push('');
  out.push(
    `Scanned **${r.summary.routes}** route${r.summary.routes === 1 ? '' : 's'} of ${r.baseUrl} at **${r.summary.widths}** widths (${widthSpan(r)}) with stretchproof ${r.tool.version} on ${r.startedAt.slice(0, 10)}.`,
  );
  out.push('');
  out.push('| Errors | Warnings | Notes |');
  out.push('|---|---|---|');
  out.push(`| ${r.summary.error} | ${r.summary.warn} | ${r.summary.info} |`);
  const failed = r.routes.filter((x) => x.error);
  if (failed.length) {
    out.push('', '## Routes that could not be scanned', '');
    for (const f of failed) out.push(`- \`${f.route}\`: ${f.error}`);
  }
  if (!groups.length) {
    out.push('', coverage(r).failed ? `**${partialText(r)}.**` : '**No layout problems found.**');
    return out.join('\n') + '\n';
  }
  for (const severity of ['error', 'warn', 'info'] as Severity[]) {
    const list = groups.filter((g) => g.issue.severity === severity);
    if (!list.length) continue;
    out.push('', `## ${TITLE[severity]}`);
    for (const g of list) {
      const i = g.issue;
      const routes = g.routes.map((x) => `\`${x}\``).join(', ');
      out.push('', `### \`${i.rule}\` on ${routes} at ${rangeText(i.ranges)}${i.breakpoint ? ` (${i.breakpoint})` : ''}${i.known ? ` — ${i.known}` : ''}`, '');
      out.push(i.message.replace(/</g, '&lt;'));
      out.push('');
      out.push(`- Element: \`${i.selector}\``);
      if (i.text) out.push(`- Text: “${i.text.slice(0, 80)}”`);
      for (const h of i.hints.slice(0, 2)) out.push(`- Hint: ${h}`);
      const src = sourceText(i);
      if (src) out.push(`- Likely source: \`${src}\``);
      out.push(`- ID: \`${i.fingerprint}\``);
      if (i.screenshot) out.push('', `![${i.rule} at ${i.worstWidth}px](${opts.screenshotBase ?? 'screenshots/'}${i.screenshot})`);
    }
  }
  return out.join('\n') + '\n';
}
