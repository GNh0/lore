import { z } from 'zod';
import { hash } from './files.js';
import { headingSpan, isNumbered, tableCells, tableEnd, tableStarts } from './markdown.js';
import { ledgerPatchSchema, ledgerSchema, locatorShape, LoreError, parse, segment, sha256, text } from './model.js';
import { viewLabel, type DocLayout, type Issue } from './views.js';

export const maxAssetBytes = 8 * 1024 * 1024;
const viewName = text.refine(value => value.length <= 120 && !/[\x00-\x1f]/u.test(value) && !!viewLabel(value).trim(),
  '뷰 이름은 한 줄 120자 이하여야 합니다.');
const size = z.number().int().min(1).max(100_000);
const position = z.number().int().min(0).max(100_000);
const captureSchema = z.strictObject({
  format: z.literal('lore-capture/1'), doc_key: segment, view: viewName, image: segment,
  size: z.tuple([size, size]),
  regions: z.array(z.strictObject({
    id: text.max(200), label: z.string().trim().max(500), kind: z.enum(['button', 'grid', 'input', 'group', 'area', 'other']),
    bounds: z.tuple([position, position, size, size]).nullable(), no: z.number().int().min(1).max(50).optional(),
    shared: z.boolean().optional(), hidden_at_runtime: z.literal(true).optional(),
  })).max(500),
}).superRefine((capture, ctx) => {
  for (const [index, { bounds }] of capture.regions.entries()) {
    // Bounds use pixels from the top-left; the rectangle may touch the image edges.
    if (bounds && (bounds[0] + bounds[2] > capture.size[0] || bounds[1] + bounds[3] > capture.size[1])) {
      ctx.addIssue({ code: 'custom', path: ['regions', index, 'bounds'],
        message: '영역이 이미지 크기를 벗어났습니다. [x, y, 너비, 높이]를 이미지 안으로 조정하세요.' });
    }
  }
});
export const assetListSchema = z.strictObject({ ...locatorShape, version: z.number().int().positive().optional() });
const assetFields = {
  view: viewName, capture: captureSchema,
  image: z.string().min(1).max(Math.ceil(maxAssetBytes / 3) * 4, '이미지는 8 MiB 이하여야 합니다.')
    .describe('Canonical Base64 of the image bytes, without a data URL prefix.'),
};
export const assetPutSchema = z.strictObject({ ...locatorShape, base_hash: sha256, ...assetFields });
const assetBatchSchema = z.strictObject({
  ...locatorShape, base_hash: sha256,
  assets: z.array(z.strictObject(assetFields)).min(1).max(50).refine(
    assets => assets.reduce((size, asset) => size + asset.image.length * 3 / 4 - (asset.image.match(/=+$/u)?.[0].length ?? 0), 0)
      <= 4 * maxAssetBytes, '한 번에 등록하는 이미지는 총 32 MiB 이하여야 합니다.'),
});
export const assetRequestSchema = z.union([assetPutSchema, assetBatchSchema]);
export type Capture = z.infer<typeof captureSchema>;
const draftChecks = { captures: z.array(captureSchema).max(50).optional(), ledger: ledgerSchema.optional(), verbose: z.boolean().optional() };
const checkLocated = z.strictObject({
  ...locatorShape, content: z.string().optional(), ...draftChecks, draft: text.optional(),
  edits: z.array(z.strictObject({ old: z.string().min(1, '바꿀 원문을 지정하세요.'), new: z.string() })).optional(),
  ledger_patch: ledgerPatchSchema.optional(),
}).superRefine((arg, ctx) => {
  const issue = (field: string, message: string) => ctx.addIssue({ code: 'custom', path: [field], message });
  if (arg.draft && arg.content !== undefined) issue('draft', 'draft와 content 중 하나만 지정하세요.');
  if (arg.edits && !arg.draft) issue('edits', '본문 편집에는 draft를 지정하세요.');
  if (arg.ledger_patch && arg.ledger) issue('ledger_patch', 'ledger와 ledger_patch 중 하나만 지정하세요.');
  if (arg.ledger_patch && !arg.draft && arg.content === undefined) issue('ledger_patch', 'content 또는 draft를 지정하세요.');
  if ((arg.draft || arg.ledger_patch) && !arg.type) issue('type', '초안의 문서 종류를 지정하세요.');
});
const checkDraftOnly = z.strictObject({ content: z.string(), profile: segment.optional(), type: segment.optional(), ...draftChecks });
export const checkSchema = z.union([checkLocated, checkDraftOnly]);
export type CheckInput = z.infer<typeof checkSchema>;
export type AssetPut = z.infer<typeof assetPutSchema>;
export type AssetBatch = z.infer<typeof assetBatchSchema>;
const hasField = (input: unknown, field: string) => !!input && typeof input === 'object' && Object.hasOwn(input, field);
export const parseCheckInput = (input: unknown): CheckInput =>
  ['project', 'key', 'module'].some(field => hasField(input, field)) ? parse(checkLocated, input) : parse(checkDraftOnly, input);
export const parseAssetRequest = (input: unknown): AssetPut | AssetBatch =>
  hasField(input, 'assets') ? parse(assetBatchSchema, input) : parse(assetPutSchema, input);
export type AssetMeta = { view: string; filename: string; mime: string; sha256: string; capture: Capture; version: number };
export type AssetWrite = Omit<AssetMeta, 'version'> & { content: Buffer };
export type AssetRecord = AssetMeta & { content: Buffer };

const media = new Map([['png', 'image/png'], ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['svg', 'image/svg+xml']]);
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const imageError = (reason: string) => new LoreError('[화면 이미지]: ' + reason);

// Restrict SVG to a static diagram subset. No URL-valued attributes, entities, CSS, or active elements.
function staticSvg(source: string): boolean {
  const tags = new Set(['svg', 'g', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path', 'title', 'desc', 'text', 'tspan']);
  const attrs = new Set(['xmlns', 'id', 'viewBox', 'width', 'height', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry',
    'd', 'points', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'fill-rule', 'fill-opacity', 'stroke-opacity',
    'opacity', 'transform', 'font-size', 'font-weight', 'font-family', 'text-anchor', 'dominant-baseline', 'role', 'aria-label']);
  const stack: string[] = [];
  let root = false;
  const tokens = /<([a-zA-Z]+)((?:\s+[-a-zA-Z0-9]+=(?:"[^"<>&]*"|'[^'<>&]*'))*)\s*(\/?)>|<\/([a-zA-Z]+)\s*>|([^<>&]+)/gyu;
  while (tokens.lastIndex < source.length) {
    const token = tokens.exec(source);
    if (!token) return false;
    if (token[5]) {
      if (token[5].trim() && !['text', 'tspan', 'title', 'desc'].includes(stack.at(-1) ?? '')) return false;
    } else if (token[4]) {
      if (stack.pop() !== token[4]) return false;
    } else {
      const tag = token[1];
      if (!tags.has(tag) || (tag === 'svg' && (root || stack.length)) || (tag !== 'svg' && !stack.length)) return false;
      if (tag === 'svg') root = true;
      const used = new Set<string>();
      for (const attr of token[2].matchAll(/([-a-zA-Z0-9]+)=(?:"([^"]*)"|'([^']*)')/gu)) {
        const name = attr[1];
        const value = attr[2] ?? attr[3];
        if (!attrs.has(name) || used.has(name)
          || (name === 'xmlns' ? tag !== 'svg' || value !== 'http://www.w3.org/2000/svg'
            : /[\\:]/u.test(value) || /\burl\s*\(/iu.test(value))) return false;
        used.add(name);
      }
      if (!token[3]) stack.push(tag);
    }
  }
  return root && !stack.length;
}

export function decodeImage(image: string, name: string) {
  let ext = name.split('.').at(-1)?.toLowerCase() ?? '';
  const mime = name.includes('.') && media.get(ext);
  if (!mime) throw imageError('PNG, JPEG 또는 SVG 파일만 등록할 수 있습니다.');
  const content = Buffer.from(image, 'base64');
  if (!content.length || content.length > maxAssetBytes || content.toString('base64') !== image) {
    throw imageError('정규 Base64 이미지(최대 8 MiB)를 제공하세요.');
  }
  let svg: string | undefined;
  if (ext === 'png' && (content.length < 45 || !content.subarray(0, 8).equals(png)
    || content.readUInt32BE(8) !== 13 || content.toString('ascii', 12, 16) !== 'IHDR'
    || !content.readUInt32BE(16) || !content.readUInt32BE(20)
    || content.readUInt32BE(content.length - 12) !== 0 || content.toString('ascii', content.length - 8, content.length - 4) !== 'IEND')) {
    throw imageError('파일이 PNG 형식과 일치하지 않습니다.');
  }
  if (ext === 'jpg' || ext === 'jpeg') {
    if (!hasJpegFrame(content)) {
      throw imageError('파일이 JPEG 형식과 일치하지 않습니다.');
    }
    ext = 'jpg';
  }
  if (ext === 'svg') {
    svg = content.toString('utf8').replace(/^\uFEFF/u, '').trim();
    if (!staticSvg(svg.replace(/^<\?xml version=["']1\.0["'](?: encoding=["']UTF-8["'])?\s*\?>\s*/iu, ''))) {
      throw imageError('SVG는 실행 요소 또는 외부 참조가 없는 정적 도형이어야 합니다.');
    }
  }
  return { content, mime, ext, svg };
}

function hasJpegFrame(content: Buffer): boolean {
  if (content[0] !== 0xff || content[1] !== 0xd8 || content.at(-2) !== 0xff || content.at(-1) !== 0xd9) return false;
  let frame = false;
  for (let offset = 2; offset + 3 < content.length;) {
    if (content[offset++] !== 0xff) return false;
    while (content[offset] === 0xff) offset++;
    if (offset + 2 >= content.length) return false;
    const code = content[offset++];
    const length = content.readUInt16BE(offset);
    if (length < 2 || offset + length >= content.length - 2) return false;
    if (code >= 0xc0 && code <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(code)) {
      if (length < 8 || !content.readUInt16BE(offset + 3) || !content.readUInt16BE(offset + 5)) return false;
      frame = true;
    }
    if (code === 0xda) return frame;
    offset += length;
  }
  return false;
}

export function numberCapture(capture: Capture, siblings: { capture: Capture }[]): Capture {
  const sharedIds = new Set(capture.regions.filter(region => region.shared).map(region => region.id));
  const shared = new Map<string, number>();
  for (const asset of siblings) {
    for (const region of asset.capture.regions) {
      if (!region.shared || region.no === undefined || !sharedIds.has(region.id)) continue;
      if (shared.has(region.id) && shared.get(region.id) !== region.no) {
        throw imageError('공통 영역 번호가 다른 뷰와 다릅니다.');
      }
      shared.set(region.id, region.no);
    }
  }
  const regions = capture.regions.map(region => ({ ...region }));
  const ids = new Set<string>();
  const used = new Set<number>();
  for (const region of regions) {
    if (ids.has(region.id)) throw imageError('캡처 영역 ID는 뷰에서 중복될 수 없습니다.');
    ids.add(region.id);
    const sharedNo = region.shared ? shared.get(region.id) : undefined;
    if (sharedNo !== undefined && region.no !== undefined && sharedNo !== region.no) {
      throw imageError('공통 영역 번호가 다른 뷰와 다릅니다.');
    }
    region.no ??= sharedNo;
    if (region.no !== undefined) {
      if (used.has(region.no)) throw imageError('캡처 번호는 뷰에서 중복될 수 없습니다.');
      used.add(region.no);
    }
  }
  const reading = regions.filter(region => region.bounds).sort((a, b) => a.bounds![1] - b.bounds![1] || a.bounds![0] - b.bounds![0]);
  let next = 1;
  for (const region of reading) {
    if (region.no !== undefined) continue;
    while (used.has(next)) next++;
    if (next > 50) throw imageError('한 뷰에서 최대 50개 영역에 번호를 붙일 수 있습니다.');
    region.no = next++;
  }
  return { ...capture, regions: regions.map(({ id, label, kind, bounds, no, shared, hidden_at_runtime }) =>
    ({ id, label, kind, bounds, no, shared, hidden_at_runtime })) };
}

const circled = (no: number) => String.fromCodePoint(no <= 20 ? 0x245f + no : no <= 35 ? 0x323c + no : 0x328d + no);
const circleNumbers = new Map(Array.from({ length: 50 }, (_, index) => [circled(index + 1), index + 1]));
const numbers = (value: string) => [...value].flatMap(ch => circleNumbers.has(ch) ? [circleNumbers.get(ch)!] : []);
const plainNumber = /(?<![\p{N}])\d+\s*번(?![째지])/u;
const regionContext = /화면|캡처|영역|버튼|도구 모음|그리드/u;
const plainRegion = (value: string) => plainNumber.test(value) && (
  regionContext.test(value) || /\d+\s*번(?:을|의|에서|으로)\s*(?:누르|눌러|클릭|선택|참조|이동|보면)/u.test(value));
const markerPrefix = (view: string) => '<!-- lore:screen view=' + hash(view) + ' ';
const assetMarker = (prefix: string, capture: Capture) => prefix + 'capture=' + hash(JSON.stringify(capture)) + ' -->';
const endMarker = '<!-- /lore:screen -->';
export const assetLink = (key: string, filename: string) => encodeURIComponent(key).replace(/[()]/gu, ch => ch === '(' ? '%28' : '%29') + '.assets/' + filename;

function captureSlot(layout: DocLayout, lineCount: number, view: string) {
  if (layout.views.length) {
    const section = layout.views.find(item => item.name === viewLabel(view));
    return section && { start: section.heading.start, end: section.end, section: section.heading.title, reserved: true };
  }
  const first = [...layout.locations.values()].sort((a, b) => a.index - b.index)[0]
    ?? layout.headings.find(item => item.level === 2);
  const span = first ? headingSpan(layout.headings, first, lineCount)
    : { start: layout.headings.find(item => item.level === 1)?.start ?? 0, end: lineCount };
  const reserved = layout.headings.find(item => item.level === 3 && item.title === '화면 구성'
    && item.index >= span.start && item.index < span.end);
  return { start: reserved?.start ?? (first ? span.end : span.start), end: span.end, section: first?.title ?? '화면 이미지', reserved: !!reserved };
}

export function insertCapture(content: string, layout: DocLayout, asset: AssetWrite, key: string) {
  const lines = content.split('\n');
  const slot = captureSlot(layout, lines.length, asset.view);
  if (!slot) throw imageError(captureSlotHint(asset.view));
  const prefix = markerPrefix(asset.view);
  const at = lines.findIndex(line => line.startsWith(prefix));
  const end = at < 0 ? -1 : lines.indexOf(endMarker, at + 1);
  if (at >= 0 && end < 0) throw imageError('화면 이미지 표시 블록을 닫으세요.');
  const alt = layout.views.length ? viewLabel(asset.view).replace(/[&<>\[\]\\]/gu,
    ch => `&#${ch.charCodeAt(0)};`) + ' 화면' : '화면 이미지';
  const hidden = asset.capture.regions.filter(region => region.hidden_at_runtime).map(region => {
    const label = (region.label || region.id).replace(/\s+/gu, ' ')
      .replace(/[0-9①-⑳㉑-㉟㊱-㊿&<>\\|`\[\]()（）!#*_~]/gu, ch => `&#${ch.charCodeAt(0)};`);
    return `| ${region.no === undefined ? label : circled(region.no)} | 실행 중 숨김 |`;
  });
  const notes = hidden.length ? ['', '| 영역 | 실행 상태 |', '| --- | --- |', ...hidden] : [];
  const block = [assetMarker(prefix, asset.capture), '![' + alt + '](' + assetLink(key, asset.filename) + ')', ...notes, endMarker];
  if (at >= slot.start && end < slot.end) lines.splice(at, end - at + 1, ...block);
  else {
    if (at >= 0) lines.splice(at, end - at + 1);
    const start = at >= 0 && at < slot.start ? slot.start - (end - at + 1) : slot.start;
    let next = start;
    while (next < lines.length && !lines[next].trim()) next++;
    if (slot.reserved && next < lines.length && /^!\[[^\]]*\]\(.+\)$/u.test(lines[next].trim())) {
      lines.splice(next, 1, ...block);
    } else {
      const separator = start > 0 && lines[start - 1].trim() ? [''] : [];
      lines.splice(start, next - start, ...separator, ...(!slot.reserved ? ['### 화면 구성', ''] : []), ...block, '');
    }
  }
  return lines.join('\n');
}

function captureSlotHint(view: string) {
  return view === 'form' ? '탭 문서에는 전체 form 캡처를 빼고 탭별 캡처만 지정하세요.'
    : '캡처 이름에 해당하는 뷰 제목을 작성하세요.';
}

export function captureIssues(content: string, lines: string[], layout: DocLayout, key: string, assets: AssetMeta[],
  pending: Set<string>): Issue[] {
  if (!assets.length) return [];
  const raw = content.split('\n');
  const issues: Issue[] = [];
  if (!layout.views.length && assets.length > 1) {
    issues.push({ section: '화면 이미지', reason: '여러 캡처를 사용하려면 뷰마다 별도 제목을 유지하세요.' });
  }
  for (const asset of assets) {
    const slot = captureSlot(layout, lines.length, asset.view);
    if (!slot) {
      issues.push({ section: viewLabel(asset.view), reason: captureSlotHint(asset.view) });
      continue;
    }
    if (pending.has(asset.view)) continue;
    const prefix = markerPrefix(asset.view);
    const at = raw.findIndex(line => line.startsWith(prefix));
    const close = at < 0 ? -1 : raw.indexOf(endMarker, at + 1);
    if (at < slot.start || close < 0 || close >= slot.end || raw[at] !== assetMarker(prefix, asset.capture)
      || raw.slice(at + 1).some(line => line.startsWith(prefix))
      || lines.slice(slot.start, at).some(line => !!line.trim())) {
      issues.push({ section: slot.section, reason: '지정 위치에 화면 이미지 블록을 한 번만 두세요. 캡처를 다시 연결하세요.' });
      continue;
    }
    const link = assetLink(key, asset.filename);
    if (!lines.slice(at + 1, close)
      .some(line => /^!\[[^\]]*\]\(([^()\s]+)\)$/u.exec(line.trim())?.[1] === link)) {
      issues.push({ section: slot.section, reason: '캡처의 상대 이미지 링크를 복원하세요.' });
    }
  }

  const single = layout.views.length === 0 ? captureSlot(layout, lines.length, assets[0].view) : undefined;
  const legend = new Set(layout.headings.filter(heading => heading.title === '범례').flatMap(heading => {
    const span = headingSpan(layout.headings, heading, lines.length);
    return Array.from({ length: span.end - span.start }, (_, index) => span.start + index);
  }));
  const scopes = layout.views.length ? layout.views.map(view => ({
    name: view.name, section: view.heading.title, start: view.heading.start, end: view.end,
    asset: assets.find(item => viewLabel(item.view) === view.name),
  })) : [{ name: '', section: '화면 구성', start: single?.reserved ? single.start : 0, end: single?.reserved ? single.end : lines.length, asset: assets[0] }];
  const toolbar = layout.toolbarTable;
  const numberedToolbar = toolbar && isNumbered(toolbar.columns);
  if (toolbar && !numberedToolbar && scopes.some(scope => !!scope.asset)) {
    issues.push({ section: '공통 도구 모음', line: toolbar.start + 1, reason: '캡처 영역은 공통 도구 모음의 번호 열에 표시하세요.' });
  }
  const sharedListed = new Map<string, number>();
  for (const { name, section, start, end, asset } of scopes) {
    if (!asset) continue;
    const valid = new Set(asset.capture.regions.flatMap(region => region.no === undefined ? [] : [region.no]));
    const listed = new Set<number>();
    function readNumbers(value: string, row: number, numbered: boolean) {
      const found = numbers(value);
      if (numbered && value && (!found.length || value.replace(/\s/gu, '') !== found.map(circled).join(''))) {
        issues.push({ section, line: row + 1, reason: '번호 열에는 ① 또는 ① ②처럼 원형 번호만 적으세요.' });
        return;
      }
      if (plainNumber.test(value)) issues.push({ section, line: row + 1, reason: '캡처 영역은 12번 대신 ⑫처럼 원형 번호로 적으세요.' });
      const extra = [...new Set(found.filter(no => !valid.has(no)))];
      if (extra.length) issues.push({ section, line: row + 1, reason: '캡처에 없는 번호: ' + extra.map(circled).join(', ') });
      if (numbered) {
        for (const no of found) {
          if (listed.has(no)) issues.push({ section, line: row + 1, reason: '번호 표에 중복된 번호: ' + circled(no) });
          listed.add(no);
        }
      }
    }
    if (toolbar && numberedToolbar) {
      const viewColumn = toolbar.columns.indexOf(name);
      for (let row = toolbar.start + 2; row < toolbar.end; row++) {
        const cells = tableCells(lines[row]);
        const common = cells[0] ?? '';
        const specific = cells[viewColumn] ?? '';
        readNumbers(common, row, true);
        if (specific) readNumbers(specific, row, false);
      }
    }
    for (let index = start; index < end; index++) {
      if (index === toolbar?.start) { index = toolbar.end - 1; continue; }
      if (/^\s*!\[/u.test(lines[index])) continue;
      if (!tableStarts(lines, index)) {
        if ((name && plainNumber.test(lines[index])) || plainRegion(lines[index])
          || ((name || regionContext.test(lines[index])) && numbers(lines[index]).length)) {
          readNumbers(lines[index], index, false);
        }
        continue;
      }
      const columns = tableCells(lines[index]);
      const numbered = !legend.has(index) && isNumbered(columns);
      const last = Math.min(end, tableEnd(lines, index));
      for (let row = index + 2; row < last; row++) {
        const cells = tableCells(lines[row]);
        if (numbered) readNumbers(cells[0] ?? '', row, true);
        cells.forEach((cell, column) => {
          if ((column !== 0 || !numbered) && (numbers(cell).length
            || ((name || numbered) && plainNumber.test(cell)) || plainRegion(cell))) {
            readNumbers(cell, row, false);
          }
        });
      }
      index = last - 1;
    }
    for (const region of asset.capture.regions) {
      if (!region.shared || region.no === undefined) continue;
      if (listed.has(region.no)) sharedListed.set(region.id, region.no);
      else if (sharedListed.get(region.id) === region.no) listed.add(region.no);
    }
    const missing = [...valid].filter(no => !listed.has(no));
    if (missing.length) issues.push({ section, reason: '번호 표에 캡처 번호가 빠졌습니다: ' + missing.map(circled).join(', ') });
  }
  for (const [index, line] of lines.entries()) {
    if (!scopes.some(scope => index >= scope.start && index < scope.end) && plainRegion(line)) {
      issues.push({ section: '화면 구성', line: index + 1, reason: '캡처 영역은 12번 대신 ⑫처럼 원형 번호로 적으세요.' });
    }
  }
  return issues;
}
