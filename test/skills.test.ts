import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
// @ts-ignore - plain ESM script
import { syncSkills } from '../scripts/sync-skills.mjs';
import { parseFrontmatter, validateSkill } from './helpers/skill-spec.ts';

test('generated skills and script copies are up to date (run npm run skills)', async () => {
  expect((await syncSkills({ check: true })).stale).toEqual([]);
});

test.each([
  ['plugin/skills/scan', true],
  ['plugin/skills/fix', true],
  ['skills/stretchproof-scan', false],
  ['skills/stretchproof-fix', false],
])('%s follows the Agent Skills spec', (dir, plugin) => {
  expect(validateSkill(join(process.cwd(), dir), { plugin })).toEqual([]);
});

test('portable skills carry the package version and the same instructions as the plugin skills', () => {
  const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
  for (const s of ['scan', 'fix']) {
    const plugin = parseFrontmatter(readFileSync(`plugin/skills/${s}/SKILL.md`, 'utf8'))!;
    const portable = parseFrontmatter(readFileSync(`skills/stretchproof-${s}/SKILL.md`, 'utf8'))!;
    expect(portable.data.metadata).toEqual({ author: 'stretchproof', version });
    expect(portable.data.description).toBe(plugin.data.description);
    expect(portable.body.replace(/^<!--.*-->\n/, '')).toBe(plugin.body);
  }
});

test('the safety rules survive in both fix skills', () => {
  for (const f of ['plugin/skills/fix/SKILL.md', 'skills/stretchproof-fix/SKILL.md']) {
    const md = readFileSync(f, 'utf8');
    expect(md).toMatch(/\*\*Design-changing\*\* \(do not apply\)/);
    expect(md).toMatch(/checkpoint restore fix-<n>/);
    expect(md).toMatch(/Never hide the symptom/);
  }
});
