// Checks a skill directory against the Agent Skills specification (agentskills.io/specification)
// plus the conventions this repo relies on (no host-specific path variables, every referenced file exists).
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const SPEC_KEYS = new Set(['name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools']);

export function parseFrontmatter(md: string): { data: Record<string, unknown>; body: string } | null {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(md);
  if (!m) return null;
  const data: Record<string, unknown> = {};
  let parent: Record<string, string> | null = null;
  for (const line of m[1].split('\n')) {
    const nested = /^ {2}([\w-]+): ?(.*)$/.exec(line);
    if (nested && parent) {
      parent[nested[1]] = nested[2].replace(/^"(.*)"$/, '$1');
      continue;
    }
    const top = /^([\w-]+): ?(.*)$/.exec(line);
    if (!top) continue;
    if (top[2] === '') {
      parent = {};
      data[top[1]] = parent;
    } else {
      parent = null;
      data[top[1]] = top[2].replace(/^"(.*)"$/, '$1');
    }
  }
  return { data, body: md.slice(m[0].length) };
}

// Host-specific keys (e.g. Claude's argument-hint) are rejected too: the official skills-ref validator does,
// and the plugin skills are loaded by Codex and Copilot as well as Claude Code.
export function validateSkill(dir: string, _opts: { plugin: boolean }): string[] {
  const problems: string[] = [];
  const path = join(dir, 'SKILL.md');
  if (!existsSync(path)) return [`${dir}: no SKILL.md`];
  const md = readFileSync(path, 'utf8');
  const fm = parseFrontmatter(md);
  if (!fm) return ['SKILL.md has no YAML frontmatter'];
  const { data, body } = fm;
  for (const k of Object.keys(data)) {
    if (!SPEC_KEYS.has(k)) problems.push(`unknown frontmatter key "${k}"`);
  }
  const name = String(data.name ?? '');
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) || name.length > 64) problems.push(`name "${name}" is not 1-64 lowercase letters, digits and single hyphens`);
  if (name !== basename(dir)) problems.push(`name "${name}" does not match directory "${basename(dir)}"`);
  const description = String(data.description ?? '');
  if (description.length < 1 || description.length > 1024) problems.push(`description is ${description.length} chars (1-1024)`);
  if (data.metadata !== undefined && (typeof data.metadata !== 'object' || Object.values(data.metadata as object).some((v) => typeof v !== 'string'))) {
    problems.push('metadata must map strings to strings');
  }
  if (body.split('\n').length >= 500) problems.push('body is 500 lines or more');
  if (md.includes('${CLAUDE_')) problems.push('uses a Claude-only ${CLAUDE_...} variable');
  const refs = new Set<string>();
  for (const m of body.matchAll(/\b((?:scripts|references|assets)\/[\w./-]+\.\w+)/g)) refs.add(m[1]);
  for (const m of body.matchAll(/\]\((?!https?:|#)([^)]+)\)/g)) refs.add(m[1]);
  for (const ref of refs) if (!existsSync(join(dir, ref))) problems.push(`references missing file ${ref}`);
  return problems;
}
