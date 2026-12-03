import { captureIssues, type AssetMeta } from './capture.js';
import { containsSecret, markers, secretLines } from './guard.js';
import { headingSpan, parseMarkdown, tableCells, tableEnd, tableStarts } from './markdown.js';
import { docKey, LoreError, sameId, scopedDocKey, type DocType, type Profile } from './model.js';
import { docViews, type DocLayout, type Issue } from './views.js';

const listStart = /^\s*(?:[-+*]|\d+[.)])\s+/u;
const nonProse = /^(?:\s{0,3}#{1,6}(?:[ \t]|$)|\s*!\[|\s*<(?!https?:)|\s*([-*_])(?:\s*\1){2,}\s*$)/u;
const dataLine = /^\s*(?:[-+*]\s+)?(?:\*\*)?데이터\s*(?:\*\*)?[:：]/u;
const markerLike = /[(（]\s*(?:추정|추측|짐작|(?:실행\s*)?확인(?:\s*(?:필요|완료))?|미확인|미검증|검증\s*필요|예상|inferred|inference|unknown|unverified|needs[ _-]?runtime|tbd|à vérifier|確認(?:が)?必要|推定|実行確認|待确认|推测|需确认)(?![\p{L}\p{N}_])[^()（）]*[)）]/giu;
const allowedMarkers = new Set<string>([...Object.values(markers), '(실행 확인)']);
const codeSpans = /(?<!\x60)(\x60+)(?!\x60)(.+?)(?<!\x60)\1(?!\x60)/gu;
const quotes = /"[^"\n]+"|(?<![\p{L}\p{N}])'[^'\n]+'|“[^”\n]+”|‘[^’\n]+’|「[^」\n]+」|『[^』\n]+』/gu;
const warningRules = new Set(['section_intro', 'paragraph_sentences', 'bullet_sentences', 'cell_sentences', 'object_density',
  'view_content', 'local_links', 'cell_identifiers', 'sentence_parentheses', 'meta_sentence', 'runtime_only_result', 'required_spelling', 'code_condition', 'repeated_action', 'shared_sentences']);
// A situation written as code instead of what the person meets: a comparison between code tokens
// (`rows = 0`, `a <> b`, `a == b`, `a != b`) or an `identifier.event` or `identifier.method(` call.
const codeToken = '`?[A-Za-z_$@][\\w$@]*(?:\\.[A-Za-z_$][\\w$]*)*`?';
const codeCondition = new RegExp('(?<![\\p{L}\\p{N}_$@.])' + codeToken + '\\s*(?:===?|!==?|<>|=)\\s*(?:`?[\\w$@\'"-])'
  + '|\\b[A-Za-z_$][\\w$]*\\.(?:on[A-Z]\\w*|[A-Za-z]*(?:[cC]lick(?:ed)?|[cC]hanged?)|submit|load|open|close|focus|blur|select|key(?:down|up|press))\\b'
  + '|\\b[A-Za-z_$][\\w$]*\\.[A-Za-z_$][\\w$]*\\s*\\(', 'u');
const identifier = '[\\p{L}\\p{N}_.$:@-]+';
const identifierList = new RegExp('``?' + identifier + '``?(?:\\s*,\\s*``?' + identifier + '``?){2}', 'u');
const runtimeOnly = /^(?:\(실행 확인 필요\)|실행(?:으로|하여| 후) 확인(?: 필요)?|실행 확인 필요)[.!。]?$/u;
const unconfirmed = /^(.*?)확인(?:할 수 없(?:다|습니다|음)|되지 않(?:는다|습니다|았다|았습니다|음))\s*\(확인 필요\)[.!。]?$/u;
const genericSubject = /^(?:현재|아직|별도로|제공된|확인한|확인된|읽은|기존|실제|정확한|자세한|상세한|구체적인|세부|(?:자료|근거|문서|코드|소스|범위|동작|결과|여부|상태|내용|정보|사항)(?:만)?(?:을|를|은|는|이|가|에서|으로|로|상|에서는|으로는|로는|에는)?)$/u;

export const qualityThresholds = (options?: Profile['quality']) =>
  ({ paragraph_sentences: 2, bullet_sentences: 2, object_sentence_chars: 120, object_code_spans: 2, ...options,
    cell_sentences: options?.cell_sentences ?? options?.paragraph_sentences ?? 2 });

function sentences(text: string) {
  const spans: string[] = [];
  const quoted: string[] = [];
  const clean = text.replace(codeSpans, match => '\x01' + (spans.push(match) - 1) + '\x02')
    .replace(/\[([^\]]+)\]\([^\s)]+\)/gu, '$1')
    .replace(quotes, match => '\x04' + (quoted.push(match) - 1) + '\x05')
    .replace(/https?:\/\/[^\s)>]+/gu, url => url.replace(/\.(?!$)/gu, '\u0003'))
    .replace(/(?<![\p{L}\p{N}])\.(?=NET\b|\d)/giu, '\u0003')
    .replace(/(?<=[\p{L}\p{N}])\.(?=[\p{L}\p{N}])/gu, '\u0003');
  return (clean.match(/[^.!?。！？…]+(?:[.!?。！？…]+|$)/gu) ?? [])
    .filter(sentence => /[\p{L}\p{N}]/u.test(sentence)).map(part => {
      const sentence = part.replace(/\x04(\d+)\x05/gu, (_, index) => quoted[Number(index)]);
      return {
        spans: [...sentence.matchAll(/\x01\d+\x02/gu)].length,
        length: [...sentence.trim().replace(/\x01(\d+)\x02/gu, (_, index) => spans[Number(index)])].length,
        prose: part.trim(),
      };
    });
}

function hasParenthesisPairs(prose: string) {
  const stack: string[] = [];
  let pairs = 0;
  for (const char of prose) {
    if (char === '(' || char === '（') stack.push(char);
    else if ((char === ')' && stack.at(-1) === '(') || (char === '）' && stack.at(-1) === '（')) {
      stack.pop();
      if (++pairs === 2) return true;
    }
  }
  return false;
}

// A sentence whose only content is "check it by running" says nothing a maintainer can act on.
const runOnly = /(?:실행\s*환경에서|실행해\s*보고|실행으로)\s*확인(?:합니다|해야\s*합니다|이\s*필요합니다)\s*[.。]?\s*$/u;

function isMetaSentence(prose: string) {
  if (runOnly.test(prose.replace(/\s*\((?:실행\s*)?확인\s*필요\)\s*[.。]?\s*$/u, '').replace(/[.。]\s*$/u, ''))) return true;
  const subject = unconfirmed.exec(prose)?.[1].trim();
  return subject !== undefined && subject.split(/\s+/u).every(word => !word || genericSubject.test(word));
}

function localAnchors(headings: DocLayout['headings'], lines: string[]) {
  const anchors = new Set<string>();
  for (const { title } of headings) {
    const slug = title.toLowerCase().replace(/\[([^\]]+)\]\([^)]+\)/gu, '$1').replace(/<[^>]+>/gu, '')
      .replace(/\s/gu, '-').replace(/[^\p{L}\p{M}\p{N}_-]/gu, '');
    if (!slug) continue;
    let anchor = slug;
    for (let index = 1; anchors.has(anchor); index++) anchor = `${slug}-${index}`;
    anchors.add(anchor);
  }
  for (const line of lines) {
    for (const match of line.replace(codeSpans, '').matchAll(/<[a-z][^>]*?\s(?:id|name)=(?:"([^"]+)"|'([^']+)')[^>]*>/giu)) {
      anchors.add(match[1] ?? match[2]);
    }
  }
  return anchors;
}

export function evaluateDoc(content: string, type: DocType, options: Profile['quality'], key: string, assets: AssetMeta[],
  pending: Set<string> = new Set(), aliases = false) {
  const parsed = parseMarkdown(content);
  const lines = parsed.lines;
  const layout = docViews(lines, type, false, false, aliases);
  const limits = qualityThresholds(options);
  const failures = {
    title: [] as Issue[], markdown: [] as Issue[], sections: layout.sectionIssues, views: layout.viewIssues,
    section_intro: [] as Issue[], paragraph_sentences: [] as Issue[], bullet_sentences: [] as Issue[], cell_sentences: [] as Issue[],
    cell_identifiers: [] as Issue[], sentence_parentheses: [] as Issue[], meta_sentence: [] as Issue[],
    runtime_only_result: [] as Issue[], required_spelling: [] as Issue[], code_condition: [] as Issue[], repeated_action: [] as Issue[],
    view_content: [] as Issue[],
    markers: [] as Issue[], object_density: [] as Issue[], secrets: [] as Issue[], local_links: [] as Issue[],
    capture_numbers: captureIssues(content, lines, layout, key, assets, pending),
  };
  const first = lines.findIndex(line => !!line.trim());
  const title = layout.headings.find(item => item.level === 1 && item.index === first);
  const role = type.role === 'external connection' ? 'connection' : type.role === 'common columns for one database' ? 'columns' : type.role;
  const alias = title && key.includes('/') && (role === 'connection' || role === 'columns')
    && [...title.title.matchAll(/\s+/gu)].map(match => title.title.slice(0, match.index))
      .find(candidate => docKey.safeParse(candidate).success && sameId(scopedDocKey(role, candidate), scopedDocKey(role, key)));
  const id = alias || key || title?.title.split(/\s+/u)[0] || '';
  const name = title?.title.slice(id.length).trim();
  if (!title || !sameId(title.title.slice(0, id.length), id) || !/^\s+\S/u.test(title.title.slice(id.length))
    || name === markers.inferred || name === markers.needs_runtime
    || layout.headings.filter(item => item.level === 1).length !== 1) {
    failures.title.push({ section: '제목', line: Math.max(first + 1, 1), reason: '첫 제목을 # <id> <name> 형식으로 작성하세요. 이름을 모르면 (확인 필요)로 적으세요.' });
  }
  if (parsed.unclosedFence || parsed.unclosedComment) {
    failures.markdown.push({ section: '문서', reason: '닫히지 않은 코드 블록이나 주석을 닫으세요.' });
  }
  if (!lines.some(line => line.trim())) failures.markdown.push({ section: '문서', reason: '본문을 작성하세요.' });
  for (const line of secretLines(content)) failures.secrets.push({ section: '문서', line, reason: '연결 문자열이나 비밀값을 제거하세요.' });
  if (!failures.secrets.length && containsSecret(content)) failures.secrets.push({ section: '문서', reason: '연결 문자열이나 비밀값을 제거하세요.' });
  const headingsByLine = new Map(layout.headings.map(item => [item.index, item.title]));
  let anchors: Set<string> | undefined;
  const tableLines = new Set<number>();
  const tableRows = new Map<number, { required: number; result: number; situation: number; action: number; table: number }>();
  for (let index = 0; index < lines.length; index++) {
    if (!tableStarts(lines, index)) continue;
    const end = tableEnd(lines, index);
    const headers = tableCells(lines[index]).map(cell => cell.replace(/^\*\*|\*\*$/gu, ''));
    const start = index;
    const required = headers.indexOf('필수');
    const situation = headers.findIndex(cell => ['상황', '오류', '상황/오류'].includes(cell));
    const result = situation >= 0 ? headers.findIndex(cell => cell === '결과' || cell === '메시지') : -1;
    const action = situation >= 0 ? headers.indexOf('조치') : -1;
    for (; index < end; index++) {
      tableLines.add(index);
      if (index >= start + 2) tableRows.set(index, { required, result, situation, action, table: start });
    }
    index--;
  }
  const proseLine = (row: number) => !!lines[row].trim() && !tableLines.has(row) && !listStart.test(lines[row]) && !nonProse.test(lines[row]);
  for (const [title, heading] of layout.locations) {
    const { start, end } = headingSpan(layout.headings, heading, lines.length);
    let row = start;
    while (row < end && !lines[row].trim()) row++;
    if (row === end || !proseLine(row) || !sentences(lines[row].replace(markerLike, '')).length) {
      if (heading.level === 2) failures.section_intro.push({ section: title, line: heading.index + 1,
        reason: '목록이나 표보다 먼저 설명 문장 한 개로 섹션을 시작하세요.' });
      continue;
    }
    if (title.split(' / ').at(-1) === '확인 방법' || dataLine.test(lines[row])) continue;
    let last = row + 1;
    while (last < end && proseLine(last) && !dataLine.test(lines[last])) last++;
    const [intro] = sentences(lines.slice(row, last).join(' ').replace(markerLike, ''));
    if (intro && intro.length > limits.object_sentence_chars && intro.spans > limits.object_code_spans) {
      failures.object_density.push({ section: title, line: row + 1,
        reason: '첫 문장이 길고 객체 이름이 많습니다. 관련 사실을 함께 두고, 꼭 필요한 이름만 남겨 문장을 다듬으세요.' });
    }
  }
  const viewProse = layout.sections.flatMap(section => {
    const heading = section.prose && layout.locations.get(section.title);
    return heading ? [headingSpan(layout.headings, heading, lines.length)] : [];
  });
  for (const view of layout.views) {
    let toolbarNote = false;
    const toolbar = layout.toolbarTable;
    for (let row = view.heading.start; row < view.end; row++) {
      if (!lines[row].trim() || tableLines.has(row) || headingsByLine.has(row) || /^\s*!\[/u.test(lines[row])
        || viewProse.some(span => row >= span.start && row < span.end)) continue;
      if (toolbar && row >= toolbar.heading.start && row < toolbar.sectionEnd && !toolbarNote
        && !listStart.test(lines[row]) && !nonProse.test(lines[row]) && sentences(lines[row]).length === 1
        && [...lines[row]].length <= limits.object_sentence_chars) {
        toolbarNote = true;
        continue;
      }
      failures.view_content.push({
        section: view.heading.title, line: row + 1, reason: '뷰에는 이미지·표와 프로필이 허용한 설명만 두고, 공통 업무 설명은 뷰 밖에 한 번만 적으세요.',
      });
      break;
    }
  }
  for (const heading of layout.headings.filter(item => item.title === '범례')) {
    failures.view_content.push({ section: heading.title, line: heading.index + 1, reason: '별도 범례 대신 이미지 아래 번호 표를 사용하세요.' });
  }
  let section = '문서';
  let block: { kind: 'bullet_sentences' | 'paragraph_sentences' | 'cell_sentences'; start: number; text: string } | undefined;
  function finish() {
    if (!block) return;
    const statement = block.text.replace(markerLike, '');
    const parts = sentences(statement);
    if (parts.length > limits[block.kind]) {
      const label = { bullet_sentences: '목록 항목', paragraph_sentences: '문단', cell_sentences: '표 셀' }[block.kind];
      const next = block.kind === 'cell_sentences' ? '서로 다른 사실은 행을 나누세요.' : '독립적인 사실만 나누고, 함께 읽어야 할 내용은 유지하세요.';
      failures[block.kind].push({ section, line: block.start + 1, reason: `${label}이 ${limits[block.kind]}문장을 넘습니다. ${next}` });
    }
    const warn = (rule: 'sentence_parentheses' | 'meta_sentence' | 'cell_identifiers', reason: string) =>
      failures[rule].push({ section, line: block!.start + 1, reason });
    const styled = block.text === statement ? parts : sentences(block.text.replace(/([.!。])\s*(\(확인 필요\))/gu, ' $2$1'));
    if (styled.some(({ prose }) => hasParenthesisPairs(prose))) {
      warn('sentence_parentheses', '문장에 괄호가 두 쌍 이상 있습니다. 필요한 조건은 문장 안에서 설명하세요.');
    }
    if (styled.some(({ prose }) => isMetaSentence(prose))) {
      warn('meta_sentence', '확인할 수 없다는 설명만 있습니다. 확인할 동작이나 설정을 구체적으로 적으세요.');
    }
    if (block.kind === 'cell_sentences' && identifierList.test(block.text)) {
      warn('cell_identifiers', '표 셀에 식별자 세 개 이상을 쉼표로 나열했습니다. 역할에 따라 나누세요.');
    }
    block = undefined;
  }
  const actionRows = new Map<string, { section: string; line: number }[]>();
  for (const [index, line] of lines.entries()) {
    const heading = headingsByLine.get(index);
    if (heading !== undefined) { finish(); section = heading; }
    const prose = line.replace(codeSpans, '');
    for (const link of prose.matchAll(/(?<![!\\])\[[^\]]+\]\(<*#([^\s)>]+)>?(?:\s+"[^"]*")?\)/gu)) {
      let fragment: string;
      try { fragment = decodeURIComponent(link[1]); } catch { continue; }
      if (!(anchors ??= localAnchors(layout.headings, lines)).has(fragment)) {
        failures.local_links.push({ section, line: index + 1, reason: '같은 문서에서 링크 대상 제목이나 앵커를 찾을 수 없습니다.' });
      }
    }
    const visible = prose.replace(/\[[^\]]*\]\([^\s)]+\)/gu, '');
    if ([...visible.matchAll(markerLike)].some(match => !allowedMarkers.has(match[0]))) {
      failures.markers.push({ section, line: index + 1, reason: '(추정), (확인 필요), (실행 확인 필요)만 표기로 사용하세요.' });
    }
    const item = listStart.exec(line);
    if (tableLines.has(index)) {
      finish();
      const cells = tableCells(line);
      const row = tableRows.get(index);
      if (row && row.required >= 0 && cells[row.required] !== undefined && !['예', '아니요', '-', '—', ''].includes(cells[row.required].trim())) {
        failures.required_spelling.push({ section, line: index + 1, reason: cells[row.required].trim() === '아니오'
          ? '필수 열에는 ‘아니오’ 대신 ‘아니요’를 쓰세요.' : '필수 열에는 ‘예’ 또는 ‘아니요’만 쓰고, 조건은 설명 칸에 적으세요.' });
      }
      if (row && row.situation >= 0 && codeCondition.test(cells[row.situation] ?? '')) {
        failures.code_condition.push({ section, line: index + 1, reason: '상황 칸에 이벤트 이름이나 비교식 대신 사용자가 겪는 조건을 쓰세요.' });
      }
      if (row && row.action >= 0 && (cells[row.action] ?? '').trim()) {
        const key = row.table + '\u0000' + cells[row.action].trim();
        actionRows.set(key, [...(actionRows.get(key) ?? []), { section, line: index + 1 }]);
      }
      if (row && runtimeOnly.test(cells[row.result] ?? '')) {
        failures.runtime_only_result.push({ section, line: index + 1, reason: '실행 확인 표기만 두지 말고 어떤 결과를 확인할지 적으세요.' });
      }
      for (const cell of cells) {
        block = { kind: 'cell_sentences', start: index, text: cell };
        finish();
      }
    } else if (item) {
      finish();
      block = { kind: 'bullet_sentences', start: index, text: line.slice(item[0].length) };
    } else if (!line.trim() || nonProse.test(line)) finish();
    else if (block) block.text += ' ' + line.trim();
    else block = { kind: 'paragraph_sentences', start: index, text: line.trim() };
  }
  finish();
  // The same remedy on three or more rows of one table is a filler, not advice for that condition.
  for (const rows of actionRows.values()) if (rows.length >= 3) {
    failures.repeated_action.push(...rows.map(row => ({ ...row, reason: '같은 조치 문구가 세 행 이상 반복됩니다. 조건마다 할 일을 적으세요.' })));
  }
  const rules = Object.entries(failures).map(([rule, issues]) => ({
    rule, pass: issues.length === 0, severity: warningRules.has(rule) ? 'warning' as const : 'error' as const,
    issues: issues.map(issue => containsSecret(issue.section) ? { ...issue, section: '비밀값이 포함된 제목' } : issue),
  }));
  return { layout, quality: { ok: rules.every(rule => rule.pass || rule.severity === 'warning'), thresholds: limits, rules } };
}

export function guardQuality(quality: ReturnType<typeof evaluateDoc>['quality']): void {
  if (!quality.ok) throw new LoreError(quality.rules.filter(rule => rule.severity === 'error').flatMap(rule => rule.issues
    .map(issue => '[' + issue.section + ']' + (issue.line ? ' ' + issue.line + '행' : '') + ': ' + issue.reason)).join('\n'));
}

export function sectionText(content: string, layout: DocLayout, title: string) {
  const heading = layout.locations.get(title);
  if (!heading) return '';
  const raw = content.split('\n');
  const { start, end } = headingSpan(layout.headings, heading, raw.length);
  return raw.slice(start, end).join('\n');
}
