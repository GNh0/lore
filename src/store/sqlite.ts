import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { AssetMeta, AssetRecord, AssetWrite, Capture } from '../core/capture.js';
import { localPath } from '../core/files.js';
import { LoreError, withoutChecklist, type Ledger, type Locator, type ProfileBundle, type SectionState } from '../core/model.js';
import type { SchemaSnapshot } from '../core/schema.js';
import type { CodesSnapshot } from '../core/codes.js';
import type { DocFilters, DocHead, DocRecord, DocSummary, DocumentWrite, HistoryRow, HistoryTarget, HistoryWrite, Library, LibrarySnapshot, Project, Store } from './store.js';

const schemaSql = readFileSync(new URL('../../../sql/sqlite/001_schema.sql', import.meta.url), 'utf8');
const assetsSql = readFileSync(new URL('../../../sql/sqlite/002_assets.sql', import.meta.url), 'utf8');
const snapshotsSql = readFileSync(new URL('../../../sql/sqlite/003_schema_snapshots.sql', import.meta.url), 'utf8');
const connectionsSql = readFileSync(new URL('../../../sql/sqlite/004_connections_and_codes.sql', import.meta.url), 'utf8');
const libraryMetadataSql = readFileSync(new URL('../../../sql/sqlite/005_library_metadata_compat.sql', import.meta.url), 'utf8');
const historyModulesSql = readFileSync(new URL('../../../sql/sqlite/005_history_modules.sql', import.meta.url), 'utf8');
const triggerSql = [schemaSql, assetsSql, snapshotsSql, connectionsSql].map(sql => sql.slice(sql.indexOf('CREATE TRIGGER IF NOT EXISTS '))).join('\n');
const requiredTriggers = [...triggerSql.matchAll(/CREATE TRIGGER IF NOT EXISTS\s+([A-Z0-9_]+)/gu)].map(match => match[1]);
const assetColumns = 'VIEW_NAME AS view, FILE_NAME AS filename, MIME AS mime, SHA256 AS sha256, CAPTURE AS capture, VERSION_NO AS version';
const currentAssets = `FROM DOC_ASSET WHERE DOC_ID = ? AND VERSION_NO <= ?
  GROUP BY VIEW_NAME HAVING VERSION_NO = MAX(VERSION_NO) ORDER BY VIEW_NAME`;

type ProjectRow = Omit<Project, 'settings'> & { settings: string };
const projectSelect = 'SELECT PROJECT_ID AS id, DISPLAY_NAME AS name, PROFILE_ID AS profile, SETTINGS AS settings FROM PROJECT';
const projectFromRow = (row: ProjectRow): Project => ({ ...row, settings: JSON.parse(row.settings) });
const currentVersion = 'LEFT JOIN DOC_VERSION V ON V.DOC_ID = DOC.DOC_ID AND V.VERSION_NO = HEAD_VERSION';
const missingDoc = (id: number) => new LoreError(`문서를 찾을 수 없습니다: ${id}`);
const missingBody = ({ key, version }: Pick<DocHead, 'key' | 'version'>) =>
  new Error('문서 본문이 저장소에 없습니다. 저장소를 확인하세요: ' + key + ' v' + version);
const docColumns = `DOC.DOC_ID AS id, PROJECT_ID AS project, DOC_TYPE AS type, MODULE AS module,
  DOC_KEY AS key, TITLE AS title, HEAD_VERSION AS version, HEAD_HASH AS hash,
  COMPLETENESS AS completeness, OPEN_COUNT AS open_count, REVIEWED_BY AS reviewed_by, REVIEWED_AT AS reviewed_at`;
const historyColumns = `H.HISTORY_ID AS history_id, H.HIST_NO AS hist_no, H.PROJECT_ID AS project,
  H.WORKER AS worker, H.REQUESTER AS requester, H.WORKED_AT AS worked_at, H.RECORDED_AT AS recorded_at, H.KIND AS kind, H.WHAT AS what,
  H.WHY AS why, H.BEFORE_TXT AS before, H.AFTER_TXT AS after, H.FILES AS files, H.CORRECTS_HISTORY_ID AS corrects_history_id`;

const historyTargets = `(SELECT JSON_GROUP_ARRAY(JSON_OBJECT(
    'type', T.TARGET_TYPE, 'key', T.TARGET_KEY, 'part', T.TARGET_PART, 'module', T.TARGET_MODULE, 'doc_id', T.DOC_ID
  ) ORDER BY T.SEQ) FROM HISTORY_TARGET T WHERE T.HISTORY_ID = H.HISTORY_ID) AS targets`;

export class SQLiteStore implements Store {
  private readonly db: DatabaseSync;
  private txDepth = 0;
  readonly home: string;

  constructor(home: string) {
    this.home = localPath(home);
    const path = localPath(join(this.home, 'store.db'));
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(path);
    try {
      this.db.exec('PRAGMA BUSY_TIMEOUT = 5000; PRAGMA FOREIGN_KEYS = ON; PRAGMA RECURSIVE_TRIGGERS = ON;');
      const hasSchema = () => this.one("SELECT NAME FROM SQLITE_SCHEMA WHERE TYPE = 'table' AND NAME = 'SCHEMA_INFO'");
      if (!hasSchema()) this.transaction(() => {
        if (hasSchema()) return;
        if (this.one("SELECT NAME FROM SQLITE_SCHEMA WHERE NAME NOT LIKE 'sqlite_%' LIMIT 1")) {
          throw new Error('기존 SQLite 파일에 SCHEMA_INFO가 없어 변경하지 않았습니다. 다른 저장소 경로를 지정하세요.');
        }
        this.db.exec([schemaSql, assetsSql, snapshotsSql, connectionsSql, historyModulesSql].join('\n'));
      });
      const readVersion = () => {
        const versions = this.all<{ VERSION: number }>('SELECT VERSION FROM SCHEMA_INFO');
        return versions.length === 1 ? versions[0].VERSION : undefined;
      };
      const version = readVersion();
      if (version === 1) this.transaction(() => {
        if (readVersion() === 1) this.db.exec(assetsSql);
      });
      const hasAssets = () => this.one("SELECT NAME FROM SQLITE_SCHEMA WHERE TYPE = 'table' AND NAME = 'DOC_ASSET'");
      if (version !== 5 && readVersion() === 2) this.transaction(() => {
        if (readVersion() === 2 && hasAssets()) this.db.exec(snapshotsSql);
      });
      const hasSnapshots = () => this.one("SELECT NAME FROM SQLITE_SCHEMA WHERE TYPE = 'table' AND NAME = 'DB_SCHEMA_SNAPSHOT'");
      if (version !== 5 && readVersion() === 3) this.transaction(() => {
        if (readVersion() === 3 && hasAssets() && hasSnapshots()) this.db.exec(connectionsSql);
      });
      const hasCodes = () => this.one("SELECT NAME FROM SQLITE_SCHEMA WHERE TYPE = 'table' AND NAME = 'CODE_SNAPSHOT'");
      if (version !== 5 && readVersion() === 4) this.transaction(() => {
        if (readVersion() === 4 && hasAssets() && hasSnapshots() && hasCodes()) this.db.exec(historyModulesSql);
      });
      if ((version !== 5 && readVersion() !== 5) || !hasAssets() || !hasSnapshots() || !hasCodes()) {
        throw new LoreError('SQLite 저장소 스키마 버전이 올바르지 않습니다 (필요: 5). 저장소 버전을 확인하세요.');
      }
      // Some version 4 stores predate this optional library metadata column.
      const hasManifestMetadata = () => this.one("SELECT name FROM pragma_table_info('DEPENDENCY_SNAPSHOT') WHERE name = 'MANIFEST_METADATA'");
      if (!hasManifestMetadata()) this.transaction(() => {
        if (!hasManifestMetadata()) this.db.exec(libraryMetadataSql);
      });
      const journal = this.one<{ journal_mode?: string }>('PRAGMA JOURNAL_MODE');
      if (journal?.journal_mode?.toLowerCase() !== 'wal') {
        this.db.exec('PRAGMA JOURNAL_MODE = WAL;');
      }
      const existingTriggers = new Set(
        this.all<{ NAME: string }>("SELECT name AS NAME FROM SQLITE_SCHEMA WHERE type = 'trigger'").map(row => row.NAME),
      );
      if (requiredTriggers.some(name => !existingTriggers.has(name))) {
        this.transaction(() => { this.db.exec(triggerSql); });
      }
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  close() { this.db.close(); }

  transaction<T>(work: () => T): T {
    const depth = this.txDepth;
    const savepoint = `lore_sp_${depth}`;
    this.db.exec(depth === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${savepoint}`);
    this.txDepth = depth + 1;
    try {
      const result = work();
      this.db.exec(depth === 0 ? 'COMMIT' : `RELEASE SAVEPOINT ${savepoint}`);
      return result;
    } catch (error) {
      try {
        if (depth === 0) this.db.exec('ROLLBACK');
        else this.db.exec(`ROLLBACK TO SAVEPOINT ${savepoint}; RELEASE SAVEPOINT ${savepoint}`);
      } catch { /* keep original error if SQLite already rolled back */ }
      throw error;
    } finally {
      this.txDepth = depth;
    }
  }

  private one<T>(sql: string, ...params: SQLInputValue[]) {
    return this.db.prepare(sql).get(...params) as T | undefined;
  }
  private all<T>(sql: string, ...params: SQLInputValue[]) {
    return this.db.prepare(sql).all(...params) as T[];
  }
  private run(sql: string, ...params: SQLInputValue[]) {
    return this.db.prepare(sql).run(...params);
  }

  getProfile(id: string, version?: number): ProfileBundle | undefined {
    type ProfileRow = { BODY: string; FILES: string };
    const row = version === undefined
      ? this.one<ProfileRow>('SELECT BODY, FILES FROM PROFILE WHERE PROFILE_ID = ? ORDER BY VERSION DESC LIMIT 1', id)
      : this.one<ProfileRow>('SELECT BODY, FILES FROM PROFILE WHERE PROFILE_ID = ? AND VERSION = ?', id, version);
    return row && { body: JSON.parse(row.BODY), files: JSON.parse(row.FILES) };
  }

  listProfiles() {
    return this.all<{ id: string; version: number }>(
      'SELECT PROFILE_ID AS id, MAX(VERSION) AS version FROM PROFILE GROUP BY PROFILE_ID ORDER BY PROFILE_ID');
  }

  addProfile({ body, files }: ProfileBundle) {
    const result = this.run('INSERT OR IGNORE INTO PROFILE (PROFILE_ID, VERSION, BODY, FILES) VALUES (?, ?, ?, ?)',
      body.id, body.version, JSON.stringify(body), JSON.stringify(files));
    if (!result.changes) throw new LoreError(`이미 등록된 프로필 버전입니다: ${body.id} v${body.version}`);
  }

  listProjects(): Project[] {
    return this.all<ProjectRow>(projectSelect + ' ORDER BY PROJECT_ID').map(projectFromRow);
  }

  getProject(id: string): Project | undefined {
    const row = this.one<ProjectRow>(projectSelect + ' WHERE PROJECT_ID = ?', id);
    return row && projectFromRow(row);
  }

  addProject(project: Project) {
    const result = this.run('INSERT OR IGNORE INTO PROJECT (PROJECT_ID, DISPLAY_NAME, PROFILE_ID, SETTINGS) VALUES (?, ?, ?, ?)',
      project.id, project.name, project.profile, JSON.stringify(project.settings));
    if (!result.changes) throw new LoreError(`이미 등록된 프로젝트입니다: ${project.id}`);
  }

  setProjectSettings(id: string, settings: Record<string, unknown>) {
    const result = this.run('UPDATE PROJECT SET SETTINGS = ? WHERE PROJECT_ID = ?', JSON.stringify(settings), id);
    if (!result.changes) throw new LoreError(`등록되지 않은 프로젝트입니다: ${id}`);
  }

  findDocs({ project, key, type, module }: Locator) {
    return this.all<DocHead>(`SELECT ${docColumns} FROM DOC
      WHERE PROJECT_ID = ? AND DOC_KEY = ? AND (? IS NULL OR DOC_TYPE = ?) AND (? IS NULL OR MODULE = ?)
      ORDER BY MODULE, DOC_TYPE`, project, key, type ?? null, type ?? null, module ?? null, module ?? null);
  }

  listDocs(project?: string) {
    return this.all<DocHead>(`SELECT ${docColumns} FROM DOC
      WHERE SCOPE = 'project' AND (? IS NULL OR PROJECT_ID = ?) ORDER BY PROJECT_ID, MODULE, DOC_KEY`,
    project ?? null, project ?? null);
  }

  moduleTypes(project: string) {
    return this.all<Pick<DocHead, 'module' | 'type'>>(`SELECT DISTINCT MODULE AS module, DOC_TYPE AS type
      FROM DOC WHERE SCOPE = 'project' AND PROJECT_ID = ?`, project);
  }

  listDocSummaries({ project, type, status, ref }: DocFilters, includeScopeFiles: boolean): DocSummary[] {
    const scope = includeScopeFiles ? `, JSON_EXTRACT(L.LEDGER, '$.scope.files') AS scope_files,
      (SELECT JSON_GROUP_ARRAY(DISTINCT JSON_ARRAY(E.value ->> '$.ref', E.value ->> '$.hash'))
       FROM JSON_EACH(L.LEDGER) G, JSON_EACH(G.value) I, JSON_EACH(I.value, '$.evidence') E
       WHERE G.key IN ('findings', 'columns', 'links') AND JSON_TYPE(E.value, '$.hash') IS NOT NULL) AS evidence_hashes` : '';
    const ledger = includeScopeFiles ? 'LEFT JOIN DOC_LEDGER L ON L.DOC_ID = D.DOC_ID AND L.VERSION_NO = D.HEAD_VERSION' : '';
    return this.all<Omit<DocSummary, 'scope_files' | 'evidence_hashes'> & { scope_files?: string | null; evidence_hashes?: string }>(
      `SELECT D.PROJECT_ID AS project, D.DOC_TYPE AS type, D.MODULE AS module, D.DOC_KEY AS key,
        D.TITLE AS title, D.HEAD_VERSION AS version, D.COMPLETENESS AS status, D.OPEN_COUNT AS open_count,
        V.CREATED_AT AS updated${scope}
      FROM DOC D JOIN DOC_VERSION V ON V.DOC_ID = D.DOC_ID AND V.VERSION_NO = D.HEAD_VERSION
      ${ledger}
      WHERE D.SCOPE = 'project' AND D.PROJECT_ID = ?
        AND (? IS NULL OR D.DOC_TYPE = ?) AND (? IS NULL OR D.COMPLETENESS = ?)
        AND (? IS NULL OR D.DOC_ID IN (SELECT R.DOC_ID FROM DOC_EVIDENCE_REF R WHERE R.REF_NAME = ? COLLATE NOCASE))
      ORDER BY D.MODULE, D.DOC_KEY`, project, type ?? null, type ?? null, status ?? null, status ?? null, ref ?? null, ref ?? null)
      .map(({ scope_files, evidence_hashes, ...doc }) => ({
        ...doc, scope_files: scope_files ? JSON.parse(scope_files) : undefined,
        evidence_hashes: evidence_hashes ? JSON.parse(evidence_hashes) : undefined,
      }));
  }

  readHead(id: number) {
    const row = this.one<Pick<DocHead, 'version' | 'hash' | 'key'> & { body: number | null }>(
      `SELECT HEAD_VERSION AS version, HEAD_HASH AS hash, DOC_KEY AS key, V.VERSION_NO AS body
       FROM DOC ${currentVersion} WHERE DOC.DOC_ID = ?`, id);
    if (!row) throw missingDoc(id);
    if (row.body === null) throw missingBody(row);
    return { version: row.version, hash: row.hash };
  }

  readBodies(ids: number[]) {
    return this.all<{ id: number; key: string; version: number; content: string | null }>(
      `SELECT requested.value AS id, DOC_KEY AS key, HEAD_VERSION AS version, V.CONTENT AS content
       FROM json_each(?) requested LEFT JOIN DOC ON DOC.DOC_ID = requested.value ${currentVersion}
       ORDER BY requested.key`, JSON.stringify(ids)).map(row => {
      if (row.key === null) throw missingDoc(row.id);
      if (row.content === null) throw missingBody(row);
      return row.content;
    });
  }

  getDocument(id: number): DocRecord {
    const row = this.one<Omit<DocRecord, 'ledger' | 'sections'> & { ledger: string | null }>(
      `SELECT ${docColumns}, V.CONTENT AS content, V.HISTORY_ID AS history_id, V.PROFILE_VERSION AS profile_version,
        V.CREATED_AT AS created_at, V.WORKER AS worker, L.LEDGER AS ledger
       FROM DOC ${currentVersion} LEFT JOIN DOC_LEDGER L ON L.DOC_ID = DOC.DOC_ID AND L.VERSION_NO = HEAD_VERSION
       WHERE DOC.DOC_ID = ?`, id);
    if (!row) throw missingDoc(id);
    if (row.content === null) throw missingBody(row);
    const sections = this.all<SectionState>(`SELECT SECTION AS section, STATUS AS status, OPEN_COUNT AS open_count
      FROM DOC_SECTION_STATUS WHERE DOC_ID = ? AND VERSION_NO = ? ORDER BY ROWID`, id, row.version);
    return { ...row, ledger: row.ledger ? withoutChecklist(JSON.parse(row.ledger)) as Ledger : null, sections };
  }

  writeDocument(doc: DocumentWrite): number {
    let id: number;
    if (doc.current) {
      id = doc.current.id;
      // Keep the head comparison in the same statement as the write.
      const update = this.run(`UPDATE DOC SET TITLE = ?, HEAD_VERSION = ?, HEAD_HASH = ?, COMPLETENESS = ?, OPEN_COUNT = ?,
        REVIEWED_BY = NULL, REVIEWED_AT = NULL WHERE DOC_ID = ? AND HEAD_HASH = ? AND HEAD_VERSION = ?`,
      doc.title, doc.version, doc.hash, doc.completeness, doc.open_count, id, doc.current.hash, doc.current.version);
      if (!update.changes) throw new LoreError('[문서] 저장 중 최신 버전이 바뀌었습니다. docs_get으로 본문을 다시 읽으세요.');
    } else {
      id = Number(this.run(`INSERT INTO DOC
        (PROJECT_ID, DOC_TYPE, MODULE, DOC_KEY, TITLE, HEAD_VERSION, HEAD_HASH, COMPLETENESS, OPEN_COUNT)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, doc.project, doc.type, doc.module, doc.key, doc.title,
      doc.version, doc.hash, doc.completeness, doc.open_count).lastInsertRowid);
    }
    this.run(`INSERT INTO DOC_VERSION (DOC_ID, VERSION_NO, CONTENT, CONTENT_HASH, PREV_HASH,
      HISTORY_ID, PROFILE_VERSION, WORKER, CREATED_AT) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, doc.version, doc.content, doc.hash, doc.current?.hash ?? null, doc.history_id,
    doc.profile_version, doc.worker, doc.created_at);
    if (doc.ledger) {
      this.run('INSERT INTO DOC_LEDGER (DOC_ID, VERSION_NO, LEDGER, FINDING_COUNT) VALUES (?, ?, ?, ?)',
        id, doc.version, JSON.stringify(doc.ledger), doc.ledger.findings.length);
    }
    const status = this.db.prepare('INSERT INTO DOC_SECTION_STATUS (DOC_ID, VERSION_NO, SECTION, STATUS, OPEN_COUNT) VALUES (?, ?, ?, ?, ?)');
    for (const section of doc.sections) status.run(id, doc.version, section.section, section.status, section.open_count);
    this.run('DELETE FROM DOC_EVIDENCE_REF WHERE DOC_ID = ?', id);
    if (doc.ledger) {
      const ref = this.db.prepare('INSERT OR IGNORE INTO DOC_EVIDENCE_REF (DOC_ID, REF_NAME, REF_KIND) VALUES (?, ?, ?)');
      for (const group of [doc.ledger.findings, doc.ledger.columns, doc.ledger.links]) {
        for (const item of group ?? []) for (const evidence of item.evidence) ref.run(id, evidence.ref, evidence.type);
      }
    }
    return id;
  }

  listAssets(id: number, version: number): AssetMeta[] {
    return this.all<Omit<AssetMeta, 'capture'> & { capture: string }>(
      `SELECT ${assetColumns} ${currentAssets}`, id, version)
      .map(row => ({ ...row, capture: JSON.parse(row.capture) as Capture }));
  }

  readAssets(id: number, version: number): AssetRecord[] {
    return this.all<Omit<AssetRecord, 'capture' | 'content'> & { capture: string; content: Uint8Array }>(
      `SELECT ${assetColumns}, CONTENT AS content ${currentAssets}`, id, version)
      .map(row => ({ ...row, capture: JSON.parse(row.capture) as Capture, content: Buffer.from(row.content.buffer, row.content.byteOffset, row.content.byteLength) }));
  }

  writeAsset(id: number, version: number, asset: AssetWrite): void {
    this.run(`INSERT INTO DOC_ASSET (DOC_ID, VERSION_NO, VIEW_NAME, FILE_NAME, MIME, CONTENT, SHA256, CAPTURE)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, id, version, asset.view, asset.filename, asset.mime, asset.content, asset.sha256,
    JSON.stringify(asset.capture));
  }

  private history(row: Omit<HistoryRow, 'files' | 'targets'> & { files: string; targets: string }): HistoryRow {
    return { ...row, files: JSON.parse(row.files), targets: (JSON.parse(row.targets) as HistoryTarget[]).map(target => ({
      type: target.type, key: target.key, part: target.part ?? undefined,
      module: target.module ?? undefined, doc_id: target.doc_id ?? undefined,
    })) };
  }

  getHistory(project: string, id: number) {
    const row = this.one<Parameters<SQLiteStore['history']>[0]>(
      `SELECT ${historyColumns}, ${historyTargets} FROM HISTORY H WHERE H.PROJECT_ID = ? AND H.HISTORY_ID = ?`, project, id);
    return row && this.history(row);
  }

  listHistory(project: string, target?: string, type?: string, limit?: number, module?: string) {
    return this.all<Parameters<SQLiteStore['history']>[0]>(
      `SELECT ${historyColumns}, ${historyTargets} FROM HISTORY H
       WHERE H.PROJECT_ID = ? AND H.HISTORY_ID IN (
         SELECT T.HISTORY_ID FROM HISTORY_TARGET T
         WHERE (? IS NULL OR T.TARGET_KEY = ?) AND (? IS NULL OR T.TARGET_TYPE = ?)
           AND (? IS NULL OR COALESCE(T.TARGET_MODULE, (SELECT MODULE FROM DOC WHERE DOC_ID = T.DOC_ID)) = ? COLLATE NOCASE)
       )
       ORDER BY H.HIST_NO DESC LIMIT ?`, project, target ?? null, target ?? null, type ?? null, type ?? null,
    module ?? null, module ?? null, limit ?? -1)
      .map(row => this.history(row));
  }

  countHistorySince(doc: DocRecord) {
    return this.one<{ count: number }>(
      `SELECT COUNT(*) AS count FROM HISTORY H WHERE H.PROJECT_ID = ?
        AND H.RECORDED_AT > ? AND H.HISTORY_ID <> ? AND H.HISTORY_ID IN (
          SELECT T.HISTORY_ID FROM HISTORY_TARGET T WHERE T.DOC_ID = ?
          OR (T.DOC_ID IS NULL AND T.TARGET_TYPE = ? AND T.TARGET_KEY = ? AND T.TARGET_MODULE = ?)
        )`, doc.project, doc.created_at, doc.history_id ?? 0, doc.id, doc.type, doc.key, doc.module)!.count;
  }

  findRecentHistory(project: string, fingerprint: string, since: string) {
    const row = this.one<Parameters<SQLiteStore['history']>[0]>(
      `SELECT ${historyColumns}, ${historyTargets} FROM HISTORY H WHERE H.PROJECT_ID = ? AND H.FINGERPRINT = ? AND H.RECORDED_AT >= ?
       ORDER BY H.HIST_NO DESC LIMIT 1`, project, fingerprint, since);
    return row && this.history(row);
  }

  writeHistory(row: HistoryWrite) {
    const histNo = (this.one<{ LAST_NO: number }>(
      'SELECT MAX(HIST_NO) AS LAST_NO FROM HISTORY WHERE PROJECT_ID = ?', row.project)?.LAST_NO ?? 0) + 1;
    const id = Number(this.run(`INSERT INTO HISTORY (PROJECT_ID, HIST_NO, WORKER, REQUESTER, WORKED_AT, KIND, WHAT, WHY,
      BEFORE_TXT, AFTER_TXT, FILES, CORRECTS_HISTORY_ID, RECORDED_AT, FINGERPRINT) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    row.project, histNo, row.worker, row.requester ?? null, row.worked_at ?? row.recorded_at, row.kind, row.what, row.why,
    row.before ?? null, row.after ?? null, JSON.stringify(row.files), row.corrects_history_id ?? null,
    row.recorded_at, row.fingerprint).lastInsertRowid);
    const target = this.db.prepare(
      'INSERT INTO HISTORY_TARGET (HISTORY_ID, SEQ, TARGET_TYPE, TARGET_KEY, TARGET_PART, DOC_ID, TARGET_MODULE) VALUES (?, ?, ?, ?, ?, ?, ?)');
    row.targets.forEach((item, index) => target.run(
      id, index + 1, item.type, item.key, item.part ?? null, item.doc_id ?? null, item.module ?? null));
    return this.getHistory(row.project, id)!;
  }

  latestLibraries(project: string) {
    const snapshot = this.one<{ id: number; metadata: string | null }>(`SELECT SNAPSHOT_ID AS id, MANIFEST_METADATA AS metadata
      FROM DEPENDENCY_SNAPSHOT WHERE PROJECT_ID = ? ORDER BY SNAPSHOT_ID DESC LIMIT 1`, project);
    if (!snapshot) return undefined;
    const rows = this.all<Omit<Library, 'modules'> & { modules: string }>(`SELECT NAME AS name, VERSION AS version,
      SOURCE_KIND AS source, MODULES AS modules, LOCATION AS location
      FROM DEPENDENCY WHERE SNAPSHOT_ID = ? ORDER BY NAME, SOURCE_KIND, LOCATION`, snapshot.id)
      .map(row => ({ ...row, modules: JSON.parse(row.modules) as string[] }));
    const metadata = snapshot.metadata === null ? {} : JSON.parse(snapshot.metadata) as Omit<LibrarySnapshot, 'rows'>;
    return { ...metadata, rows };
  }

  writeLibrarySnapshot(project: string, scannedAt: string, worker: string, { rows, ...metadata }: LibrarySnapshot) {
    const id = Number(this.run(`INSERT INTO DEPENDENCY_SNAPSHOT (PROJECT_ID, SCANNED_AT, WORKER, MANIFEST_METADATA)
      VALUES (?, ?, ?, ?)`, project, scannedAt, worker, JSON.stringify(metadata)).lastInsertRowid);
    const insert = this.db.prepare(`INSERT INTO DEPENDENCY
      (SNAPSHOT_ID, NAME, VERSION, SOURCE_KIND, MODULES, LOCATION) VALUES (?, ?, ?, ?, ?, ?)`);
    for (const row of rows) insert.run(id, row.name, row.version, row.source, JSON.stringify(row.modules), row.location);
    return id;
  }

  schemaDatabases(project: string) {
    return this.all<{ DB_NAME: string | null }>(`SELECT DB_NAME FROM DB_SCHEMA_SNAPSHOT
      WHERE PROJECT_ID = ? GROUP BY DB_NAME ORDER BY MIN(SNAPSHOT_ID)`, project).map(row => row.DB_NAME);
  }

  latestSchema(project: string, db: string, includeLegacy: boolean) {
    const row = this.one<{ BODY: string }>(`SELECT BODY FROM DB_SCHEMA_SNAPSHOT
      WHERE PROJECT_ID = ? AND (DB_NAME = ? OR (? = 1 AND DB_NAME IS NULL))
      ORDER BY SNAPSHOT_ID DESC LIMIT 1`, project, db, Number(includeLegacy));
    return row && JSON.parse(row.BODY) as SchemaSnapshot;
  }

  writeSchemaSnapshot(project: string, db: string | undefined, importedAt: string, worker: string, snapshot: SchemaSnapshot) {
    return Number(this.run(`INSERT INTO DB_SCHEMA_SNAPSHOT (PROJECT_ID, DB_NAME, IMPORTED_AT, WORKER, BODY)
      VALUES (?, ?, ?, ?, ?)`, project, db ?? null, importedAt, worker, JSON.stringify(snapshot)).lastInsertRowid);
  }

  latestCodes(project: string) {
    const row = this.one<{ BODY: string }>(`SELECT BODY FROM CODE_SNAPSHOT
      WHERE PROJECT_ID = ? ORDER BY SNAPSHOT_ID DESC LIMIT 1`, project);
    return row && JSON.parse(row.BODY) as CodesSnapshot;
  }

  writeCodesSnapshot(project: string, importedAt: string, worker: string, snapshot: CodesSnapshot) {
    return Number(this.run(`INSERT INTO CODE_SNAPSHOT (PROJECT_ID, IMPORTED_AT, WORKER, BODY)
      VALUES (?, ?, ?, ?)`, project, importedAt, worker, JSON.stringify(snapshot)).lastInsertRowid);
  }
}
