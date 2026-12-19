import type { Completeness, HistoryInput, Ledger, Locator, ProfileBundle, SectionState } from '../core/model.js';
import type { AssetMeta, AssetRecord, AssetWrite } from '../core/capture.js';
import type { SchemaSnapshot } from '../core/schema.js';
import type { CodesSnapshot } from '../core/codes.js';

export type Project = { id: string; name: string; profile: string; settings: Record<string, unknown> };
export type DocHead = {
  id: number; project: string; type: string; module: string; key: string; title: string;
  version: number; hash: string; completeness: Completeness; open_count: number;
  reviewed_by: string | null; reviewed_at: string | null;
};
export type DocRecord = DocHead & {
  content: string; ledger: Ledger | null; sections: SectionState[];
  history_id: number | null; profile_version: number; created_at: string; worker: string;
};
export type DocumentWrite = Omit<DocRecord, 'id' | 'reviewed_by' | 'reviewed_at'> & { current: DocRecord | undefined; pc: string };
export type DocSummary = Pick<DocHead, 'project' | 'type' | 'module' | 'key' | 'title' | 'version' | 'open_count'> & {
  status: Completeness; updated: string; scope_files?: Ledger['scope']['files'];
  evidence_hashes?: [ref: string, hash: string | null][];
};
export type DocFilters = { project: string; type?: string; status?: Completeness; ref?: string };
export type HistoryTarget = { type: string; key: string; part?: string; module?: string; doc_id?: number };
export type HistoryRow = Omit<HistoryInput, 'targets'> & {
  history_id: number; hist_no: number; worked_at: string; recorded_at: string; worker: string; targets: HistoryTarget[];
};
export type HistoryWrite = Omit<HistoryInput, 'targets'> & {
  targets: HistoryTarget[]; worker: string; recorded_at: string; fingerprint: string;
};
export type Library = { name: string; version: string | null; source: string; modules: string[]; location: string };
export type LibrarySnapshot = {
  rows: Library[]; projects?: string[]; frameworks?: string[];
};

export interface Store {
  /** The folder that holds the store; LORE keeps its own records (such as wiki file lists) there. */
  readonly home: string;
  close(): void;
  transaction<T>(work: () => T): T;
  getProfile(id: string, version?: number): ProfileBundle | undefined;
  listProfiles(): { id: string; version: number }[];
  addProfile(bundle: ProfileBundle): void;
  listProjects(): Project[];
  getProject(id: string): Project | undefined;
  addProject(project: Project): void;
  setProjectSettings(id: string, settings: Record<string, unknown>): void;
  findDocs(locator: Locator): DocHead[];
  listDocs(project?: string): DocHead[];
  moduleTypes(project: string): Pick<DocHead, 'module' | 'type'>[];
  listDocSummaries(filters: DocFilters, includeScopeFiles: boolean): DocSummary[];
  getDocument(id: number): DocRecord;
  readBodies(ids: number[]): string[];
  readHead(id: number): Pick<DocHead, 'version' | 'hash'>;
  writeDocument(doc: DocumentWrite): number;
  listAssets(id: number, version: number): AssetMeta[];
  readAssets(id: number, version: number): AssetRecord[];
  writeAsset(id: number, version: number, asset: AssetWrite): void;
  getHistory(project: string, id: number): HistoryRow | undefined;
  listHistory(project: string, target?: string, type?: string, limit?: number, module?: string): HistoryRow[];
  countHistorySince(doc: DocRecord): number;
  findRecentHistory(project: string, fingerprint: string, since: string): HistoryRow | undefined;
  writeHistory(row: HistoryWrite): HistoryRow;
  latestLibraries(project: string): LibrarySnapshot | undefined;
  writeLibrarySnapshot(project: string, scannedAt: string, worker: string, snapshot: LibrarySnapshot): number;
  schemaDatabases(project: string): (string | null)[];
  latestSchema(project: string, db: string, includeLegacy: boolean): SchemaSnapshot | undefined;
  writeSchemaSnapshot(project: string, db: string | undefined, importedAt: string, worker: string, snapshot: SchemaSnapshot): number;
  latestCodes(project: string): CodesSnapshot | undefined;
  writeCodesSnapshot(project: string, importedAt: string, worker: string, snapshot: CodesSnapshot): number;
}
