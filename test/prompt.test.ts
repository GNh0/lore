import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { guideStub } from '../src/core/guide.js';
import { ledgerSchema, parse } from '../src/core/model.js';
import { createServer } from '../src/mcp/server.js';
import { testTempDir } from './temp-dir.js';

// Agent-facing text must agree with the tools and commands it names: a renamed tool, a dropped parameter
// or a moved heading otherwise leaves an instruction that no agent can follow.
const root = fileURLToPath(new URL('../../', import.meta.url));
const bin = join(root, 'bin', 'lore.mjs');
const markdown = (dir: string): string[] => readdirSync(join(root, dir), { withFileTypes: true }).flatMap(item =>
  item.isDirectory() ? markdown(join(dir, item.name)) : item.name.endsWith('.md') ? [join(dir, item.name)] : []);
const agentText = [...markdown('.agents/skills'), 'stub/lore/SKILL.md',
  ...readdirSync(join(root, 'profiles')).map(id => join('profiles', id, 'guide.md'))];
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const withoutCode = (text: string) => text.replace(/^```[\s\S]*?^```/gmu, '');

async function toolSchemas() {
  using temp = testTempDir(join(tmpdir(), 'lore-prompt-'));
  const server = createServer(temp.path);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'lore-prompt-test', version: '0.1.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  try {
    const { tools } = await client.listTools();
    // A tool with two input forms lists its properties under anyOf / oneOf.
    type Schema = { properties?: object; anyOf?: Schema[]; oneOf?: Schema[]; allOf?: Schema[] };
    const keys = (schema: Schema): string[] => [...Object.keys(schema.properties ?? {}),
      ...[...schema.anyOf ?? [], ...schema.oneOf ?? [], ...schema.allOf ?? []].flatMap(keys)];
    return new Map(tools.map(tool => [tool.name, new Set(keys(tool.inputSchema as Schema))]));
  } finally {
    await client.close();
    await server.close();
  }
}

// Top-level keys of the object literal that opens at `start` ("docs_x({a, b: {c}, ...})" gives a, b).
function snippetKeys(text: string, start: number) {
  const keys: string[] = [];
  let depth = 0;
  let token = '';
  let expectingKey = true;
  for (let index = start; index < text.length; index++) {
    const char = text[index];
    if (char === '{' || char === '[' || char === '(') { depth++; if (depth === 1) { expectingKey = true; token = ''; } continue; }
    if (char === '}' || char === ']' || char === ')') {
      if (depth === 1 && expectingKey && token.trim()) keys.push(token.trim());
      depth--;
      if (depth === 0) break;
      continue;
    }
    if (depth !== 1) continue;
    if (char === ',') { if (expectingKey && token.trim()) keys.push(token.trim()); token = ''; expectingKey = true; continue; }
    if (char === ':' && expectingKey) { keys.push(token.trim()); token = ''; expectingKey = false; continue; }
    if (expectingKey) token += char;
  }
  return keys.filter(key => /^[a-z_]+$/u.test(key));
}

// GitHub-style heading anchors, as the links in these files assume.
function anchors(text: string) {
  const found = new Set<string>();
  for (const match of withoutCode(text).matchAll(/^#{1,6}\s+(.+?)\s*$/gmu)) {
    const slug = match[1].toLowerCase().replace(/[`*_]/gu, '').replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s/gu, '-');
    let anchor = slug;
    for (let index = 1; found.has(anchor); index++) anchor = `${slug}-${index}`;
    found.add(anchor);
  }
  return found;
}

test('프롬프트: 스킬·가이드가 부르는 도구와 인자는 서버에 있음', async () => {
  const tools = await toolSchemas();
  for (const path of agentText) {
    const text = read(path);
    for (const match of text.matchAll(/\bdocs_[a-z_]+/gu)) {
      assert.ok(tools.has(match[0]), `${path}: 등록되지 않은 도구 ${match[0]}`);
    }
    for (const match of text.matchAll(/\b(docs_[a-z_]+)\(\{/gu)) {
      const params = tools.get(match[1]);
      if (!params) continue;
      for (const key of snippetKeys(text, match.index! + match[1].length + 1)) {
        assert.ok(params.has(key), `${path}: ${match[1]}에 없는 인자 ${key}`);
      }
    }
  }
});

test('프롬프트: 스킬·가이드의 lore 명령은 CLI에 있음, 코어 오류에는 CLI 옵션을 쓰지 않음', () => {
  const help = spawnSync(process.execPath, [bin, '--help'], { encoding: 'utf8', timeout: 60000 }).stdout;
  const commands = new Set([...help.matchAll(/^\s+lore (.+)$/gmu)].flatMap(([, line]) =>
    line.split(/ \| (?=[a-z])/u).flatMap(part => part.match(/^[a-z-]+(?: [a-z][a-z-]*)?/u) ?? [])));
  assert.ok(commands.has('init') && commands.has('export') && commands.has('--version'));
  assert.ok(commands.has('get') && commands.has('uninstall'));
  assert.ok(commands.has('profile show') && commands.has('pending retry'));
  for (const path of agentText) {
    for (const match of read(path).matchAll(/`lore ([a-z-]+)( [a-z][a-z-]*)?[^`]*`/gu)) {
      const command = commands.has(match[1]) ? match[1] : match[1] + (match[2] ?? '');
      assert.ok(commands.has(command), `${path}: 없는 CLI 명령 lore ${command}`);
    }
  }
  // The same core error reaches MCP callers, who pass parameters, never CLI options.
  for (const file of readdirSync(join(root, 'src', 'core')).filter(name => name.endsWith('.ts'))) {
    for (const match of read(join('src', 'core', file)).matchAll(/LoreError\(([`'])((?:\\.|(?!\1).)*)\1/gu)) {
      assert.doesNotMatch(match[2], /(?:^|\s)--[a-z]/u, `src/core/${file}: ${match[2]}`);
    }
  }
});

test('프롬프트: 링크와 앵커가 가리키는 파일과 제목이 있음', () => {
  for (const path of agentText) {
    for (const match of withoutCode(read(path)).matchAll(/\]\(([^)\s]+)\)/gu)) {
      const [target, anchor] = match[1].split('#');
      if (/^[a-z]+:/u.test(target)) continue;
      const file = target ? resolve(dirname(join(root, path)), target) : join(root, path);
      assert.ok(existsSync(file), `${path}: 없는 링크 ${match[1]}`);
      if (anchor && file.endsWith('.md')) {
        assert.ok(anchors(readFileSync(file, 'utf8')).has(anchor), `${path}: ${relative(root, file).split(sep).join('/')}에 없는 제목 #${anchor}`);
      }
    }
  }
});

test('프롬프트: 장부 예시 JSON은 스키마를 통과하고 스텁은 본 스킬과 같이 발동함', () => {
  const ledger = read('.agents/skills/lore/references/ledger.md');
  const blocks = [...ledger.matchAll(/^```json\n([\s\S]*?)^```/gmu)].map(match => JSON.parse(match[1]));
  const complete = blocks.filter(block => 'scope' in block && 'findings' in block);
  assert.ok(complete.length >= 1);
  for (const block of complete) parse(ledgerSchema, block);
  const header = (text: string) => /^---\nname: (.*)\ndescription: (.*)\n/u.exec(text)?.slice(1);
  const stub = read('stub/lore/SKILL.md');
  assert.deepEqual(header(stub), header(read('.agents/skills/lore/SKILL.md')));
  assert.equal(Number(/^\s+stub: (\d+)$/mu.exec(stub)?.[1]), guideStub);
});
