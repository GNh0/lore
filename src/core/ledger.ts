import { readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { hash, normalize } from './files.js';
import { canonicalHeading } from './markdown.js';
import { LoreError, type Completeness, type Evidence, type Finding, type Ledger, type LedgerPatch, type Section, type SectionState } from './model.js';
import type { Issue } from './views.js';

export function ledgerSectionAliases(ledger: Ledger | null | undefined, sections: Section[]) {
  if (!ledger) return ledger;
  const names = new Set(sections.map(item => item.title));
  const aliases = new Map(sections.map(item => [canonicalHeading(item.title), item.title]));
  const rename = <T extends { section: string }>(item: T): T => {
    if (names.has(item.section)) return item;
    const section = aliases.get(canonicalHeading(item.section));
    return section ? { ...item, section } : item;
  };
  return { ...ledger, findings: ledger.findings.map(rename), checklist: ledger.checklist.map(rename) };
}

export function normPath(value: string): string {
  return value.replace(/\\/gu, '/').replace(/^\.\//u, '');
}

function lookupScopeHash(scope: Ledger['scope'], ref: string): string | undefined {
  const normalizedRef = normPath(ref);
  const file = scope.files.find(item => normPath(item.path) === normalizedRef);
  const input = scope.inputs.find(item => item.name === ref);
  if (file && input && file.hash !== input.hash) return undefined;
  return file?.hash ?? input?.hash;
}

function hasScopeRef(scope: Ledger['scope'], ref: string): boolean {
  const normalizedRef = normPath(ref);
  return scope.files.some(item => normPath(item.path) === normalizedRef)
    || scope.inputs.some(item => item.name === ref);
}

export function mergeLedger(previous: Ledger | null, patch: LedgerPatch): Ledger {
  if (!previous) throw new LoreError('[ledger_patch]: 이전 장부가 없습니다. 전체 ledger를 보내세요.');
  const sections = new Set(patch.sections);
  if (sections.size !== patch.sections.length) throw new LoreError('[ledger_patch]: patch.sections에 섹션이 중복됩니다.');
  for (const item of [...patch.findings, ...patch.checklist]) {
    if (!sections.has(item.section)) throw new LoreError(`[${item.section}]: ledger_patch.sections에 없는 섹션입니다.`);
  }
  function mergeScope<T extends { hash: string }>(old: T[], fresh: T[], key: (item: T) => string) {
    const merged = new Map(old.map(item => [key(item), item]));
    for (const item of fresh) merged.set(key(item), item);
    return [...merged.values()];
  }
  const resolvedNotRead = new Set(patch.scope?.resolved_not_read ?? []);
  const previousScope = previous.scope;
  const nextScope: Ledger['scope'] = patch.scope ? {
    files: mergeScope(previous.scope.files, patch.scope.files, item => normPath(item.path)),
    inputs: mergeScope(previous.scope.inputs, patch.scope.inputs, item => item.name),
    not_read: [...new Set([
      ...previous.scope.not_read.filter(item => !resolvedNotRead.has(item)),
      ...patch.scope.not_read,
    ])],
  } : previous.scope;

  function untouched<T extends { evidence: Evidence[] }>(item: T): T {
    return { ...item, evidence: item.evidence.map(evidence => {
      if (evidence.hash !== undefined) return evidence;
      const prevHash = lookupScopeHash(previousScope, evidence.ref);
      if (prevHash !== undefined) return { ...evidence, hash: prevHash };
      if (hasScopeRef(nextScope, evidence.ref)) return { ...evidence, hash: null };
      return evidence;
    }) };
  }
  function patched<T extends { evidence: Evidence[] }>(item: T): T {
    return { ...item, evidence: item.evidence.map(evidence => {
      if (evidence.hash !== undefined) return evidence;
      const freshHash = lookupScopeHash(nextScope, evidence.ref);
      return freshHash !== undefined ? { ...evidence, hash: freshHash } : evidence;
    }) };
  }
  const columnKey = (item: NonNullable<Ledger['columns']>[number]) =>
    JSON.stringify([item.db?.toLowerCase(), item.table.toLowerCase(), item.column.toLowerCase()]);
  const columns = new Map((patch.columns ?? []).map(item => [columnKey(item), patched(item)]));
  const linkKey = (item: NonNullable<Ledger['links']>[number]) => JSON.stringify([item.from, item.to].map(node =>
    [node.kind, node.name.toLowerCase(), node.control?.toLowerCase(), node.binding?.toLowerCase()]));
  const links = new Map((patch.links ?? []).map(item => [linkKey(item), patched(item)]));

  return {
    scope: nextScope,
    findings: [...previous.findings.filter(item => !sections.has(item.section)).map(untouched), ...patch.findings.map(patched)],
    checklist: [...previous.checklist.filter(item => !sections.has(item.section)), ...patch.checklist],
    ...(previous.columns || patch.columns ? { columns: [
      ...(previous.columns ?? []).filter(item => !columns.has(columnKey(item))).map(item => patch.scope ? untouched(item) : item),
      ...columns.values(),
    ] } : {}),
    ...(previous.links || patch.links ? { links: [
      ...(previous.links ?? []).filter(item => !links.has(linkKey(item))).map(item => patch.scope ? untouched(item) : item),
      ...links.values(),
    ] } : {}),
  };
}

export function isOpen(finding: Finding): boolean {
  return finding.kind === 'unknown' || finding.kind === 'needs_runtime' || !!finding.also || !!finding.open;
}

export function state(questions: Section[], ledger: Ledger | null) {
  const section_issues: Issue[] = [];
  const sections: SectionState[] = questions.map(section => {
    const findings = ledger?.findings.filter(item => item.section === section.title) ?? [];
    const check = ledger?.checklist.find(item => item.section === section.title);
    const open = new Set([...findings.filter(isOpen).map(item => item.id), ...(check?.open ?? [])]);
    const answered = findings.filter(item => item.kind === 'observed' && !isOpen(item));
    const hasObservation = answered.some(item => !item.negative || (!!item.searched && item.evidence.length > 0));
    const metNeeds = new Set<string>();
    for (const item of answered) {
      let canSubstitute = !!item.negative;
      for (const evidence of item.evidence) {
        metNeeds.add(evidence.type);
        if (evidence.type === 'tool' || evidence.type === 'human') canSubstitute = true;
      }
      if (canSubstitute && item.satisfies) {
        for (const need of item.satisfies) metNeeds.add(need);
      }
    }
    const missing = section.needs.filter(need => !metNeeds.has(need));
    const needsFinding = section.requires_finding !== false && !hasObservation;
    let status: SectionState['status'] = 'unresolved';
    if (ledger && !needsFinding && !missing.length && !open.size) status = 'answered';
    else if (findings.some(item => item.kind === 'observed' || item.kind === 'inferred')) status = 'partial';
    if (check?.status === 'unresolved' || (check?.status === 'partial' && status === 'answered')) status = check.status;
    if (ledger && status !== 'answered' && (check?.status === 'answered' || !open.size)) {
      const reasons = [
        ...(missing.length ? [`필요한 근거 유형: ${missing.join(', ')}`] : []),
        ...(needsFinding ? ['관찰 결론을 기록하세요(부정 관찰에는 확인 범위와 근거가 필요합니다).'] : []),
        ...(check?.status === 'answered' && open.size ? [`미확인 결론: ${open.size}건`] : []),
      ];
      if (reasons.length) section_issues.push({ section: section.title, reason: reasons.join(' / ') });
    }
    return { section: section.title, status, open_count: open.size };
  });
  const completeness: Completeness = !ledger ? '근거없음'
    : !sections.length || sections.every(item => item.status === 'answered') ? '완료'
    : sections.every(item => item.status === 'unresolved') ? '미완' : '부분';
  return { sections, completeness, open_count: sections.reduce((sum, item) => sum + item.open_count, 0), section_issues };
}

export function fileHashes(root: string, files: string[], skipOutside = false) {
  const current = new Map<string, string>();
  let canonicalRoot: string | undefined;
  for (const file of new Set(files)) {
    const path = resolve(root, file);
    const rel = relative(root, path);
    if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) {
      if (skipOutside) continue;
      throw new LoreError(`[ledger] 근거 파일이 프로젝트 폴더 밖에 있습니다: ${file}`);
    }
    try {
      const real = realpathSync(path);
      const inside = relative(canonicalRoot ??= realpathSync(root), real);
      if (inside === '..' || inside.startsWith('..' + sep) || isAbsolute(inside) || !statSync(real).isFile()) continue;
      current.set(file, hash(readFileSync(real)));
    }
    catch { /* unreadable files are treated as non-reusable */ }
  }
  return current;
}

function hashInputs(inputs: { name: string; content: string }[]) {
  if (new Set(inputs.map(input => input.name)).size !== inputs.length) {
    throw new LoreError('[장부] inputs의 이름을 중복 없이 지정하세요.');
  }
  return new Map(inputs.map(input => [input.name, hash(normalize(input.content))]));
}

export function ledgerScope(root: string, files: string[], inputs: { name: string; content: string }[]) {
  const current = fileHashes(root, files.map(normPath));
  const missingFiles = [...new Set(files.map(normPath))].filter(file => !current.has(file));
  const scope: Ledger['scope'] = {
    files: [...current].map(([path, hash]) => ({ path, hash })),
    inputs: [...hashInputs(inputs)].map(([name, hash]) => ({ name, hash })),
    not_read: missingFiles,
  };
  return scope;
}

export function ledgerReuse(ledger: Ledger, root: string, files: string[], inputs: { name: string; content: string }[]) {
  const knownFiles = new Set([
    ...ledger.scope.files.map(item => normPath(item.path)),
    ...ledger.findings.flatMap(finding => finding.evidence.filter(item => typeof item.hash === 'string').map(item => normPath(item.ref))),
  ]);
  const current = fileHashes(root, files.map(normPath).filter(file => knownFiles.has(file)));
  const inputHashes = hashInputs(inputs);
  return {
    ...ledger,
    findings: ledger.findings.map(finding => {
      const reusable = finding.evidence.length > 0 && finding.evidence.every(evidence => {
        if (evidence.hash === null) return false;
        const refPath = normPath(evidence.ref);
        const file = ledger.scope.files.find(item => normPath(item.path) === refPath);
        const input = ledger.scope.inputs.find(item => item.name === evidence.ref);
        if (typeof evidence.hash === 'string') {
          const hasCurrentFile = current.has(refPath);
          const hasCurrentInput = inputHashes.has(evidence.ref);
          if (!hasCurrentFile && !hasCurrentInput) return false;
          return (!file || current.get(refPath) === evidence.hash)
            && (!input || inputHashes.get(evidence.ref) === evidence.hash)
            && (!hasCurrentFile || current.get(refPath) === evidence.hash)
            && (!hasCurrentInput || inputHashes.get(evidence.ref) === evidence.hash);
        }
        return !!(file || input)
          && (!file || current.get(refPath) === file.hash)
          && (!input || inputHashes.get(evidence.ref) === input.hash);
      });
      return { ...finding, reusable };
    }),
    open: [...new Set([...ledger.findings.filter(isOpen).map(item => item.id), ...ledger.checklist.flatMap(item => item.open)])],
  };
}
