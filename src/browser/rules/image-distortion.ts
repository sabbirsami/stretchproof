import type { RawFinding } from '../../shared/types.ts';
import type { Ctx } from '../context.ts';

/** Raster images stretched or squashed away from their natural aspect ratio. */
export function imageDistortion(ctx: Ctx): RawFinding[] {
  const findings: RawFinding[] = [];
  for (const img of Array.from(document.images)) {
    if (!img.complete || !img.naturalWidth || !img.naturalHeight) continue;
    const src = img.currentSrc || img.src;
    if (/\.svg(\?|#|$)/i.test(src) || src.startsWith('data:image/svg')) continue;
    if (!ctx.isVisible(img)) continue;
    const s = ctx.style(img);
    if (s.objectFit && s.objectFit !== 'fill') continue;
    const r = ctx.rect(img);
    const px = (v: string) => Number.parseFloat(v) || 0;
    const w = r.width - px(s.paddingLeft) - px(s.paddingRight) - px(s.borderLeftWidth) - px(s.borderRightWidth);
    const h = r.height - px(s.paddingTop) - px(s.paddingBottom) - px(s.borderTopWidth) - px(s.borderBottomWidth);
    if (w < 24 || h < 24) continue;
    const natural = img.naturalWidth / img.naturalHeight;
    const distortion = Math.abs(w / h / natural - 1);
    if (distortion <= 0.05) continue;
    findings.push(
      ctx.finding(img, {
        rule: 'image-distortion',
        severity: 'warn',
        message: `image is ${distortion > 0 && w / h > natural ? 'stretched' : 'squashed'} ${Math.round(distortion * 100)}% from its natural ${img.naturalWidth}×${img.naturalHeight} ratio`,
        metric: distortion * 100,
        evidence: {
          natural: `${img.naturalWidth}×${img.naturalHeight}`,
          rendered: `${Math.round(w)}×${Math.round(h)}`,
          distortionPct: Math.round(distortion * 100),
          viewportWidth: ctx.vw,
        },
        hints: ['use object-fit: cover (or contain), or set only one dimension with height: auto'],
      }),
    );
  }
  return findings;
}
