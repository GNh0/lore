import assert from 'node:assert/strict';
import test from 'node:test';
import { hash } from '../src/core/files.js';
import { ledgerReuse, mergeLedger } from '../src/core/ledger.js';
import { schemaChanges, type SchemaSnapshot } from '../src/core/schema.js';

test('장부: 같은 경로의 첫 해시를 조회하고 파일과 입력이 충돌하면 해시를 확정하지 않는다', () => {
  const path = 'orders/form.ts';
  const files = [{ path: './' + path, hash: hash('first') }, { path, hash: hash('last') }];
  const finding = { id: 'A', kind: 'observed' as const, section: '입력', claim: '주문 번호를 받는다.',
    evidence: [{ type: 'source', ref: path, where: '1' }] };
  const ledger = { scope: { files, inputs: [], not_read: [] }, findings: [finding] };
  const patch = { sections: ['결과'], findings: [] };
  assert.equal(ledgerReuse(ledger, new Map([[path, hash('first')]]), []).findings[0].reusable, true);
  assert.equal(mergeLedger(ledger, patch).findings[0].evidence[0].hash, hash('first'));
  const conflict = { ...ledger, scope: { ...ledger.scope, inputs: [{ name: path, hash: hash('other') }] } };
  assert.equal(mergeLedger(conflict, patch).findings[0].evidence[0].hash, null);
});

test('스키마: 컬럼 이름 표기와 인덱스 열 순서의 변경을 추가·삭제와 구별한다', () => {
  const snapshot = (names: string[], columns: string[]): SchemaSnapshot => ({
    format: 'lore-schema/1', source: 'catalog', tables: [{ name: 'Orders', description: '',
      columns: names.map(name => ({ name, type: 'int', nullable: false, pk: false, description: '' })),
      indexes: [{ name: 'Lookup', unique: false, primary: false, columns }] }],
  });
  assert.deepEqual(schemaChanges(snapshot(['A', 'B', 'C'], ['A', 'B']), snapshot(['a', 'B', 'D'], ['B', 'a'])),
    [{ name: 'Orders', what: '추가 컬럼: D / 삭제 컬럼: C / 변경 컬럼: a / 변경 인덱스: Lookup' }]);
});
