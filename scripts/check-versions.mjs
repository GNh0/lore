import { readFileSync } from 'node:fs';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url), 'utf8'));
const { version, name } = read('package.json');
for (const path of ['.claude-plugin/plugin.json', '.codex-plugin/plugin.json', 'server.json']) {
  const manifest = read(path);
  if (manifest.version !== version) throw new Error(path + ': version must match package.json.');
  if (path === 'server.json' && (!manifest.packages.some(item => item.identifier === name)
    || manifest.packages.some(item => item.identifier === name && item.version !== version))) {
    throw new Error(path + ': registry package version must match package.json.');
  }
}
const marketplace = read('.claude-plugin/marketplace.json');
const sources = marketplace.plugins.map(plugin => plugin.source).filter(source => source.package === name);
if (!sources.length || sources.some(source => source.version !== version)) {
  throw new Error('.claude-plugin/marketplace.json: package version must match package.json.');
}
console.log('Version check passed: all manifests match package.json.');
