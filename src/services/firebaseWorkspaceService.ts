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
  FabricaItem,
  FabricaProcessed,
  HectoEntry,
  ListaEntry,
  NoteFileMeta,
  NoteRecord,
  ProductionEntry,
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
import { chunkArray, sanitizeForFirestore } from '../utils/matriculaAuth';

const SUMMARY_DOC_PATH = 'workspace/summary';
const SECTIONS_COL = 'workspace_sections';

const SKUS_CHUNK_SIZE = 250;
const FAB_ROWS_CHUNK_SIZE = 200;
const TOOS_CHUNK_SIZE = 350;
const NOTES_CHUNK_SIZE = 50;
const REF_ROWS_CHUNK_SIZE = 80;
const MAX_BATCH_OPS = 25;

interface ChunkCounts {
  skus: number;
  fabRows: number;
  toosBase: number;
  notes: number;
  refLista: number;
  refCad0111: number;
  hectoCount: number;
  listaCount: number;
}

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
  chunkCounts: ChunkCounts;
  isDemo: boolean;
  updatedAt: string;
  updatedBy: string;
  updatedByMatricula?: string;
}

const EMPTY_COUNTS: ChunkCounts = {
  skus: 0,
  fabRows: 0,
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
}

async function commitBatchedOps(ops: PendingOp[]): Promise<void> {
  if (!ops.length) return;
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const slice = ops.slice(i, i + MAX_BATCH_OPS);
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

function appendChunkedWriteOps<T>(
  ops: PendingOp[],
  prefix: string,
  kind: string,
  items: T[],
  chunkSize: number,
  prevChunkCount: number,
  editorOnly: boolean,
  updatedAt: string
): number {
  const chunks = chunkArray(items, chunkSize);
  chunks.forEach((chunk, idx) => {
    ops.push({
      type: 'set',
      ref: doc(db, SECTIONS_COL, `${prefix}_${idx}`),
      data: {
        kind,
        editorOnly,
        chunkIndex: idx,
        items: sanitizeForFirestore(chunk),
        updatedAt,
      },
    });
  });
  for (let idx = chunks.length; idx < prevChunkCount; idx++) {
    ops.push({
      type: 'delete',
      ref: doc(db, SECTIONS_COL, `${prefix}_${idx}`),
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
      chunkCounts: { ...EMPTY_COUNTS, ...(d.chunkCounts || {}) },
      isDemo: Boolean(d.isDemo),
      updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : '',
      updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : '',
      updatedByMatricula: typeof d.updatedByMatricula === 'string' ? d.updatedByMatricula : '',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, SUMMARY_DOC_PATH);
  }
}

export async function fetchWorkspaceFromFirestore(role: UserRole): Promise<WorkspaceSnapshot> {
  const summary = await fetchSummaryDoc();
  if (!summary || !summary.updatedAt) {
    return emptyWorkspaceSnapshot('empty');
  }

  const canSeeRefs = role === 'editor' || role === 'admin';
  let docsMap = new Map<string, Record<string, unknown>>();
  try {
    const q = query(collection(db, SECTIONS_COL), limit(1200));
    const snap = await getDocs(q);
    docsMap = new Map(snap.docs.map((d) => [d.id, d.data() as Record<string, unknown>]));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, SECTIONS_COL);
  }

  const readChunks = <T>(prefix: string, count: number): T[] => {
    const out: T[] = [];
    for (let i = 0; i < count; i++) {
      const d = docsMap.get(`${prefix}_${i}`);
      if (d && Array.isArray(d.items)) {
        out.push(...(d.items as T[]));
      }
    }
    return out;
  };

  const skus = readChunks<SkuItem>('skus', summary.chunkCounts.skus);
  const dadosFab = readChunks<FabricaItem>('fabrica_rows', summary.chunkCounts.fabRows);
  const fabMetaDoc = docsMap.get('fabrica_meta')?.data as Partial<FabricaProcessed> | undefined;
  const fabrica: FabricaProcessed = {
    dadosFab,
    fabOrigens: Array.isArray(fabMetaDoc?.fabOrigens) ? fabMetaDoc.fabOrigens : [],
    fabMapC: (fabMetaDoc?.fabMapC as FabricaProcessed['fabMapC']) ?? {},
    fabSkuInfo: (fabMetaDoc?.fabSkuInfo as FabricaProcessed['fabSkuInfo']) ?? {},
    fabRowMap: rebuildFabRowMap(dadosFab),
    fabMsg: typeof fabMetaDoc?.fabMsg === 'string' ? fabMetaDoc.fabMsg : summary.fabMsg,
  };

  const prodDoc = docsMap.get('prod_map')?.data as
    | { prodMap?: Record<string, ProductionEntry[]> }
    | undefined;
  const prodMap = prodDoc?.prodMap ?? {};

  const toosBaseRows = readChunks<ToosBaseRow>('toos_base', summary.chunkCounts.toosBase);
  const toosOvDoc = docsMap.get('toos_overrides')?.data as
    | { overrides?: Record<number, string> }
    | undefined;
  const toosDemOverrides = toosOvDoc?.overrides ?? {};

  const notes = readChunks<NoteRecord>('sellin_notes', summary.chunkCounts.notes);
  const hectoRaw = readChunks<{ key: string } & HectoEntry>('sellin_hecto', summary.chunkCounts.hectoCount ?? 0);
  const hecto: Record<string, HectoEntry> = {};
  for (const item of hectoRaw) {
    const { key, ...rest } = item;
    hecto[key] = rest;
  }

  const listaRaw = readChunks<{ key: string } & ListaEntry>('sellin_lista', summary.chunkCounts.listaCount ?? 0);
  const lista: Record<string, ListaEntry> = {};
  for (const item of listaRaw) {
    const { key, ...rest } = item;
    lista[key] = rest;
  }

  const metasDoc = docsMap.get('metas');
  const metas = Array.isArray(metasDoc?.items) ? (metasDoc.items as SellInMeta[]) : [];

  let savedLista: SavedReferenceReport | null = null;
  let savedCad: SavedReferenceReport | null = null;
  if (canSeeRefs) {
    const readSavedRef = (
      kind: SavedReferenceKind,
      metaKey: string,
      prefix: string,
      count: number
    ): SavedReferenceReport | null => {
      const meta = docsMap.get(metaKey)?.data as Partial<SavedRefSummary> | undefined;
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
    savedLista = readSavedRef(
      'lista',
      'saved_ref_lista_meta',
      'saved_ref_lista',
      summary.chunkCounts.refLista
    );
    savedCad = readSavedRef(
      'cad0111',
      'saved_ref_cad0111_meta',
      'saved_ref_cad0111',
      summary.chunkCounts.refCad0111
    );
  }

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
    savedRefs: canSeeRefs ? { lista: savedLista, cad0111: savedCad } : undefined,
    savedRefsMeta: summary.savedRefsMeta,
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
}

export async function saveWorkspaceToFirestore(
  patch: Partial<WorkspaceSnapshot>,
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
    ops.push({
      type: 'set',
      ref: doc(db, SECTIONS_COL, 'fabrica_meta'),
      data: {
        kind: 'fabrica_meta',
        editorOnly: false,
        data: sanitizeForFirestore({
          fabOrigens: patch.fabrica.fabOrigens,
          fabMapC: patch.fabrica.fabMapC,
          fabSkuInfo: patch.fabrica.fabSkuInfo,
          fabMsg: patch.fabrica.fabMsg,
        }),
        updatedAt: nowIso,
      },
    });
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
    ops.push({
      type: 'set',
      ref: doc(db, SECTIONS_COL, 'prod_map'),
      data: {
        kind: 'prod_map',
        editorOnly: false,
        data: sanitizeForFirestore({ prodMap: patch.prodMap }),
        updatedAt: nowIso,
      },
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
    ops.push({
      type: 'set',
      ref: doc(db, SECTIONS_COL, 'toos_overrides'),
      data: {
        kind: 'toos_overrides',
        editorOnly: false,
        data: sanitizeForFirestore({ overrides: patch.toosDemOverrides }),
        updatedAt: nowIso,
      },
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
      150,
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
      150,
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
    });
  }

  if (patch.metas !== undefined) {
    ops.push({
      type: 'set',
      ref: doc(db, SECTIONS_COL, 'metas'),
      data: {
        kind: 'metas',
        editorOnly: false,
        items: sanitizeForFirestore(patch.metas),
        updatedAt: nowIso,
      },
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
        ops.push({
          type: 'set',
          ref: doc(db, SECTIONS_COL, 'saved_ref_lista_meta'),
          data: {
            kind: 'saved_ref_lista_meta',
            editorOnly: true,
            data: sanitizeForFirestore(summarizeRef(refLista)),
            updatedAt: nowIso,
          },
        });
        nextCounts.refLista = appendChunkedWriteOps(
          ops,
          'saved_ref_lista',
          'saved_ref_lista',
          refLista.rows,
          REF_ROWS_CHUNK_SIZE,
          prevCounts.refLista,
          true,
          nowIso
        );
      } else {
        ops.push({ type: 'delete', ref: doc(db, SECTIONS_COL, 'saved_ref_lista_meta') });
        nextCounts.refLista = appendChunkedWriteOps(
          ops,
          'saved_ref_lista',
          'saved_ref_lista',
          [],
          REF_ROWS_CHUNK_SIZE,
          prevCounts.refLista,
          true,
          nowIso
        );
      }
    }

    if (patch.savedRefs.cad0111 !== undefined) {
      const refCad = patch.savedRefs.cad0111;
      if (refCad) {
        ops.push({
          type: 'set',
          ref: doc(db, SECTIONS_COL, 'saved_ref_cad0111_meta'),
          data: {
            kind: 'saved_ref_cad0111_meta',
            editorOnly: true,
            data: sanitizeForFirestore(summarizeRef(refCad)),
            updatedAt: nowIso,
          },
        });
        nextCounts.refCad0111 = appendChunkedWriteOps(
          ops,
          'saved_ref_cad0111',
          'saved_ref_cad0111',
          refCad.rows,
          REF_ROWS_CHUNK_SIZE,
          prevCounts.refCad0111,
          true,
          nowIso
        );
      } else {
        ops.push({ type: 'delete', ref: doc(db, SECTIONS_COL, 'saved_ref_cad0111_meta') });
        nextCounts.refCad0111 = appendChunkedWriteOps(
          ops,
          'saved_ref_cad0111',
          'saved_ref_cad0111',
          [],
          REF_ROWS_CHUNK_SIZE,
          prevCounts.refCad0111,
          true,
          nowIso
        );
      }
    }
  }

  const versionId = 'v_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
  const isDemoVal = patch.isDemo !== undefined ? patch.isDemo : existing?.isDemo ?? false;
  const hasOperationalData = Boolean(
    isDemoVal ||
    nextCounts.skus > 0 ||
    nextCounts.toosBase > 0 ||
    nextCounts.notes > 0
  );
  const status: 'active' | 'expired' | 'empty' = hasOperationalData ? 'active' : 'empty';
  const expiresAt = '';

  const nextSummary: SummaryDocData = {
    versionId,
    status,
    expiresAt,
    prodMsg: (patch.prodMsg ?? existing?.prodMsg ?? '').slice(0, 500),
    fabMsg: (patch.fabrica?.fabMsg ?? existing?.fabMsg ?? '').slice(0, 500),
    noteFiles: sanitizeForFirestore(patch.noteFiles ?? existing?.noteFiles ?? []),
    savedRefsMeta: sanitizeForFirestore(nextSavedRefsMeta),
    chunkCounts: nextCounts,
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
  };
}

export async function clearDailyWorkspaceInFirestore(
  actor: Pick<UserProfile, 'name' | 'matricula'>,
  hecto: Record<string, HectoEntry>,
  lista: Record<string, ListaEntry>
): Promise<SaveWorkspaceResult> {
  return saveWorkspaceToFirestore(
    {
      skus: [],
      fabrica: EMPTY_FABRICA,
      prodMap: {},
      prodMsg: '',
      toosBaseRows: [],
      notes: [],
      noteFiles: [],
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
        chunkCounts: { ...EMPTY_COUNTS, ...(d.chunkCounts || {}) },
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
