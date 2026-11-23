import { createHash } from 'node:crypto';
import type { RawFinding } from '../types.ts';

const hash = (...parts: string[]) => createHash('sha1').update(parts.join('\u0000')).digest('hex').slice(0, 12);

/** Advisory (info) findings never merge with failures of the same rule on the same element. */
const ruleKey = (f: Pick<RawFinding, 'rule' | 'severity'>) => (f.severity === 'info' ? `${f.rule}:info` : f.rule);

export function fingerprint(f: Pick<RawFinding, 'rule' | 'severity' | 'structural'>, route: string): string {
  return hash(ruleKey(f), route, f.structural);
}

export function groupKey(f: Pick<RawFinding, 'rule' | 'severity' | 'structural' | 'text'>): string {
  return hash(ruleKey(f), f.structural, f.text.slice(0, 40));
}
