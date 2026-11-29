import { describe, expect, test } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const json = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const pkg = json('package.json');
const inside = (base: string, p: string) => resolve(base, p).startsWith(resolve(base));

describe('plugin manifests', () => {
  test('names and versions agree with package.json', () => {
    for (const p of ['plugin/.codex-plugin/plugin.json', 'plugin/.claude-plugin/plugin.json']) {
      expect(json(p).name).toBe('stretchproof');
      expect(json(p).version).toBe(pkg.version);
    }
    expect(json('.claude-plugin/marketplace.json').plugins[0].name).toBe('stretchproof');
    expect(json('.agents/plugins/marketplace.json').plugins[0].name).toBe('stretchproof');
  });

  // Codex CLI 0.172.0 (checked live 2026-11-29) loads plugin hooks only from .codex-plugin/plugin.json or
  // .claude-plugin/plugin.json. A root Agent Plugins plugin.json wins over both, and its
  // extensions["com.openai"].hooks were ignored, so the guard never ran. Keep the root manifest out.
  test('no root plugin.json shadows the Codex manifest', () => {
    expect(existsSync('plugin/plugin.json')).toBe(false);
  });

  test('the Codex manifest declares the skills and hooks, and both exist', () => {
    const m = json('plugin/.codex-plugin/plugin.json');
    for (const key of ['skills', 'hooks']) {
      expect(m[key].startsWith('./'), key).toBe(true);
      expect(inside('plugin', m[key]), key).toBe(true);
      expect(existsSync(join('plugin', m[key])), key).toBe(true);
    }
    expect(m.interface.displayName).toBe('stretchproof');
    expect(m.interface.capabilities).toEqual([]);
  });

  test('Claude marketplace source resolves to the plugin', () => {
    const src = json('.claude-plugin/marketplace.json').plugins[0].source;
    expect(src.startsWith('./')).toBe(true);
    expect(existsSync(join(src, '.claude-plugin/plugin.json'))).toBe(true);
  });

  test('Codex marketplace entry is complete and stays inside the repo', () => {
    const [entry] = json('.agents/plugins/marketplace.json').plugins;
    expect(entry.source).toMatchObject({ source: 'local' });
    expect(entry.source.path.startsWith('./')).toBe(true);
    expect(inside('.', entry.source.path)).toBe(true);
    expect(existsSync(join(entry.source.path, '.codex-plugin/plugin.json'))).toBe(true);
    expect(entry.policy).toEqual({ installation: 'AVAILABLE', authentication: 'ON_INSTALL' });
    expect(typeof entry.category).toBe('string');
  });

  test('every hook command points at a script inside the plugin', () => {
    const hooks = json('plugin/hooks/hooks.json').hooks as Record<string, Array<{ hooks: Array<{ command: string }> }>>;
    const commands = Object.values(hooks).flatMap((groups) => groups.flatMap((g) => g.hooks.map((h) => h.command)));
    expect(commands.length).toBeGreaterThan(0);
    for (const c of commands) {
      const script = /\$\{CLAUDE_PLUGIN_ROOT\}\/([^"\s]+)/.exec(c)?.[1];
      expect(script, c).toBeTruthy();
      expect(existsSync(join('plugin', script!))).toBe(true);
      // Claude Code and Codex both read this file, so it must not name one agent (test/guard.test.ts
      // runs the Codex case without --agent for the same reason).
      expect(c).not.toMatch(/--agent/);
    }
  });

  test('both plugin skills exist', () => {
    for (const s of ['scan', 'fix']) expect(existsSync(`plugin/skills/${s}/SKILL.md`)).toBe(true);
  });
});

describe('versions', () => {
  test('every shipped version agrees (scripts/check-versions.mjs)', async () => {
    // @ts-ignore - plain ESM script
    const { checkVersions } = await import('../scripts/check-versions.mjs');
    expect(checkVersions().problems).toEqual([]);
    expect(checkVersions('v9.9.9').problems).toContain(`tag v9.9.9 does not match package version v${pkg.version}`);
    // Tagging needs a dated changelog heading; "unreleased" is only fine between releases.
    const dated = /^## \[[^\]]+\] - \d{4}-\d{2}-\d{2}$/m.test(readFileSync('CHANGELOG.md', 'utf8').split('\n').find((l) => l.startsWith(`## [${pkg.version}]`)) ?? '');
    expect(checkVersions(`v${pkg.version}`).problems.some((p: string) => p.includes('needs a release date'))).toBe(!dated);
    // Placeholders such as the Code of Conduct contact block a release until they are filled in.
    const placeholder = ['README.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md', 'SUPPORT.md', 'CONTRIBUTING.md'].some((f) => /to be added before launch/i.test(readFileSync(f, 'utf8')));
    expect(checkVersions(`v${pkg.version}`).problems.some((p: string) => p.includes('placeholder'))).toBe(placeholder);
    expect(checkVersions().problems.some((p: string) => p.includes('placeholder'))).toBe(false);
  });
});
