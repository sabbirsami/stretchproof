import { type Issue, SEVERITY_RANK, type ScanResult, type Severity } from '../types.ts';

export interface IssueGroup {
  key: string;
  issue: Issue;
  routes: string[];
  fingerprints: string[];
  /** Elements with the same rule and selector (a repeated component). */
  elements: number;
}

/**
 * How many routes were scanned and how many could not be (a crash, a timeout, a failed load). A clean
 * result with failed routes is partial: no report may call it a pass.
 */
export function coverage(r: ScanResult): { scanned: number; failed: number; total: number } {
  const failed = r.routes.filter((x) => x.error).length;
  return { scanned: r.routes.length - failed, failed, total: r.routes.length };
}

/** "No layout problems found on 30 of 32 routes; 2 could not be scanned." (only when some failed) */
export function partialText(r: ScanResult): string {
  const { scanned, failed, total } = coverage(r);
  return `No layout problems found on ${scanned} of ${total} routes; ${failed} could not be scanned`;
}

/**
 * Collapse issues that one fix resolves: the same element on several routes (shared layout) and
 * repeated elements with the same rule and selector (a component rendered several times).
 */
export function groupIssues(issues: Issue[], min: Severity = 'info'): IssueGroup[] {
  const groups = new Map<string, IssueGroup & { keys: Set<string> }>();
  for (const issue of issues) {
    if (SEVERITY_RANK[issue.severity] < SEVERITY_RANK[min]) continue;
    const key = `${issue.rule}|${issue.severity}|${issue.selector}|${issue.known ?? ''}`;
    const g = groups.get(key);
    if (!g) {
      groups.set(key, { key, issue, routes: [issue.route], fingerprints: [issue.fingerprint], elements: 1, keys: new Set([issue.groupKey]) });
      continue;
    }
    if (!g.routes.includes(issue.route)) g.routes.push(issue.route);
    g.fingerprints.push(issue.fingerprint);
    g.keys.add(issue.groupKey);
    g.elements = g.keys.size;
  }
  return [...groups.values()].map(({ keys: _keys, ...g }) => g);
}

export const rangeText = (ranges: Array<[number, number]>) => ranges.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(', ') + 'px';

export const sourceText = (issue: Issue) => {
  const s = issue.source.find((h) => h.file) ?? issue.source[0];
  if (!s) return '';
  if (s.file) return `${s.file}${s.line ? `:${s.line}` : ''}${s.component ? ` (${s.component})` : ''}`;
  return s.component ? `component ${s.component}` : '';
};

export const widthSpan = (r: ScanResult) => `${r.range[0]}–${r.range[1]}px`;
