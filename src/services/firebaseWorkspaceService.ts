import {
  collection,
  doc,
  DocumentReference,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  CddStockCell,
  DailyReportKind,
  DailyReportsMetaMap,
  FabricaItem,
  FabricaProcessed,
  FabricaSkuInfo,
  HectoEntry,
  ListaEntry,
  NoteFileMeta,
  NoteRecord,
  ProductionEntry,
  SavedDailyReportPayload,
  SavedDailyReportSummary,
  SavedDailyReportsData,
  SavedReferenceKind,
  SavedReferenceReport,
  SavedRefSummary,
  SellInMeta,
  SkuItem,
  ToosBaseRow,
  UserProfile,
  UserRole,
  WorkspaceSnapshot,
} from '../types/dashboard';
import {
  chunkJsonArrayByBytes,
  sanitizeForFirestore,
  utf8ByteLength,
} from '../utils/matriculaAuth';
import {
  ALL_DAILY_REPORT_KINDS,
  computeNextWorkspaceExpiry,
} from '../utils/incrementalImport';

const SUMMARY_DOC_PATH = 'workspace/summary';
const SECTIONS_COL = 'workspace_sections';
const DAILY_FILES_COL = 'workspace_daily_files';

const SKUS_CHUNK_SIZE = 600;
const FAB_ROWS_CHUNK_SIZE = 600;
const FAB_MAP_CHUNK_SIZE = 800;
const PROD_MAP_CHUNK_SIZE = 600;
const TOOS_CHUNK_SIZE = 700;
const NOTES_CHUNK_SIZE = 600;
const REF_ROWS_CHUNK_SIZE = 800;
const HECTO_LISTA_CHUNK_SIZE = 600;
const DAILY_ROWS_CHUNK_SIZE = 700;
const MAX_CHUNK_BYTES = 420_000;
const MAX_BATCH_OPS = 15;
const MAX_BATCH_BYTES = 4_000_000;

interface ChunkCounts {
  skus: number;
  fabRows: number;
  fabMapC: number;
  fabSkuInfo: number;
  prodMap: number;
  toosBase: number;
  notes: number;
  refLista: number;
  refCad0111: number;
  hectoCount: number;
  listaCount: number;
}

type DailyChunkCounts = Partial<Record<DailyReportKind, number>>;

import {
  getWorkspaceTtlRemaining,
  isWorkspaceExpired,
  WORKSPACE_TTL_MS,
} from '../utils/workspaceTtl';
export { getWorkspaceTtlRemaining, isWorkspaceExpired, WORKSPACE_TTL_MS };

export interface SummaryDocData {
  versionId: string;
  status: 'active' | 'expired' | 'empty';
  expiresAt: string;
  prodMsg: string;
  fabMsg: string;
  noteFiles: NoteFileMeta[];
  savedRefsMeta: {
    lista: SavedRefSummary | null;
    cad0111: SavedRefSummary | null;
  };
  dailyReportsMeta: DailyReportsMetaMap;
  chunkCounts: ChunkCounts;
  dailyChunkCounts: DailyChunkCounts;
  isDemo: boolean;
  updatedAt: string;
  updatedBy: string;
  updatedByMatricula?: string;
}

const EMPTY_COUNTS: ChunkCounts = {
  skus: 0,
  fabRows: 0,
  fabMapC: 0,
  fabSkuInfo: 0,
  prodMap: 0,
  toosBase: 0,
  notes: 0,
  refLista: 0,
  refCad0111: 0,
  hectoCount: 0,
  listaCount: 0,
};

const EMPTY_FABRICA: FabricaProcessed = {
  dadosFab: [],
  fabOrigens: [],
  fabMapC: {},
  fabSkuInfo: {},
  fabRowMap: {},
  fabMsg: '',
};

export function emptyWorkspaceSnapshot(status: 'empty' | 'expired' = 'empty'): WorkspaceSnapshot {
  return {
    versionId: '',
    expiresAt: '',
    status,
    skus: [],
    fabrica: EMPTY_FABRICA,
    prodMap: {},
    prodMsg: '',
    toosBaseRows: [],
    toosDemOverrides: {},
    notes: [],
    hecto: {},
    lista: {},
    noteFiles: [],
    metas: [],
    savedRefs: { lista: null, cad0111: null },
    savedRefsMeta: { lista: null, cad0111: null },
    dailyReportsMeta: {},
    isDemo: false,
    updatedAt: '',
    updatedBy: '',
  };
}

function summarizeRef(ref: SavedReferenceReport | null | undefined): SavedRefSummary | null {
  if (!ref || typeof ref.fileName !== 'string') return null;
  return {
    kind: ref.kind,
    fileName: ref.fileName,
    updatedAt: ref.updatedAt,
    rowCount: Number(ref.rowCount || 0),
  };
}

function summarizeDailyReport(
  rep: SavedDailyReportPayload | null | undefined
): SavedDailyReportSummary | null {
  if (!rep || typeof rep.fileName !== 'string') return null;
  return {
    kind: rep.kind,
    fileName: rep.fileName,
    updatedAt: rep.updatedAt,
    rowCount: Number(rep.rowCount || 0),
  };
}

function rebuildFabRowMap(items: FabricaItem[]): Record<string, FabricaItem> {
  const map: Record<string, FabricaItem> = {};
  for (const item of items) {
    map[`${item.sku}|${item.codOrigem}`] = item;
  }
  return map;
}

interface PendingOp {
  type: 'set' | 'delete';
  ref: DocumentReference;
  data?: Record<string, unknown>;
  approxBytes?: number;
}

async function commitBatchedOps(ops: PendingOp[]): Promise<void> {
  if (!ops.length) return;
  let i = 0;
  while (i < ops.length) {
    const slice: PendingOp[] = [];
    let sliceBytes = 0;
    while (i < ops.length && slice.length < MAX_BATCH_OPS) {
      const next = ops[i];
      const nextBytes = next.approxBytes ?? 512;
      if (slice.length > 0 && sliceBytes + nextBytes > MAX_BATCH_BYTES) {
        break;
      }
      slice.push(next);
      sliceBytes += nextBytes;
      i++;
    }

    const batch = writeBatch(db);
    for (const op of slice) {
      if (op.type === 'set' && op.data) {
        batch.set(op.ref, op.data);
      } else if (op.type === 'delete') {
        batch.delete(op.ref);
      }
    }
    try {
      await batch.commit();
    } catch (err) {
      const errPath = slice[0]?.ref.path ?? SECTIONS_COL;
      handleFirestoreError(err, OperationType.WRITE, errPath);
    }
  }
}

function makePayloadJsonDoc(
  kind: string,
  editorOnly: boolean,
  payload: unknown,
  updatedAt: string,
  chunkIndex?: number
): { data: Record<string, unknown>; approxBytes: number } {
  const payloadJson = JSON.stringify(sanitizeForFirestore(payload));
  const data: Record<string, unknown> = {
    kind,
    editorOnly,
    payloadJson,
    updatedAt,
  };
  if (chunkIndex !== undefined) {
    data.chunkIndex = chunkIndex;
  }
  return { data, approxBytes: utf8ByteLength(payloadJson) + 256 };
}

function appendChunkedWriteOps<T>(
  ops: PendingOp[],
  prefix: string,
  kind: string,
  items: T[],
  maxItemsPerChunk: number,
  prevChunkCount: number,
  editorOnly: boolean,
  updatedAt: string,
  colName: string = SECTIONS_COL
): number {
  const chunks = chunkJsonArrayByBytes(items, maxItemsPerChunk, MAX_CHUNK_BYTES);
  chunks.forEach((payloadJson, idx) => {
    ops.push({
      type: 'set',
      ref: doc(db, colName, `${prefix}_${idx}`),
      data: {
        kind,
        editorOnly,
        chunkIndex: idx,
        payloadJson,
        updatedAt,
      },
      approxBytes: utf8ByteLength(payloadJson) + 256,
    });
  });
  for (let idx = chunks.length; idx < prevChunkCount; idx++) {
    ops.push({
      type: 'delete',
      ref: doc(db, colName, `${prefix}_${idx}`),
      approxBytes: 128,
    });
  }
  return chunks.length;
}

export async function fetchSummaryDoc(): Promise<SummaryDocData | null> {
  try {
    const snap = await getDoc(doc(db, 'workspace', 'summary'));
    if (!snap.exists()) return null;
    const d = snap.data() as Partial<SummaryDocData>;
    return {
      versionId: typeof d.versionId === 'string' ? d.versionId : '',
      status: (d.status as SummaryDocData['status']) || (d.updatedAt ? 'active' : 'empty'),
      expiresAt: typeof d.expiresAt === 'string' ? d.expiresAt : '',
      prodMsg: typeof d.prodMsg === 'string' ? d.prodMsg : '',
      fabMsg: typeof d.fabMsg === 'string' ? d.fabMsg : '',
      noteFiles: Array.isArray(d.noteFiles) ? d.noteFiles : [],
      savedRefsMeta: d.savedRefsMeta ?? { lista: null, cad0111: null },
      dailyReportsMeta: (d.dailyReportsMeta && typeof d.dailyReportsMeta === 'object'
        ? d.dailyReportsMeta
        : {}) as DailyReportsMetaMap,
      chunkCounts: { ...EMPTY_COUNTS, ...(d.chunkCounts || {}) },
      dailyChunkCounts: (d.dailyChunkCounts && typeof d.dailyChunkCounts === 'object'
        ? d.dailyChunkCounts
        : {}) as DailyChunkCounts,
      isDemo: Boolean(d.isDemo),
      updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : '',
      updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : '',
      updatedByMatricula: typeof d.updatedByMatricula === 'string' ? d.updatedByMatricula : '',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, SUMMARY_DOC_PATH);
  }
}

function parseSectionChunks<T>(
  docsMap: Map<string, Record<string, unknown>>,
  prefix: string,
  count: number
): T[] {
  const out: T[] = [];
  for (let i = 0; i < count; i++) {
    const d = docsMap.get(`${prefix}_${i}`);
    if (!d) continue;
    if (typeof d.payloadJson === 'string') {
      try {
        const parsed = JSON.parse(d.payloadJson);
        if (Array.isArray(parsed)) {
          out.push(...(parsed as T[]));
        }
      } catch (err) {
        console.error(`Falha ao interpretar chunk ${prefix}_${i}:`, err);
      }
    } else if (Array.isArray(d.items)) {
      out.push(...(d.items as T[]));
    }
  }
  return out;
}

function parseObjectPayload<T>(docData: Record<string, unknown> | undefined): T | undefined {
  if (!docData) return undefined;
  if (typeof docData.payloadJson === 'string') {
    try {
      return JSON.parse(docData.payloadJson) as T;
    } catch {
      return undefined;
    }
  }
  return docData.data as T | undefined;
}

export async function fetchDailyReportsFromFirestore(
  kinds?: DailyReportKind[]
): Promise<SavedDailyReportsData> {
  const summary = await fetchSummaryDoc();
  if (!summary || (summary.expiresAt && isWorkspaceExpired(summary.expiresAt))) {
    return {};
  }

  let docsMap = new Map<string, Record<string, unknown>>();
  try {
    const q = query(collection(db, DAILY_FILES_COL), limit(1500));
    const snap = await getDocs(q);
    docsMap = new Map(snap.docs.map((d) => [d.id, d.data() as Record<string, unknown>]));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, DAILY_FILES_COL);
  }

  const targetKinds = kinds && kinds.length ? kinds : ALL_DAILY_REPORT_KINDS;
  const result: SavedDailyReportsData = {};

  for (const kind of targetKinds) {
    const meta = parseObjectPayload<{
      kind?: DailyReportKind;
      fileName?: string;
      updatedAt?: string;
      rowCount?: number;
      entregaDiaObj?: Record<string, number>;
    }>(docsMap.get(`daily_${kind}_meta`));

    if (!meta || typeof meta.fileName !== 'string') {
      result[kind] = null;
      continue;
    }

    const chunkCount = Number(summary.dailyChunkCounts[kind] ?? 0);
    if (kind === 'custo') {
      const custoRaw = parseSectionChunks<unknown[]>(docsMap, `daily_${kind}`, chunkCount);
      result[kind] = {
        kind,
        fileName: meta.fileName,
        updatedAt: String(meta.updatedAt || ''),
        rowCount: Number(meta.rowCount ?? custoRaw.length),
        custoRaw,
      };
    } else {
      const rows = parseSectionChunks<Record<string, unknown>>(docsMap, `daily_${kind}`, chunkCount);
      result[kind] = {
        kind,
        fileName: meta.fileName,
        updatedAt: String(meta.updatedAt || ''),
        rowCount: Number(meta.rowCount ?? rows.length),
        rows,
        ...(kind === 'estoque' && meta.entregaDiaObj ? { entregaDiaObj: meta.entregaDiaObj } : {}),
      };
    }
  }

  return result;
}

export async function fetchWorkspaceFromFirestore(_role?: UserRole): Promise<WorkspaceSnapshot> {
  const summary = await fetchSummaryDoc();
  if (!summary || !summary.updatedAt) {
    return emptyWorkspaceSnapshot('empty');
  }
  const expired = Boolean(summary.expiresAt && isWorkspaceExpired(summary.expiresAt));

  let docsMap = new Map<string, Record<string, unknown>>();
  try {
    const q = query(collection(db, SECTIONS_COL), limit(1200));
    const snap = await getDocs(q);
    docsMap = new Map(snap.docs.map((d) => [d.id, d.data() as Record<string, unknown>]));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, SECTIONS_COL);
  }

  const readChunks = <T>(prefix: string, count: number): T[] =>
    parseSectionChunks<T>(docsMap, prefix, count);

  const readObjectPayload = <T>(docData: Record<string, unknown> | undefined): T | undefined =>
    parseObjectPayload<T>(docData);

  const hectoRaw = readChunks<{ key: string } & HectoEntry>(
    'sellin_hecto',
    summary.chunkCounts.hectoCount ?? 0
  );
  const hecto: Record<string, HectoEntry> = {};
  for (const item of hectoRaw) {
    const { key, ...rest } = item;
    hecto[key] = rest;
  }

  const listaRaw = readChunks<{ key: string } & ListaEntry>(
    'sellin_lista',
    summary.chunkCounts.listaCount ?? 0
  );
  const lista: Record<string, ListaEntry> = {};
  for (const item of listaRaw) {
    const { key, ...rest } = item;
    lista[key] = rest;
  }

  const metasDoc = docsMap.get('metas');
  let metas: SellInMeta[] = [];
  if (typeof metasDoc?.payloadJson === 'string') {
    try {
      const parsed = JSON.parse(metasDoc.payloadJson);
      if (Array.isArray(parsed)) metas = parsed as SellInMeta[];
    } catch {
      metas = [];
    }
  } else if (Array.isArray(metasDoc?.items)) {
    metas = metasDoc.items as SellInMeta[];
  }

  const readSavedRef = (
    kind: SavedReferenceKind,
    metaKey: string,
    prefix: string,
    count: number
  ): SavedReferenceReport | null => {
    const meta = readObjectPayload<Partial<SavedRefSummary>>(docsMap.get(metaKey));
    if (!meta || typeof meta.fileName !== 'string') return null;
    const rows = readChunks<Record<string, unknown>>(prefix, count);
    return {
      kind,
      fileName: meta.fileName,
      updatedAt: String(meta.updatedAt || ''),
      rowCount: Number(meta.rowCount ?? rows.length),
      rows,
    };
  };
  const savedLista = readSavedRef(
    'lista',
    'saved_ref_lista_meta',
    'saved_ref_lista',
    summary.chunkCounts.refLista
  );
  const savedCad = readSavedRef(
    'cad0111',
    'saved_ref_cad0111_meta',
    'saved_ref_cad0111',
    summary.chunkCounts.refCad0111
  );

  const toosOvDoc = readObjectPayload<{ overrides?: Record<number, string> }>(
    docsMap.get('toos_overrides')
  );
  const toosDemOverrides = toosOvDoc?.overrides ?? {};

  // If 24-hour operational window expired, clear daily datasets while preserving permanent Base Fixa and Metas
  if (expired) {
    return {
      versionId: summary.versionId,
      expiresAt: summary.expiresAt,
      status: 'expired',
      skus: [],
      fabrica: EMPTY_FABRICA,
      prodMap: {},
      prodMsg: '',
      toosBaseRows: [],
      toosDemOverrides,
      notes: [],
      hecto,
      lista,
      noteFiles: [],
      metas,
      savedRefs: { lista: savedLista, cad0111: savedCad },
      savedRefsMeta: summary.savedRefsMeta,
      dailyReportsMeta: {},
      isDemo: false,
      updatedAt: summary.updatedAt,
      updatedBy: summary.updatedBy,
    };
  }

  const skus = readChunks<SkuItem>('skus', summary.chunkCounts.skus);
  const dadosFab = readChunks<FabricaItem>('fabrica_rows', summary.chunkCounts.fabRows);
  const fabMetaDoc = readObjectPayload<Partial<FabricaProcessed>>(docsMap.get('fabrica_meta'));

  let fabMapC: FabricaProcessed['fabMapC'] = {};
  if ((summary.chunkCounts.fabMapC ?? 0) > 0) {
    const entries = readChunks<[string, CddStockCell]>('fabrica_map_c', summary.chunkCounts.fabMapC);
    fabMapC = Object.fromEntries(entries);
  } else if (fabMetaDoc?.fabMapC) {
    fabMapC = fabMetaDoc.fabMapC;
  }

  let fabSkuInfo: FabricaProcessed['fabSkuInfo'] = {};
  if ((summary.chunkCounts.fabSkuInfo ?? 0) > 0) {
    const entries = readChunks<[string, FabricaSkuInfo]>(
      'fabrica_sku_info',
      summary.chunkCounts.fabSkuInfo
    );
    fabSkuInfo = Object.fromEntries(entries);
  } else if (fabMetaDoc?.fabSkuInfo) {
    fabSkuInfo = fabMetaDoc.fabSkuInfo;
  }

  const fabrica: FabricaProcessed = {
    dadosFab,
    fabOrigens: Array.isArray(fabMetaDoc?.fabOrigens) ? fabMetaDoc.fabOrigens : [],
    fabMapC,
    fabSkuInfo,
    fabRowMap: rebuildFabRowMap(dadosFab),
    fabMsg: typeof fabMetaDoc?.fabMsg === 'string' ? fabMetaDoc.fabMsg : summary.fabMsg,
    ignoradosList: Array.isArray(fabMetaDoc?.ignoradosList) ? fabMetaDoc.ignoradosList : undefined,
  };

  let prodMap: Record<string, ProductionEntry[]> = {};
  if ((summary.chunkCounts.prodMap ?? 0) > 0) {
    const entries = readChunks<[string, ProductionEntry[]]>(
      'prod_map_chunk',
      summary.chunkCounts.prodMap
    );
    prodMap = Object.fromEntries(entries);
  } else {
    const prodDoc = readObjectPayload<{ prodMap?: Record<string, ProductionEntry[]> }>(
      docsMap.get('prod_map')
    );
    prodMap = prodDoc?.prodMap ?? {};
  }

  const toosBaseRows = readChunks<ToosBaseRow>('toos_base', summary.chunkCounts.toosBase);
  const notes = readChunks<NoteRecord>('sellin_notes', summary.chunkCounts.notes);

  return {
    versionId: summary.versionId,
    expiresAt: summary.expiresAt,
    status: 'active',
    skus,
    fabrica,
    prodMap,
    prodMsg: summary.prodMsg,
    toosBaseRows,
    toosDemOverrides,
    notes,
    hecto,
    lista,
    noteFiles: summary.noteFiles,
    metas,
    savedRefs: { lista: savedLista, cad0111: savedCad },
    savedRefsMeta: summary.savedRefsMeta,
    dailyReportsMeta: summary.dailyReportsMeta,
    isDemo: summary.isDemo,
    updatedAt: summary.updatedAt,
    updatedBy: summary.updatedBy,
  };
}

export interface SaveWorkspaceResult {
  versionId: string;
  expiresAt: string;
  status: 'active' | 'expired' | 'empty';
  updatedAt: string;
  updatedBy: string;
  updatedByMatricula: string;
  savedRefsMeta: { lista: SavedRefSummary | null; cad0111: SavedRefSummary | null };
  dailyReportsMeta: DailyReportsMetaMap;
}

export type SaveWorkspacePatch = Partial<WorkspaceSnapshot> & {
  dailyReports?: SavedDailyReportsData;
  clearDaily?: boolean;
};

export async function saveWorkspaceToFirestore(
  patch: SaveWorkspacePatch,
  actor: Pick<UserProfile, 'name' | 'matricula'>
): Promise<SaveWorkspaceResult> {
  const existing = await fetchSummaryDoc();
  const prevCounts: ChunkCounts = existing?.chunkCounts ?? { ...EMPTY_COUNTS };
  const nextCounts: ChunkCounts = { ...prevCounts };
  const nowIso = new Date().toISOString();
  const actorName = actor.name.slice(0, 80);
  const actorMat = actor.matricula.slice(0, 32);

  const ops: PendingOp[] = [];

  if (patch.skus !== undefined) {
    nextCounts.skus = appendChunkedWriteOps(
      ops,
      'skus',
      'skus',
      patch.skus,
      SKUS_CHUNK_SIZE,
      prevCounts.skus,
      false,
      nowIso
    );
  }

  if (patch.fabrica !== undefined) {
    const fabMetaDoc = makePayloadJsonDoc(
      'fabrica_meta',
      false,
      {
        fabOrigens: patch.fabrica.fabOrigens,
        fabMsg: patch.fabrica.fabMsg,
        ignoradosList: (patch.fabrica.ignoradosList ?? []).slice(0, 300),
      },
      nowIso
    );
    ops.push({
      type: 'set',
      ref: doc(db, SECTIONS_COL, 'fabrica_meta'),
      data: fabMetaDoc.data,
      approxBytes: fabMetaDoc.approxBytes,
    });
    nextCounts.fabMapC = appendChunkedWriteOps(
      ops,
      'fabrica_map_c',
      'fabrica_map_c',
      Object.entries(patch.fabrica.fabMapC || {}),
      FAB_MAP_CHUNK_SIZE,
      prevCounts.fabMapC ?? 0,
      false,
      nowIso
    );
    nextCounts.fabSkuInfo = appendChunkedWriteOps(
      ops,
      'fabrica_sku_info',
      'fabrica_sku_info',
      Object.entries(patch.fabrica.fabSkuInfo || {}),
      FAB_MAP_CHUNK_SIZE,
      prevCounts.fabSkuInfo ?? 0,
      false,
      nowIso
    );
    nextCounts.fabRows = appendChunkedWriteOps(
      ops,
      'fabrica_rows',
      'fabrica_rows',
      patch.fabrica.dadosFab,
      FAB_ROWS_CHUNK_SIZE,
      prevCounts.fabRows,
      false,
      nowIso
    );
  }

  if (patch.prodMap !== undefined) {
    nextCounts.prodMap = appendChunkedWriteOps(
      ops,
      'prod_map_chunk',
      'prod_map_chunk',
      Object.entries(patch.prodMap || {}),
      PROD_MAP_CHUNK_SIZE,
      prevCounts.prodMap ?? 0,
      false,
      nowIso
    );
    ops.push({
      type: 'delete',
      ref: doc(db, SECTIONS_COL, 'prod_map'),
      approxBytes: 128,
    });
  }

  if (patch.toosBaseRows !== undefined) {
    nextCounts.toosBase = appendChunkedWriteOps(
      ops,
      'toos_base',
      'toos_base',
      patch.toosBaseRows,
      TOOS_CHUNK_SIZE,
      prevCounts.toosBase,
      false,
      nowIso
    );
  }

  if (patch.toosDemOverrides !== undefined) {
    const ovDoc = makePayloadJsonDoc(
      'toos_overrides',
      false,
      { overrides: patch.toosDemOverrides },
      nowIso
    );
    ops.push({
      type: 'set',
      ref: doc(db, SECTIONS_COL, 'toos_overrides'),
      data: ovDoc.data,
      approxBytes: ovDoc.approxBytes,
    });
  }

  if (patch.notes !== undefined) {
    nextCounts.notes = appendChunkedWriteOps(
      ops,
      'sellin_notes',
      'sellin_notes',
      patch.notes,
      NOTES_CHUNK_SIZE,
      prevCounts.notes,
      false,
      nowIso
    );
  }

  if (patch.hecto !== undefined) {
    const hectoEntries = Object.entries(patch.hecto).map(([k, v]) => ({ key: k, ...v }));
    nextCounts.hectoCount = appendChunkedWriteOps(
      ops,
      'sellin_hecto',
      'sellin_hecto',
      hectoEntries,
      HECTO_LISTA_CHUNK_SIZE,
      prevCounts.hectoCount,
      false,
      nowIso
    );
  }

  if (patch.lista !== undefined) {
    const listaEntries = Object.entries(patch.lista).map(([k, v]) => ({ key: k, ...v }));
    nextCounts.listaCount = appendChunkedWriteOps(
      ops,
      'sellin_lista',
      'sellin_lista',
      listaEntries,
      HECTO_LISTA_CHUNK_SIZE,
      prevCounts.listaCount,
      false,
      nowIso
    );
  }

  // Preserve lightweight metadata stub in sellin_refs without heavy data payload
  if (patch.hecto !== undefined || patch.lista !== undefined || patch.notes !== undefined) {
    ops.push({
      type: 'set',
      ref: doc(db, SECTIONS_COL, 'sellin_refs'),
      data: {
        kind: 'sellin_refs',
        editorOnly: false,
        updatedAt: nowIso,
      },
      approxBytes: 256,
    });
  }

  if (patch.metas !== undefined) {
    const metasDoc = makePayloadJsonDoc('metas', false, patch.metas, nowIso);
    ops.push({
      type: 'set',
      ref: doc(db, SECTIONS_COL, 'metas'),
      data: metasDoc.data,
      approxBytes: metasDoc.approxBytes,
    });
  }

  const nextSavedRefsMeta = {
    lista:
      patch.savedRefs?.lista !== undefined
        ? summarizeRef(patch.savedRefs.lista)
        : patch.savedRefsMeta?.lista ?? existing?.savedRefsMeta.lista ?? null,
    cad0111:
      patch.savedRefs?.cad0111 !== undefined
        ? summarizeRef(patch.savedRefs.cad0111)
        : patch.savedRefsMeta?.cad0111 ?? existing?.savedRefsMeta.cad0111 ?? null,
  };

  if (patch.savedRefs !== undefined) {
    if (patch.savedRefs.lista !== undefined) {
      const refLista = patch.savedRefs.lista;
      if (refLista) {
        const metaDoc = makePayloadJsonDoc(
          'saved_ref_lista_meta',
          false,
          summarizeRef(refLista),
          nowIso
        );
        ops.push({
          type: 'set',
          ref: doc(db, SECTIONS_COL, 'saved_ref_lista_meta'),
          data: metaDoc.data,
          approxBytes: metaDoc.approxBytes,
        });
        nextCounts.refLista = appendChunkedWriteOps(
          ops,
          'saved_ref_lista',
          'saved_ref_lista',
          refLista.rows,
          REF_ROWS_CHUNK_SIZE,
          prevCounts.refLista,
          false,
          nowIso
        );
      } else {
        ops.push({
          type: 'delete',
          ref: doc(db, SECTIONS_COL, 'saved_ref_lista_meta'),
          approxBytes: 128,
        });
        nextCounts.refLista = appendChunkedWriteOps(
          ops,
          'saved_ref_lista',
          'saved_ref_lista',
          [],
          REF_ROWS_CHUNK_SIZE,
          prevCounts.refLista,
          false,
          nowIso
        );
      }
    }

    if (patch.savedRefs.cad0111 !== undefined) {
      const refCad = patch.savedRefs.cad0111;
      if (refCad) {
        const metaDoc = makePayloadJsonDoc(
          'saved_ref_cad0111_meta',
          false,
          summarizeRef(refCad),
          nowIso
        );
        ops.push({
          type: 'set',
          ref: doc(db, SECTIONS_COL, 'saved_ref_cad0111_meta'),
          data: metaDoc.data,
          approxBytes: metaDoc.approxBytes,
        });
        nextCounts.refCad0111 = appendChunkedWriteOps(
          ops,
          'saved_ref_cad0111',
          'saved_ref_cad0111',
          refCad.rows,
          REF_ROWS_CHUNK_SIZE,
          prevCounts.refCad0111,
          false,
          nowIso
        );
      } else {
        ops.push({
          type: 'delete',
          ref: doc(db, SECTIONS_COL, 'saved_ref_cad0111_meta'),
          approxBytes: 128,
        });
        nextCounts.refCad0111 = appendChunkedWriteOps(
          ops,
          'saved_ref_cad0111',
          'saved_ref_cad0111',
          [],
          REF_ROWS_CHUNK_SIZE,
          prevCounts.refCad0111,
          false,
          nowIso
        );
      }
    }
  }

  // Persist individual daily raw files in workspace_daily_files collection for single-file replacement & deletion
  const prevDailyCounts: DailyChunkCounts = existing?.dailyChunkCounts ?? {};
  const nextDailyCounts: DailyChunkCounts = { ...prevDailyCounts };
  const nextDailyReportsMeta: DailyReportsMetaMap = {
    ...(existing?.dailyReportsMeta ?? {}),
  };

  if (patch.dailyReports) {
    for (const kind of ALL_DAILY_REPORT_KINDS) {
      const rep = patch.dailyReports[kind];
      if (rep === undefined) continue;
      const prevCount = Number(prevDailyCounts[kind] ?? 0);

      if (rep === null) {
        nextDailyReportsMeta[kind] = null;
        ops.push({
          type: 'delete',
          ref: doc(db, DAILY_FILES_COL, `daily_${kind}_meta`),
          approxBytes: 128,
        });
        nextDailyCounts[kind] = appendChunkedWriteOps(
          ops,
          `daily_${kind}`,
          `daily_${kind}`,
          [],
          DAILY_ROWS_CHUNK_SIZE,
          prevCount,
          false,
          nowIso,
          DAILY_FILES_COL
        );
      } else {
        nextDailyReportsMeta[kind] = summarizeDailyReport(rep);
        const metaPayload: Record<string, unknown> = {
          kind: rep.kind,
          fileName: rep.fileName,
          updatedAt: rep.updatedAt,
          rowCount: rep.rowCount,
        };
        if (kind === 'estoque' && rep.entregaDiaObj) {
          metaPayload.entregaDiaObj = rep.entregaDiaObj;
        }
        const metaDoc = makePayloadJsonDoc(
          `daily_${kind}_meta`,
          false,
          metaPayload,
          nowIso
        );
        ops.push({
          type: 'set',
          ref: doc(db, DAILY_FILES_COL, `daily_${kind}_meta`),
          data: metaDoc.data,
          approxBytes: metaDoc.approxBytes,
        });

        const itemsToWrite: unknown[] =
          kind === 'custo' ? rep.custoRaw ?? [] : rep.rows ?? [];
        nextDailyCounts[kind] = appendChunkedWriteOps<unknown>(
          ops,
          `daily_${kind}`,
          `daily_${kind}`,
          itemsToWrite,
          DAILY_ROWS_CHUNK_SIZE,
          prevCount,
          false,
          nowIso,
          DAILY_FILES_COL
        );
      }
    }
  }

  const versionId = 'v_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
  const isDemoVal = patch.isDemo !== undefined ? patch.isDemo : existing?.isDemo ?? false;
  const hasAnySavedDaily = ALL_DAILY_REPORT_KINDS.some((k) => Boolean(nextDailyReportsMeta[k]));
  const hasOperationalData = Boolean(
    isDemoVal ||
    nextCounts.skus > 0 ||
    nextCounts.toosBase > 0 ||
    nextCounts.notes > 0 ||
    hasAnySavedDaily
  );
  const isDailyMutation = Boolean(
    patch.clearDaily ||
    patch.skus !== undefined ||
    patch.fabrica !== undefined ||
    patch.prodMap !== undefined ||
    patch.toosBaseRows !== undefined ||
    patch.notes !== undefined ||
    patch.noteFiles !== undefined ||
    patch.dailyReports !== undefined ||
    patch.isDemo === true
  );
  const { status, expiresAt } = computeNextWorkspaceExpiry({
    hasOperationalData,
    isDailyMutation,
    clearDaily: patch.clearDaily,
    existingExpiresAt: existing?.expiresAt,
  });

  const nextSummary: SummaryDocData = {
    versionId,
    status,
    expiresAt,
    prodMsg: (patch.prodMsg ?? existing?.prodMsg ?? '').slice(0, 500),
    fabMsg: (patch.fabrica?.fabMsg ?? existing?.fabMsg ?? '').slice(0, 500),
    noteFiles: sanitizeForFirestore(patch.noteFiles ?? existing?.noteFiles ?? []),
    savedRefsMeta: sanitizeForFirestore(nextSavedRefsMeta),
    dailyReportsMeta: sanitizeForFirestore(nextDailyReportsMeta),
    chunkCounts: nextCounts,
    dailyChunkCounts: sanitizeForFirestore(nextDailyCounts),
    isDemo: isDemoVal,
    updatedAt: nowIso,
    updatedBy: actorName,
    updatedByMatricula: actorMat,
  };

  await commitBatchedOps(ops);

  try {
    await setDoc(
      doc(db, 'workspace', 'summary'),
      nextSummary as unknown as Record<string, unknown>
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, SUMMARY_DOC_PATH);
  }

  return {
    versionId,
    status,
    expiresAt,
    updatedAt: nowIso,
    updatedBy: actorName,
    updatedByMatricula: actorMat,
    savedRefsMeta: nextSavedRefsMeta,
    dailyReportsMeta: nextDailyReportsMeta,
  };
}

export async function clearDailyWorkspaceInFirestore(
  actor: Pick<UserProfile, 'name' | 'matricula'>,
  hecto: Record<string, HectoEntry>,
  lista: Record<string, ListaEntry>
): Promise<SaveWorkspaceResult> {
  const clearDailyMap: SavedDailyReportsData = {};
  for (const kind of ALL_DAILY_REPORT_KINDS) {
    clearDailyMap[kind] = null;
  }
  return saveWorkspaceToFirestore(
    {
      skus: [],
      fabrica: EMPTY_FABRICA,
      prodMap: {},
      prodMsg: '',
      toosBaseRows: [],
      notes: [],
      noteFiles: [],
      dailyReports: clearDailyMap,
      clearDaily: true,
      hecto,
      lista,
      isDemo: false,
    },
    actor
  );
}

/**
 * Lightweight real-time listener on workspace/summary only (1 doc listen)
 * so viewers and active clients can see live update metadata and automatically re-sync.
 */
export function subscribeToWorkspaceSummary(
  onUpdate: (summary: SummaryDocData | null) => void,
  onError?: (err: Error) => void
): () => void {
  return onSnapshot(
    doc(db, 'workspace', 'summary'),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      const d = snap.data() as Partial<SummaryDocData>;
      onUpdate({
        versionId: typeof d.versionId === 'string' ? d.versionId : '',
        status: (d.status as SummaryDocData['status']) || (d.updatedAt ? 'active' : 'empty'),
        expiresAt: typeof d.expiresAt === 'string' ? d.expiresAt : '',
        prodMsg: typeof d.prodMsg === 'string' ? d.prodMsg : '',
        fabMsg: typeof d.fabMsg === 'string' ? d.fabMsg : '',
        noteFiles: Array.isArray(d.noteFiles) ? d.noteFiles : [],
        savedRefsMeta: d.savedRefsMeta ?? { lista: null, cad0111: null },
        dailyReportsMeta: (d.dailyReportsMeta && typeof d.dailyReportsMeta === 'object'
          ? d.dailyReportsMeta
          : {}) as DailyReportsMetaMap,
        chunkCounts: { ...EMPTY_COUNTS, ...(d.chunkCounts || {}) },
        dailyChunkCounts: (d.dailyChunkCounts && typeof d.dailyChunkCounts === 'object'
          ? d.dailyChunkCounts
          : {}) as DailyChunkCounts,
        isDemo: Boolean(d.isDemo),
        updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : '',
        updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : '',
        updatedByMatricula: typeof d.updatedByMatricula === 'string' ? d.updatedByMatricula : '',
      });
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}
