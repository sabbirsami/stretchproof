import { type Issue, type RawFinding, SEVERITY_RANK, type ScanSummary } from '../types.ts';
import { fingerprint, groupKey } from './fingerprint.ts';

export interface WidthFindings {
  width: number;
  findings: RawFinding[];
}

/** Runs of consecutive tested widths that are in `hit`. */
export function toRanges(tested: number[], hit: Set<number>): Array<[number, number]> {
  const sorted = [...new Set(tested)].sort((a, b) => a - b);
  const ranges: Array<[number, number]> = [];
  let start: number | null = null;
  let prev = 0;
  for (const w of sorted) {
    if (hit.has(w)) {
      if (start === null) start = w;
      prev = w;
    } else if (start !== null) {
      ranges.push([start, prev]);
      start = null;
    }
  }
  if (start !== null) ranges.push([start, prev]);
  return ranges;
}

/** Merge per-width findings for one route into issues with width ranges. */
export function aggregate(route: string, tested: number[], perWidth: WidthFindings[]): Issue[] {
  const byFp = new Map<string, { worst: RawFinding; worstWidth: number; widths: Set<number> }>();
  for (const { width, findings } of perWidth) {
    for (const f of findings) {
      const fp = fingerprint(f, route);
      const entry = byFp.get(fp);
      if (!entry) {
        byFp.set(fp, { worst: f, worstWidth: width, widths: new Set([width]) });
        continue;
      }
      entry.widths.add(width);
      const higher = SEVERITY_RANK[f.severity] > SEVERITY_RANK[entry.worst.severity];
      const same = f.severity === entry.worst.severity;
      if (higher || (same && f.metric > entry.worst.metric)) {
        entry.worst = f;
        entry.worstWidth = width;
      }
    }
  }
  const issues: Issue[] = [];
  for (const [fp, { worst, worstWidth, widths }] of byFp) {
    const ws = [...widths].sort((a, b) => a - b);
    issues.push({
      fingerprint: fp,
      groupKey: groupKey(worst),
      rule: worst.rule,
      severity: worst.severity,
      route,
      message: worst.message,
      selector: worst.selector,
      structural: worst.structural,
      domPath: worst.domPath,
      tag: worst.tag,
      classes: worst.classes,
      text: worst.text,
      ranges: toRanges(tested, widths),
      widths: ws,
      worstWidth,
      evidence: worst.evidence,
      hints: worst.hints,
      source: worst.source,
      ...(worst.count ? { count: worst.count } : {}),
      ...(worst.related ? { related: worst.related } : {}),
    });
  }
  return sortIssues(issues);
}

export function sortIssues(issues: Issue[]): Issue[] {
  return [...issues].sort(
    (a, b) =>
      SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
      a.route.localeCompare(b.route) ||
      a.widths[0] - b.widths[0] ||
      a.fingerprint.localeCompare(b.fingerprint),
  );
}

export function summarize(issues: Issue[], routes: number, widths: number): ScanSummary {
  const s: ScanSummary = { error: 0, warn: 0, info: 0, routes, widths };
  for (const i of issues) s[i.severity]++;
  return s;
}
