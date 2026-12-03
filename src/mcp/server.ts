import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { assetListSchema, assetRequestSchema, checkSchema, parseAssetRequest, parseCheckInput } from '../core/capture.js';
import { codesPutSchema } from '../core/codes.js';
import { readConfig, resolveKeySchema } from '../core/config.js';
import { packageVersion } from '../core/files.js';
import { historyLimit } from '../core/history.js';
import { docListSchema, listDocs } from '../core/list.js';
import { libraryScanSchema } from '../core/libraries.js';
import { checklistParts, checkDraft, errorText, Lore, saveWithPending, withStore } from '../core/lore.js';
import { docKey, historySchema, locatorShape, LoreError, parse, saveSchema, segment, text } from '../core/model.js';
import { builtinProfiles } from '../core/profile.js';
import { schemaPutSchema } from '../core/schema.js';
import { SQLiteStore } from '../store/sqlite.js';

export async function serve(home: string) {
  const server = new Server({ name: 'lore', version: packageVersion() }, { capabilities: { tools: {} } });
  const open = () => new SQLiteStore(home);
  const run = <T>(work: (lore: Lore) => T) => withStore(open, store => work(new Lore(store, home, readConfig(home))));
  const resolvedFiles = new Map<string, string>();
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
  register('docs_resolve_project', 'Resolve the registered project and profile from a working directory path.',
    z.strictObject({ cwd: text }), arg => run(lore => lore.resolveProject(arg.cwd)));
  register('docs_resolve_key', 'Resolve the doc type, key, module and module source for a file, optionally with a member selector or explicit key.',
    resolveKeySchema, arg => run(lore => lore.resolveKey(arg, resolvedFiles)));
  register('docs_checklist', 'Read a doc checklist and its target identity, with optional guide, example and template selected by include.',
    z.strictObject({
      project: segment, type: segment, key: docKey.optional(), module: segment.optional(),
      view_names: z.array(text).max(50).optional(), common_toolbar: z.boolean().optional(), include: z.array(z.enum(checklistParts)).optional(),
    }),
    arg => run(lore => lore.checklist(arg.project, arg.type, arg.key, arg.module, arg.view_names, arg.common_toolbar, arg.include)));
  register('docs_ledger_get', 'Read the ledger by section, check supplied evidence hashes, or prepare scope hashes with scope_only; supply cwd with files.',
    z.strictObject({
      ...locatorShape, cwd: text.optional(), scope_only: z.literal(true).optional(), files: z.array(text).default([]),
      sections: z.array(text).min(1).optional(), inputs: z.array(z.strictObject({ name: text, content: z.string() })).default([]),
    }),
    arg => run(lore => lore.ledger(arg, arg.cwd, arg.files, arg.inputs, arg.scope_only, arg.sections)));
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
  register('docs_list', 'List docs by type, status or evidence reference and report stale file hashes when given a folder.',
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
  register('docs_libs_scan', 'Scan local dependency manifests and return their paths with the saved library snapshot summary.',
    libraryScanSchema, arg => run(lore => lore.scanLibraries(arg)));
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
