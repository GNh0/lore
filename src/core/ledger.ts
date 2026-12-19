import { hash, normalize } from './files.js';
import { canonicalHeading } from './markdown.js';
import { LoreError, type Completeness, type Evidence, type Finding, type Ledger, type LedgerPatch, type Section, type SectionState } from './model.js';
import type { DocLayout, Issue } from './views.js';

export function ledgerSectionAliases(ledger: Ledger | null | undefined, sections: Section[]) {
  if (!ledger) return ledger;
  const names = new Set(sections.map(item => item.title));
  const aliases = new Map(sections.map(item => [canonicalHeading(item.title), item.title]));
  const rename = <T extends { section: string }>(item: T): T => {
    if (names.has(item.section)) return item;
    const section = aliases.get(canonicalHeading(item.section));
    return section ? { ...item, section } : item;
  };
  return { ...ledger, findings: ledger.findings.map(rename) };
}

export function normPath(value: string): string {
  return value.replace(/\\/gu, '/').replace(/^\.\//u, '');
}

function scopeIndex(scope: Ledger['scope']) {
  // Lookup uses the first spelling of a path, whereas a patch replaces the last value.
  const files = new Map<string, string>();
  const inputs = new Map<string, string>();
  for (const { path, hash } of scope.files) {
    const key = normPath(path);
    if (!files.has(key)) files.set(key, hash);
  }
  for (const { name, hash } of scope.inputs) if (!inputs.has(name)) inputs.set(name, hash);
  const lookup = (ref: string) => {
    const file = files.get(normPath(ref));
    const input = inputs.get(ref);
    return file && input && file !== input ? undefined : file ?? input;
  };
  return { files, inputs, lookup };
}

// An imported doc without a ledger (null) can start with a patch, a missing doc (undefined) cannot.
export function patchLedger(layout: DocLayout, previous: Ledger | null | undefined, patch: LedgerPatch) {
  for (const title of patch.sections) {
    if (!layout.locations.has(title)) throw new LoreError(`[${title}] 프로필에 정의되지 않은 섹션입니다.`);
  }
  const base = previous === null ? { scope: { files: [], inputs: [], not_read: [] }, findings: [] }
    : ledgerSectionAliases(previous, layout.sections);
  return mergeLedger(base ?? null, patch);
}

export function mergeLedger(previous: Ledger | null, patch: LedgerPatch): Ledger {
  if (!previous) throw new LoreError('[ledger_patch]: 이전 장부가 없습니다. 전체 ledger를 보내세요.');
  const sections = new Set(patch.sections);
  if (sections.size !== patch.sections.length) throw new LoreError('[ledger_patch]: patch.sections에 섹션이 중복됩니다.');
  for (const item of patch.findings) {
    if (!sections.has(item.section)) throw new LoreError(`[${item.section}]: ledger_patch.sections에 없는 섹션입니다.`);
  }
  function mergeScope<T extends { hash: string }>(old: T[], fresh: T[], key: (item: T) => string) {
    const merged = new Map(old.map(item => [key(item), item]));
    for (const item of fresh) merged.set(key(item), item);
    return [...merged.values()];
  }
  const resolvedNotRead = new Set(patch.scope?.resolved_not_read ?? []);
  const previousScope = scopeIndex(previous.scope);
  const nextScope: Ledger['scope'] = patch.scope ? {
    files: mergeScope(previous.scope.files, patch.scope.files, item => normPath(item.path)),
    inputs: mergeScope(previous.scope.inputs, patch.scope.inputs, item => item.name),
    not_read: [...new Set([
      ...previous.scope.not_read.filter(item => !resolvedNotRead.has(item)),
      ...patch.scope.not_read,
    ])],
  } : previous.scope;

  const fresh = patch.scope ? scopeIndex(nextScope) : previousScope;
  const stamp = (retained: boolean) => <T extends { evidence: Evidence[] }>(item: T): T => ({
    ...item, evidence: item.evidence.map(evidence => {
      if (evidence.hash !== undefined) return evidence;
      const ref = evidence.ref;
      const hash = (retained ? previousScope : fresh).lookup(ref);
      if (hash !== undefined) return { ...evidence, hash };
      if (retained && (fresh.files.has(normPath(ref)) || fresh.inputs.has(ref))) return { ...evidence, hash: null };
      return evidence;
    }),
  });
  const untouched = stamp(true);
  const patched = stamp(false);
  const columnKey = (item: NonNullable<Ledger['columns']>[number]) =>
    JSON.stringify([item.db?.toLowerCase(), item.table.toLowerCase(), item.column.toLowerCase()]);
  const columns = new Map((patch.columns ?? []).map(item => [columnKey(item), patched(item)]));
  const linkKey = (item: NonNullable<Ledger['links']>[number]) => JSON.stringify([item.from, item.to].map(node =>
    [node.kind, node.name.toLowerCase(), node.control?.toLowerCase(), node.binding?.toLowerCase()]));
  const links = new Map((patch.links ?? []).map(item => [linkKey(item), patched(item)]));

  return {
    scope: nextScope,
    findings: [...previous.findings.filter(item => !sections.has(item.section)).map(untouched), ...patch.findings.map(patched)],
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

export function findingsBySection(ledger: Ledger | null) {
  const groups = new Map<string, Finding[]>();
  for (const finding of ledger?.findings ?? []) {
    if (!groups.has(finding.section)) groups.set(finding.section, []);
    groups.get(finding.section)!.push(finding);
  }
  return groups;
}

export function state(questions: Section[], ledger: Ledger | null) {
  const groups = findingsBySection(ledger);
  const section_issues: Issue[] = [];
  const sections: SectionState[] = questions.map(section => {
    const findings = groups.get(section.title) ?? [];
    const open = new Set(findings.filter(isOpen).map(item => item.id));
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
    if (ledger && status !== 'answered' && !open.size) {
      const reasons = [
        ...(missing.length ? [`필요한 근거 유형: ${missing.join(', ')}`] : []),
        ...(needsFinding ? ['관찰 결론을 기록하세요(부정 관찰에는 확인 범위와 근거가 필요합니다).'] : []),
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

function hashInputs(inputs: { name: string; content: string }[]) {
  if (new Set(inputs.map(input => input.name)).size !== inputs.length) {
    throw new LoreError('[장부] inputs의 이름을 중복 없이 지정하세요.');
  }
  return new Map(inputs.map(input => [input.name, hash(normalize(input.content))]));
}

// File hashes come from where the source is (`supplied`); inputs are hashed here after normalize().
export function ledgerScope(supplied: Map<string, string>, inputs: { name: string; content: string }[]): Ledger['scope'] {
  return {
    files: [...supplied].map(([path, hash]) => ({ path, hash })),
    inputs: [...hashInputs(inputs)].map(([name, hash]) => ({ name, hash })),
    not_read: [],
  };
}

export function ledgerReuse(ledger: Ledger, supplied: Map<string, string>, inputs: { name: string; content: string }[]) {
  const { files, inputs: storedInputs } = scopeIndex(ledger.scope);
  const current = new Map<string, string>();
  for (const [path, hash] of supplied) current.set(normPath(path), hash);
  const inputHashes = hashInputs(inputs);
  return {
    ...ledger,
    findings: ledger.findings.map(finding => {
      const reusable = finding.evidence.length > 0 && finding.evidence.every(evidence => {
        if (evidence.hash === null) return false;
        const refPath = normPath(evidence.ref);
        const file = files.get(refPath);
        const input = storedInputs.get(evidence.ref);
        const fileHash = current.get(refPath);
        const inputHash = inputHashes.get(evidence.ref);
        if (evidence.hash === undefined) {
          return !!(file || input) && (!file || fileHash === file) && (!input || inputHash === input);
        }
        // An explicit hash must match every applicable source, including newly supplied ones.
        return !!(fileHash || inputHash)
          && (!(file || fileHash) || fileHash === evidence.hash)
          && (!(input || inputHash) || inputHash === evidence.hash);
      });
      return { ...finding, reusable };
    }),
    open: ledger.findings.filter(isOpen).map(item => item.id),
  };
}
