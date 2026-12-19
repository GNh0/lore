import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/mcp/server.js';
import { testTempDir } from './temp-dir.js';

test('Flat MCP inputs keep both forms and the branch-specific validation errors', async t => {
  using temp = testTempDir(join(tmpdir(), 'lore-forms-'));
  const server = createServer(temp.path);
  const client = new Client({ name: 'lore-test', version: '1' });
  t.after(async () => { await client.close(); await server.close(); });
  const [left, right] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(left), client.connect(right)]);
  const call = async (name: string, args: object, error?: string) => {
    const result = await client.callTool({ name, arguments: { ...args } });
    const [{ text }] = result.content as { text: string }[];
    assert.equal(!!result.isError, !!error, result.isError ? text : name);
    if (error) return assert.equal(text, 'LORE 오류: ' + error);
    const value = JSON.parse(text);
    assert.equal(text, JSON.stringify(value), name);
    return value;
  };

  const example = (ext: string) => readFileSync(new URL('../../examples/catalog-card.' + ext, import.meta.url));
  const content = example('md').toString();
  const project = 'order-catalog';
  const loc = { project, key: 'CatalogCard', module: 'listings', type: 'component' };
  await call('docs_project_init', { project });
  const saved = await call('docs_save', { ...loc, initial: true, content, ledger: JSON.parse(example('ledger.json').toString()) });
  const item = { view: 'form', image: example('png').toString('base64'), capture: JSON.parse(example('capture.json').toString()) };
  const asset = { ...loc, base_hash: saved.hash };
  const unknown = (fields: string) => 'input: 지원하지 않는 필드: ' + fields + '. 해당 필드를 제거하세요.';
  const missing = (field: string) => field + ': 올바른 자료형을 입력하세요 (필요: string).';
  for (const [args, error] of [
    [{ content, profile: 'generic' }], [loc], [{ ...loc, content }],
    [{ ...loc, content, profile: 'generic' }, unknown('"profile"')],
    [{ project }, missing('key')], [{ profile: 'generic' }, missing('content')],
    [{ content, extra: true }, unknown('"extra"')], [{ ...loc, extra: true }, unknown('"extra"')],
  ] as const) await call('docs_check', args, error);
  for (const [args, error] of [
    [{ ...item, assets: [item] }, unknown('"view", "image", "capture"')],
    [{ view: item.view, capture: item.capture }, missing('image')],
    [{ assets: [{ view: item.view, capture: item.capture }] }, missing('assets.0.image')],
    [{ ...item, extra: true }, unknown('"extra"')], [{ assets: [item], extra: true }, unknown('"extra"')],
    [item], [{ assets: [item] }],
  ] as const) {
    const result = await call('docs_asset_put', { ...asset, ...args }, error);
    if (!error) asset.base_hash = result.hash;
  }

  const { tools } = await client.listTools();
  assert.doesNotMatch(JSON.stringify(tools), /"\$(ref|defs)"/u);
  for (const [name, required, fields] of [
    ['docs_check', [], ['content', 'profile', 'captures', 'ledger', 'verbose', 'draft', 'edits', 'ledger_patch']],
    ['docs_save', ['project', 'key', 'type'], ['content', 'draft', 'title', 'initial', 'base_hash', 'base_version', 'history_id', 'shrink_ok', 'ledger', 'ledger_patch']],
    ['docs_asset_put', ['project', 'key', 'base_hash'], ['base_hash', 'view', 'capture', 'image', 'assets']],
  ] as const) {
    const schema = tools.find(tool => tool.name === name)!.inputSchema;
    assert.equal(schema.anyOf, undefined);
    assert.equal(schema.oneOf, undefined);
    assert.deepEqual(schema.required, required);
    assert.deepEqual(Object.keys(schema.properties!).sort(), [...Object.keys(loc), ...fields].sort());
  }
});
