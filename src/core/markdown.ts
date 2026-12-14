export type Heading = { title: string; level: number; index: number; start: number };
export type ParsedMarkdown = { lines: string[]; unclosedFence: boolean; unclosedComment: boolean };

export const codeSpans = /(?<!\x60)(\x60+)(?!\x60)(.+?)(?<!\x60)\1(?!\x60)/gu;

export const markerProse = (line: string) => line.replace(codeSpans, ' ')
  .replace(/(?<![\p{L}\p{N}_])([A-Za-z_][A-Za-z0-9_]*)[(（][^()（）]*[)）]/gu, '$1');

const headingAliases = new Map([
  ['이 화면은', '개요'], ['이 루틴은', '개요'], ['이 API는', '개요'], ['이 연결은', '개요'],
  ['알아 둘 점', '주의 사항'], ['버튼 기능', '기능'], ['그리드', '목록'],
  ['조회되지 않는 경우', '조회 제외 조건'], ['저장되는 내용', '저장 항목'],
  ['막히는 경우', '제한 및 오류'], ['실패하는 경우', '제한 및 오류'], ['수정 이력', '변경 이력'],
  ['주고받는 것', '입력 및 결과'], ['송수신 항목', '입력 및 결과'],
  ['쓰는 곳', '사용처'], ['쓰는 화면', '사용처'], ['화면 항목', '항목'],
]);

export function canonicalHeading(title: string): string {
  const separator = title.lastIndexOf(' / ');
  const start = separator < 0 ? 0 : separator + 3;
  return title.slice(0, start) + (headingAliases.get(title.slice(start)) ?? title.slice(start));
}

export const matchesHeading = (title: string, expected: string, aliases = false) =>
  title === expected || (aliases && canonicalHeading(title) === canonicalHeading(expected));

function isFenceClose(line: string, fence: string): boolean {
  const close = /^ {0,3}(`{3,}|~{3,})[ \t]*$/u.exec(line);
  return !!close && close[1][0] === fence[0] && close[1].length >= fence.length;
}

function hasClosingComment(rawLines: string[], lineIndex: number, fromOffset: number, inline: boolean): boolean {
  if (rawLines[lineIndex].indexOf('-->', fromOffset) >= 0) return true;
  for (let scan = lineIndex + 1; scan < rawLines.length; scan++) {
    const line = rawLines[scan];
    if (inline && (!line.trim() || /^\s{0,3}#{1,6}(?:[ \t]|$)/u.test(line) || /^(?:`{3,}|~{3,})/u.test(line))) {
      return false;
    }
    if (line.includes('-->')) return true;
  }
  return false;
}

export function parseMarkdown(content: string): ParsedMarkdown {
  const rawLines = content.split('\n');
  let fence = '';
  let comment = false;
  let unclosedFence = false;
  let unclosedComment = false;
  const lines = rawLines.map((line, lineIndex) => {
    if (!comment && !fence) {
      // Only column-0 fences hide their contents; indented fences (e.g. inside list items) are checked as body.
      const open = /^(?:(`{3,})([^`]*)|(~{3,})(.*))$/u.exec(line);
      if (open) {
        const marker = open[1] ?? open[3];
        let closed = false;
        for (let scan = lineIndex + 1; scan < rawLines.length; scan++) {
          if (isFenceClose(rawLines[scan], marker)) { closed = true; break; }
        }
        if (closed) {
          fence = marker;
          return '';
        }
        unclosedFence = true;
      }
    } else if (fence) {
      if (isFenceClose(line, fence)) fence = '';
      return '';
    }
    let visible = '';
    for (let index = 0; index < line.length;) {
      if (comment) {
        const end = line.indexOf('-->', index);
        if (end < 0) break;
        index = end + 3;
        comment = false;
        continue;
      }
      if (line[index] === '`') {
        let ticks = 1;
        while (index + ticks < line.length && line[index + ticks] === '`') ticks++;
        let close = -1;
        for (let scan = index + ticks; scan < line.length;) {
          if (line[scan] === '`') {
            let run = 1;
            while (scan + run < line.length && line[scan + run] === '`') run++;
            if (run === ticks) { close = scan; break; }
            scan += run;
          } else {
            scan++;
          }
        }
        const stop = close >= 0 ? close + ticks : index + ticks;
        visible += line.slice(index, stop);
        index = stop;
        continue;
      }
      if (line.startsWith('<!--', index)) {
        const inline = line.slice(0, index).trim().length > 0;
        if (hasClosingComment(rawLines, lineIndex, index + 4, inline)) {
          comment = true;
          index += 4;
          continue;
        }
        unclosedComment = true;
        visible += '<!--';
        index += 4;
        continue;
      }
      visible += line[index];
      index++;
    }
    return visible;
  });
  return { lines, unclosedFence, unclosedComment };
}

export function markdownLines(content: string): string[] {
  return parseMarkdown(content).lines;
}

export function headings(content: string): Heading[] {
  return visibleHeadings(markdownLines(content));
}

export function visibleHeadings(lines: string[]): Heading[] {
  return lines.flatMap((line, index) => {
    const atx = /^\s{0,3}(#{1,6})[ \t]+(.+?)\s*$/u.exec(line);
    if (atx) return [{ title: atx[2].replace(/[ \t]+#+$/u, ''), level: atx[1].length, index, start: index + 1 }];
    return [];
  });
}

export function sectionSpan(list: Heading[], title: string, lineCount: number): { start: number; end: number } | undefined {
  const item = list.find(heading => heading.title === title);
  if (!item) return undefined;
  return headingSpan(list, item, lineCount);
}

export function headingSpan(list: Heading[], item: Heading, lineCount: number) {
  const next = list.find(heading => heading.index > item.index && heading.level <= item.level);
  return { start: item.start, end: next?.index ?? lineCount };
}

export function sectionBody(content: string, title: string): string {
  const raw = content.split('\n');
  const span = sectionSpan(headings(content), title, raw.length);
  if (!span) return '';
  return raw.slice(span.start, span.end).join('\n');
}

export function tableCells(line: string): string[] {
  return line.trim().replace(/^\|/u, '').replace(/(?<!\\)\|$/u, '')
    .split(/(?<!\\)\|/u).map(cell => cell.trim().replace(/\\\|/gu, '|'));
}

export function tableStarts(lines: string[], index: number): boolean {
  if (!lines[index]?.includes('|') || !lines[index + 1]?.includes('|')) return false;
  const divider = tableCells(lines[index + 1]);
  return tableCells(lines[index]).length === divider.length && divider.every(cell => /^:?-+:?$/u.test(cell));
}

export function tableEnd(lines: string[], start: number): number {
  let end = start + 2;
  while (lines[end]?.includes('|') && !/^\s{0,3}#{1,6}[ \t]/u.test(lines[end])) end++;
  return end;
}

export const numberedColumns = ['번호', '이름', '하는 일', '관련'];

function unstyleCell(cell: string): string {
  const match = /^(`+|\*{1,3}|_{1,3})(\S(?:.*\S)?)\1$/u.exec(cell);
  return match ? unstyleCell(match[2]) : cell;
}

export function evidenceRows(content: string, name: string, aliases = false) {
  const lines = markdownLines(content);
  const headers = new Map(visibleHeadings(lines).map(heading => [heading.index, heading.title]));
  let heading = '';
  let caption = '';
  let found = false;
  const rows: { key: string; text: string }[] = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim();
    if (!line) continue;
    const title = headers.get(index);
    if (title !== undefined) {
      heading = title.replace(/[*_:：]+/gu, '').trim();
      caption = '';
      continue;
    }
    if (!line.includes('|')) {
      caption = line.replace(/[*_:：]+/gu, '').trim();
      continue;
    }
    if (!tableStarts(lines, index)) continue;
    const keys = tableCells(line);
    const column = keys.findIndex(cell => matchesHeading(unstyleCell(cell), name, aliases));
    const relevant = column >= 0 || matchesHeading(caption, name, aliases) || matchesHeading(heading, name, aliases);
    found ||= relevant;
    const end = tableEnd(lines, index);
    for (let rowIndex = index + 2; rowIndex < end; rowIndex++) {
      if (relevant) {
        const cells = tableCells(lines[rowIndex]);
        rows.push({ key: unstyleCell(cells[column >= 0 ? column : 0] ?? ''), text: lines[rowIndex] });
      }
    }
    caption = '';
    if (relevant) heading = '';
    index = end - 1;
  }
  return { found, rows };
}
