import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { assetListSchema, assetRequestSchema, checkSchema, parseAssetRequest, parseCheckInput } from '../core/capture.js';
import { codesPutSchema } from '../core/codes.js';
import { placeSchema, readConfig, resolveKeySchema } from '../core/config.js';
import { DraftCache, parseSaveRequest, saveRequestSchema } from '../core/drafts.js';
import { packageVersion } from '../core/version.js';
import { guideSchema, readGuide } from '../core/guide.js';
import { historyLimit } from '../core/history.js';
import { docListSchema, listDocs } from '../core/list.js';
import { libraryPutSchema, suppliedManifests } from '../core/libraries.js';
import { checklistParts, errorText, type Lore, saveWithPending } from '../core/lore.js';
import { docKey, historySchema, keyRule, locatorShape, LoreError, parse, segment, suppliedHashes, text } from '../core/model.js';
import { schemaPutSchema } from '../core/schema.js';
import { runtime } from '../cli/runtime.js';

function toolsFor(home: string) {
  const { open, run, check } = runtime(home);
  const drafts = new DraftCache();
  const tools = new Map<string, {
    description: string;
    inputSchema: { type: 'object'; [key: string]: unknown };
    call: (input: unknown) => unknown;
  }>();
  function register<S extends z.ZodType>(name: string, description: string, schema: S, callback: (input: z.infer<S>) => unknown,
    validate = (input: unknown) => parse(schema, input)) {
    const json = z.toJSONSchema(schema, { io: 'input' });
    // Advertise the common requirements; keep the original branch parsers and their field errors.
    if (json.anyOf?.length === 2) {
      const [first, second] = json.anyOf;
      json.properties = { ...first.properties, ...second.properties };
      json.required = first.required?.filter(key => second.required?.includes(key)) ?? [];
      json.additionalProperties = false;
      delete json.anyOf;
    }
    tools.set(name, { description, inputSchema: { ...json, type: 'object' }, call: input => callback(validate(input)) });
  }
  function stored<S extends z.ZodType>(name: string, description: string, schema: S,
    work: (lore: Lore, input: z.infer<S>) => unknown, validate?: (input: unknown) => z.infer<S>) {
    register(name, description, schema, arg => run(lore => work(lore, arg)), validate);
  }
  const locator = z.strictObject(locatorShape);
  register('docs_guide', 'Read SKILL.md, version and file list, or one reference or script by path.',
    guideSchema, arg => readGuide(arg.path));
  stored('docs_project_get', 'List project IDs or read settings, doc types, routes, dependency files and history target types by project ID or marker (.lore.json text).',
    placeSchema, (lore, arg) => lore.projectInfo(arg));
  stored('docs_resolve_key', 'Resolve type, key, module and module source from project or marker (.lore.json text), a project-relative file, optional member or key, '
    + 'ancestor manifests (package.json, *.csproj, *.vbproj, pyproject.toml, Cargo.toml, go.mod, pom.xml, build.gradle, build.gradle.kts) and paths matching collision_globs for duplicate checks.',
    resolveKeySchema, (lore, arg) => lore.resolveKey(arg));
  stored('docs_checklist', 'Read target and checklist; include selects extras ([] for none, template by default for new docs or view_names) and common_toolbar requires view_names.',
    z.strictObject({
      project: segment, type: segment, key: docKey.optional(), module: segment.optional(),
      view_names: z.array(text).max(50).optional(), common_toolbar: z.boolean().optional(), include: z.array(z.enum(checklistParts)).optional(),
    }),
    (lore, arg) => lore.checklist(arg.project, arg.type, arg.key, arg.module, arg.view_names, arg.common_toolbar, arg.include));
  stored('docs_ledger_get', 'Read the ledger (sections omit columns and links; never save as a full ledger) or build scope_only without sections; '
    + 'check reuse with project-relative raw file SHA-256 hashes and named non-file texts.',
    z.strictObject({
      ...locatorShape, scope_only: z.literal(true).optional(), hashes: suppliedHashes.default([]),
      sections: z.array(text).min(1).optional(), inputs: z.array(z.strictObject({ name: text, content: z.string() })).default([]),
    }),
    (lore, arg) => lore.ledger(arg, arg.inputs, arg.scope_only, arg.sections, arg.hashes));
  stored('docs_brief', 'Read summary (40 lines max), status, open count and history count since update.',
    locator, (lore, arg) => lore.brief(arg));
  stored('docs_get', 'Read the full doc body, version, hash and section status with optional same-version ledger (no reuse check).',
    locator.extend({ ledger: z.boolean().optional() }), (lore, arg) => {
      const stored = lore.get(arg);
      if (arg.ledger) return stored;
      const { ledger: _ledger, ...doc } = stored;
      return doc;
    });
  register('docs_save', 'Save content with ledger (optional on update, or ledger_patch) or just a draft for the same project, type, key and module, '
    + 'using initial:true for creation, the base_hash and base_version read before editing for updates, history_id for real changes and shrink_ok for intentional cuts below half '
    + '(module_registration flags an unnamed new module).',
    saveRequestSchema, arg => {
      const { content: _content, ledger: _ledger, ...saved } = saveWithPending(open, home, () => readConfig(home), drafts.saveInput(arg));
      return saved;
    }, parseSaveRequest);
  stored('docs_list', 'List docs by type, status or evidence ref; raw file SHA-256 hashes and missing (deleted paths) flag stale evidence, unhashed lists paths to hash.',
    docListSchema, (lore, arg) => listDocs(lore.store, arg));
  register('docs_check', 'Check stored project+key or content with optional profile or project+key for failed rules and passed count (verbose includes all rules); '
    + 'project+type+key with content, a matching draft or stored changes returns a draft ID (ledger or ledger_patch, '
    + 'ordered edits on draft or stored body require each old to match once, hash on recheck, hash plus base_hash and version on stored changes).',
    checkSchema, arg => {
      const result = check(arg, drafts);
      const failed = result.rules.filter(rule => !rule.pass);
      return { ...result, rules: arg.verbose ? result.rules : failed, passed: result.rules.length - failed.length };
    }, parseCheckInput);
  stored('docs_asset_put', 'Attach or replace images via either view+capture+image or assets (8 MiB each, 32 MiB total), check numbered tables and export one doc version.',
    assetRequestSchema, (lore, arg) => lore.putAndExport(arg), parseAssetRequest);
  stored('docs_asset_list', 'List capture metadata by doc version without images.',
    assetListSchema, (lore, arg) => lore.assetList(arg));
  stored('docs_history_add', 'Record real component changes, not first docs, doc fixes or captures.',
    historySchema, (lore, arg) => lore.addHistory(arg));
  stored('docs_history_list', 'List history newest first by target, type or module; limit adds truncated.',
    z.strictObject({ project: segment, target: docKey.optional(), type: segment.optional(), module: segment.optional(), limit: historyLimit.optional() }),
    (lore, arg) => lore.history(arg.project, arg.target, arg.type, arg.limit, arg.module));
  stored('docs_libs_put', 'Save a library snapshot from all project paths and texts matching profile dependency_files; return summary and paths read.',
    libraryPutSchema, (lore, arg) => lore.scanLibraries(arg.project, suppliedManifests(arg.manifests)));
  // Project setup an agent on another machine cannot do with the CLI.
  stored('docs_project_init', 'Register a project; write the returned marker to .lore.json in the source root if allowed, otherwise use project instead.',
    z.strictObject({ project: segment, profile: segment.default('generic'), customer: text.optional() }),
    (lore, arg) => lore.initProject(arg.project, arg.profile, arg.customer));
  stored('docs_project_set', 'Change at least one setting: module code=name with optional relative module_path, concepts key=value, terms source=term (null deletes), '
    + 'key_rules (file must contain {key}), schema_unavailable for metadata failures without addresses or credentials.',
    z.strictObject({ project: segment, customer: text.optional(), module: text.optional(), module_path: text.optional(),
      concepts: z.array(text).optional(), terms: z.array(text).optional(), tree: z.enum(['module', 'source']).optional(),
      key_rules: z.array(keyRule).optional(), schema_unavailable: z.strictObject({ db: segment, reason: text }).optional() })
      .refine(input => Object.keys(input).length > 1, { path: ['project'], message: '바꿀 항목을 하나 이상 지정하세요.' }),
    (lore, { project, schema_unavailable: unavailable, ...changes }) => lore.store.transaction(() => {
      if (unavailable) lore.setSchemaUnavailable(project, unavailable.db, unavailable.reason);
      if (!Object.keys(changes).length) return { project: lore.project(project).id, settings: lore.project(project).settings };
      return lore.setProject(project, changes.customer, changes.module, changes.concepts, changes.module_path,
        changes.key_rules, changes.terms, changes.tree);
    }));
  stored('docs_export', 'Rebuild server copies and wiki (export_root, wiki_root or LORE home/wiki); report partial success and schema_pending per project.',
    z.strictObject({ project: segment.optional() }), (lore, arg) => lore.exportAll(arg.project, undefined, true));
  stored('docs_schema_put', 'Save a table schema snapshot and record changes from the previous one.',
    schemaPutSchema, (lore, arg) => lore.putSchema(arg));
  stored('docs_codes_put', 'Save a code master and record changes from the previous snapshot.',
    codesPutSchema, (lore, arg) => lore.putCodes(arg));

  return tools;
}

export const createServer = (home: string) => serverFor(toolsFor(home));

function serverFor(tools: ReturnType<typeof toolsFor>) {
  const server = new Server({ name: 'lore', version: packageVersion() }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: [...tools].map(([name, { description, inputSchema }]) => ({ name, description, inputSchema })),
  }));
  server.setRequestHandler(CallToolRequestSchema, request => {
    try {
      const tool = tools.get(request.params.name);
      if (!tool) throw new LoreError(`등록되지 않은 도구입니다: ${request.params.name}`);
      const result = tool.call(request.params.arguments ?? {});
      return { content: [{ type: 'text', text: JSON.stringify(result) }] };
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
  const { StreamableHTTPServerTransport } = await import('@modelcontextprotocol/sdk/server/streamableHttp.js');
  const tools = toolsFor(home);
  const http = createHttpServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (url.pathname !== path) return reply(response, 404, 'Not found');
    if (!authorized(request)) return reply(response, 401, 'Unauthorized');
    if (request.method !== 'POST') return reply(response, 405, 'Method not allowed');
    const server = serverFor(tools);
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
