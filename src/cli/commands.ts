import { readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { assetListSchema, assetPutSchema, maxAssetBytes, parseCheckInput } from '../core/capture.js';
import { codesPutSchema } from '../core/codes.js';
import { projectSettings, readConfig } from '../core/config.js';
import { loreHome, readJson } from '../core/files.js';
import { historyLimit } from '../core/history.js';
import { docListSchema, listDocs } from '../core/list.js';
import { folderManifests } from '../core/libraries.js';
import { listPending, type Lore, retryPending, saveWithPending } from '../core/lore.js';
import { docKey, LoreError, parse, saveSchema, segment, text } from '../core/model.js';
import { schemaPutSchema } from '../core/schema.js';
import { builtinProfiles, getProfile, loadProfile } from '../core/profile.js';
import { runtime } from './runtime.js';

const option = { type: 'string' } as const;
const flag = { type: 'boolean' } as const;
const repeated = { ...option, multiple: true } as const;
const jsonFile = (path: string) => readJson(resolve(path));
const optionalJson = (path?: string) => path === undefined ? undefined : jsonFile(path);
const optionalSegment = (value?: string) => value === undefined ? undefined : parse(segment, value);

export async function execute(command: string, rest: string[], projectSetUsage: string) {
  if (command === 'mcp') {
    const { values: mcp } = parseArgs({ args: rest, options: { http: flag, host: option, port: option } });
    const server = await import('../mcp/server.js');
    if (!mcp.http) {
      if (mcp.host !== undefined || mcp.port !== undefined) throw new LoreError('--host와 --port는 --http와 함께 씁니다.');
      return server.serve(loreHome());
    }
    const port = Number(mcp.port ?? '8787');
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new LoreError('--port는 0~65535 정수여야 합니다.');
    return server.serveHttp(loreHome(), { host: mcp.host ?? '127.0.0.1', port, token: process.env.LORE_MCP_TOKEN || undefined });
  }
  const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: {
    profile: option, project: option, type: option, key: option,
    module: option, title: option, target: option, view: option, 'base-hash': option, version: option,
    limit: option, status: option, ref: option, captures: option, ledger: option,
    folder: option, here: flag, wiki: option,
    yes: flag, purge: flag, worker: option, 'export-root': option,
    customer: option, concept: repeated, term: repeated, tree: option,
    'key-rules': option, 'module-path': option, db: option, reason: option,
  } });
  function syntax(min: number, max = min, allowed: string[] = []) {
    if (positionals.length < min || positionals.length > max || Object.keys(values).some(key => !allowed.includes(key))) {
      throw new LoreError(`'${command}' 인자 또는 옵션이 올바르지 않습니다. lore --help를 확인하세요.`);
    }
  }
  const home = loreHome();
  const config = ['uninstall', 'import', 'pending'].includes(command) ? { store: 'sqlite' as const } : readConfig(home);
  const cwd = process.cwd();
  const json = (value: unknown) => console.log(JSON.stringify(value, null, 2));
  const { open, run, check } = runtime(home, config);
  const markdown = () => readFileSync(resolve(positionals[0]), 'utf8').replace(/^\uFEFF/u, '');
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
      // Reject bad settings before the store is opened, so nothing is created.
      projectSettings({ id, name: id, profile, settings: {} }, values.customer);
      let created = false;
      try {
        run(lore => lore.store.transaction(() => {
          writeFileSync(marker, lore.initProject(id, profile, values.customer).marker, { flag: 'wx' });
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
      syntax(2, 2, ['customer', 'module', 'module-path', 'concept', 'term', 'tree', 'key-rules']);
      if (positionals[0] !== 'set') throw new LoreError('사용법: ' + projectSetUsage);
      if (Object.keys(values).length === 0) {
        throw new LoreError('바꿀 항목을 --customer, --module, --concept, --term, --tree 또는 --key-rules로 지정하세요.');
      }
      const rules = optionalJson(values['key-rules']);
      return json(run(lore => lore.setProject(parse(segment, positionals[1]), values.customer, values.module,
        values.concept, values['module-path'], rules, values.term, values.tree)));
    }
    case 'libs': {
      syntax(2, 2, ['project']);
      if (positionals[0] !== 'scan') throw new LoreError('사용법: lore libs scan <폴더> --project <id>');
      const { project } = parse(z.strictObject({ project: segment }), { project: values.project });
      return json(run(lore => lore.scanLibraries(project, folderManifests(parse(text, positionals[1])))));
    }
    case 'schema': {
      if (positionals[0] === 'unavailable') {
        syntax(1, 1, ['project', 'db', 'reason']);
        return json(run(lore => lore.setSchemaUnavailable(parse(segment, values.project), parse(segment, values.db), parse(text, values.reason))));
      }
      syntax(2, 2, ['project', 'db']);
      if (positionals[0] !== 'import') throw new LoreError('사용법: lore schema import <file.json> --project <id> [--db <name>]');
      const project = parse(segment, values.project);
      const input = parse(schemaPutSchema, { project, db: values.db, content: jsonFile(positionals[1]) });
      return json(run(lore => lore.putSchema(input)));
    }
    case 'codes': {
      syntax(2, 2, ['project']);
      if (positionals[0] !== 'import') throw new LoreError('사용법: lore codes import <file.json> --project <id>');
      const project = parse(segment, values.project);
      const input = parse(codesPutSchema, { project, content: jsonFile(positionals[1]) });
      return json(run(lore => lore.putCodes(input)));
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
      const input = parse(saveSchema, { ...values, content: markdown(), initial: true });
      const doc = saveWithPending(open, home, () => readConfig(home), input, true);
      return json({ project: doc.project, key: doc.key, version: doc.version, hash: doc.hash,
        completeness: doc.completeness, export: doc.export });
    }
    case 'get':
    case 'brief':
      syntax(1, 1, ['project', 'type', 'module']);
      return run(lore => {
        const locator = { project: projectId(lore), key: parse(docKey, positionals[0]),
          type: optionalSegment(values.type), module: optionalSegment(values.module) };
        if (command === 'brief') console.log(lore.brief(locator).summary);
        else process.stdout.write(lore.get(locator).content);
      });
    case 'check': {
      syntax(1, 1, ['project', 'profile', 'type', 'key', 'module', 'captures', 'ledger']);
      const { captures, ledger, ...loc } = values;
      const result = check(parseCheckInput({ ...loc, content: markdown(), captures: optionalJson(captures), ledger: optionalJson(ledger) }));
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
        const capture = jsonFile(captureFile);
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
      syntax(0, 0, ['project', 'type', 'status', 'ref']);
      return json(run(lore => listDocs(lore.store, parse(docListSchema, { ...values, project: projectId(lore) }))));
    case 'history':
      syntax(0, 0, ['project', 'target', 'type', 'module', 'limit']);
      return json(run(lore => lore.history(projectId(lore),
        values.target === undefined ? undefined : parse(docKey, values.target),
        optionalSegment(values.type),
        values.limit === undefined ? undefined : parse(historyLimit, Number(values.limit)), optionalSegment(values.module))));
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
      const result = run(lore => lore.exportAll(optionalSegment(values.project),
        values.wiki === undefined ? undefined : resolve(parse(text, values.wiki))));
      json(result.wiki ? result : result.copies);
      if (result.wiki?.status === '대기' || result.copies?.some(copy => copy.status === '대기')) process.exitCode = 1;
      return;
    }
    case 'setup':
    case 'uninstall': {
      syntax(0, 0, command === 'setup' ? ['yes', 'worker', 'export-root'] : ['yes', 'purge']);
      const { install } = await import('../setup/install.js');
      const updates = {
        ...(values.worker === undefined ? {} : { worker: parse(text, values.worker) }),
        ...(values['export-root'] === undefined ? {} : { export_root: parse(text, values['export-root']) }),
      };
      const messages = install(home, !!values.yes, command === 'uninstall', { ...config, ...updates },
        process.env, undefined, { updates, purge: !!values.purge });
      for (const line of messages) console.log(line);
      return;
    }
    default: throw new LoreError(`알 수 없는 명령입니다: ${command}. lore --help를 확인하세요.`);
  }
}
