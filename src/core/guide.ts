import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { LoreError, relativePath } from './model.js';

const skillRoot = fileURLToPath(new URL('../../../.agents/skills/lore/', import.meta.url));
// The stub skill on a client machine says which guide shape it expects. Raise it only when the stub must change.
export const guideStub = 1;
export const guideSchema = z.strictObject({ path: relativePath.optional() });

function guideFiles(dir = skillRoot): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(item => item.isDirectory() ? guideFiles(join(dir, item.name))
    : item.isFile() ? [relative(skillRoot, join(dir, item.name)).split(sep).join('/')] : []).sort();
}

/** The skill this server ships, served to agents whose machine has only the stub skill. */
export function readGuide(path?: string) {
  const files = guideFiles();
  const target = path ?? 'SKILL.md';
  if (!files.includes(target)) throw new LoreError(`[path] 안내 파일이 아닙니다: ${target}. 후보: ${files.join(', ')}`);
  const skill = readFileSync(join(skillRoot, 'SKILL.md'), 'utf8');
  const version = /^\s+version:\s*(\S+)\s*$/mu.exec(skill)?.[1] ?? 'unknown';
  const content = target === 'SKILL.md' ? skill : readFileSync(join(skillRoot, target), 'utf8');
  return path === undefined ? { version, stub: guideStub, files, content } : { version, path: target, content };
}
