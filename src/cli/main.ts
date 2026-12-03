import { readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { assetListSchema, assetPutSchema, maxAssetBytes, parseCheckInput } from '../core/capture.js';
import { codesPutSchema } from '../core/codes.js';
import { projectSettings, readConfig, writeConfig } from '../core/config.js';
import { loreHome, packageVersion, readJson } from '../core/files.js';
import { historyLimit } from '../core/history.js';
import { docListSchema, listDocs } from '../core/list.js';
import { libraryScanSchema } from '../core/libraries.js';
import { checkDraft, errorText, listPending, Lore, retryPending, saveWithPending, withStore } from '../core/lore.js';
import { docKey, LoreError, parse, saveSchema, segment, text } from '../core/model.js';
import { schemaPutSchema } from '../core/schema.js';
import { exportWiki } from '../core/wiki.js';
import { builtinProfiles, getProfile, loadProfile } from '../core/profile.js';
import { install } from '../setup/install.js';
import { SQLiteStore } from '../store/sqlite.js';

const projectSetUsage = 'lore project set <id> [--customer <업체명>] [--module <코드>=<이름> [--module-path <상대 경로>]] [--overview <기존 설정용 개요>] [--concept <키>=<값>]... [--term <원문>=<용어>]... [--tree module|source] [--key-rules <file.json>]';
const help = `사용법:
  lore --version
  lore mcp
  lore init [프로젝트 ID] (--folder <폴더> | --here) [--profile <id>] [--customer <업체명>]
  lore projects
  ${projectSetUsage}
  lore map <폴더> <id>
  lore worker add <이름>
  lore libs scan <폴더> --project <id>
  lore schema import <file.json> --project <id> [--db <name>]
  lore schema unavailable --project <id> --db <name> --reason <메타데이터를 읽지 못한 사유>
  lore codes import <file.json> --project <id>
  lore profile list | profile add <폴더> | profile show <id>
  lore import <md> --project <id> --type <종류> --key <키> [--module <모듈>] [--title <제목>]
  lore check <file> [--profile <id> | --project <id> --key <키>] [--type <종류>] [--module <모듈>] [--captures <json>] [--ledger <json>]
  lore asset put <image> <capture.json> --key <키> --view <뷰> --base-hash <해시> [--project <id>] [--type <종류>] [--module <모듈>]
  lore asset list --key <키> [--version <버전>] [--project <id>] [--type <종류>] [--module <모듈>]
  lore brief <키> | get <키> [--project <id>] [--type <종류>] [--module <모듈>]
  lore list [--project <id>] [--type <종류>] [--status <상태>] [--ref <근거 이름>]
  lore stale <폴더> --project <id>
  lore history [--project <id>] [--target <키>] [--type <종류>] [--limit <건수>]
  lore pending list | pending retry <파일명>
  lore export [--project <id>] [--wiki <폴더>]
  lore setup [--yes] [--worker <이름>] [--export-root <폴더>] | uninstall [--yes] [--purge]`;

export async function main(args: string[]) {
  if (!args.length || args[0] === 'help' || args[0] === '--help' || args[0] === '-h') { console.log(help); return; }
  const [command, ...rest] = args;
  if (command === 'project' && rest[0] === 'set' && rest.length <= 3
    && ['--help', '-h'].includes(rest.at(-1)!) && (rest.length === 2 || !rest[1].startsWith('-'))) {
    console.log(`사용법: ${projectSetUsage}
  --concept는 키마다 반복할 수 있습니다.
  --term은 소스의 낱말과 문서에 쓸 용어를 짝지어 등록합니다. 용어에 null을 주면 지웁니다.
  --tree source는 라이브러리·파일 하나에 든 객체의 키에 그 이름을 붙여 위키를 소스 구조대로 나눕니다(기본 module).
  --module-path는 프로젝트 루트 기준 경로입니다. 같은 코드로 문서를 저장한 뒤 모듈을 등록하세요.
  --key-rules에는 파일 키 규칙 배열을 담은 JSON 파일을 지정하세요.`);
    return;
  }
  if (command === '--version' && !rest.length) { console.log(packageVersion()); return; }
  if (command === 'mcp' && !rest.length) {
    const { serve } = await import('../mcp/server.js');
    return serve(loreHome());
  }
  const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: {
    profile: { type: 'string' }, project: { type: 'string' }, type: { type: 'string' }, key: { type: 'string' },
    module: { type: 'string' }, title: { type: 'string' }, target: { type: 'string' },
    view: { type: 'string' }, 'base-hash': { type: 'string' }, version: { type: 'string' },
    limit: { type: 'string' }, status: { type: 'string' }, ref: { type: 'string' },
    captures: { type: 'string' }, ledger: { type: 'string' },
    folder: { type: 'string' }, here: { type: 'boolean' }, wiki: { type: 'string' },
    yes: { type: 'boolean' }, purge: { type: 'boolean' }, worker: { type: 'string' }, 'export-root': { type: 'string' },
    customer: { type: 'string' }, overview: { type: 'string' }, concept: { type: 'string', multiple: true }, term: { type: 'string', multiple: true }, tree: { type: 'string' },
    'key-rules': { type: 'string' }, 'module-path': { type: 'string' }, db: { type: 'string' }, reason: { type: 'string' },
  } });
  function syntax(min: number, max = min, allowed: string[] = []) {
    if (positionals.length < min || positionals.length > max || Object.keys(values).some(key => !allowed.includes(key))) {
      throw new LoreError(`'${command}' 인자 또는 옵션이 올바르지 않습니다. lore --help를 확인하세요.`);
    }
  }
  const home = loreHome();
  const config = ['uninstall', 'import', 'pending'].includes(command) ? { store: 'sqlite' as const, folders: [], worker: undefined, export_root: undefined } : readConfig(home);
  const cwd = process.cwd();
  const json = (value: unknown) => console.log(JSON.stringify(value, null, 2));
  const open = () => new SQLiteStore(home);
  const run = <T>(work: (lore: Lore) => T) => withStore(open, store => work(new Lore(store, home, config)));
  const projectId = (lore: Lore) => values.project === undefined ? lore.resolveProject(cwd).project.id : parse(segment, values.project);

  switch (command) {
    case 'init': {
      syntax(0, 1, ['profile', 'folder', 'here', 'customer']);
      if (!!values.here === (values.folder !== undefined)) throw new LoreError('표식을 둘 폴더를 --folder <폴더> 또는 --here 중 하나로 지정하세요.');
      const folder = values.here ? cwd : resolve(parse(text, values.folder));
      if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory()) throw new LoreError(`표식을 둘 폴더가 없습니다: ${folder}`);
      const id = parse(segment, positionals[0] ?? basename(folder));
      const profile = parse(segment, values.profile ?? 'generic');
      const marker = resolve(folder, '.lore.json');
      const project = { id, name: id, profile, settings: {} };
      const settings = projectSettings(project, values.customer);
      let created = false;
      try {
        run(lore => lore.store.transaction(() => {
          const bundle = getProfile(lore.store, profile);
          if (!lore.store.getProfile(profile)) lore.store.addProfile(bundle);
          lore.store.addProject({ ...project, settings });
          writeFileSync(marker, JSON.stringify({ project: id }, null, 2) + '\n', { flag: 'wx' });
          created = true;
        }));
      } catch (error) {
        if (created) unlinkSync(marker);
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new LoreError(`기존 프로젝트 표식을 변경하지 않았습니다: ${marker}`);
        throw error;
      }
      json({ project: id, profile, marker });
      return;
    }
    case 'projects':
      syntax(0);
      return json(run(lore => lore.store.listProjects()));
    case 'project': {
      syntax(2, 2, ['customer', 'module', 'module-path', 'overview', 'concept', 'term', 'tree', 'key-rules']);
      if (positionals[0] !== 'set') throw new LoreError('사용법: ' + projectSetUsage);
      if (Object.keys(values).length === 0) {
        throw new LoreError('바꿀 항목을 --customer, --module, --overview, --concept, --term, --tree 또는 --key-rules로 지정하세요.');
      }
      const rules = values['key-rules'] === undefined ? undefined : readJson(resolve(values['key-rules']));
      return json(run(lore => lore.setProject(parse(segment, positionals[1]), values.customer, values.module, values.overview,
        values.concept, values['module-path'], rules, values.term, values.tree)));
    }
    case 'libs': {
      syntax(2, 2, ['project']);
      if (positionals[0] !== 'scan') throw new LoreError('사용법: lore libs scan <폴더> --project <id>');
      const input = parse(libraryScanSchema, { folder: positionals[1], project: values.project });
      return json(run(lore => lore.scanLibraries(input)));
    }
    case 'schema': {
      if (positionals[0] === 'unavailable') {
        syntax(1, 1, ['project', 'db', 'reason']);
        return json(run(lore => lore.setSchemaUnavailable(parse(segment, values.project), parse(segment, values.db), parse(text, values.reason))));
      }
      syntax(2, 2, ['project', 'db']);
      if (positionals[0] !== 'import') throw new LoreError('사용법: lore schema import <file.json> --project <id> [--db <name>]');
      const project = parse(segment, values.project);
      const input = parse(schemaPutSchema, { project, db: values.db, content: readJson(resolve(positionals[1])) });
      return json(run(lore => lore.putSchema(input)));
    }
    case 'codes': {
      syntax(2, 2, ['project']);
      if (positionals[0] !== 'import') throw new LoreError('사용법: lore codes import <file.json> --project <id>');
      const project = parse(segment, values.project);
      const input = parse(codesPutSchema, { project, content: readJson(resolve(positionals[1])) });
      return json(run(lore => lore.putCodes(input)));
    }
    case 'map': {
      syntax(2);
      const folder = resolve(positionals[0]);
      if (!statSync(folder).isDirectory()) throw new LoreError(`폴더가 아닙니다: ${folder}`);
      const project = run(lore => lore.project(parse(segment, positionals[1])).id);
      config.folders = config.folders.filter(item => {
        const current = resolve(item.folder);
        return process.platform === 'win32' ? current.toLowerCase() !== folder.toLowerCase() : current !== folder;
      });
      config.folders.push({ folder, project });
      writeConfig(home, config);
      return json({ project, folder });
    }
    case 'worker': {
      syntax(2);
      if (positionals[0] !== 'add') throw new LoreError('사용법: lore worker add <이름>');
      const worker = parse(text, positionals[1]);
      run(lore => lore.store.addWorker(worker));
      config.worker = worker;
      writeConfig(home, config);
      return json({ worker });
    }
    case 'profile': {
      syntax(1, 2);
      const [action, value] = positionals;
      if (action === 'list' && !value) {
        return json(run(lore => {
          const known = new Set([...builtinProfiles, ...lore.store.listProfiles().map(item => item.id)]);
          return [...known].sort().map(id => ({ id, version: getProfile(lore.store, id).body.version }));
        }));
      }
      if (action === 'show' && value) return json(run(lore => getProfile(lore.store, parse(segment, value))));
      if (action === 'add' && value) {
        const profile = loadProfile(resolve(value));
        run(lore => lore.store.addProfile(profile));
        return json({ id: profile.body.id, version: profile.body.version });
      }
      throw new LoreError('사용법: lore profile list | profile add <폴더> | profile show <id>');
    }
    case 'import': {
      syntax(1, 1, ['project', 'type', 'key', 'module', 'title']);
      const input = parse(saveSchema, {
        project: values.project, type: values.type, key: values.key, module: values.module, title: values.title,
        content: readFileSync(resolve(positionals[0]), 'utf8').replace(/^\uFEFF/u, ''), initial: true,
      });
      const doc = saveWithPending(open, home, () => readConfig(home), input, true);
      return json({ project: doc.project, key: doc.key, version: doc.version, hash: doc.hash,
        completeness: doc.completeness, export: doc.export });
    }
    case 'get':
    case 'brief':
      syntax(1, 1, ['project', 'type', 'module']);
      return run(lore => {
        const locator = { project: projectId(lore), key: parse(docKey, positionals[0]),
          type: values.type === undefined ? undefined : parse(segment, values.type),
          module: values.module === undefined ? undefined : parse(segment, values.module) };
        if (command === 'brief') console.log(lore.brief(locator).summary);
        else process.stdout.write(lore.get(locator).content);
      });
    case 'check': {
      syntax(1, 1, ['project', 'profile', 'type', 'key', 'module', 'captures', 'ledger']);
      const content = readFileSync(resolve(positionals[0]), 'utf8').replace(/^\uFEFF/u, '');
      const { captures, ledger, ...loc } = values;
      const checks = { content, captures: captures === undefined ? undefined : readJson(resolve(captures)),
        ledger: ledger === undefined ? undefined : readJson(resolve(ledger)) };
      const arg = parseCheckInput({ ...loc, ...checks });
      const result = 'project' in arg ? run(lore => lore.check(arg))
        : !arg.profile || builtinProfiles.includes(arg.profile) ? checkDraft(arg) : withStore(open, store => checkDraft(arg, store));
      json(result);
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'asset': {
      const options = ['project', 'type', 'key', 'module'];
      const [action, filename, captureFile] = positionals;
      const locator = (lore: Lore) => ({ project: projectId(lore), key: values.key, type: values.type, module: values.module });
      if (action === 'put') {
        syntax(3, 3, [...options, 'view', 'base-hash']);
        const imagePath = resolve(filename);
        if (statSync(imagePath).size > maxAssetBytes) throw new LoreError('[화면 이미지]: 이미지는 8 MiB 이하여야 합니다.');
        const image = readFileSync(imagePath).toString('base64');
        const capture = readJson(resolve(captureFile));
        return json(run(lore => lore.putAndExport(parse(assetPutSchema,
          { ...locator(lore), base_hash: values['base-hash'], view: values.view, capture, image }))));
      }
      if (action === 'list') {
        syntax(1, 1, [...options, 'version']);
        const version = values.version === undefined ? undefined : Number(values.version);
        return json(run(lore => lore.assetList(parse(assetListSchema, { ...locator(lore), version }))));
      }
      throw new LoreError('사용법: lore asset put | asset list. lore --help를 확인하세요.');
    }
    case 'list':
    case 'stale':
      if (command === 'list') syntax(0, 0, ['project', 'type', 'status', 'ref']);
      else syntax(1, 1, ['project']);
      return json(run(lore => listDocs(lore.store, parse(docListSchema, {
        project: command === 'stale' ? values.project : projectId(lore),
        type: values.type, status: values.status, ref: values.ref, stale: positionals[0],
      }), command === 'stale')));
    case 'history':
      syntax(0, 0, ['project', 'target', 'type', 'limit']);
      return json(run(lore => lore.history(projectId(lore),
        values.target === undefined ? undefined : parse(docKey, values.target),
        values.type === undefined ? undefined : parse(segment, values.type),
        values.limit === undefined ? undefined : parse(historyLimit, Number(values.limit)))));
    case 'pending': {
      syntax(1, 2);
      if (positionals[0] === 'list' && positionals.length === 1) return json(listPending(home));
      if (positionals[0] === 'retry' && positionals.length === 2) {
        return json(retryPending(open, home, () => readConfig(home), positionals[1]));
      }
      throw new LoreError('사용법: lore pending list | pending retry <파일명>');
    }
    case 'export': {
      syntax(0, 0, ['project', 'wiki']);
      const result = run(lore => {
        const project = values.project === undefined ? undefined : lore.project(parse(segment, values.project)).id;
        const wikiPath = values.wiki !== undefined ? resolve(parse(text, values.wiki))
          : lore.config.wiki_root && resolve(home, lore.config.wiki_root);
        const copies = values.wiki === undefined
          ? lore.store.listDocs(project).map(doc => ({ project: doc.project, key: doc.key, ...lore.exportDoc(doc) }))
          : undefined;
        let wiki;
        if (wikiPath) {
          try {
            wiki = { status: '완료' as const, ...exportWiki(lore.store, wikiPath, project, resolve(home, lore.config.export_root ?? 'export')) };
          } catch (error) {
            wiki = { status: '대기' as const, path: wikiPath, error: errorText(error) };
          }
        }
        return { copies, wiki };
      });
      json(result.wiki ? result : result.copies);
      if (result.wiki?.status === '대기' || result.copies?.some(copy => copy.status === '대기')) process.exitCode = 1;
      return;
    }
    case 'setup':
    case 'uninstall': {
      syntax(0, 0, command === 'setup' ? ['yes', 'worker', 'export-root'] : ['yes', 'purge']);
      const worker = values.worker === undefined ? undefined : parse(text, values.worker);
      const export_root = values['export-root'] === undefined ? undefined : parse(text, values['export-root']);
      const messages = install(home, !!values.yes, command === 'uninstall', {
        ...config,
        worker: worker ?? config.worker,
        export_root: export_root ?? config.export_root,
      }, process.env, undefined, {
        updates: { ...(worker !== undefined ? { worker } : {}), ...(export_root !== undefined ? { export_root } : {}) },
        purge: !!values.purge,
      });
      for (const line of messages) console.log(line);
      return;
    }
    default: throw new LoreError(`알 수 없는 명령입니다: ${command}. lore --help를 확인하세요.`);
  }
}
