import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, readlinkSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { LoreError } from './model.js';

export type LocalPathOps = {
  lstatSync: typeof lstatSync;
  readlinkSync: typeof readlinkSync;
  realpathSyncNative: typeof realpathSync.native;
};

const defaultPathOps: LocalPathOps = {
  lstatSync,
  readlinkSync,
  realpathSyncNative: realpathSync.native,
};

export function normalize(content: string): string {
  return content.replace(/\r\n?/gu, '\n').replace(/[ \t]+$/gmu, '');
}

export function hash(content: string | Buffer): string {
  return createHash('sha256').update(content).digest('hex');
}

export function writeAtomic(path: string, text: string | Buffer): void {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, text, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    renameSync(temporary, path);
  } catch (error) {
    try { unlinkSync(temporary); } catch { /* temporary file may not exist yet */ }
    throw error;
  }
}

export function missing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException)?.code === 'ENOENT';
}

export function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/u, ''));
  } catch (error) {
    if (error instanceof SyntaxError) throw new LoreError(`JSON 형식이 올바르지 않습니다: ${path}`);
    throw error;
  }
}

export function localPath(path: string, ops: Partial<LocalPathOps> = {}): string {
  const fsOps: LocalPathOps = { ...defaultPathOps, ...ops };
  const check = (candidate: string) => {
    if (/^[\\/]{2}/u.test(candidate)) {
      throw new LoreError('SQLite 저장소에 네트워크 또는 장치 경로를 사용할 수 없습니다. 로컬 경로를 지정하세요.');
    }
  };
  const inspect = (target: string, depth: number): string => {
    if (depth > 40) throw new LoreError(`로컬 경로에 심볼릭 링크가 너무 많습니다: ${path}`);
    check(target);
    const absolute = resolve(target);
    check(absolute);
    const prefixes: string[] = [];
    for (let current = absolute; ; current = dirname(current)) {
      prefixes.push(current);
      if (current === dirname(current)) break;
    }
    prefixes.reverse();
    let lastExisting: string | undefined;
    for (const current of prefixes) {
      let stat;
      try {
        stat = fsOps.lstatSync(current);
      } catch (error) {
        if (missing(error)) break;
        throw error;
      }
      if (stat.isSymbolicLink()) {
        const linkTarget = fsOps.readlinkSync(current);
        check(linkTarget);
        const remainder = absolute.slice(current.length).replace(/^[\\/]+/u, '');
        const next = remainder ? resolve(dirname(current), linkTarget, remainder) : resolve(dirname(current), linkTarget);
        inspect(next, depth + 1);
        return absolute;
      }
      lastExisting = current;
    }
    if (lastExisting !== undefined) {
      // Resolve the deepest accessible prefix once; its canonical path includes its ancestors.
      check(fsOps.realpathSyncNative(lastExisting));
    }
    return absolute;
  };
  return inspect(path, 0);
}

export function packageVersion(): string {
  const { version } = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as { version: string };
  return version;
}

export function loreHome(env = process.env): string {
  if (env.LORE_HOME !== undefined && !env.LORE_HOME.trim()) {
    throw new LoreError('LORE_HOME이 비어 있습니다. 로컬 경로를 지정하거나 환경 변수를 해제하세요.');
  }
  return localPath(env.LORE_HOME ?? join(homedir(), '.lore'));
}
