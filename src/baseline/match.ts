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

/**
 * Same issue: identical fingerprint, or (when an edit elsewhere shifted the DOM structure) the same rule
 * and route over overlapping widths with the same text or the same readable selector.
 */
export function sameIssue(a: IssueRef, b: IssueRef): boolean {
  if (a.fingerprint === b.fingerprint) return true;
  if (a.rule !== b.rule || a.route !== b.route || !overlaps(a.ranges, b.ranges)) return false;
  if (a.text.length >= 3 && a.text === b.text) return true;
  return Boolean(a.selector && a.selector === b.selector && a.text === b.text);
}

export const isKnown = (issue: IssueRef, refs: IssueRef[]) => refs.some((r) => sameIssue(issue, r));
