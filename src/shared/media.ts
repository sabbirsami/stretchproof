// Parse width conditions out of a media query list and return "flip" widths:
// the smallest integer width on the upper side of each boundary. The sweep
// tests both `flip - 1` and `flip`, which always straddle the boundary.

const UNIT_PX: Record<string, number> = { px: 1, em: 16, rem: 16 };

function px(value: string, unit: string): number {
  return Number.parseFloat(value) * (UNIT_PX[unit.toLowerCase()] ?? 1);
}

type Op = '<' | '<=' | '>' | '>=';

/** Flip width for the condition `width OP x`. */
function flipFor(op: Op, x: number): number {
  switch (op) {
    case '>=': // true from ceil(x) up
    case '<': // true below ceil(x)
      return Math.ceil(x - 1e-9);
    case '>': // true from floor(x)+1 up
    case '<=': // true up to floor(x)
      return Math.floor(x + 1e-9) + 1;
  }
}

const MIRROR: Record<Op, Op> = { '<': '>', '<=': '>=', '>': '<', '>=': '<=' };

export function flipWidths(mediaText: string): number[] {
  const out: number[] = [];
  const text = mediaText.toLowerCase();
  for (const m of text.matchAll(/min-width\s*:\s*([\d.]+)\s*(px|em|rem)/g)) {
    out.push(flipFor('>=', px(m[1], m[2])));
  }
  for (const m of text.matchAll(/max-width\s*:\s*([\d.]+)\s*(px|em|rem)/g)) {
    out.push(flipFor('<=', px(m[1], m[2])));
  }
  // Range syntax: `width >= 40rem`
  for (const m of text.matchAll(/(?<![-\w])width\s*(<=|>=|<|>)\s*([\d.]+)\s*(px|em|rem)/g)) {
    out.push(flipFor(m[1] as Op, px(m[2], m[3])));
  }
  // Reversed range syntax: `40rem <= width`
  for (const m of text.matchAll(/([\d.]+)\s*(px|em|rem)\s*(<=|>=|<|>)\s*width(?![-\w])/g)) {
    out.push(flipFor(MIRROR[m[3] as Op], px(m[1], m[2])));
  }
  return out.filter((n) => Number.isFinite(n) && n > 0);
}
