import { mkdtempSync, rmSync } from 'node:fs';

// Node 22 does not provide the disposable temporary directory helper.
export function testTempDir(prefix: string) {
  const path = mkdtempSync(prefix);
  return { path, [Symbol.dispose]: () => rmSync(path, { recursive: true, force: true }) };
}
