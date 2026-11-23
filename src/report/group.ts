import { type Issue, SEVERITY_RANK, type ScanResult, type Severity } from '../types.ts';

export interface IssueGroup {
  key: string;
  issue: Issue;
  routes: string[];
  fingerprints: string[];
}

/** Collapse the same issue on several routes (shared components) into one group. */
export function groupIssues(issues: Issue[], min: Severity = 'info'): IssueGroup[] {
  const groups = new Map<string, IssueGroup>();
  for (const issue of issues) {
    if (SEVERITY_RANK[issue.severity] < SEVERITY_RANK[min]) continue;
    const g = groups.get(issue.groupKey);
    if (!g) groups.set(issue.groupKey, { key: issue.groupKey, issue, routes: [issue.route], fingerprints: [issue.fingerprint] });
    else {
      if (!g.routes.includes(issue.route)) g.routes.push(issue.route);
      g.fingerprints.push(issue.fingerprint);
    }
  }
  return [...groups.values()];
}

export const rangeText = (ranges: Array<[number, number]>) => ranges.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(', ') + 'px';

export const sourceText = (issue: Issue) => {
  const s = issue.source.find((h) => h.file) ?? issue.source[0];
  if (!s) return '';
  if (s.file) return `${s.file}${s.line ? `:${s.line}` : ''}${s.component ? ` (${s.component})` : ''}`;
  return s.component ? `component ${s.component}` : '';
};

export const widthSpan = (r: ScanResult) => `${r.range[0]}–${r.range[1]}px`;
