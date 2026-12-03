import { headingSpan, matchesHeading, numberedColumns, tableCells, tableEnd, tableStarts, visibleHeadings, type Heading } from './markdown.js';
import type { DocType, Section } from './model.js';

export type Issue = { section: string; line?: number; reason: string };
export type DocView = { name: string; heading: Heading; end: number };

export function viewLabel(view: string): string {
  return (/^tab:/iu.test(view) ? view.slice(4) : view).trim();
}

export function docViews(lines: string[], type: DocType, plannedToolbar = false, includeMissingOptional = false, aliases = false) {
  const headings = visibleHeadings(lines);
  const views: DocView[] = [];
  const sections: Section[] = [];
  const locations = new Map<string, Heading>();
  const viewIssues: Issue[] = [];
  const sectionIssues: Issue[] = [];
  if (type.views) {
    const [prefix, suffix] = (type.view_heading ?? '{view} 탭').split('{view}');
    const names = new Set<string>();
    for (const heading of headings) {
      if (heading.level !== 2 || !heading.title.startsWith(prefix) || !heading.title.endsWith(suffix)) continue;
      const name = heading.title.slice(prefix.length, heading.title.length - suffix.length).trim();
      if (!name || names.has(name.toLowerCase())) {
        viewIssues.push({ section: heading.title, line: heading.index + 1, reason: '뷰 이름은 비어 있거나 중복될 수 없습니다.' });
        continue;
      }
      names.add(name.toLowerCase());
      views.push({ name, heading, end: headingSpan(headings, heading, lines.length).end });
    }
  }
  function require(section: Section, candidates: Heading[], issues: Issue[], owner?: DocView) {
    const title = owner ? `${owner.heading.title} / ${section.title}` : section.title;
    if (section.optional && !candidates.length) {
      if (includeMissingOptional) sections.push({ ...section, title });
      return;
    }
    sections.push({ ...section, title });
    if (candidates.length !== 1 || locations.has(title)) {
      issues.push({ section: title, line: candidates[1]?.index === undefined ? undefined : candidates[1].index + 1,
        reason: candidates.length ? '필수 섹션 제목이 중복됩니다.' : '필수 섹션 제목을 추가하세요.' });
    } else locations.set(title, candidates[0]);
  }
  const intro = type.sections[0] && headings.find(item => item.level === 2 && matchesHeading(item.title, type.sections[0].title, aliases));
  const overview = intro && headingSpan(headings, intro, lines.length);
  const reserved = overview && headings.find(item => item.title === '화면 구성' && item.level === 3
    && item.index >= overview.start && item.index < overview.end);
  for (const section of type.sections) {
    if (views.length && section.per_view !== false) continue;
    require(section, headings.filter(item => matchesHeading(item.title, section.title, aliases) && (item.level === 2
      || (type.views && !views.length && section.per_view !== false && reserved && overview
        && item.level === 3 && item.index > reserved.index && item.index < overview.end))), sectionIssues);
  }
  function checkOrder(titles: string[], issues: Issue[]) {
    let previous = -1;
    for (const title of titles) {
      const current = locations.get(title);
      if (!current) continue;
      if (current.index < previous) issues.push({ section: title, line: current.index + 1, reason: '프로필의 필수 섹션 순서에 맞추세요.' });
      previous = Math.max(previous, current.index);
    }
  }
  checkOrder(sections.map(section => section.title), sectionIssues);
  for (const view of views) {
    const children = headings.filter(item => item.index >= view.heading.start && item.index < view.end && item.level === 3);
    const start = sections.length;
    for (const section of type.sections) {
      if (section.per_view === false) continue;
      require(section, children.filter(item => matchesHeading(item.title, section.title, aliases)), viewIssues, view);
    }
    checkOrder(sections.slice(start).map(section => section.title), viewIssues);
  }
  const toolbar = headings.filter(item => item.title === '공통 도구 모음');
  let toolbarTable: { start: number; end: number; columns: string[]; heading: Heading; sectionEnd: number } | undefined;
  const toolbarSection: Section = { title: '공통 도구 모음', question: 'How do shared actions behave in each view?', needs: [] };
  if (views.length && toolbar.length) {
    const { start, end } = headingSpan(headings, toolbar[0], lines.length);
    const tables = lines.slice(start, end).flatMap((_, index) => tableStarts(lines, start + index) ? [start + index] : []);
    const columns = tables.length ? tableCells(lines[tables[0]]) : [];
    const first = views[0];
    const numbered = numberedColumns.every((title, index) => columns[index] === title);
    const extras = numbered ? columns.slice(numberedColumns.length) : [];
    if (toolbar.length !== 1 || toolbar[0].level !== 3 || toolbar[0].index < first.heading.start || toolbar[0].index >= first.end
      || tables.length !== 1
      || (extras.length > 0 && (extras.length !== views.length || views.some(view => extras.filter(name => name === view.name).length !== 1)))) {
      viewIssues.push({ section: '공통 도구 모음', line: toolbar[0].index + 1, reason: '공통 도구 모음은 첫 뷰에 한 번만 두고, 뷰별 열을 넣을 경우 모든 뷰 이름을 사용하세요.' });
    } else {
      toolbarTable = { start: tables[0], end: Math.min(end, tableEnd(lines, tables[0])), columns, heading: toolbar[0], sectionEnd: end };
      require(toolbarSection, toolbar, viewIssues, first);
    }
  } else if (plannedToolbar && views.length) {
    sections.push({ ...toolbarSection, title: `${views[0].heading.title} / ${toolbarSection.title}` });
  }
  return { headings, views, sections, locations, viewIssues, sectionIssues, toolbarTable };
}

export type DocLayout = ReturnType<typeof docViews>;
