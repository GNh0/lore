import { spawnSync } from 'node:child_process';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const list = process.env.LORE_PRIVATE_WORDS || join(homedir(), '.lore', 'private-words.txt');
const insideRoot = path => {
  const rel = relative(root, path);
  return rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel);
};
const git = (args, input) => {
  const result = spawnSync('git', args, { cwd: root, input, maxBuffer: 32 * 1024 * 1024, windowsHide: true });
  if (result.status !== 0) throw new Error(`Git failed: git ${args.join(' ')}`);
  return result.stdout;
};

function main() {
  const args = process.argv.slice(2);
  const staged = args[0] === '--staged';
  if (args.length !== Number(staged)) throw new Error('Usage: npm run check:public -- [--staged]');

  let path;
  try {
    path = realpathSync(list);
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('Could not open the local private-word list.');
    console.log('Public check skipped: no local private-word list was found.');
    return;
  }
  if (insideRoot(path)) throw new Error('The private-word list must be outside the repository.');
  let words;
  try {
    words = [...new Set(readFileSync(path, 'utf8').split(/\r?\n/u).map(word => word.trim().toLowerCase()).filter(Boolean))];
  } catch {
    throw new Error('Could not read the local private-word list.');
  }

  if (!words.length) {
    console.log('Public check skipped: the local private-word list is empty.');
    return;
  }
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let hits = 0;
  function scan(file, bytes) {
    if (bytes.includes(0)) return;
    let body;
    try { body = decoder.decode(bytes); } catch { return; }
    for (const [line, text] of body.split(/\r?\n/u).entries()) {
      const lower = text.toLowerCase();
      for (const [rule, needle] of words.entries()) {
        if (!lower.includes(needle)) continue;
        const safeFile = words.some(word => file.toLowerCase().includes(word)) ? '<redacted path>' : file;
        console.error(safeFile + ':' + (line + 1) + ': rule ' + (rule + 1));
        hits++;
      }
    }
  }

  if (staged) {
    const entries = git(['ls-files', '--stage', '-z']).toString('utf8').split('\0').filter(Boolean)
      .map(entry => {
        const tab = entry.indexOf('\t');
        const [mode, hash, stage] = entry.slice(0, tab).split(' ');
        if (stage !== '0') throw new Error('Resolve index conflicts before running the staged public check.');
        return { mode, hash, file: entry.slice(tab + 1) };
      }).filter(({ mode }) => mode === '100644' || mode === '100755');
    if (entries.length) {
      const blobs = git(['cat-file', '--batch'], entries.map(({ hash }) => hash + '\n').join(''));
      let start = 0;
      for (const { file } of entries) {
        const newline = blobs.indexOf(10, start);
        const match = /^[0-9a-f]+ blob (\d+)$/u.exec(blobs.toString('ascii', start, newline));
        if (!match) throw new Error('Could not read a staged file.');
        const end = newline + 1 + Number(match[1]);
        scan(file, blobs.subarray(newline + 1, end));
        start = end + 1;
      }
    }
  } else {
    const files = git(['ls-files', '--deduplicate', '-z']).toString('utf8').split('\0').filter(Boolean);
    for (const file of files) {
      const path = join(root, file);
      if (lstatSync(path, { throwIfNoEntry: false })?.isFile() && insideRoot(realpathSync(path))) {
        scan(file, readFileSync(path));
      }
    }
  }
  if (hits) process.exitCode = 1;
  else console.log('Public check passed: no private words found in tracked text.');
}

try {
  main();
} catch (error) {
  console.error(`Public check failed: ${error.message}`);
  process.exitCode = 1;
}
