import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Issue, ScanResult } from '../types.ts';
import { type IssueRef, toRef } from './match.ts';

export interface RefFile<T extends IssueRef = IssueRef> {
  schemaVersion: 1;
  createdAt: string;
  entries: T[];
}

export interface AcceptedRef extends IssueRef {
  reason: string;
  acceptedAt: string;
}

export function readRefs<T extends IssueRef = IssueRef>(path: string): T[] {
  if (!existsSync(path)) return [];
  const data = JSON.parse(readFileSync(path, 'utf8')) as RefFile<T> | null;
  return data && Array.isArray(data.entries) ? data.entries : [];
}

export function writeRefs<T extends IssueRef>(path: string, entries: T[]): void {
  mkdirSync(dirname(path), { recursive: true });
  const file: RefFile<T> = { schemaVersion: 1, createdAt: new Date().toISOString(), entries };
  writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`);
}

export function baselineFrom(result: ScanResult): IssueRef[] {
  return result.issues.filter((i) => i.severity !== 'info').map(toRef);
}

export function accept(existing: AcceptedRef[], issues: Issue[], reason: string): AcceptedRef[] {
  const now = new Date().toISOString();
  const kept = existing.filter((e) => !issues.some((i) => i.fingerprint === e.fingerprint));
  return [...kept, ...issues.map((i) => ({ ...toRef(i), reason, acceptedAt: now }))];
}

export function readResult(path: string): ScanResult {
  const data = JSON.parse(readFileSync(path, 'utf8')) as ScanResult | null;
  if (!data || typeof data !== 'object' || data.schemaVersion !== 1 || !Array.isArray(data.issues) || !Array.isArray(data.routes)) {
    throw new Error(`${path} is not a stretchproof result`);
  }
  return data;
}
