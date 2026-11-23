import { flipWidths } from '../shared/media.ts';
import type { BreakpointScan } from '../shared/types.ts';

/** Walk every readable stylesheet and collect width media-query flip points. */
export function scanBreakpoints(): BreakpointScan {
  const flips = new Set<number>();
  const crossOrigin: string[] = [];
  const add = (text: string | null | undefined) => {
    if (text) for (const f of flipWidths(text)) flips.add(f);
  };

  const walk = (rules: CSSRuleList, depth: number) => {
    if (depth > 20) return;
    for (const rule of Array.from(rules)) {
      const name = rule.constructor?.name ?? '';
      if (name === 'CSSContainerRule') continue;
      if (rule instanceof CSSMediaRule) add(rule.media.mediaText);
      if (rule instanceof CSSImportRule) {
        add(rule.media?.mediaText);
        try {
          if (rule.styleSheet) walk(rule.styleSheet.cssRules, depth + 1);
        } catch {
          if (rule.styleSheet?.href) crossOrigin.push(rule.styleSheet.href);
        }
        continue;
      }
      const inner = (rule as CSSRule & { cssRules?: CSSRuleList }).cssRules;
      if (inner && inner.length) walk(inner, depth + 1);
    }
  };

  for (const sheet of Array.from(document.styleSheets)) {
    add(sheet.media?.mediaText);
    let rules: CSSRuleList | null = null;
    try {
      rules = sheet.cssRules;
    } catch {
      if (sheet.href) crossOrigin.push(sheet.href);
      continue;
    }
    if (rules) walk(rules, 0);
  }
  return { flips: [...flips].sort((a, b) => a - b), crossOrigin: [...new Set(crossOrigin)] };
}
