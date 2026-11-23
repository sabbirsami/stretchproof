import type { RawFinding } from '../../shared/types.ts';
import { type Ctx, ownText } from '../context.ts';

/** Body text below a readable size on phones: at least 30 characters of own text under 12px. */
export function smallText(ctx: Ctx): RawFinding[] {
  const findings: RawFinding[] = [];
  for (const el of ctx.elements) {
    const text = ownText(el);
    if (text.length < 30 || !ctx.isVisible(el)) continue;
    const size = Number.parseFloat(ctx.style(el).fontSize);
    if (!(size < 12)) continue;
    findings.push(
      ctx.finding(el, {
        rule: 'small-text',
        severity: 'warn',
        message: `${text.length} characters of text at ${size}px on a ${ctx.vw}px screen`,
        metric: 12 - size,
        evidence: { fontSizePx: size, viewportWidth: ctx.vw },
        hints: ['use at least 12px (16px for body copy) at this width'],
      }),
    );
  }
  return findings;
}
