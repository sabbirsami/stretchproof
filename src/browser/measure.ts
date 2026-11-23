import type { Measurement, MeasureOptions, RawFinding, RuleId } from '../shared/types.ts';
import { Ctx } from './context.ts';
import { overflowRules } from './rules/overflow.ts';

type RuleFn = (ctx: Ctx) => RawFinding[];

interface RuleEntry {
  ids: RuleId[];
  fn: RuleFn;
  touchOnly?: boolean;
}

export const RULES: RuleEntry[] = [{ ids: ['page-overflow', 'offscreen-left', 'content-cut-off'], fn: overflowRules }];

export function measure(opts: MeasureOptions): Measurement {
  const ctx = new Ctx(opts);
  const wanted = opts.rules ? new Set(opts.rules) : null;
  const max = opts.maxPerRule ?? 25;
  const findings: RawFinding[] = [];
  for (const rule of RULES) {
    if (rule.touchOnly && !opts.touch) continue;
    if (wanted && !rule.ids.some((id) => wanted.has(id))) continue;
    const perRule = new Map<string, number>();
    for (const f of rule.fn(ctx)) {
      if (wanted && !wanted.has(f.rule)) continue;
      const n = perRule.get(f.rule) ?? 0;
      if (n >= max) continue;
      perRule.set(f.rule, n + 1);
      findings.push(f);
    }
  }
  const doc = document.documentElement;
  return {
    clientWidth: doc.clientWidth,
    clientHeight: doc.clientHeight,
    scrollWidth: Math.max(doc.scrollWidth, document.body?.scrollWidth ?? 0),
    scale: Math.round((window.visualViewport?.scale ?? 1) * 1000) / 1000,
    findings,
  };
}
