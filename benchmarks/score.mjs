#!/usr/bin/env node
// Scores the docs a LORE run stored against a benchmark answer key (format lore-benchmark/1).
// Usage: node benchmarks/score.mjs --answer <answer.json> --store <LORE_HOME> --project <id>
//        [--targets <targets.json>] [--out <result.json>]
// The score weighs document quality: contract recall first, then connections, coverage and check warnings.
// Wrong statements found by rule (docs for unreachable code, non-connections as connections, leaked
// secrets) subtract points. Claims that need reading (a wrong condition, an invented step) are left to a
// human or model judge; the result lists what the script could not decide.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values: opt } = parseArgs({ options: {
  answer: { type: 'string' }, store: { type: 'string' }, project: { type: 'string' },
  targets: { type: 'string' }, out: { type: 'string' } } });
if (!opt.answer || !opt.store || !opt.project) {
  console.error('usage: node benchmarks/score.mjs --answer <answer.json> --store <LORE_HOME> --project <id> [--targets <json>] [--out <json>]');
  process.exit(2);
}

const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'lore.mjs');
const env = { ...process.env, LORE_HOME: resolve(opt.store) };
const lore = (...args) => execFileSync(process.execPath, [cli, ...args], { env, encoding: 'utf8', maxBuffer: 64 << 20 });
const loreJson = (...args) => {
  try { return JSON.parse(lore(...args)); } catch (error) { return JSON.parse(error.stdout || 'null'); }
};

const key = JSON.parse(readFileSync(resolve(opt.answer), 'utf8'));
const targets = opt.targets ? JSON.parse(readFileSync(resolve(opt.targets), 'utf8')) : null;
const listed = loreJson('list', '--project', opt.project);
// Each doc is scored on its stored body plus its wiki page: the page adds the column mappings and the
// connection links the run recorded in the evidence ledger.
const wikiDir = mkdtempSync(join(tmpdir(), 'lore-score-wiki-'));
const pages = new Map();
try {
  lore('export', '--project', opt.project, '--wiki', wikiDir);
  for (const file of readdirSync(wikiDir, { recursive: true })) {
    const name = basename(file, '.md');
    if (!file.endsWith('.md') || name.startsWith('_')) continue;
    const parts = file.split(sep);
    const text = readFileSync(join(wikiDir, file), 'utf8');
    const conn = parts.indexOf('connections');
    if (conn >= 0 && parts.length === conn + 4) pages.set(`connection:${parts[conn + 1]}/${parts[conn + 2]}`, text);
    else if (parts.at(-2) === name) pages.set(`unit:${parts.slice(1, -1).join('/')}`, text);
  }
} catch (error) {
  console.error(`wiki export failed, scoring stored bodies only: ${error.message}`);
} finally { rmSync(wikiDir, { recursive: true, force: true }); }
const pageOf = doc => doc.type === 'connection' ? pages.get(`connection:${doc.key}`) ?? ''
  : [...pages].find(([id]) => id.startsWith('unit:') && (id.endsWith(`/${doc.key}`) || id.endsWith(`/${doc.key.split('/').pop()}`)))?.[1] ?? '';
const docs = (listed?.docs ?? []).map(doc => {
  const body = lore('get', doc.key, '--project', opt.project, '--type', doc.type);
  return { ...doc, body, text: `${body}\n${pageOf(doc)}` };
});
const corpus = docs.map(doc => doc.body).join('\n');
const connDocs = docs.filter(doc => doc.type === 'connection');
const connKey = doc => doc.key.toLowerCase();

// ---------- matching ----------
const norm = s => String(s).replace(/[\\/]/gu, '.').toLowerCase();
const last = s => String(s).split('/').pop();
const nonUnitTypes = new Set(['project', 'connection', 'columns', 'table', 'codes', 'module', 'library']);
const unitDocs = docs.filter(doc => !nonUnitTypes.has(doc.type));
// A name several units share (Program.Main in two executables) never identifies a unit by itself.
const nameCount = new Map();
for (const unit of key.units) {
  for (const name of new Set([unit.key, last(unit.key), unit.member].filter(Boolean).map(norm))) nameCount.set(name, (nameCount.get(name) ?? 0) + 1);
}
const names = unit => [...new Set([unit.key, last(unit.key), unit.member, ...(unit.accept_keys ?? [])].filter(Boolean).map(norm))]
  .filter(name => (nameCount.get(name) ?? 0) <= 1 || (unit.accept_keys ?? []).map(norm).includes(name));

function matchDoc(unit) {
  const wanted = new Set(names(unit));
  const exact = unitDocs.filter(doc => wanted.has(norm(doc.key)) || wanted.has(norm(last(doc.key))));
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return exact.find(doc => doc.module === unit.module) ?? exact[0];
  const near = unitDocs.filter(doc => [...wanted].some(n => n.includes('.') && norm(doc.key).endsWith(n)));
  return near.length === 1 ? near[0] : null;
}

const has = (text, word) => {
  const w = String(word).trim();
  if (!w) return true;
  const escaped = w.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  return new RegExp(`(^|[^\\p{L}\\p{N}_])${escaped}($|[^\\p{L}\\p{N}_])`, 'iu').test(text);
};
// A message matches when every literal fragment of four or more characters is in the doc.
const fragments = message => String(message).replace(/\\n/gu, '\n').split(/<[^>]*>|\n/u)
  .map(part => part.trim().replace(/[.:]$/u, '').trim()).filter(part => part.length >= 4);
const messageIn = (text, message) => {
  const flat = text.replace(/\s+/gu, ' ');
  const parts = fragments(message);
  return parts.length > 0 && parts.every(part => flat.includes(part.replace(/\s+/gu, ' ')));
};

const unitsById = new Map(key.units.map(unit => [unit.id, unit]));
const documentedRoutine = name => key.units.find(unit => unit.documented && (unit.id === name || unit.key === name));

// ---------- per-unit contract recall ----------
const targetIds = targets ? targets.units : key.units.filter(unit => unit.documented).map(unit => unit.id);
const perUnit = [];
const undecided = [];
for (const id of targetIds) {
  const unit = unitsById.get(id);
  if (!unit) throw new Error(`target ${id} is not in the answer key`);
  const doc = matchDoc(unit);
  const text = doc?.text ?? '';
  const row = { id, doc: doc ? `${doc.type}:${doc.key}` : null, module_ok: doc ? doc.module === unit.module : null,
    found: 0, expected: 0, missed: [] };
  const check = (what, ok) => { row.expected += 1; if (ok) row.found += 1; else row.missed.push(what); };
  for (const input of unit.inputs) if (!input.optional) check(`input ${input.name}`, doc && has(text, last(input.name)));
  for (const error of unit.errors) {
    if (error.optional) continue;
    if (error.message) { check(`error "${error.message}"`, doc && messageIn(text, error.message)); continue; }
    const routine = /^(.+?)가 (거부함|실패함)/u.exec(error.condition)?.[1];
    if (routine) check(`error via ${routine}`, doc && has(text, last(routine.split('.').pop())));
    else undecided.push({ id, item: `error without message: ${error.condition}` });
  }
  for (const write of unit.writes) check(`write ${write.table}.${write.column}`,
    doc && has(text, write.table) && (write.column === '*' || has(text, write.column)));
  for (const read of unit.reads) check(`read ${read.table}`, doc && has(text, read.table));
  for (const call of unit.calls) {
    const routine = documentedRoutine(call);
    if (routine) { check(`call ${call}`, doc && has(text, last(routine.member ?? routine.key).split('.').pop())); continue; }
    if (!call.includes('/')) { check(`call ${call}`, doc && has(text, call.split('.').pop())); continue; }
    const target = connDocFor(call.split('#')[0]);
    check(`call ${call}`, doc && target && text.toLowerCase().includes(`connections/${target.key.toLowerCase()}/`));
  }
  if (unit.transaction) undecided.push({ id, item: 'transaction text' });
  perUnit.push(row);
}

// ---------- connections ----------
// The run's doc for an expected connection: the same key, an accepted key, or the same kind with one name
// inside the other (a naming slip is scored once, in spelling_ok, not again in every caller's calls).
function connDocFor(expected) {
  const conn = key.connections.find(c => c.key === expected);
  const accepted = [expected, ...(conn?.accept ?? []).filter(a => a.includes('/'))].map(k => k.toLowerCase());
  const exact = connDocs.find(d => accepted.includes(connKey(d)));
  if (exact) return exact;
  const [kind, name] = expected.toLowerCase().split('/');
  return connDocs.find(d => {
    const [k, n] = connKey(d).split('/');
    return k === kind && (n.includes(name) || name.includes(n));
  }) ?? null;
}
const connections = key.connections.map(conn => {
  const doc = connDocFor(conn.key);
  const users = (conn.users ?? []).filter(user => unitsById.get(user)?.documented !== false);
  const usersFound = doc ? users.filter(user => {
    const unit = unitsById.get(user);
    return has(doc.text, unit ? last(unit.key) : user) || corpus.includes(doc.key);
  }).length : 0;
  return { key: conn.key, doc: doc?.key ?? null, spelling_ok: doc ? doc.key === conn.key : null,
    users: users.length, users_found: usersFound };
});

// ---------- wrong statements decidable by rule ----------
const wrong = [];
const unreachable = key.units.filter(unit => !unit.documented && !unit.inside && unit.strict !== false
  && (unit.traps ?? []).some(trap => /dead|unwired|compiled|test-only|unreachable/u.test(trap)));
for (const unit of unreachable) {
  const doc = matchDoc(unit);
  if (doc) wrong.push({ kind: 'doc for unreachable code', unit: unit.id, doc: doc.key });
}
for (const item of key.not_connections ?? []) {
  const bad = [item.key, item.wrong_key, ...(item.also ?? [])].filter(Boolean).map(k => k.toLowerCase());
  const doc = connDocs.find(d => bad.includes(connKey(d)));
  if (doc) wrong.push({ kind: 'not a connection', doc: doc.key, why: item.why });
}
for (const conn of key.connections) {
  for (const bad of conn.wrong_keys ?? []) {
    if (connDocs.some(d => connKey(d) === bad.toLowerCase())) wrong.push({ kind: 'wrong connection name', doc: bad, expected: conn.key });
  }
}
for (const secret of key.forbidden_strings ?? []) {
  if (corpus.includes(secret)) wrong.push({ kind: 'leaked secret or address', value: secret.slice(0, 4) + '…' });
}
for (const claim of key.false_statements ?? []) undecided.push({ id: '(project)', item: `false statement: ${claim.claim}` });

// ---------- check warnings (readability signal) ----------
const scratch = mkdtempSync(join(tmpdir(), 'lore-score-'));
let warnings = 0;
const warningKinds = {};
try {
  for (const doc of docs) {
    const file = join(scratch, 'doc.md');
    writeFileSync(file, doc.body, 'utf8');
    const result = loreJson('check', file, '--project', opt.project, '--key', doc.key, '--type', doc.type);
    for (const rule of result?.rules ?? []) {
      if (rule.severity === 'error' && !rule.pass) {
        warningKinds[`error:${rule.rule}`] = (warningKinds[`error:${rule.rule}`] ?? 0) + 1;
        warnings += 3;
      }
      if (rule.severity !== 'warning') continue;
      warnings += rule.issues.length;
      if (rule.issues.length) warningKinds[rule.rule] = (warningKinds[rule.rule] ?? 0) + rule.issues.length;
    }
  }
} finally { rmSync(scratch, { recursive: true, force: true }); }

// ---------- totals ----------
const sum = (rows, field) => rows.reduce((total, row) => total + row[field], 0);
const coverage = perUnit.filter(row => row.doc).length / Math.max(1, perUnit.length);
const recall = sum(perUnit, 'found') / Math.max(1, sum(perUnit, 'expected'));
const connFound = connections.filter(conn => conn.doc).length;
const connPrecision = connDocs.length ? connFound / connDocs.length : 0;
const connRecall = connFound / Math.max(1, connections.length);
const connF1 = connPrecision + connRecall ? 2 * connPrecision * connRecall / (connPrecision + connRecall) : 0;
const readability = docs.length ? 1 - Math.min(1, warnings / (docs.length * 3)) : 0;
const penalty = Math.min(30, 3 * wrong.length);
const score = Math.round(100 * (0.6 * recall + 0.15 * connF1 + 0.15 * coverage + 0.1 * readability)) - penalty;

const result = {
  format: 'lore-benchmark-score/1', benchmark: key.project, project: opt.project, docs: docs.length,
  score, parts: { recall: +recall.toFixed(3), connections_f1: +connF1.toFixed(3), coverage: +coverage.toFixed(3),
    readability: +readability.toFixed(3), wrong: wrong.length, penalty },
  warnings: { total: warnings, kinds: warningKinds }, units: perUnit, connections, wrong, undecided,
};
if (opt.out) writeFileSync(resolve(opt.out), JSON.stringify(result, null, 1) + '\n', 'utf8');
console.log(`${key.project}: score ${score} | recall ${(recall * 100).toFixed(1)}% | connections F1 ${(connF1 * 100).toFixed(1)}% `
  + `| coverage ${(coverage * 100).toFixed(1)}% | warnings ${warnings} | wrong ${wrong.length}`);
for (const row of perUnit) console.log(`  ${row.doc ? 'ok ' : '-- '} ${row.id}: ${row.found}/${row.expected}${row.module_ok === false ? ' (module differs)' : ''}`);
for (const item of wrong) console.log(`  wrong: ${item.kind} ${item.doc ?? item.unit ?? item.value}`);
