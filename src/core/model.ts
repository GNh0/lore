import { z } from 'zod';

export const sameId = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

export const text = z.string().trim().min(1, '빈 값을 입력할 수 없습니다.');
export const segment = text.refine(value =>
  !/[<>:"/\\|?*\x00-\x1f]/u.test(value) && !/[. ]$/u.test(value)
  && !/^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/iu.test(value),
  '경로 분리 문자, 제어 문자, 끝의 점·공백 또는 예약 장치 이름은 사용할 수 없습니다.');
export const docKey = text.refine(value => {
  const parts = value.split('/');
  return parts.length <= 2 && parts.every(part => part === part.trim() && segment.safeParse(part).success);
}, '문서 키는 안전한 이름 또는 두 이름을 /로 연결한 형식이어야 합니다.');
export const sha256 = z.string().regex(/^[a-f0-9]{64}$/u, '소문자 16진수 SHA-256 해시 64자리를 입력하세요.');
/** A project-relative path the caller read: no drive, no leading slash, no `..`. */
export const relativePath = text.transform(value => value.replace(/\\/gu, '/').replace(/^\.\//u, ''))
  .refine(value => !/^[a-z]:/iu.test(value) && !value.startsWith('/') && !value.split('/').includes('..'),
    '프로젝트 루트 기준 상대 경로를 입력하세요.');
/** A file hash the caller computed where the source is (sha256sum, Get-FileHash): SHA-256 of the raw bytes. */
// File contents read where the source is, for a server that cannot open the project folder.
export const suppliedFiles = z.array(z.strictObject({ path: relativePath, content: z.string().max(4 * 1024 * 1024) })).max(2000)
  .refine(items => new Set(items.map(item => item.path.toLowerCase())).size === items.length, '같은 경로를 두 번 넘기지 마세요.');
export const suppliedHashes = z.array(z.strictObject({
  path: relativePath, hash: z.string().regex(/^[a-fA-F0-9]{64}$/u, 'SHA-256 해시 64자리를 입력하세요.').transform(value => value.toLowerCase()),
})).max(5000);
export const keyRule = z.strictObject({ type: segment, file: text.refine(value => value.includes('{key}'), '패턴에 {key}를 포함하세요.'),
  extension: z.string().regex(/^\.[a-z0-9]+$/u, '확장자는 .html처럼 점과 소문자 또는 숫자로 지정하세요.').optional() });

const connectionTail = new Set(['endpoint', 'service', 'server', 'gateway', 'client', 'url', 'uri', 'api', 'binary', 'bin', 'exe',
  'executable', 'command', 'cmd', 'home',
  'directory', 'dir', 'folder', 'path', 'file', 'database', 'db']);

function kebabName(value: string) {
  return value.replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1-$2')
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1-$2').toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, '-').replace(/^-+|-+$/gu, '');
}

const withoutExtension = (value: string) => value.replace(/\.(?:sqlite3?|db|json|ya?ml|toml|ini)$/iu, '');

function connectionName(value: string, legacy: boolean) {
  const name = kebabName(withoutExtension(value));
  if (!legacy) return name;
  const words = name.split('-');
  while (words.length > 1 && connectionTail.has(words.at(-1)!)) words.pop();
  return words.join('-');
}

// A database keeps the name its settings spell (case and underscores); only a file extension is dropped.
function dbName(value: string, legacy: boolean) {
  let name = withoutExtension(value).replace(/[^\p{L}\p{N}\p{M}_.-]+/gu, '-');
  if (legacy) {
    const parts = name.split(/([-_])/u);
    while (parts.length > 2 && connectionTail.has(parts.at(-1)!.toLowerCase())) parts.splice(-2);
    name = parts.join('');
  }
  return name.replace(/^[-_]+|[-_]+$/gu, '');
}

export function scopedDocKey(type: string, key: string, legacy = false) {
  const [first, second, extra] = key.split('/');
  if (second === undefined || extra !== undefined) return key;
  if (type === 'connection') {
    const kind = kebabName(first);
    return kind + '/' + (kind === 'db' ? dbName(second, legacy) : connectionName(second, legacy));
  }
  if (type === 'columns') return dbName(first, legacy) + '/' + second.toLowerCase();
  return key;
}

export function legacyDocAlias(type: string, key: string) {
  const canonical = scopedDocKey(type, key);
  const legacy = scopedDocKey(type, key, true);
  // An unnormalized stored spelling can be older than either convention. A newly chosen suffix is not an alias.
  return !sameId(key, canonical) || sameId(canonical, legacy) ? legacy : undefined;
}
export const sectionSchema = z.strictObject({
  title: text, question: text, needs: z.array(text), row_evidence: text.optional(), brief: z.boolean().optional(),
  per_view: z.boolean().optional(), requires_finding: z.literal(false).optional(),
  optional: z.literal(true).optional(), optional_needs: z.array(text).optional(), prose: z.literal(true).optional(),
});
const templateName = segment.refine(name => name.endsWith('.md'), '양식은 Markdown 파일이어야 합니다.');
const viewHeading = text.refine(value => value.split('{view}').length === 2 && value !== '{view}' && !/[\r\n]/u.test(value),
  '뷰 제목 패턴에 {view} 한 개와 고정 문자가 필요합니다.');
export const conceptKey = z.enum(['entry', 'action', 'input', 'output', 'collection', 'persistence', 'view', 'error']);
const conceptValue = text.nullable().optional();
export const conceptMapSchema = z.strictObject({
  entry: conceptValue, action: conceptValue, input: conceptValue, output: conceptValue,
  collection: conceptValue, persistence: conceptValue, view: conceptValue, error: conceptValue,
  screen: conceptValue, list: conceptValue, save_path: conceptValue,
}).transform(({ screen, list, save_path, ...map }) => ({
  ...(screen !== undefined ? { entry: screen } : {}),
  ...(list !== undefined ? { collection: list } : {}),
  ...(save_path !== undefined ? { persistence: save_path } : {}),
  ...map,
}));
export const profileSchema = z.strictObject({
  id: segment, version: z.number().int().positive(),
  example: segment.refine(name => name.endsWith('.md'), '예시는 Markdown 파일이어야 합니다.').optional(),
  routes: z.array(z.strictObject({ target: segment, when: text, entry: text })),
  doc_types: z.record(segment, z.strictObject({
    role: text, template: templateName, view_template: templateName.optional(), example: templateName.optional(),
    sections: z.array(sectionSchema).refine(items => new Set(items.map(item => item.title)).size === items.length, '섹션 제목은 중복될 수 없습니다.'),
    views: z.boolean().optional(), view_heading: viewHeading.optional(),
  })),
  quality: z.strictObject({
    paragraph_sentences: z.number().int().positive().optional(), bullet_sentences: z.number().int().positive().optional(),
    cell_sentences: z.number().int().positive().optional(),
    object_sentence_chars: z.number().int().positive().optional(),
  }).optional(),
  concept_map: conceptMapSchema.optional(),
  key_rules: z.array(keyRule),
  dependency_sources: z.array(z.union([text, z.strictObject({ file: text, pattern: text, source: text })])),
  framework_assemblies: z.array(text).optional(),
  history_target_types: z.array(segment),
});
export const scopeSchema = z.strictObject({
  files: z.array(z.strictObject({ path: text, hash: sha256 })).default([]),
  inputs: z.array(z.strictObject({ name: text, hash: sha256 })).default([]),
  not_read: z.array(text).default([]),
});
export const patchScopeSchema = z.strictObject({
  files: z.array(z.strictObject({ path: text, hash: sha256 })).default([]),
  inputs: z.array(z.strictObject({ name: text, hash: sha256 })).default([]),
  not_read: z.array(text).default([]),
  resolved_not_read: z.array(text).optional(),
});
export const evidenceSchema = z.strictObject({
  type: text, ref: text, where: text, quote: text.optional(), hash: z.union([sha256, z.null()]).optional(),
});
export const findingSchema = z.strictObject({
  id: text, section: text, row: text.optional(), claim: text,
  kind: z.enum(['observed', 'inferred', 'unknown', 'needs_runtime']),
  also: z.literal('needs_runtime').optional(),
  evidence: z.array(evidenceSchema).default([]),
  satisfies: z.array(text).optional(),
  reason: text.optional(), open: text.optional(), negative: z.boolean().optional(), searched: text.optional(),
});
const columnSchema = z.strictObject({
  db: segment.optional(), table: text, column: text, label: text,
  values: z.array(z.strictObject({
    value: z.string().refine(value => value === '' || value.trim().length > 0, '공백만 입력할 수 없습니다.'),
    meaning: text, kind: z.enum(['observed', 'inferred']),
  })).optional(),
  evidence: z.array(evidenceSchema),
});
const linkNode = z.strictObject({
  kind: z.enum(['field', 'param', 'result', 'column', 'code_group', 'operation', 'project']),
  name: text, control: text.optional(), binding: text.optional(),
});
const linkSchema = z.strictObject({
  from: linkNode, to: linkNode, via: text.optional(),
  evidence: z.array(evidenceSchema).min(1, '연결을 읽은 위치를 근거로 한 건 이상 입력하세요.'),
});
export const ledgerSchema = z.strictObject({
  scope: scopeSchema, findings: z.array(findingSchema),
  columns: z.array(columnSchema).optional(), links: z.array(linkSchema).optional(),
});
export const ledgerPatchSchema = z.strictObject({
  sections: z.array(text), scope: patchScopeSchema.optional(),
  findings: z.array(findingSchema).default([]),
  columns: z.array(columnSchema).optional(), links: z.array(linkSchema).optional(),
}).refine(patch => patch.sections.length > 0 || !!patch.columns?.length || !!patch.links?.length, {
  path: ['sections'], message: '갱신할 섹션 또는 컬럼 또는 연결을 지정하세요.',
});
export const locatorShape = { project: segment, key: docKey, type: segment.optional(), module: segment.optional() };
export const saveSchema = z.strictObject({
  ...locatorShape, type: segment, title: text.optional(), content: z.string(),
  initial: z.boolean().optional(), base_hash: sha256.optional(), shrink_ok: z.boolean().optional(),
  history_id: z.number().int().positive().optional(), ledger: ledgerSchema.optional(), ledger_patch: ledgerPatchSchema.optional(),
});
export const targetSchema = z.strictObject({ type: segment, key: docKey, part: text.optional(), module: segment.optional() });
export const historySchema = z.strictObject({
  project: segment, requester: text.optional(), worked_at: z.iso.datetime({ offset: true }).optional(),
  kind: z.enum(['추가', '수정', '버그', '삭제']), what: text, why: text,
  before: text.optional(), after: text.optional(), files: z.array(text).default([]),
  corrects_history_id: z.number().int().positive().optional(), targets: z.array(targetSchema).min(1),
});

export type Profile = z.infer<typeof profileSchema>;
export type ProfileBundle = { body: Profile; files: Record<string, string> };
export type Section = z.infer<typeof sectionSchema>;
export type DocType = Profile['doc_types'][string];
export type Evidence = z.infer<typeof evidenceSchema>;
export type Finding = z.infer<typeof findingSchema>;
export type Ledger = z.infer<typeof ledgerSchema>;
export type LedgerPatch = z.infer<typeof ledgerPatchSchema>;
export type Locator = { project: string; key: string; type?: string; module?: string };
export type SaveInput = z.infer<typeof saveSchema>;
export type HistoryInput = z.infer<typeof historySchema>;
export type SectionState = { section: string; status: 'answered' | 'partial' | 'unresolved'; open_count: number };
export type Completeness = '완료' | '부분' | '미완' | '근거없음';

export class LoreError extends Error {}

const secretPatterns = [
  /\b(?:postgres(?:ql)?|mysql|mssql|sqlserver|mongodb(?:\+srv)?|redis|amqp):\/\/[^\s<>`]+/iu,
  /(?:^|[^a-z0-9_])[a-z0-9_]*(?:password|pwd|passwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token)\s*['"]?\s*[:=]\s*(?:['"](?!['"`]|<|\$\{|\*{3}|\[|\(|\{)[^\s;,'"`]|(?!['"`]|<|\$\{|\*{3}|\[|\(|\{|@)[^\s;,'"`])[^;\r\n]*/iu,
  /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/u,
  /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9_-]{20,}|AKIA[A-Z0-9]{16})\b/u,
];
function hasConnectionString(text: string): boolean {
  for (const line of text.split(/\r?\n/u)) {
    if (!line.includes(';')) continue;
    const hasHost = /(?:^|[;\s'"(])(?:server|data source|host)\s*=\s*[^;\r\n]+/iu.test(line);
    const hasCredentialOrDb = /(?:^|[;\s'"(])(?:database|initial catalog|user id|uid|integrated security)\s*=\s*[^;\r\n]+/iu.test(line);
    if (hasHost && hasCredentialOrDb) return true;
  }
  return false;
}

export function containsSecret(text: string): boolean {
  return secretPatterns.some(pattern => pattern.test(text)) || hasConnectionString(text);
}


function formatIssue(issue: z.core.$ZodIssue): string {
  if (issue.code === 'unrecognized_keys') {
    const keys = issue.keys.map(key => containsSecret(key) ? '<필드명>' : JSON.stringify(key)).join(', ');
    return `지원하지 않는 필드: ${keys}. 해당 필드를 제거하세요.`;
  }
  if (issue.code === 'invalid_value') {
    const allowed = issue.values.map(value => JSON.stringify(value)).join(', ');
    return `허용되지 않는 값입니다. 허용 값: ${allowed}.`;
  }
  if (issue.code === 'invalid_type') return `올바른 자료형을 입력하세요 (필요: ${issue.expected}).`;
  if (issue.code === 'too_small') return /[가-힣]/u.test(issue.message) ? issue.message : `최솟값 또는 최소 길이는 ${issue.minimum}입니다.`;
  if (issue.code === 'too_big') return /[가-힣]/u.test(issue.message) ? issue.message : `최댓값 또는 최대 길이는 ${issue.maximum}입니다.`;
  if (issue.code === 'invalid_union') {
    const expected = issue.path.at(-1) === 'hash' ? 'SHA-256 해시 또는 null'
      : issue.path[0] === 'dependency_sources' ? '파일 이름 문자열 또는 file, pattern, source를 가진 객체'
        : issue.errors.map(branch => branch.map(item => {
          const path = item.path.map(part => containsSecret(String(part)) ? '<필드명>' : String(part)).join('.');
          return (path ? path + ': ' : '') + formatIssue(item);
        }).join(', ')).filter(Boolean).join(' 또는 ');
    return '입력 형식을 확인하세요. 필요한 형식: ' + (expected || '해당 필드에 정의된 형식 중 하나') + '.';
  }
  return /[가-힣]/u.test(issue.message) ? issue.message : '입력 형식과 값을 확인하세요.';
}

// 0.3 ledgers carried an agent-written `checklist`. Section state now comes from findings alone,
// so stored ledgers, profile examples and pending files drop it on read; new writes reject it.
export function withoutChecklist(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const { checklist: _retired, ...rest } = value as Record<string, unknown>;
  return rest;
}

export function parse<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new LoreError(result.error.issues.map(issue => {
    const path = issue.path.map(part => containsSecret(String(part)) ? '<필드명>' : String(part)).join('.') || 'input';
    let context = '';
    const [parent, group, index] = issue.path;
    if ((parent === 'ledger' || parent === 'ledger_patch') && group === 'findings' && typeof index === 'number') {
      const finding = (input as Record<string, { findings?: Record<string, unknown>[] }>)?.[parent]?.findings?.[index];
      if (typeof finding?.section === 'string' && !containsSecret(finding.section)) {
        const row = typeof finding.row === 'string' ? finding.row : finding.id;
        context = `[${finding.section}]${typeof row === 'string' && !containsSecret(row) ? ` 행/결론 ${row}` : ''} `;
      }
    }
    return `${context}${path}: ${formatIssue(issue)}`;
  }).join('\n'));
}
