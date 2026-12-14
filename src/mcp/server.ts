import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { assetListSchema, assetRequestSchema, checkSchema, parseAssetRequest, parseCheckInput } from '../core/capture.js';
import { codesPutSchema } from '../core/codes.js';
import { placeSchema, readConfig, resolveKeySchema } from '../core/config.js';
import { packageVersion } from '../core/files.js';
import { guideSchema, readGuide } from '../core/guide.js';
import { historyLimit } from '../core/history.js';
import { docListSchema, listDocs } from '../core/list.js';
import { libraryPutSchema, suppliedManifests } from '../core/libraries.js';
import { checklistParts, checkDraft, errorText, Lore, saveWithPending, withStore } from '../core/lore.js';
import { docKey, historySchema, locatorShape, LoreError, parse, saveSchema, segment, suppliedHashes, text } from '../core/model.js';
import { builtinProfiles } from '../core/profile.js';
import { schemaPutSchema } from '../core/schema.js';
import { SQLiteStore } from '../store/sqlite.js';

export function createServer(home: string) {
  const server = new Server({ name: 'lore', version: packageVersion() }, { capabilities: { tools: {} } });
  const open = () => new SQLiteStore(home);
  const run = <T>(work: (lore: Lore) => T) => withStore(open, store => work(new Lore(store, home, readConfig(home))));
  const tools = new Map<string, {
    description: string;
    inputSchema: { type: 'object'; [key: string]: unknown };
    call: (input: unknown) => unknown;
  }>();
  function register<S extends z.ZodType>(name: string, description: string, schema: S, callback: (input: z.infer<S>) => unknown,
    validate = (input: unknown) => parse(schema, input)) {
    const json = z.toJSONSchema(schema, { io: 'input' });
    tools.set(name, { description, inputSchema: { ...json, type: 'object' }, call: input => callback(validate(input)) });
  }
  const locator = z.strictObject(locatorShape);
  register('docs_guide', 'Read the LORE skill this server ships: without path, SKILL.md with its version and file list; with path, one reference or script.',
    guideSchema, arg => readGuide(arg.path));
  register('docs_project_get', 'Read a registered project by id (project) or by the contents of the repository .lore.json (marker): '
    + 'its settings, and the doc types, routes and history target types of its profile. Without either, list the registered project ids.',
    placeSchema, arg => run(lore => lore.projectInfo(arg)));
  register('docs_resolve_key', 'Resolve the doc type, key, module and module source for a project-relative file, optionally with a member selector or explicit key. '
    + 'Give project or marker, the manifests in the file\'s folders (package.json, *.csproj, *.vbproj, pyproject.toml, Cargo.toml, go.mod, pom.xml, build.gradle, build.gradle.kts) '
    + 'and paths, the project files matching collision_globs, for the duplicate-key check.',
    resolveKeySchema, arg => run(lore => lore.resolveKey(arg)));
  register('docs_checklist', 'Read a doc checklist and its target identity, with optional guide, example and template selected by include.',
    z.strictObject({
      project: segment, type: segment, key: docKey.optional(), module: segment.optional(),
      view_names: z.array(text).max(50).optional(), common_toolbar: z.boolean().optional(), include: z.array(z.enum(checklistParts)).optional(),
    }),
    arg => run(lore => lore.checklist(arg.project, arg.type, arg.key, arg.module, arg.view_names, arg.common_toolbar, arg.include)));
  register('docs_ledger_get', 'Read the ledger by section, check which findings are reusable, or prepare scope hashes with scope_only. '
    + 'Give hashes (project-relative path and SHA-256 of the file bytes) and inputs (name and text of non-file sources).',
    z.strictObject({
      ...locatorShape, scope_only: z.literal(true).optional(), hashes: suppliedHashes.default([]),
      sections: z.array(text).min(1).optional(), inputs: z.array(z.strictObject({ name: text, content: z.string() })).default([]),
    }),
    arg => run(lore => lore.ledger(arg, arg.inputs, arg.scope_only, arg.sections, arg.hashes)));
  register('docs_brief', 'Read a concise summary (up to 40 lines), document status, open count, and history count since last update.',
    locator, arg => run(lore => lore.brief(arg)));
  register('docs_get', 'Read the entire saved doc body with its version, hash and section status.',
    locator, arg => run(lore => {
      const { ledger: _ledger, ...doc } = lore.get(arg);
      return doc;
    }));
  register('docs_save', 'Save a doc and ledger with initial: true on first save or the current base_hash on update.',
    saveSchema, arg => {
      const { content: _content, ledger: _ledger, ...saved } = saveWithPending(open, home, () => readConfig(home), arg);
      return saved;
    });
  register('docs_list', 'List docs by type, status or evidence reference. With current file hashes (hashes) and deleted cited files (missing), '
    + 'report stale evidence per doc; unhashed lists the cited files still to hash.',
    docListSchema, arg => run(lore => listDocs(lore.store, arg)));
  register('docs_check', 'Check document quality rules on a draft or stored document without saving it.',
    checkSchema, arg => 'project' in arg ? run(lore => lore.check(arg))
      : !arg.profile || builtinProfiles.includes(arg.profile) ? checkDraft(arg) : withStore(open, store => checkDraft(arg, store)), parseCheckInput);
  register('docs_asset_put', 'Attach or replace Base64 view images using parsed capture objects, validate their numbered tables, and export the new document version.',
    assetRequestSchema, arg => run(lore => lore.putAndExport(arg)), parseAssetRequest);
  register('docs_asset_list', 'List view capture metadata for a document version without returning image bytes.',
    assetListSchema, arg => run(lore => lore.assetList(arg)));
  register('docs_history_add', 'Record a real component change, not initial writing, document corrections, or capture attachment.',
    historySchema, arg => run(lore => lore.addHistory(arg)));
  register('docs_history_list', 'List recorded project work history by target or type, newest first, with an optional limit.',
    z.strictObject({ project: segment, target: docKey.optional(), type: segment.optional(), limit: historyLimit.optional() }),
    arg => run(lore => lore.history(arg.project, arg.target, arg.type, arg.limit)));
  register('docs_libs_put', 'Save a library snapshot from the supplied dependency manifests (path and contents of each project file matching '
    + 'the profile dependency_files from docs_project_get) and return the manifests read with the snapshot summary.',
    libraryPutSchema, arg => run(lore => lore.scanLibraries(arg.project, suppliedManifests(arg.manifests))));
  // Project setup an agent on another machine cannot do with the CLI.
  register('docs_project_init', 'Register a new project with a profile. Write the returned marker as .lore.json in the root folder of the source, '
    + 'unless that checkout must not change; then pass project instead of marker to the other tools.',
    z.strictObject({ project: segment, profile: segment.default('generic'), customer: text.optional() }),
    arg => run(lore => lore.initProject(arg.project, arg.profile, arg.customer)));
  register('docs_project_set', 'Change project settings, as lore project set does: customer, module code=name with module_path, '
    + 'concepts key=value, terms source=term, tree, key_rules; and schema_unavailable, why a database\'s metadata could not be read, '
    + 'without addresses or credentials.',
    z.strictObject({ project: segment, customer: text.optional(), module: text.optional(), module_path: text.optional(),
      concepts: z.array(text).max(50).optional(), terms: z.array(text).max(200).optional(), tree: z.enum(['module', 'source']).optional(),
      key_rules: z.array(z.unknown()).max(100).optional(), schema_unavailable: z.strictObject({ db: segment, reason: text }).optional() })
      .refine(input => Object.keys(input).length > 1, { path: ['project'], message: '바꿀 항목을 하나 이상 지정하세요.' }),
    ({ project, schema_unavailable: unavailable, ...changes }) => run(lore => lore.store.transaction(() => {
      if (unavailable) lore.setSchemaUnavailable(project, unavailable.db, unavailable.reason);
      if (!Object.keys(changes).length) return { project: lore.project(project).id, settings: lore.project(project).settings };
      return lore.setProject(project, changes.customer, changes.module, changes.concepts, changes.module_path,
        changes.key_rules, changes.terms, changes.tree);
    })));
  register('docs_export', 'Rebuild the doc copies and the wiki in the folders this server is configured with (export_root, wiki_root, '
    + 'or wiki under the LORE home), and report schema_pending per project.',
    z.strictObject({ project: segment.optional() }), arg => run(lore => lore.exportAll(arg.project, undefined, true)));
  register('docs_schema_put', 'Save a supplied table schema snapshot and record changes from the previous snapshot.',
    schemaPutSchema, arg => run(lore => lore.putSchema(arg)));
  register('docs_codes_put', 'Save a supplied project code master and record changes from the previous snapshot.',
    codesPutSchema, arg => run(lore => lore.putCodes(arg)));

  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: [...tools].map(([name, { description, inputSchema }]) => ({ name, description, inputSchema })),
  }));
  server.setRequestHandler(CallToolRequestSchema, request => {
    try {
      const tool = tools.get(request.params.name);
      if (!tool) throw new LoreError(`등록되지 않은 도구입니다: ${request.params.name}`);
      const result = tool.call(request.params.arguments ?? {});
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    } catch (error) {
      return { isError: true, content: [{ type: 'text', text: `LORE 오류: ${errorText(error)}` }] };
    }
  });
  return server;
}

export async function serve(home: string) {
  const server = createServer(home);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Close store per request; close transport when stdin ends.
  await new Promise<void>(resolve => {
    if (process.stdin.readableEnded || process.stdin.destroyed) resolve();
    else process.stdin.once('end', resolve);
    server.onclose = () => {
      process.stdin.off('end', resolve);
      resolve();
    };
  });
  await server.close();
}

export interface HttpOptions { host: string; port: number; token?: string; path?: string }

// One docs_asset_put batch holds up to 32 MiB of images, about 43 MiB as Base64 inside the JSON request.
const maxHttpBody = 48 * 1024 * 1024;
const loopback = new Set(['127.0.0.1', '::1', 'localhost']);
const digest = (value: string) => createHash('sha256').update(value).digest();

/** Serves the same tools over Streamable HTTP, stateless: one server and transport per request. */
export async function serveHttp(home: string, options: HttpOptions) {
  const path = options.path ?? '/mcp';
  if (!options.token && !loopback.has(options.host)) {
    throw new LoreError('외부에 여는 HTTP 서버에는 토큰이 필요합니다. LORE_MCP_TOKEN을 설정하세요.');
  }
  const expected = options.token ? digest(options.token) : undefined;
  const authorized = (request: IncomingMessage) => {
    if (!expected) return true;
    const header = request.headers.authorization ?? '';
    const match = /^Bearer (.+)$/u.exec(header);
    return !!match && timingSafeEqual(digest(match[1]), expected);
  };
  const reply = (response: ServerResponse, status: number, message: string) => {
    response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify({
      jsonrpc: '2.0', error: { code: -32000, message }, id: null }));
  };
  const http = createHttpServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (url.pathname !== path) return reply(response, 404, 'Not found');
    if (!authorized(request)) return reply(response, 401, 'Unauthorized');
    if (request.method !== 'POST') return reply(response, 405, 'Method not allowed');
    const server = createServer(home);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, maxRequestBodySize: maxHttpBody });
    response.on('close', () => { void transport.close(); void server.close(); });
    server.connect(transport)
      .then(() => transport.handleRequest(request, response))
      .catch(error => { if (!response.headersSent) reply(response, 500, errorText(error)); });
  });
  await new Promise<void>((resolve, reject) => {
    http.once('error', reject);
    http.listen(options.port, options.host, () => resolve());
  });
  const address = http.address();
  const port = typeof address === 'object' && address ? address.port : options.port;
  console.error(`LORE MCP HTTP: http://${options.host}:${port}${path}${expected ? ' (토큰 필요)' : ''}`);
  await new Promise<void>(resolve => {
    const stop = () => http.close(() => resolve());
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  });
}
