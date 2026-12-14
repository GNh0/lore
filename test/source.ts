import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { hash } from '../src/core/files.js';

// What an agent sends instead of a folder the server would read: project-relative paths,
// SHA-256 of the raw file bytes, and the contents of the manifests near a file.
const manifestName = /^(?:package\.json|pyproject\.toml|Cargo\.toml|go\.mod|pom\.xml|build\.gradle(?:\.kts)?|.+\.(?:cs|vb)proj)$/iu;

export function pathsOf(root: string): string[] {
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      if (item.isDirectory() && !['.git', 'node_modules'].includes(item.name)) walk(join(dir, item.name));
      else if (item.isFile()) found.push(relative(root, join(dir, item.name)).split(sep).join('/'));
    }
  };
  walk(root);
  return found.sort();
}

export function hashesOf(root: string, files: string[]) {
  return files.map(path => ({ path, hash: hash(readFileSync(join(root, path))) }));
}

export function hashMap(root: string, files: string[]) {
  return new Map(hashesOf(root, files).map(item => [item.path, item.hash]));
}

export function manifestsOf(root: string) {
  return pathsOf(root).filter(path => manifestName.test(path.split('/').at(-1)!))
    .map(path => ({ path, content: readFileSync(join(root, path), 'utf8') }));
}
