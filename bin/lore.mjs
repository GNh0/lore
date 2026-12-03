#!/usr/bin/env node

import { statSync } from 'node:fs';

const entry = new URL('../dist/src/cli/main.js', import.meta.url);

try {
  const emitWarning = process.emitWarning;
  process.emitWarning = function (warning, ...options) {
    if (typeof warning === 'string' && warning.startsWith('SQLite is an experimental feature')
      && (options[0] === 'ExperimentalWarning' || options[0]?.type === 'ExperimentalWarning')) return;
    return Reflect.apply(emitWarning, this, [warning, ...options]);
  };
  const { main } = await import(entry.href).finally(() => { process.emitWarning = emitWarning; });
  await main(process.argv.slice(2));
} catch (error) {
  console.error(error?.code === 'ERR_MODULE_NOT_FOUND' && !statSync(entry, { throwIfNoEntry: false })?.isFile()
    ? 'LORE 실행 파일이 없습니다. 패키지를 다시 설치하거나 소스 저장소에서 npm run build를 실행하세요.'
    : `LORE 오류: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
