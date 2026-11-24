import { type Issue, SEVERITY_RANK, type ScanResult, type Severity } from '../types.ts';
import { isKnown, type IssueRef, toRef } from './match.ts';

export interface DiffResult {
  fixed: Issue[];
  new: Issue[];
  unchanged: Issue[];
  /** Routes that loaded in `before` but failed in `after`: their issues cannot be compared, so they count as a regression. */
  broken: Array<{ route: string; error: string }>;
}

/** Compare two scans: what was fixed, what is new, what stayed. Info-level notes are ignored. */
export function diffResults(before: ScanResult, after: ScanResult, min: Severity = 'warn'): DiffResult {
  const keep = (i: Issue) => SEVERITY_RANK[i.severity] >= SEVERITY_RANK[min];
  // Only compare routes that both scans covered successfully.
  const ok = (r: ScanResult) => new Set(r.routes.filter((x) => !x.error).map((x) => x.route));
  const a = ok(before);
  const b = ok(after);
  const common = (i: Issue) => a.has(i.route) && b.has(i.route);
  const beforeIssues = before.issues.filter((i) => keep(i) && common(i));
  const afterIssues = after.issues.filter((i) => keep(i) && common(i));
  const beforeRefs = beforeIssues.map(toRef);
  const afterRefs = afterIssues.map(toRef);
  return {
    fixed: beforeIssues.filter((i) => !isKnown(toRef(i), afterRefs)),
    new: afterIssues.filter((i) => !isKnown(toRef(i), beforeRefs)),
    unchanged: afterIssues.filter((i) => isKnown(toRef(i), beforeRefs)),
    broken: after.routes.filter((r) => r.error && a.has(r.route)).map((r) => ({ route: r.route, error: r.error! })),
  };
}

/** Issues at or above `failOn` that are neither in the baseline nor accepted. */
export function failing(result: ScanResult, failOn: Severity | 'none', known: IssueRef[]): Issue[] {
  if (failOn === 'none') return [];
  return result.issues.filter((i) => SEVERITY_RANK[i.severity] >= SEVERITY_RANK[failOn] && !isKnown(toRef(i), known));
}
