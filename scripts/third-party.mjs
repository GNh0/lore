import { readFileSync, writeFileSync } from 'node:fs';

const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
const rows = new Set();
for (const [path, entry] of Object.entries(lock.packages)) {
  if (!path || entry.dev) continue;
  const name = entry.name ?? path.split('node_modules/').at(-1);
  const { version, license, resolved } = entry;
  if (!version || !license || !resolved?.startsWith('https://')) {
    throw new Error(`Missing runtime dependency metadata: ${name}`);
  }
  rows.add(`| ${name} | ${version} | ${license} | <${resolved}> |`);
}

writeFileSync(new URL('../THIRD_PARTY_NOTICES.md', import.meta.url), [
  '# Third-party notices',
  '',
  'Generated from `package-lock.json` by `npm run third-party`. Do not edit by hand.',
  '',
  'This inventory includes direct and transitive runtime dependencies (including optional packages).',
  'Each dependency is distributed under its own license; see its package for the license text and notices.',
  '',
  '| Package | Version | License | Locked package URL |',
  '| --- | --- | --- | --- |',
  ...[...rows].sort(),
  '',
].join('\n'));
