import { evidenceRows, headingSpan, markdownLines, markerProse, parseMarkdown, visibleHeadings, type Heading } from './markdown.js';
import { findingsBySection } from './ledger.js';
import { containsSecret, LoreError, type Ledger, type SaveInput, type Section } from './model.js';
import type { SchemaSnapshot } from './schema.js';
import type { CodesSnapshot } from './codes.js';
import type { Issue } from './views.js';
import type { DocRecord, HistoryRow } from '../store/store.js';

export { containsSecret } from './model.js';
export const markers = {
  inferred: '(추정)', unknown: '(확인 필요)', needs_runtime: '(실행 확인 필요)',
} as const;
const invalidExecutionMarker = /\(실행 확인 완료\)/u;
const executed = /\(실행 확인(?: 완료)?\)|실행(?:으로|하여)[ \t]+확인(?:했(?:다|습니다|음)|하였(?:다|습니다|음)|함)(?![가-힣])|실행(?:으로|하여)?[ \t]+확인(?:을)?[ \t]*완료(?:(?:했(?:다|습니다|음)|하였(?:다|습니다|음)|함)(?![가-힣])|(?![가-힣]|[ \t]+(?:여부|예정|필요|전|후|대기)))/u;

export class LedgerIssues extends LoreError {
  constructor(readonly issues: Issue[]) {
    super(issues.map(({ section, line, reason }) => `[${section}]${line ? ` ${line}행` : ''}: ${reason}`).join('\n'));
  }
}

function fail(section: string, reason: string, row?: string): never {
  throw new LoreError(`[${section}]${row ? ` 행/결론 ${row}` : ''}: ${reason}`);
}

function matchingField(value: unknown, matches: (text: string) => boolean, path = '', serializedPairs = false): string | undefined {
  if (typeof value === 'string') return matches(value) ? path || 'metadata' : undefined;
  if (!value || typeof value !== 'object') return undefined;
  const array = Array.isArray(value);
  for (const [key, item] of Object.entries(value)) {
    const at = path ? path + '.' : '';
    if (matches(key)) return at + '<필드명>';
    const field = matchingField(item, matches, at + key, serializedPairs);
    if (field) return field;
    if (!array && serializedPairs && (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean')
      && matches(JSON.stringify({ [key]: item }))) return at + key;
  }
}

export function secretLines(content: string): number[] {
  return content.split(/\r\n?|\n/u).flatMap((line, index) => containsSecret(line) ? [index + 1] : []);
}

export function guardSecrets(content: string, metadata: unknown, label = 'content'): void {
  const line = secretLines(content)[0];
  const reason = '연결 문자열이나 비밀값을 제거하세요.';
  if (line === undefined && containsSecret(content)) throw new LoreError('[' + label + ']: ' + reason);
  if (line !== undefined) throw new LoreError('[' + label + '] ' + line + '행: ' + reason);
  const field = matchingField(metadata, containsSecret, '', true);
  if (field !== undefined) throw new LoreError('[' + field + ']: ' + reason);
  const serialized = JSON.stringify(metadata);
  if (serialized && containsSecret(serialized)) throw new LoreError('[metadata]: ' + reason);
}

export function guardConnection(content: string, metadata: unknown): void {
  guardSecrets(content, metadata);
  const address = /\b(?:https?|s?ftp|smb|file|wss?|smtps?|imaps?|pop3s?):\/\/[^\s<>]+|\\\\[\w.-]+\\|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/iu;
  const line = content.split(/\r\n?|\n/u).findIndex(value => address.test(value));
  const field = line < 0 ? matchingField(metadata, value => address.test(value)) : undefined;
  const reason = '실제 접속 주소 대신 설정 항목 이름이나 호출 클래스를 적으세요.';
  if (line >= 0) throw new LoreError('[외부 연결] content ' + (line + 1) + '행: ' + reason);
  if (field !== undefined) fail('외부 연결', reason, field);
}

function snapshotGuard(section: string) {
  const secret = (row: string, value: string) => {
    if (containsSecret(value)) fail(section, '연결 문자열이나 비밀값을 제거하세요.', row);
  };
  // Check fields in order before testing the first one for uniqueness.
  function rows<K extends string, T extends Record<K, string>>(path: string, items: T[], fields: [K, ...K[]],
    children?: (row: string, item: T) => void, duplicate = '이름이 중복됩니다. 같은 이름은 한 번만 입력하세요.', exact = false) {
    const seen = new Set<string>();
    for (const [index, item] of items.entries()) {
      const row = path + '.' + index;
      for (const field of fields) secret(row + '.' + field, item[field]);
      const value = item[fields[0]];
      const key = exact ? value : value.toLowerCase();
      if (seen.has(key)) fail(section, duplicate, row + '.' + fields[0]);
      seen.add(key);
      children?.(row, item);
    }
  }
  return { secret, rows };
}

export function guardSchema(project: string, snapshot: SchemaSnapshot, db?: string): void {
  const { secret, rows } = snapshotGuard('스키마');
  secret('project', project);
  if (db !== undefined) secret('db', db);
  secret('source', snapshot.source);
  rows('tables', snapshot.tables, ['name', 'description'], (row, table) => {
    rows(row + '.columns', table.columns, ['name', 'type', 'description']);
    rows(row + '.indexes', table.indexes ?? [], ['name'], (field, index) => {
      index.columns.forEach((column, at) => secret(field + '.columns.' + at, column));
    });
  });
}

export function guardCodes(project: string, snapshot: CodesSnapshot): void {
  const { secret, rows } = snapshotGuard('코드 마스터');
  secret('project', project);
  secret('source', snapshot.source);
  rows('groups', snapshot.groups, ['id', 'name'], (row, group) => {
    rows(row + '.codes', group.codes, ['value', 'name'], undefined, '그룹 안에서 중복 값을 제거하세요.', true);
  }, '중복 그룹 ID를 제거하세요.');
  guardSecrets('', snapshot);
}

function visibleLength(lines: string[]): number {
  return [...lines.join('\n').replace(/\s+/gu, '')].length;
}

export function guardSave(input: SaveInput, content: string, sections: Section[], current: DocRecord | undefined,
  ledger: Ledger | null, history: HistoryRow | undefined, imported = false, locations?: Map<string, Heading>,
  authored = (body: string) => body): void {
  guardParsedSave(undefined, input, content, sections, current, ledger, history, imported, locations, authored);
}

export function guardParsedSave(parsed: ReturnType<typeof parseMarkdown> | undefined,
  ...[input, content, sections, current, ledger, history, imported = false, locations, authored]: Parameters<typeof guardSave>): void {
  if (current) {
    if (input.initial) {
      fail('문서', '이미 문서가 있습니다. initial을 빼고 현재 base_hash를 지정하세요.');
    }
    if (input.base_hash !== current.hash) {
      fail('문서', 'base_hash가 현재 버전과 다릅니다. docs_get으로 최신 본문과 장부를 다시 읽으세요.');
    }
    // Only the first version is unambiguous without a version number: ledger-only saves reuse the body hash.
    if (input.base_version !== undefined ? input.base_version !== current.version
      : current.version > 1 && (input.ledger || input.ledger_patch)) {
      fail('문서', 'base_version이 없거나 현재 버전과 다릅니다. docs_get(ledger: true)으로 본문과 장부를 다시 읽고 변경을 재적용한 뒤 version을 base_version으로 보내세요.');
    }
  } else {
    if (input.base_hash !== undefined || input.base_version !== undefined) {
      fail('문서', '최초 작성에는 base_hash와 base_version을 쓰지 않습니다. key/module을 확인하거나 initial: true만 지정하세요.');
    }
    if (!input.initial) {
      fail('문서', '문서를 찾을 수 없습니다. key/module을 확인하거나 최초 작성이면 initial: true를 지정하세요.');
    }
  }
  if (!content.trim()) fail('문서', '본문을 작성하세요.');
  guardSecrets(content, { title: input.title, ledger });
  parsed ??= parseMarkdown(content);
  if (parsed.unclosedFence) fail('문서', '닫히지 않은 코드 블록을 닫으세요.');
  if (parsed.unclosedComment) fail('문서', '닫히지 않은 HTML 주석을 닫으세요.');
  if (current && !input.shrink_ok && visibleLength(authored ? markdownLines(authored(content)) : parsed.lines)
    < visibleLength(markdownLines(authored ? authored(current.content) : current.content)) / 2) {
    fail('문서', '본문이 직전 버전의 50% 미만으로 줄었습니다. 의도한 축소라면 shrink_ok: true를 지정하세요.');
  }
  if (history && !new RegExp(`이력\\s*#${history.hist_no}(?![0-9])`, 'u').test(parsed.lines.join('\n'))) {
    fail('이력', `본문에 '이력 #${history.hist_no}'를 표시하세요.`);
  }
  guardLedger(content, sections, ledger, imported, locations, input.type === 'project', false, parsed.lines);
}

export function guardLedger(content: string, sections: Section[], ledger: Ledger | null, imported = false,
  locations?: Map<string, Heading>, project = false, aliases = false, visibleLines = markdownLines(content)): void {
  if (project && !sections.some(item => item.title === '공통 컬럼')) {
    visibleLines = visibleLines.slice();
    const headings = visibleHeadings(visibleLines);
    for (const heading of headings.filter(item => item.level === 2 && item.title === '공통 컬럼')) {
      visibleLines.fill('', heading.index, headingSpan(headings, heading, visibleLines.length).end);
    }
    if (ledger) ledger = { ...ledger, findings: ledger.findings.filter(item => item.section !== '공통 컬럼') };
  }
  const allHeadings = visibleHeadings(visibleLines);
  const requiredHeadings = sections.map(section => {
    const matched = locations ? [locations.get(section.title)].filter((item): item is Heading => !!item)
      : allHeadings.filter(item => item.title === section.title);
    if (matched.length !== 1) {
      fail(section.title, matched.length ? '필수 섹션 제목이 중복됩니다.' : '필수 섹션 제목을 추가하세요.');
    }
    return { section, heading: matched[0] };
  });
  if (!locations && requiredHeadings.length > 1) {
    const expectedLevel = requiredHeadings[0].heading.level;
    for (const { section, heading } of requiredHeadings.slice(1)) {
      if (heading.level !== expectedLevel) {
        fail(section.title, `필수 섹션의 제목 수준을 '${requiredHeadings[0].section.title}'(h${expectedLevel})와 맞추세요.`);
      }
    }
  }
  if (imported) return;
  if (!ledger && sections.length) fail('장부', '질문이 정의된 문서에는 ledger 또는 ledger_patch가 필요합니다.');

  const sectionsByTitle = new Map(sections.map(item => [item.title, item]));
  const allowedKinds = new Set(['tool', 'runtime', 'human', ...sections.flatMap(item => [...item.needs, ...(item.optional_needs ?? [])])]);
  const ids = new Set<string>();
  const issues: Issue[] = [];
  for (const finding of ledger?.findings ?? []) {
    const { section, evidence, kind, id, row } = finding;
    const label = row ? `${row} (${id})` : id;
    if (!sectionsByTitle.has(section)) fail(section, '프로필에 정의되지 않은 섹션입니다.', label);
    if (ids.has(id)) fail(section, '결론 ID가 중복됩니다.', label);
    ids.add(id);
    if ((kind === 'observed' || kind === 'inferred')
      && ((!finding.negative && !evidence.length) || evidence.some(item => !item.ref || !item.where))) {
      fail(section, `${kind} 결론에는 ref와 where가 있는 근거가 필요합니다 (negative: true이며 searched를 적은 경우 제외).`, label);
    }
    for (const item of evidence) {
      if (!allowedKinds.has(item.type)) fail(section, `정의되지 않은 근거 유형: '${item.type}'.`, label);
    }
    if (finding.satisfies?.length) {
      const canSubstitute = !!finding.negative || evidence.some(item => item.type === 'tool' || item.type === 'human');
      if (!canSubstitute) {
        fail(section, 'satisfies는 부정 결론 또는 tool/human 근거가 있는 결론에만 사용하세요.', label);
      }
      const definition = sectionsByTitle.get(section)!;
      const sectionNeeds = new Set([...definition.needs, ...(definition.optional_needs ?? [])]);
      for (const need of finding.satisfies) {
        if (!sectionNeeds.has(need)) {
          fail(section, `satisfies에 '${section}' 섹션의 needs 또는 optional_needs에 없는 '${need}'가 있습니다.`, label);
        }
      }
    }
    if (kind === 'inferred' && !finding.reason) fail(section, '추정 결론에 reason을 적으세요.', label);
    if ((kind === 'unknown' || kind === 'needs_runtime' || finding.also) && !finding.open) {
      fail(section, '미확인 결론의 open에 무엇을 어디서 확인할지 적으세요.', label);
    }
    if (finding.negative && !finding.searched) fail(section, '부정 결론의 searched에 확인한 범위를 적으세요.', label);
    const completion = executed.exec(finding.claim);
    if (completion && !evidence.some(item => item.type === 'runtime')) {
      issues.push({ section, reason: `행/결론 ${label}: '${completion[0]}'에는 runtime 근거가 필요합니다.` });
    }
  }
  const markerEntries = Object.entries(markers) as [keyof typeof markers, string][];
  const groups = findingsBySection(ledger);
  const ownedLines = new Set<number>();
  const rawLines = content.split('\n');
  for (const { section: { title, row_evidence }, heading } of requiredHeadings) {
    const span = headingSpan(allHeadings, heading, visibleLines.length);
    const nested = requiredHeadings.filter(item => item.heading.index >= span.start && item.heading.index < span.end)
      .map(item => ({ start: item.heading.index, end: headingSpan(allHeadings, item.heading, visibleLines.length).end }));
    ownedLines.add(heading.index);
    for (let lineIndex = span.start; lineIndex < span.end; lineIndex++) ownedLines.add(lineIndex);
    const prose = visibleLines.slice(span.start, span.end)
      .map((line, index) => nested.some(child => index + span.start >= child.start && index + span.start < child.end) ? '' : markerProse(line));
    const findings = groups.get(title) ?? [];
    for (const [kind, marker] of markerEntries) {
      const ids = findings.filter(item => item.kind === kind || item.also === kind).map(item => item.id);
      const row = prose.findIndex(line => line.includes(marker));
      if (row < 0 && ids.length) {
        issues.push({ section: title, reason: `본문에 '${marker}' 표기 없음: 장부 결론 ${ids.join(', ')}에 대응하는 문장에 표기하세요.` });
      } else if (row >= 0 && !ids.length) {
        issues.push({ section: title, line: span.start + row + 1, reason: `장부에 '${marker}'에 대응하는 결론 없음: 이 섹션에 결론을 기록하세요.` });
      }
    }
    if (!findings.some(item => item.evidence.some(evidence => evidence.type === 'runtime'))) {
      prose.some((line, row) => {
        const completion = executed.exec(line);
        if (!completion) return false;
        issues.push({ section: title, line: span.start + row + 1, reason: `본문의 '${completion[0]}'에는 runtime 근거가 필요합니다.` });
        return true;
      });
    }
    if (row_evidence) {
      const table = evidenceRows(rawLines.slice(span.start, span.end).join('\n'), row_evidence, aliases);
      if (!table.found) issues.push({ section: title, reason: `필수 표 '${row_evidence}'가 없습니다.` });
      for (const row of table.rows) {
        const rowKey = row.key.replace(/`/gu, '').trim();
        const statement = markerProse(row.text);
        const rowLabel = rowKey || '빈 행';
        const rowFindings = findings.filter(item => item.row?.replace(/`/gu, '').trim() === rowKey);
        if (!rowFindings.length) {
          issues.push({ section: title, reason: `행/결론 ${rowLabel}: 누락 행: 장부에 row='${rowKey}'인 결론을 적으세요.` });
          continue;
        }
        for (const [kind, marker] of markerEntries) {
          const findingNeedsMarker = rowFindings.some(item => item.kind === kind || item.also === kind);
          const rowHasMarker = statement.includes(marker);
          if (findingNeedsMarker && !rowHasMarker) {
            issues.push({ section: title, reason: `행/결론 ${rowLabel}: ${kind} 결론에 대응하는 표 행에 '${marker}'를 적으세요.` });
          }
          if (rowHasMarker && !findingNeedsMarker) {
            issues.push({ section: title, reason: `행/결론 ${rowLabel}: 표 행의 '${marker}'에 대응하는 ${kind} 결론이 장부에 없습니다.` });
          }
        }
      }
    }
  }

  // Reject uncertainty/inference markers in preamble or non-profile sections.
  let activeOwner = '문서';
  const headingByLine = new Map(allHeadings.map(item => [item.index, item.title]));
  const sectionStarts = new Set(requiredHeadings.map(({ heading }) => heading.index));
  const hasRuntime = ledger?.findings.some(item => item.evidence.some(evidence => evidence.type === 'runtime'));
  for (let lineIndex = 0; lineIndex < visibleLines.length; lineIndex++) {
    const statement = markerProse(visibleLines[lineIndex]);
    const headingTitle = headingByLine.get(lineIndex);
    if (headingTitle !== undefined) {
      activeOwner = headingTitle;
      if (!sectionStarts.has(lineIndex) && ownedLines.has(lineIndex)) continue;
    } else {
      if (ownedLines.has(lineIndex)) continue;
      for (const marker of Object.values(markers)) {
        if (statement.includes(marker)) {
          issues.push({ section: activeOwner, line: lineIndex + 1, reason: `장부에 기록할 수 없는 프로필 밖 섹션에는 '${marker}'를 쓸 수 없습니다.` });
        }
      }
    }
    const marker = invalidExecutionMarker.exec(statement);
    const completion = !hasRuntime && executed.exec(statement);
    if (marker && hasRuntime) issues.push({ section: activeOwner, line: lineIndex + 1, reason: '실행을 확인한 사실은 표기 없이 문장으로 적으세요.' });
    if (completion) issues.push({ section: activeOwner, line: lineIndex + 1, reason: `본문의 '${completion[0]}'에는 runtime 근거가 필요합니다.` });
  }
  if (issues.length) throw new LedgerIssues(issues);
}
