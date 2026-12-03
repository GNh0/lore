import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../', import.meta.url));
const git = (...args) => spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
const hook = new URL('../.githooks/pre-commit', import.meta.url);
const prefix = git('rev-parse', '--show-prefix');
if (prefix.status !== 0 || prefix.stdout.trim() || !existsSync(hook)) process.exit(0);

const current = git('config', '--get', 'core.hooksPath');
if (current.status === 0 && current.stdout.trim() !== '.githooks') {
  console.log('LORE: kept the existing Git hooks path. See CONTRIBUTING.md.');
  process.exit(0);
}
if (current.status !== 0 && current.status !== 1) throw new Error('Could not read the Git hooks path.');

if (current.status === 1) {
  const hooks = git('rev-parse', '--path-format=absolute', '--git-path', 'hooks');
  if (hooks.status !== 0) throw new Error('Could not locate the existing Git hooks directory.');
  const dir = hooks.stdout.trim();
  if (existsSync(dir) && readdirSync(dir).some(name => !name.endsWith('.sample'))) {
    console.log('LORE: kept the existing Git hooks. See CONTRIBUTING.md.');
    process.exit(0);
  }
}

if (process.platform !== 'win32') chmodSync(hook, 0o755);
if (current.status === 1 && git('config', '--local', 'core.hooksPath', '.githooks').status !== 0) {
  throw new Error('Could not install the LORE Git hook.');
}
