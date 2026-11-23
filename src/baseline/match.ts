import type { Issue } from '../types.ts';

/** The subset of an issue persisted in baselines and accepted lists. */
export interface IssueRef {
  fingerprint: string;
  groupKey: string;
  rule: Issue['rule'];
  severity: Issue['severity'];
  route: string;
  structural: string;
  text: string;
  ranges: Array<[number, number]>;
  selector?: string;
}

export const toRef = (i: Issue): IssueRef => ({
  fingerprint: i.fingerprint,
  groupKey: i.groupKey,
  rule: i.rule,
  severity: i.severity,
  route: i.route,
  structural: i.structural,
  text: i.text,
  ranges: i.ranges,
  selector: i.selector,
});

const overlaps = (a: Array<[number, number]>, b: Array<[number, number]>) =>
  a.some(([s1, e1]) => b.some(([s2, e2]) => s1 <= e2 && s2 <= e1));

/** Same issue: identical fingerprint, or same rule, route and text over overlapping widths (structure changed). */
export function sameIssue(a: IssueRef, b: IssueRef): boolean {
  if (a.fingerprint === b.fingerprint) return true;
  return a.rule === b.rule && a.route === b.route && a.text.length >= 3 && a.text === b.text && overlaps(a.ranges, b.ranges);
}

export const isKnown = (issue: IssueRef, refs: IssueRef[]) => refs.some((r) => sameIssue(issue, r));
