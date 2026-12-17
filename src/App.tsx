import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  Clock,
  DollarSign,
  Eye,
  Factory,
  LogOut,
  Menu,
  PackagePlus,
  RefreshCw,
  Target,
  Trash2,
  TrendingUp,
  Truck,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { PAU_BRASIL_LOGO } from './assets/pauBrasilLogo';
import {
  AuthStatusResponse,
  DailyReportKind,
  DailyReportsMetaMap,
  FabricaProcessed,
  HectoEntry,
  ListaEntry,
  NoteFileMeta,
  NoteRecord,
  ProductionEntry,
  PuxadaDocument,
  PuxadaReportOrder,
  SavedDailyReportPayload,
  SavedDailyReportsData,
  SavedReferenceKind,
  SavedReferenceReport,
  SectionId,
  SellInMeta,
  SkuItem,
  TempPuxadaState,
  ToosBaseRow,
  UserProfile,
  UserRole,
  WorkspaceMeta,
  WorkspaceSnapshot,
} from './types/dashboard';
import { acharColuna, cnCategory, dataBR, diasUteisAteHoje, fmt, formatDateTimePartsBR } from './utils/formatters';
import {
  processFabricaData,
  processProducaoData,
  processStockData,
} from './utils/stockProcessor';
import {
  detectSellInFileKind,
  emptyRestrictions,
  parseHectoRows,
  parseListaRows,
  parseNoteRows,
} from './utils/sellInProcessor';
import {
  readEntregaDiaFromFile,
  readRawRowsFromFile,
  readSpreadsheetFile,
  readTransitoRows,
  rowsFromWorkbook,
} from './utils/excelIo';
import { extractCad0111Rows, extractListaProdutosRows } from './utils/referenceStorage';
import { processToosData } from './utils/toosProcessor';
import { buildDemoDataset } from './utils/demoData';
import {
  ALL_DAILY_REPORT_KINDS,
  removeSellInFileEntry,
  REQUIRED_DAILY_KINDS,
} from './utils/incrementalImport';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, formatFirebaseErrorForUi } from './firebase';
import {
  checkBootstrapStatus,
  fetchUserProfile,
  logoutFirebaseUser,
} from './services/firebaseAuthService';
import {
  clearDailyWorkspaceInFirestore,
  fetchDailyReportsFromFirestore,
  fetchWorkspaceFromFirestore,
  getWorkspaceTtlRemaining,
  saveWorkspaceToFirestore,
  SaveWorkspacePatch,
  subscribeToWorkspaceSummary,
} from './services/firebaseWorkspaceService';
import { AuthGateView } from './components/AuthGateView';
import { ImportFilesState, ImportModal } from './components/ImportModal';
import { StockCentralView } from './components/StockCentralView';
import { StockCostView } from './components/StockCostView';
import { StockFactoryView } from './components/StockFactoryView';
import { ToosView } from './components/ToosView';
import { PuxadaScheduleView } from './components/PuxadaScheduleView';
import { SellInPanelView } from './components/SellInPanelView';
import { SellInMetasView } from './components/SellInMetasView';
import { SellInProductDimKey } from './components/SellInSharedFilters';
import { UserManagementModal } from './components/UserManagementModal';
import {
  clearTempPuxadaState,
  loadTempPuxadaState,
  saveTempPuxadaState,
} from './utils/puxadaProcessor';
import {
  clearSellInAllFiltersForTab,
  clearSellInProductFiltersForTab,
  clearStockFilterForTab,
  createInitialSellInFiltersByTab,
  createInitialStockFiltersByTab,
  SellInFilterTabId,
  SellInTabFilters,
  StockFilterTabId,
  updateSellInFabForTab,
  updateSellInProductFilterForTab,
  updateStockFilterForTab,
} from './utils/tabFilters';
import type { StockFilters } from './types/dashboard';

const EMPTY_FABRICA: FabricaProcessed = {
  dadosFab: [],
  fabOrigens: [],
  fabMapC: {},
  fabSkuInfo: {},
  fabRowMap: {},
  fabMsg: '',
};

const EMPTY_FILES: ImportFilesState = {
  fileEstoque: null,
  fileVendas: null,
  fileSaida: null,
  fileTransito: null,
  fileCusto: null,
  fileMalha: null,
  fileCDD: null,
  fileProducao: null,
  fileDemanda: null,
  sellInNotes: [],
};

const SECTION_TITLES: Record<SectionId, { group: string; title: string }> = {
  'estoque-central': { group: 'Gestão de Estoque', title: 'Estoque central' },
  'estoque-custo': { group: 'Gestão de Estoque', title: 'Custo de estoque' },
  'estoque-fabrica': { group: 'Gestão de Estoque', title: 'Estoque fábrica' },
  'estoque-toos': { group: 'Gestão de Estoque', title: 'Ressuprimento (TOOS)' },
  'programacao-puxada': { group: 'Gestão de Estoque', title: 'Programação de puxada' },
  'sellin-painel': { group: 'Sell-In & Metas', title: 'Painel Sell-In' },
  'sellin-metas': { group: 'Sell-In & Metas', title: 'Metas de Sell-In' },
};

const ROLE_BADGE: Record<UserRole, { label: string; cls: string }> = {
  viewer: { label: 'Visualizador', cls: 'status-pill c' },
  editor: { label: 'Atualizador', cls: 'status-pill g' },
  admin: { label: 'Administrador', cls: 'status-pill n' },
};

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      message: formatFirebaseErrorForUi(error, 'Ocorreu um erro ao carregar o painel.'),
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="relative z-[1] min-h-screen grid place-items-center p-6">
          <div className="glass-card-static max-w-md w-full p-6 text-center space-y-3">
            <h2 className="text-lg font-bold text-[#F5F5F7]">Erro na conexão com o Firebase</h2>
            <p className="text-xs text-[#92939E] leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="bt bt-pri mx-auto"
            >
              Tentar novamente
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [section, setSection] = useState<SectionId>('estoque-central');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [usersModalOpen, setUsersModalOpen] = useState(false);

  // Firebase Auth & Role State
  const [authChecking, setAuthChecking] = useState(true);
  const [initError, setInitError] = useState('');
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse>({
    initialized: true,
  });
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [syncingWorkspace, setSyncingWorkspace] = useState(false);
  const [workspaceLoadError, setWorkspaceLoadError] = useState<string | null>(null);
  const [hasRemoteUpdate, setHasRemoteUpdate] = useState(false);
  const [workspaceMeta, setWorkspaceMeta] = useState<WorkspaceMeta>({
    versionId: '',
    updatedAt: '',
    expiresAt: '',
    status: 'empty',
    updatedBy: '',
    updatedByMatricula: '',
    savedRefsMeta: { lista: null, cad0111: null },
    dailyReportsMeta: {},
  });

  const [ttlInfo, setTtlInfo] = useState<{
    isExpired: boolean;
    hours: number;
    minutes: number;
    totalSeconds: number;
    text: string;
  }>({ isExpired: false, hours: 0, minutes: 0, totalSeconds: 0, text: '–' });

  useEffect(() => {
    const updateTtl = () => {
      setTtlInfo(getWorkspaceTtlRemaining(workspaceMeta.expiresAt));
    };
    updateTtl();
    const interval = setInterval(updateTtl, 15000);
    return () => clearInterval(interval);
  }, [workspaceMeta.expiresAt]);

  const canEdit = currentUser ? currentUser.role === 'editor' || currentUser.role === 'admin' : false;
  const isAdmin = currentUser?.role === 'admin';

  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  // Stock State
  const [skus, setSkus] = useState<SkuItem[]>([]);
  const [fabrica, setFabrica] = useState<FabricaProcessed>(EMPTY_FABRICA);
  const [prodMap, setProdMap] = useState<Record<string, ProductionEntry[]>>({});
  const [prodMsg, setProdMsg] = useState('');
  const [stockFiltersByTab, setStockFiltersByTab] = useState<
    Record<StockFilterTabId, StockFilters>
  >(createInitialStockFiltersByTab);
  const [toosBaseRows, setToosBaseRows] = useState<ToosBaseRow[]>([]);
  const [toosDemOverrides, setToosDemOverrides] = useState<Record<number, string>>({});
  const [tempPuxadaState, setTempPuxadaState] = useState<TempPuxadaState>(() =>
    loadTempPuxadaState()
  );

  const updateTempPuxadaState = useCallback(
    (updater: (prev: TempPuxadaState) => TempPuxadaState) => {
      setTempPuxadaState((prev) => {
        const next = updater(prev);
        saveTempPuxadaState(next);
        return next;
      });
    },
    []
  );

  // Sell-In State
  const [notes, setNotes] = useState<NoteRecord[]>([]);
  const [hecto, setHecto] = useState<Record<string, HectoEntry>>({});
  const [lista, setLista] = useState<Record<string, ListaEntry>>({});
  const [noteFiles, setNoteFiles] = useState<NoteFileMeta[]>([]);
  const [sellInFiltersByTab, setSellInFiltersByTab] = useState<
    Record<SellInFilterTabId, SellInTabFilters>
  >(createInitialSellInFiltersByTab);

  // Metas State (persisted in Firestore)
  const [metas, setMetas] = useState<SellInMeta[]>([]);

  const [savedRefs, setSavedRefs] = useState<{
    lista: SavedReferenceReport | null;
    cad0111: SavedReferenceReport | null;
  }>({ lista: null, cad0111: null });

  const activeHecto = useMemo(() => {
    if (savedRefs.cad0111?.rows.length) {
      return parseHectoRows(savedRefs.cad0111.rows);
    }
    return hecto;
  }, [savedRefs.cad0111, hecto]);

  const activeLista = useMemo(() => {
    if (savedRefs.lista?.rows.length) {
      return parseListaRows(savedRefs.lista.rows);
    }
    return lista;
  }, [savedRefs.lista, lista]);

  const [dailyReportsMeta, setDailyReportsMeta] = useState<DailyReportsMetaMap>({});
  const dailyReportsCacheRef = useRef<SavedDailyReportsData>({});
  const [isDemo, setIsDemo] = useState(false);
  const isDemoRef = useRef(false);

  const lastDailyStockRef = useRef<{
    estoque: Record<string, unknown>[];
    vendas: Record<string, unknown>[];
    saida: Record<string, unknown>[];
    transito: Record<string, unknown>[];
    entregaDiaMap: Map<string, number>;
    custoRaw?: unknown[][];
    malha?: Record<string, unknown>[];
    cdd?: Record<string, unknown>[];
    demanda?: Record<string, unknown>[];
  } | null>(null);

  const lastToosInputsRef = useRef<{
    estoque: Record<string, unknown>[];
    saida: Record<string, unknown>[];
    demanda?: Record<string, unknown>[];
  } | null>(null);

  const toosSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Real-time 24-hour TTL expiration: clears daily operational panels automatically while preserving permanent Base Fixa and Metas
  useEffect(() => {
    if (!workspaceMeta.expiresAt || !ttlInfo.isExpired) return;
    if (workspaceMeta.status === 'expired') return;
    dailyReportsCacheRef.current = {};
    lastDailyStockRef.current = null;
    lastToosInputsRef.current = null;
    isDemoRef.current = false;
    setIsDemo(false);
    setSkus([]);
    setFabrica(EMPTY_FABRICA);
    setProdMap({});
    setProdMsg('');
    setToosBaseRows([]);
    setNotes([]);
    setNoteFiles([]);
    setDailyReportsMeta({});
    setWorkspaceMeta((prev) => ({
      ...prev,
      status: 'expired',
      dailyReportsMeta: {},
    }));
  }, [ttlInfo.isExpired, workspaceMeta.expiresAt, workspaceMeta.status]);

  const applyWorkspaceSnapshot = useCallback(
    (snap: WorkspaceSnapshot, _userRole: UserRole) => {
      dailyReportsCacheRef.current = {};
      lastDailyStockRef.current = null;
      lastToosInputsRef.current = null;
      const normalizedSkus = (snap.skus || []).map((x) => {
        const custo = Math.round((Number(x.custo) || 0) * 100) / 100;
        const valorDisp = Math.round((Number(x.disponivel) || 0) * custo * 100) / 100;
        const valorVendaDia = Math.round((Number(x.vendaMedia) || 0) * custo * 100) / 100;
        return {
          ...x,
          custo,
          valorDisp,
          valorVendaDia,
        };
      });
      setSkus(normalizedSkus);
      setFabrica(snap.fabrica?.dadosFab ? snap.fabrica : EMPTY_FABRICA);
      setProdMap(snap.prodMap || {});
      setProdMsg(snap.prodMsg || '');
      setToosBaseRows(snap.toosBaseRows || []);
      setToosDemOverrides(snap.toosDemOverrides || {});
      setNotes(snap.notes || []);
      setNoteFiles(snap.noteFiles || []);
      setMetas(
        (snap.metas || []).map((m) => ({
          ...m,
          f: { ...emptyRestrictions(), ...(m.f || {}) },
        }))
      );
      const demoFlag = Boolean(snap.isDemo);
      isDemoRef.current = demoFlag;
      setIsDemo(demoFlag);
      setHasRemoteUpdate(false);
      setDailyReportsMeta(snap.dailyReportsMeta || {});
      setWorkspaceMeta({
        versionId: snap.versionId || '',
        updatedAt: snap.updatedAt || '',
        expiresAt: snap.expiresAt || '',
        status: snap.status || (snap.updatedAt ? 'active' : 'empty'),
        updatedBy: snap.updatedBy || '',
        updatedByMatricula: '',
        savedRefsMeta: snap.savedRefsMeta || { lista: null, cad0111: null },
        dailyReportsMeta: snap.dailyReportsMeta || {},
      });

      const nextLista = snap.savedRefs?.lista ?? null;
      const nextCad = snap.savedRefs?.cad0111 ?? null;
      setSavedRefs({ lista: nextLista, cad0111: nextCad });
      setHecto(
        nextCad?.rows.length
          ? parseHectoRows(nextCad.rows)
          : Object.keys(snap.hecto || {}).length
          ? snap.hecto
          : {}
      );
      setLista(
        nextLista?.rows.length
          ? parseListaRows(nextLista.rows)
          : Object.keys(snap.lista || {}).length
          ? snap.lista
          : {}
      );
    },
    []
  );

  const loadSharedWorkspace = useCallback(
    async (user: UserProfile, notifyOnRefresh = false) => {
      setSyncingWorkspace(true);
      setWorkspaceLoadError(null);
      try {
        const snap = await fetchWorkspaceFromFirestore(user.role);
        applyWorkspaceSnapshot(snap, user.role);
        setWorkspaceLoadError(null);
        if (notifyOnRefresh) {
          showToast('Painel sincronizado com o banco de dados.');
        }
      } catch (e) {
        console.error('Erro ao sincronizar base de dados compartilhada:', e);
        const errMsg = formatFirebaseErrorForUi(e, 'Erro ao carregar dados do Firebase.');
        setWorkspaceLoadError(errMsg);
        if (notifyOnRefresh) {
          showToast(errMsg);
        }
      } finally {
        setSyncingWorkspace(false);
      }
    },
    [applyWorkspaceSnapshot]
  );

  useEffect(() => {
    let active = true;

    const isAutostart =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autostart') === '1';

    if (isAutostart) {
      const demoUser: UserProfile = {
        id: 'demo-autostart',
        name: 'Usuário Demonstração',
        matricula: 'DEMO',
        role: 'editor',
        active: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const demo = buildDemoDataset();
      setSkus(demo.skus);
      setFabrica(demo.fabrica);
      setProdMap(demo.prodMap);
      setNotes(demo.notes);
      setHecto(demo.hecto);
      setLista(demo.lista);
      setMetas(demo.metas);
      setToosBaseRows(demo.toosRows);
      setIsDemo(true);
      setCurrentUser(demoUser);
      setAuthChecking(false);
      return () => {
        active = false;
      };
    }

    const statusPromise = Promise.race([
      checkBootstrapStatus().then((st) => ({ ok: true as const, st })),
      new Promise<{ ok: false; timedOut: true }>((resolve) =>
        setTimeout(() => resolve({ ok: false, timedOut: true }), 3500)
      ),
    ])
      .then((res) => {
        if (!active) return;
        if (res.ok) {
          setAuthStatus(res.st);
          setInitError('');
        } else {
          setInitError(
            'Não foi possível confirmar o Firestore do projeto gestao-de-estoques-21c31. Verifique se o Firestore Database foi criado e se as regras foram publicadas.'
          );
        }
      })
      .catch((err) => {
        if (active) {
          setInitError(
            formatFirebaseErrorForUi(
              err,
              'Verifique se o Firestore e o Authentication estão habilitados no projeto Firebase.'
            )
          );
        }
      });

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      if (!fbUser) {
        await statusPromise;
        if (!active) return;
        setCurrentUser(null);
        setAuthChecking(false);
        return;
      }
      try {
        const profile = await fetchUserProfile(fbUser.uid);
        if (!active) return;
        if (profile && profile.active) {
          setCurrentUser(profile);
          setAuthStatus({ initialized: true });
          void loadSharedWorkspace(profile);
        } else {
          setCurrentUser(null);
        }
      } catch (err) {
        if (active) {
          setInitError(formatFirebaseErrorForUi(err, 'Erro ao carregar perfil no Firebase.'));
          setCurrentUser(null);
        }
      } finally {
        if (active) setAuthChecking(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadSharedWorkspace]);

  const workspaceUpdatedAtRef = useRef('');
  const currentVersionIdRef = useRef('');
  const isSyncingRef = useRef(false);

  useEffect(() => {
    workspaceUpdatedAtRef.current = workspaceMeta.updatedAt;
    currentVersionIdRef.current = workspaceMeta.versionId;
  }, [workspaceMeta.updatedAt, workspaceMeta.versionId]);

  useEffect(() => {
    if (!currentUser) return;
    const unsub = subscribeToWorkspaceSummary((summary) => {
      if (!summary) return;
      const remoteVersion = summary.versionId || summary.updatedAt;
      const localVersion = currentVersionIdRef.current || workspaceUpdatedAtRef.current;
      if (remoteVersion && remoteVersion !== localVersion) {
        if (!isSyncingRef.current) {
          void loadSharedWorkspace(currentUser, false);
        }
      }
    });
    return unsub;
  }, [currentUser?.id, loadSharedWorkspace]);

  const syncToServer = useCallback(
    async (patch: SaveWorkspacePatch) => {
      if (!currentUser || !canEdit) return null;
      isSyncingRef.current = true;
      try {
        const saved = await saveWorkspaceToFirestore(patch, currentUser);
        setHasRemoteUpdate(false);
        setDailyReportsMeta(saved.dailyReportsMeta);
        setWorkspaceMeta({
          versionId: saved.versionId,
          status: saved.status,
          expiresAt: saved.expiresAt,
          updatedAt: saved.updatedAt,
          updatedBy: saved.updatedBy,
          updatedByMatricula: saved.updatedByMatricula,
          savedRefsMeta: saved.savedRefsMeta,
          dailyReportsMeta: saved.dailyReportsMeta,
        });
        return saved;
      } finally {
        setTimeout(() => {
          isSyncingRef.current = false;
        }, 1200);
      }
    },
    [currentUser, canEdit]
  );

  const ensureDailyReportsLoaded = useCallback(
    async (kinds: DailyReportKind[] = ALL_DAILY_REPORT_KINDS): Promise<SavedDailyReportsData> => {
      const missing = kinds.filter(
        (k) => Boolean(dailyReportsMeta[k]) && dailyReportsCacheRef.current[k] === undefined
      );
      if (missing.length > 0) {
        const fetched = await fetchDailyReportsFromFirestore(missing);
        dailyReportsCacheRef.current = {
          ...dailyReportsCacheRef.current,
          ...fetched,
        };
      }
      return dailyReportsCacheRef.current;
    },
    [dailyReportsMeta]
  );

  const fabBackfilledVersionRef = useRef('');
  useEffect(() => {
    if (isDemo || !currentUser || !skus.length) return;
    if (!fabrica.fabMsg || (fabrica.ignoradosList && fabrica.ignoradosList.length > 0)) return;
    if (!dailyReportsMeta.malha || !dailyReportsMeta.cdd) return;
    const vKey = workspaceMeta.versionId || workspaceMeta.updatedAt || 'loaded';
    if (fabBackfilledVersionRef.current === vKey) return;
    fabBackfilledVersionRef.current = vKey;

    let cancelled = false;
    void (async () => {
      try {
        const cache = await ensureDailyReportsLoaded(['malha', 'cdd']);
        if (cancelled) return;
        const malhaRows = cache.malha?.rows;
        const cddRows = cache.cdd?.rows;
        if (!malhaRows?.length || !cddRows?.length) return;
        const recomputed = processFabricaData(skus, malhaRows, cddRows, {
          produtosAll: savedRefs.lista?.rows,
          cadProdutos: savedRefs.cad0111?.rows,
        });
        setFabrica(recomputed);
      } catch (e) {
        console.warn('Falha ao detalhar itens ignorados da Malha:', e);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    isDemo,
    currentUser,
    skus,
    fabrica.fabMsg,
    fabrica.ignoradosList,
    dailyReportsMeta.malha,
    dailyReportsMeta.cdd,
    workspaceMeta.versionId,
    workspaceMeta.updatedAt,
    savedRefs.lista,
    savedRefs.cad0111,
    ensureDailyReportsLoaded,
  ]);

  // Import Modal Files & Status
  const [files, setFiles] = useState<ImportFilesState>(EMPTY_FILES);
  const [stockStatus, setStockStatus] = useState<{ text: string; type: 'idle' | 'ok' | 'err' }>({
    text: 'Selecione os 4 relatórios diários de estoque.',
    type: 'idle',
  });
  const [sellInStatus, setSellInStatus] = useState<{
    text: string;
    type: 'idle' | 'ok' | 'err';
  }>({
    text: 'Selecione os arquivos 03.02.37 para processar.',
    type: 'idle',
  });

  // Toast with optional undo
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const showToast = (text: string, undo?: () => void) => {
    setToast({ text, undo });
  };
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  // Derived filter options for stock
  const stockFilterOptions = useMemo(() => {
    const uniq = (arr: string[]) =>
      [...new Set(arr.filter((v) => v !== ''))].sort((a, b) => a.localeCompare(b));
    return {
      embalagem: uniq(skus.map((x) => x.embalagem)),
      marca: uniq(skus.map((x) => x.marca)),
      grupo: uniq(skus.map((x) => x.grupo)),
      categoria: uniq(skus.map((x) => x.categoria)),
      diasEst: [...new Set(skus.map((x) => String(Math.round(x.diasEst))))].sort(
        (a, b) => Number(a) - Number(b)
      ),
      fabrica: fabrica.fabOrigens.map((o) => o.nome),
    };
  }, [skus, fabrica.fabOrigens]);

  const recomputeStockWithRefs = (
    produtosRows: Record<string, unknown>[],
    cadRows: Record<string, unknown>[]
  ) => {
    const daily = lastDailyStockRef.current;
    if (daily && produtosRows.length && cadRows.length) {
      const diasUteis = diasUteisAteHoje();
      const processedSkus = processStockData({
        produtos: produtosRows,
        estoque: daily.estoque,
        vendas: daily.vendas,
        saida: daily.saida,
        transito: daily.transito,
        cadProdutos: cadRows,
        entregaDiaMap: daily.entregaDiaMap,
        custoRaw: daily.custoRaw,
        diasUteis,
      });
      setSkus(processedSkus);
      if (daily.malha && daily.cdd) {
        setFabrica(
          processFabricaData(processedSkus, daily.malha, daily.cdd, {
            produtosAll: produtosRows,
            cadProdutos: cadRows,
          })
        );
      }
      setStockStatus({
        text: `Atualizado: ${processedSkus.length} SKUs ativos · ${diasUteis} dias úteis.`,
        type: 'ok',
      });
    }
    const toosIn = lastToosInputsRef.current;
    if (toosIn && produtosRows.length && cadRows.length) {
      setToosBaseRows(
        processToosData({
          lista: produtosRows,
          cad0111: cadRows,
          estoque: toosIn.estoque,
          saida: toosIn.saida,
          demanda: toosIn.demanda,
        })
      );
    }
  };

  // Handlers: Save / Remove Persistent Reference Reports (Firestore)
  const handlePickReferenceFile = async (kind: SavedReferenceKind, file: File) => {
    if (!canEdit) return;
    const wb = await readSpreadsheetFile(file);
    const rows =
      kind === 'cad0111' ? extractCad0111Rows(wb) : extractListaProdutosRows(wb);

    const report: SavedReferenceReport = {
      kind,
      fileName: file.name,
      updatedAt: new Date().toISOString(),
      rowCount: rows.length,
      rows,
    };

    const nextRefs = {
      lista: kind === 'lista' ? report : savedRefs.lista,
      cad0111: kind === 'cad0111' ? report : savedRefs.cad0111,
    };
    setSavedRefs(nextRefs);

    const nextHecto = kind === 'cad0111' ? parseHectoRows(rows) : hecto;
    const nextLista = kind === 'lista' ? parseListaRows(rows) : lista;
    if (!isDemo) {
      if (kind === 'cad0111') setHecto(nextHecto);
      else setLista(nextLista);
      if ((lastDailyStockRef.current || lastToosInputsRef.current) && nextRefs.lista && nextRefs.cad0111) {
        recomputeStockWithRefs(nextRefs.lista.rows, nextRefs.cad0111.rows);
      }
    }

    await syncToServer({
      savedRefs: nextRefs,
      hecto: nextHecto,
      lista: nextLista,
    });

    const label = kind === 'cad0111' ? '01.11' : 'Lista de produto';
    showToast(`${label} salva (${fmt(rows.length)} registros) no banco de dados.`);
  };

  const handleRemoveReference = async (kind: SavedReferenceKind) => {
    if (!canEdit) return;
    const nextRefs = {
      lista: kind === 'lista' ? null : savedRefs.lista,
      cad0111: kind === 'cad0111' ? null : savedRefs.cad0111,
    };
    setSavedRefs(nextRefs);
    const nextHecto = !isDemo && kind === 'cad0111' ? {} : hecto;
    const nextLista = !isDemo && kind === 'lista' ? {} : lista;
    if (!isDemo) {
      if (kind === 'cad0111') setHecto({});
      else setLista({});
    }
    await syncToServer({
      savedRefs: nextRefs,
      hecto: nextHecto,
      lista: nextLista,
    });
    const label = kind === 'cad0111' ? '01.11' : 'Lista de produto';
    showToast(`${label} removida do banco de dados.`);
  };

  // Helper to compute stock + factory + producao + TOOS from merged raw daily inputs
  const computeAndPublishDailyFromInputs = async (params: {
    merged: SavedDailyReportsData;
    patchToSave: SavedDailyReportsData;
    produtos: Record<string, unknown>[];
    cadProdutos: Record<string, unknown>[];
  }): Promise<{ skuCount: number; toosCount: number }> => {
    const { merged, patchToSave, produtos, cadProdutos } = params;
    const est = merged.estoque;
    const ven = merged.vendas;
    const sai = merged.saida;
    const tra = merged.transito;
    if (!est?.rows || !ven?.rows || !sai?.rows || !tra?.rows) {
      throw new Error(
        'Os 4 relatórios diários (02.05.02, 03.05.09, Saída e Trânsito) precisam estar salvos ou selecionados.'
      );
    }

    const entregaDiaMap = new Map<string, number>(
      Object.entries(est.entregaDiaObj || {})
    );
    const custoRaw = merged.custo?.custoRaw;
    const malhaRows = merged.malha?.rows;
    const cddRows = merged.cdd?.rows;
    const demandaRows = merged.demanda?.rows;
    const producaoRows = merged.producao?.rows;
    const diasUteis = diasUteisAteHoje();

    const processedSkus = processStockData({
      produtos,
      estoque: est.rows,
      vendas: ven.rows,
      saida: sai.rows,
      transito: tra.rows,
      cadProdutos,
      entregaDiaMap,
      custoRaw,
      diasUteis,
    });

    const computedToos = processToosData({
      lista: produtos,
      cad0111: cadProdutos,
      estoque: est.rows,
      saida: sai.rows,
      demanda: demandaRows,
    });

    lastDailyStockRef.current = {
      estoque: est.rows,
      vendas: ven.rows,
      saida: sai.rows,
      transito: tra.rows,
      entregaDiaMap,
      custoRaw,
      malha: malhaRows,
      cdd: cddRows,
      demanda: demandaRows,
    };
    lastToosInputsRef.current = {
      estoque: est.rows,
      saida: sai.rows,
      demanda: demandaRows,
    };

    const nextHecto = parseHectoRows(cadProdutos);
    const nextLista = parseListaRows(produtos);

    let processedFab = EMPTY_FABRICA;
    if (malhaRows && cddRows) {
      processedFab = processFabricaData(processedSkus, malhaRows, cddRows, {
        produtosAll: produtos,
        cadProdutos,
      });
    } else {
      processedFab = {
        ...EMPTY_FABRICA,
        fabMsg:
          'Selecione os arquivos Malha da semana e Painel CDD e processe novamente.',
      };
    }

    let nextProdMap: Record<string, ProductionEntry[]> = {};
    let nextProdMsg = '';
    if (producaoRows) {
      const res = processProducaoData(producaoRows);
      nextProdMap = res.prodMap;
      nextProdMsg = res.prodMsg;
    }

    const wasDemo = isDemoRef.current;

    setStockStatus({
      text: 'Gravando dados centralizados no Firebase Firestore...',
      type: 'idle',
    });

    await syncToServer({
      skus: processedSkus,
      fabrica: processedFab,
      prodMap: nextProdMap,
      prodMsg: nextProdMsg,
      toosBaseRows: computedToos,
      ...(wasDemo ? { notes: [], noteFiles: [] } : {}),
      hecto: nextHecto,
      lista: nextLista,
      dailyReports: patchToSave,
      isDemo: false,
    });

    dailyReportsCacheRef.current = {
      ...dailyReportsCacheRef.current,
      ...patchToSave,
    };
    if (wasDemo) {
      setNotes([]);
      setNoteFiles([]);
    }
    isDemoRef.current = false;
    setIsDemo(false);
    setHecto(nextHecto);
    setLista(nextLista);
    setSkus(processedSkus);
    setFabrica(processedFab);
    setProdMap(nextProdMap);
    setProdMsg(nextProdMsg);
    setToosBaseRows(computedToos);

    return { skuCount: processedSkus.length, toosCount: computedToos.length };
  };

  // Handlers: Process Stock (+ TOOS automatically) incrementally using newly selected + already saved daily reports
  const handleProcessStock = async (): Promise<boolean> => {
    if (!canEdit) return false;
    try {
      setStockStatus({ text: 'Lendo arquivos e consolidando SKUs...', type: 'idle' });
      const {
        fileEstoque,
        fileVendas,
        fileSaida,
        fileTransito,
        fileCusto,
        fileMalha,
        fileCDD,
        fileProducao,
        fileDemanda,
      } = files;

      const produtos = savedRefs.lista?.rows || [];
      const cadProdutos = savedRefs.cad0111?.rows || [];

      if (!produtos.length || !cadProdutos.length) {
        throw new Error('Importe Lista de produto e 01.11 na seção de base fixa.');
      }

      const hasEst = Boolean(fileEstoque || dailyReportsMeta.estoque);
      const hasVen = Boolean(fileVendas || dailyReportsMeta.vendas);
      const hasSai = Boolean(fileSaida || dailyReportsMeta.saida);
      const hasTra = Boolean(fileTransito || dailyReportsMeta.transito);

      if (!hasEst || !hasVen || !hasSai || !hasTra) {
        throw new Error(
          'Os 4 relatórios diários (02.05.02, 03.05.09, Saída e Trânsito) precisam estar salvos ou selecionados.'
        );
      }

      const nowIso = new Date().toISOString();
      const patchToSave: SavedDailyReportsData = {};

      const parseStandard = async (
        kind: DailyReportKind,
        file: File | null,
        reader?: (f: File) => Promise<Record<string, unknown>[]>
      ) => {
        if (!file) return;
        const rows = reader ? await reader(file) : rowsFromWorkbook(await readSpreadsheetFile(file));
        const payload: SavedDailyReportPayload = {
          kind,
          fileName: file.name,
          updatedAt: nowIso,
          rowCount: rows.length,
          rows,
        };
        if (kind === 'estoque') {
          const ecod = rows[0] ? acharColuna(rows[0], ['Produto', 'Cod', 'COD']) : null;
          const entregaDiaMap = ecod
            ? await readEntregaDiaFromFile(file, ecod)
            : new Map<string, number>();
          payload.entregaDiaObj = Object.fromEntries(entregaDiaMap.entries());
        }
        patchToSave[kind] = payload;
      };

      await Promise.all([
        parseStandard('estoque', fileEstoque),
        parseStandard('vendas', fileVendas),
        parseStandard('saida', fileSaida),
        parseStandard('transito', fileTransito, readTransitoRows),
        parseStandard('malha', fileMalha),
        parseStandard('cdd', fileCDD),
        parseStandard('producao', fileProducao),
        parseStandard('demanda', fileDemanda),
        (async () => {
          if (!fileCusto) return;
          const custoRaw = await readRawRowsFromFile(fileCusto);
          patchToSave.custo = {
            kind: 'custo',
            fileName: fileCusto.name,
            updatedAt: nowIso,
            rowCount: custoRaw.length,
            custoRaw,
          };
        })(),
      ]);

      const neededFromFirestore = ALL_DAILY_REPORT_KINDS.filter(
        (k) => patchToSave[k] === undefined && Boolean(dailyReportsMeta[k])
      );
      const savedCache = await ensureDailyReportsLoaded(neededFromFirestore);
      const merged: SavedDailyReportsData = {
        ...savedCache,
        ...patchToSave,
      };

      const { skuCount, toosCount } = await computeAndPublishDailyFromInputs({
        merged,
        patchToSave,
        produtos,
        cadProdutos,
      });

      setFiles((prev) => ({
        ...EMPTY_FILES,
        sellInNotes: prev.sellInNotes,
      }));

      setStockStatus({
        text: `Atualizado no Firebase: ${skuCount} SKUs ativos · ${toosCount} itens TOOS (válido por 24h).`,
        type: 'ok',
      });
      showToast(
        `Estoque (${skuCount} SKUs) e TOOS (${toosCount} itens) salvos no Firebase por 24h.`
      );
      return true;
    } catch (e) {
      const msg = formatFirebaseErrorForUi(e, e instanceof Error ? e.message : String(e));
      setStockStatus({ text: `Erro: ${msg}`, type: 'err' });
      showToast(`Falha na gravação do Firestore: ${msg}`);
      return false;
    }
  };

  // Handlers: Process TOOS Standalone (when only 02.05.02 + Saida + saved refs are ready)
  const handleProcessToosOnly = async (): Promise<boolean> => {
    if (!canEdit) return false;
    try {
      setStockStatus({ text: 'Calculando Ressuprimento TOOS...', type: 'idle' });
      const { fileEstoque, fileSaida, fileDemanda } = files;
      const produtos = savedRefs.lista?.rows || [];
      const cadProdutos = savedRefs.cad0111?.rows || [];

      if (!produtos.length || !cadProdutos.length) {
        throw new Error('Importe Lista de produto e 01.11 na seção de base fixa.');
      }
      if (!(fileEstoque || dailyReportsMeta.estoque) || !(fileSaida || dailyReportsMeta.saida)) {
        throw new Error('Selecione 02.05.02 e Saída do Dia para calcular o TOOS.');
      }

      const nowIso = new Date().toISOString();
      const patchToSave: SavedDailyReportsData = {};

      if (fileEstoque) {
        const rows = rowsFromWorkbook(await readSpreadsheetFile(fileEstoque));
        const ecod = rows[0] ? acharColuna(rows[0], ['Produto', 'Cod', 'COD']) : null;
        const entregaDiaMap = ecod
          ? await readEntregaDiaFromFile(fileEstoque, ecod)
          : new Map<string, number>();
        patchToSave.estoque = {
          kind: 'estoque',
          fileName: fileEstoque.name,
          updatedAt: nowIso,
          rowCount: rows.length,
          rows,
          entregaDiaObj: Object.fromEntries(entregaDiaMap.entries()),
        };
      }
      if (fileSaida) {
        const rows = rowsFromWorkbook(await readSpreadsheetFile(fileSaida));
        patchToSave.saida = {
          kind: 'saida',
          fileName: fileSaida.name,
          updatedAt: nowIso,
          rowCount: rows.length,
          rows,
        };
      }
      if (fileDemanda) {
        const rows = rowsFromWorkbook(await readSpreadsheetFile(fileDemanda));
        patchToSave.demanda = {
          kind: 'demanda',
          fileName: fileDemanda.name,
          updatedAt: nowIso,
          rowCount: rows.length,
          rows,
        };
      }

      const toosKinds: DailyReportKind[] = ['estoque', 'saida', 'demanda'];
      const needed = toosKinds.filter(
        (k) => patchToSave[k] === undefined && Boolean(dailyReportsMeta[k])
      );
      const savedCache = await ensureDailyReportsLoaded(needed);
      const merged: SavedDailyReportsData = {
        ...savedCache,
        ...patchToSave,
      };

      const estRows = merged.estoque?.rows || [];
      const saiRows = merged.saida?.rows || [];
      const demRows = merged.demanda?.rows;

      const computedToos = processToosData({
        lista: produtos,
        cad0111: cadProdutos,
        estoque: estRows,
        saida: saiRows,
        demanda: demRows,
      });

      lastToosInputsRef.current = {
        estoque: estRows,
        saida: saiRows,
        demanda: demRows,
      };

      const wasDemo = isDemoRef.current;

      setStockStatus({
        text: 'Salvando Ressuprimento TOOS no Firebase Firestore...',
        type: 'idle',
      });

      await syncToServer({
        ...(wasDemo
          ? {
              skus: [],
              fabrica: EMPTY_FABRICA,
              prodMap: {},
              notes: [],
              noteFiles: [],
            }
          : {}),
        toosBaseRows: computedToos,
        dailyReports: patchToSave,
        isDemo: false,
      });

      dailyReportsCacheRef.current = {
        ...dailyReportsCacheRef.current,
        ...patchToSave,
      };
      if (wasDemo) {
        setSkus([]);
        setFabrica(EMPTY_FABRICA);
        setProdMap({});
        setNotes([]);
        setNoteFiles([]);
      }
      isDemoRef.current = false;
      setIsDemo(false);
      setToosBaseRows(computedToos);
      setFiles((prev) => ({
        ...prev,
        fileEstoque: null,
        fileSaida: null,
        fileDemanda: null,
      }));

      setStockStatus({
        text: `TOOS atualizado no Firebase: ${computedToos.length} itens calculados (válido por 24h).`,
        type: 'ok',
      });
      showToast(`Ressuprimento TOOS gravado no Firebase: ${computedToos.length} produtos.`);
      return true;
    } catch (e) {
      const msg = formatFirebaseErrorForUi(e, e instanceof Error ? e.message : String(e));
      setStockStatus({ text: `Erro: ${msg}`, type: 'err' });
      showToast(`Falha na gravação do TOOS no Firestore: ${msg}`);
      return false;
    }
  };

  // Remove a single saved daily or complementary report from Firestore and recalculate affected views
  const handleRemoveDailyReport = async (kind: DailyReportKind) => {
    if (!canEdit) return;
    try {
      const fileInputMap: Record<DailyReportKind, keyof ImportFilesState> = {
        estoque: 'fileEstoque',
        vendas: 'fileVendas',
        saida: 'fileSaida',
        transito: 'fileTransito',
        custo: 'fileCusto',
        malha: 'fileMalha',
        cdd: 'fileCDD',
        producao: 'fileProducao',
        demanda: 'fileDemanda',
      };
      setFiles((prev) => ({ ...prev, [fileInputMap[kind]]: null }));

      const needed = ALL_DAILY_REPORT_KINDS.filter(
        (k) => k !== kind && Boolean(dailyReportsMeta[k])
      );
      const savedCache = await ensureDailyReportsLoaded(needed);
      const merged: SavedDailyReportsData = {
        ...savedCache,
        [kind]: null,
      };
      dailyReportsCacheRef.current = merged;

      const produtos = savedRefs.lista?.rows || [];
      const cadProdutos = savedRefs.cad0111?.rows || [];
      const hasAll4 = REQUIRED_DAILY_KINDS.every((k) => Boolean(merged[k]?.rows?.length));

      if (hasAll4 && produtos.length && cadProdutos.length) {
        const { skuCount, toosCount } = await computeAndPublishDailyFromInputs({
          merged,
          patchToSave: { [kind]: null },
          produtos,
          cadProdutos,
        });
        setStockStatus({
          text: `Relatório removido e painel recalculado: ${skuCount} SKUs · ${toosCount} itens TOOS.`,
          type: 'ok',
        });
        showToast('Relatório opcional removido e painéis recalculados.');
        return;
      }

      const patch: SaveWorkspacePatch = {
        dailyReports: { [kind]: null },
        isDemo: false,
      };

      if (REQUIRED_DAILY_KINDS.includes(kind)) {
        patch.skus = [];
        patch.fabrica = EMPTY_FABRICA;
        if (kind === 'estoque' || kind === 'saida') {
          patch.toosBaseRows = [];
        }
        lastDailyStockRef.current = null;
        if (kind === 'estoque' || kind === 'saida') {
          lastToosInputsRef.current = null;
        }
      } else if (kind === 'malha' || kind === 'cdd') {
        patch.fabrica = EMPTY_FABRICA;
      } else if (kind === 'producao') {
        patch.prodMap = {};
        patch.prodMsg = '';
      }

      if (
        (kind === 'demanda' || !REQUIRED_DAILY_KINDS.includes(kind)) &&
        merged.estoque?.rows?.length &&
        merged.saida?.rows?.length &&
        produtos.length &&
        cadProdutos.length
      ) {
        const recomputedToos = processToosData({
          lista: produtos,
          cad0111: cadProdutos,
          estoque: merged.estoque.rows,
          saida: merged.saida.rows,
          demanda: merged.demanda?.rows,
        });
        patch.toosBaseRows = recomputedToos;
        setToosBaseRows(recomputedToos);
      }

      await syncToServer(patch);
      if (patch.skus) setSkus(patch.skus);
      if (patch.fabrica) setFabrica(patch.fabrica);
      if (patch.prodMap) setProdMap(patch.prodMap);
      if (patch.prodMsg !== undefined) setProdMsg(patch.prodMsg);
      if (patch.toosBaseRows) setToosBaseRows(patch.toosBaseRows);

      setStockStatus({
        text: 'Relatório removido. Envie apenas o arquivo substituto para atualizar o painel.',
        type: 'idle',
      });
      showToast('Relatório removido do banco de dados.');
    } catch (e) {
      const msg = formatFirebaseErrorForUi(e, e instanceof Error ? e.message : String(e));
      setStockStatus({ text: `Erro ao remover: ${msg}`, type: 'err' });
      showToast(msg);
    }
  };

  // Handlers: Process Sell-In
  const handleProcessSellIn = async (): Promise<boolean> => {
    if (!canEdit) return false;
    let okCount = 0;
    let errCount = 0;
    let lastErr = '';
    const wasDemo = isDemoRef.current;

    const baseHecto = savedRefs.cad0111?.rows.length
      ? parseHectoRows(savedRefs.cad0111.rows)
      : wasDemo
      ? {}
      : hecto;
    const baseLista = savedRefs.lista?.rows.length
      ? parseListaRows(savedRefs.lista.rows)
      : wasDemo
      ? {}
      : lista;

    const existingNotesCount = wasDemo ? 0 : notes.length;
    const newNotes: NoteRecord[] = [];
    const newFilesMeta: NoteFileMeta[] = [];

    const remainingNotes: File[] = [];
    for (const f of files.sellInNotes) {
      try {
        const obj = await readSpreadsheetFile(f, { cellDates: true });
        const rows = rowsFromWorkbook(obj).map((o) =>
          Object.fromEntries(Object.entries(o).map(([k, v]) => [k.trim(), v]))
        );
        const kind = detectSellInFileKind(rows);
        if (kind !== 'n') {
          throw new Error(`${f.name}: não reconhecido como relatório 03.02.37.`);
        }
        const cleanName =
          f.name
            .replace(/\.[^.]+$/, '')
            .replace(/^03[._-]?02[._-]?37[\s_-]*/i, '')
            .trim() || f.name;
        const parsed = parseNoteRows(rows).map((n) => ({ ...n, sourceFile: cleanName }));
        newNotes.push(...parsed);
        newFilesMeta.push({ name: cleanName, count: parsed.length });
        okCount++;
      } catch (e) {
        errCount++;
        lastErr = e instanceof Error ? e.message : String(e);
        remainingNotes.push(f);
      }
    }

    const finalNotes = wasDemo ? newNotes : [...notes, ...newNotes];
    const finalNoteFiles = wasDemo ? newFilesMeta : [...noteFiles, ...newFilesMeta];

    if (newNotes.length) {
      setSellInStatus({
        text: 'Gravando linhas Sell-In no Firebase Firestore (validade de 24h)...',
        type: 'idle',
      });

      try {
        await syncToServer({
          ...(wasDemo
            ? {
                skus: [],
                fabrica: EMPTY_FABRICA,
                prodMap: {},
                prodMsg: '',
                toosBaseRows: [],
              }
            : {}),
          notes: finalNotes,
          noteFiles: finalNoteFiles,
          hecto: baseHecto,
          lista: baseLista,
          isDemo: false,
        });

        if (wasDemo) {
          setSkus([]);
          setFabrica(EMPTY_FABRICA);
          setProdMap({});
          setProdMsg('');
          setToosBaseRows([]);
          lastDailyStockRef.current = null;
          lastToosInputsRef.current = null;
        }
        setHecto(baseHecto);
        setLista(baseLista);
        setNotes(finalNotes);
        setNoteFiles(finalNoteFiles);
        isDemoRef.current = false;
        setIsDemo(false);
      } catch (err) {
        const msg = formatFirebaseErrorForUi(err, 'Falha ao salvar notas Sell-In no Firestore.');
        setSellInStatus({ text: `Erro: ${msg}`, type: 'err' });
        showToast(msg);
        return false;
      }
    }
    setFiles((prev) => ({
      ...prev,
      sellInNotes: remainingNotes,
    }));

    if (errCount > 0) {
      setSellInStatus({
        text: `${okCount} ok, ${errCount} erro(s): ${lastErr}`,
        type: 'err',
      });
      return false;
    } else {
      setSellInStatus({
        text: `Processado: ${okCount} arquivo(s) · ${existingNotesCount + newNotes.length} linhas de notas.`,
        type: 'ok',
      });
      showToast(`Sell-In publicado com ${existingNotesCount + newNotes.length} linhas (24h).`);
      return true;
    }
  };

  const handleRemoveSellInFile = async (index: number) => {
    if (!canEdit) return;
    const { notes: nextNotes, noteFiles: nextFiles } = removeSellInFileEntry(
      notes,
      noteFiles,
      index
    );
    try {
      await syncToServer({
        notes: nextNotes,
        noteFiles: nextFiles,
        isDemo: false,
      });
      setNotes(nextNotes);
      setNoteFiles(nextFiles);
      setSellInStatus({
        text: nextFiles.length
          ? `${nextFiles.length} arquivo(s) · ${nextNotes.length} linhas de notas.`
          : 'Notas removidas. Base fixa (01.11/Lista) mantida.',
        type: 'idle',
      });
      showToast('Arquivo 03.02.37 removido.');
    } catch (e) {
      showToast(formatFirebaseErrorForUi(e, 'Erro ao remover arquivo Sell-In.'));
    }
  };

  // Clear Daily Data (preserves saved Lista de produto, 01.11, and Metas)
  const handleClearAll = () => {
    if (!canEdit) return;
    const snap = {
      skus,
      fabrica,
      prodMap,
      toosBaseRows,
      notes,
      hecto,
      lista,
      noteFiles,
      isDemo,
      lastDaily: lastDailyStockRef.current,
      lastToos: lastToosInputsRef.current,
      dailyCache: { ...dailyReportsCacheRef.current },
      dailyMeta: { ...dailyReportsMeta },
    };
    const nextHecto = savedRefs.cad0111?.rows.length ? parseHectoRows(savedRefs.cad0111.rows) : {};
    const nextLista = savedRefs.lista?.rows.length ? parseListaRows(savedRefs.lista.rows) : {};
    dailyReportsCacheRef.current = {};
    lastDailyStockRef.current = null;
    lastToosInputsRef.current = null;
    isDemoRef.current = false;
    setDailyReportsMeta({});
    setIsDemo(false);
    setSkus([]);
    setFabrica(EMPTY_FABRICA);
    setProdMap({});
    setProdMsg('');
    setToosBaseRows([]);
    setStockFiltersByTab(createInitialStockFiltersByTab());
    setNotes([]);
    setHecto(nextHecto);
    setLista(nextLista);
    setNoteFiles([]);
    setSellInFiltersByTab(createInitialSellInFiltersByTab());
    setFiles(EMPTY_FILES);
    setStockStatus({
      text: 'Diários limpos. Selecione os relatórios diários de estoque.',
      type: 'idle',
    });
    setSellInStatus({
      text: 'Notas limpas. Base fixa (01.11/Lista) e metas mantidas.',
      type: 'idle',
    });

    if (currentUser) {
      void clearDailyWorkspaceInFirestore(currentUser, nextHecto, nextLista)
        .then((saved) => {
          setHasRemoteUpdate(false);
          setDailyReportsMeta(saved.dailyReportsMeta);
          setWorkspaceMeta({
            versionId: saved.versionId,
            status: saved.status,
            expiresAt: saved.expiresAt,
            updatedAt: saved.updatedAt,
            updatedBy: saved.updatedBy,
            updatedByMatricula: saved.updatedByMatricula,
            savedRefsMeta: saved.savedRefsMeta,
            dailyReportsMeta: saved.dailyReportsMeta,
          });
        })
        .catch((e) => {
          showToast(formatFirebaseErrorForUi(e, 'Erro ao limpar dados no Firebase.'));
        });
    }

    showToast('Relatórios diários limpos (base fixa e metas mantidas).', () => {
      dailyReportsCacheRef.current = snap.dailyCache;
      lastDailyStockRef.current = snap.lastDaily;
      lastToosInputsRef.current = snap.lastToos;
      isDemoRef.current = snap.isDemo;
      setDailyReportsMeta(snap.dailyMeta);
      setIsDemo(snap.isDemo);
      setSkus(snap.skus);
      setFabrica(snap.fabrica);
      setProdMap(snap.prodMap);
      setToosBaseRows(snap.toosBaseRows);
      setNotes(snap.notes);
      setHecto(snap.hecto);
      setLista(snap.lista);
      setNoteFiles(snap.noteFiles);
      void syncToServer({
        skus: snap.skus,
        fabrica: snap.fabrica,
        prodMap: snap.prodMap,
        toosBaseRows: snap.toosBaseRows,
        notes: snap.notes,
        hecto: snap.hecto,
        lista: snap.lista,
        noteFiles: snap.noteFiles,
        dailyReports: snap.dailyCache,
        isDemo: snap.isDemo,
      });
    });
  };

  // Metas CRUD
  const handleSaveMeta = (meta: SellInMeta) => {
    if (!canEdit) return;
    setMetas((prev) => {
      const idx = prev.findIndex((x) => x.id === meta.id);
      const next =
        idx >= 0 ? prev.map((x, i) => (i === idx ? meta : x)) : [...prev, meta];
      void syncToServer({ metas: next });
      return next;
    });
  };

  const handleDuplicateMeta = (meta: SellInMeta) => {
    if (!canEdit) return;
    const copy: SellInMeta = {
      ...JSON.parse(JSON.stringify(meta)),
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: `${meta.name} (cópia)`,
    };
    setMetas((prev) => {
      const next = [...prev, copy];
      void syncToServer({ metas: next });
      return next;
    });
    showToast('Meta duplicada.');
  };

  const handleDeleteMeta = (meta: SellInMeta) => {
    if (!canEdit) return;
    const idx = metas.findIndex((x) => x.id === meta.id);
    const nextList = metas.filter((x) => x.id !== meta.id);
    setMetas(nextList);
    void syncToServer({ metas: nextList });
    showToast(`Meta "${meta.name}" excluída.`, () => {
      setMetas((prev) => {
        const restored = [...prev];
        restored.splice(Math.min(idx, restored.length), 0, meta);
        void syncToServer({ metas: restored });
        return restored;
      });
    });
  };

  const handleImportMetas = (imported: SellInMeta[]): number => {
    if (!canEdit) return 0;
    const existingIds = new Set(metas.map((m) => m.id));
    const prepared = imported.map((m) => ({
      ...m,
      id: existingIds.has(m.id)
        ? Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
        : m.id,
      f: { ...emptyRestrictions(), ...m.f },
    }));
    const nextList = [...metas, ...prepared];
    setMetas(nextList);
    void syncToServer({ metas: nextList });
    return prepared.length;
  };

  const handleLogout = async () => {
    if (toosSyncTimerRef.current) clearTimeout(toosSyncTimerRef.current);
    try {
      await logoutFirebaseUser();
    } catch {
      // ignore
    }
    setCurrentUser(null);
    setImportOpen(false);
    setUsersModalOpen(false);
    setHasRemoteUpdate(false);
    setSkus([]);
    setFabrica(EMPTY_FABRICA);
    setProdMap({});
    setProdMsg('');
    setToosBaseRows([]);
    setToosDemOverrides({});
    setMetas([]);
    setNotes([]);
    setNoteFiles([]);
    setHecto({});
    setLista({});
    setSavedRefs({ lista: null, cad0111: null });
    setDailyReportsMeta({});
    setStockFiltersByTab(createInitialStockFiltersByTab());
    setSellInFiltersByTab(createInitialSellInFiltersByTab());
    dailyReportsCacheRef.current = {};
    void checkBootstrapStatus().then(setAuthStatus).catch(() => {});
  };

  const navGroups: {
    group: string;
    items: { id: SectionId; label: string; icon: React.ReactNode }[];
  }[] = [
    {
      group: 'Gestão de Estoque',
      items: [
        {
          id: 'estoque-central',
          label: 'Estoque central',
          icon: <Boxes className="w-[18px] h-[18px] shrink-0" />,
        },
        {
          id: 'estoque-custo',
          label: 'Custo de estoque',
          icon: <DollarSign className="w-[18px] h-[18px] shrink-0" />,
        },
        {
          id: 'estoque-fabrica',
          label: 'Estoque fábrica',
          icon: <Factory className="w-[18px] h-[18px] shrink-0" />,
        },
        {
          id: 'estoque-toos',
          label: 'Ressuprimento TOOS',
          icon: <PackagePlus className="w-[18px] h-[18px] shrink-0" />,
        },
        {
          id: 'programacao-puxada',
          label: 'Programação de puxada',
          icon: <Truck className="w-[18px] h-[18px] shrink-0" />,
        },
      ],
    },
    {
      group: 'Sell-In & Metas',
      items: [
        {
          id: 'sellin-painel',
          label: 'Painel Sell-In',
          icon: <TrendingUp className="w-[18px] h-[18px] shrink-0" />,
        },
        {
          id: 'sellin-metas',
          label: 'Metas de Sell-In',
          icon: <Target className="w-[18px] h-[18px] shrink-0" />,
        },
      ],
    },
  ];

  const currentMeta = SECTION_TITLES[section];

  const hasData =
    skus.length > 0 ||
    toosBaseRows.length > 0 ||
    notes.length > 0 ||
    fabrica.dadosFab.length > 0;

  const activeFilterTags = useMemo(() => {
    if (
      section === 'estoque-central' ||
      section === 'estoque-custo' ||
      section === 'estoque-fabrica'
    ) {
      const f = stockFiltersByTab[section];
      return [
        ...(f.busca.trim() ? [`Busca: ${f.busca.trim()}`] : []),
        ...f.status,
        ...f.abc.map((a) => `Curva ${a}`),
        ...f.fabrica,
        ...f.embalagem,
        ...f.marca,
        ...f.grupo,
        ...f.categoria,
        ...f.marketplace.map((v) => `Mkt ${v}`),
        ...f.cestaStockOut.map((v) => `Cesta ${v}`),
        ...f.diasEst.map((d) => `${d}d`),
      ];
    }
    if (section === 'sellin-painel') {
      const sf = sellInFiltersByTab[section];
      return [
        ...sf.fab,
        ...sf.pf.g.map((v) => cnCategory(v)),
        ...sf.pf.s,
        ...sf.pf.gr,
        ...sf.pf.rt,
        ...sf.pf.e,
      ];
    }
    return [];
  }, [section, stockFiltersByTab, sellInFiltersByTab]);

  const pageSubtitle = useMemo(() => {
    if (section === 'estoque-central' || section === 'estoque-custo') {
      return skus.length
        ? `${fmt(skus.length)} SKUs ativos · base ${dataBR()}`
        : 'Aguardando importação dos relatórios de estoque';
    }
    if (section === 'estoque-fabrica') {
      const fabSkuCount = new Set(fabrica.dadosFab.map((x) => x.sku)).size;
      return fabSkuCount
        ? `${fmt(fabSkuCount)} SKUs na malha · ${fabrica.fabOrigens.length} fábricas de origem`
        : 'Aguardando Malha da semana e Painel CDD';
    }
    if (section === 'estoque-toos') {
      return toosBaseRows.length
        ? `${fmt(toosBaseRows.length)} produtos ativos (fora marketplace) · +2 HL de ressuprimento`
        : 'Reaproveita Lista, 01.11, 02.05.02 e Saída automaticamente';
    }
    if (section === 'programacao-puxada') {
      const markedSkus = tempPuxadaState.orders.reduce((s, o) => s + o.itensMarcadosCount, 0);
      return tempPuxadaState.orders.length || tempPuxadaState.puxadas.length
        ? `${fmt(tempPuxadaState.puxadas.length)} puxada(s) · ${fmt(
            tempPuxadaState.orders.length
          )} pedido(s) do Atlas e ${fmt(markedSkus)} item(ns) marcado(s) na fábrica`
        : 'Carga da fábrica para a revenda, conferida contra a régua de estoque';
    }
    if (section === 'sellin-painel') {
      return notes.length
        ? `${fmt(notes.length)} linhas de notas · ${noteFiles.length || 1} arquivo(s)`
        : 'Aguardando importação de notas 03.02.37';
    }
    return metas.length
      ? `${fmt(metas.length)} meta${metas.length === 1 ? '' : 's'} cadastrada${metas.length === 1 ? '' : 's'}`
      : 'Configure metas personalizadas por categoria, marca ou período';
  }, [
    section,
    skus.length,
    fabrica,
    toosBaseRows.length,
    tempPuxadaState.orders,
    tempPuxadaState.puxadas.length,
    notes.length,
    noteFiles.length,
    metas.length,
  ]);

  const importSummaryText = useMemo(() => {
    const parts: string[] = [];
    if (skus.length) parts.push(`${fmt(skus.length)} SKUs`);
    if (toosBaseRows.length) parts.push(`${fmt(toosBaseRows.length)} TOOS`);
    if (fabrica.dadosFab.length) parts.push(`${fabrica.fabOrigens.length} fábricas`);
    if (notes.length) parts.push(`${fmt(notes.length)} linhas Sell-In`);
    if (!parts.length) {
      const baseCount = (savedRefs.lista ? 1 : 0) + (savedRefs.cad0111 ? 1 : 0);
      if (baseCount === 2) return 'Base fixa salva (Lista + 01.11) · Aguardando diários';
      if (baseCount === 1) {
        return savedRefs.lista
          ? 'Base fixa: Lista salva · falta 01.11'
          : 'Base fixa: 01.11 salvo · falta Lista';
      }
      return 'Nenhum dado importado';
    }
    return parts.join(' · ');
  }, [
    skus.length,
    toosBaseRows.length,
    fabrica.dadosFab.length,
    fabrica.fabOrigens.length,
    notes.length,
    savedRefs.lista,
    savedRefs.cad0111,
  ]);

  const listaRefCount = savedRefs.lista?.rowCount ?? workspaceMeta.savedRefsMeta.lista?.rowCount;
  const cadRefCount = savedRefs.cad0111?.rowCount ?? workspaceMeta.savedRefsMeta.cad0111?.rowCount;

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full gap-[20px]">
      <div className="flex flex-col items-center text-center gap-3 pt-1 pb-0.5">
        <img
          src={PAU_BRASIL_LOGO}
          alt="Pau Brasil Distribuidora Ambev"
          className="w-32 h-auto block"
        />
        <div className="font-bold text-[15px] leading-[1.2] text-[#F5F5F7]">
          Revenda Guarabira
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto space-y-5" aria-label="Navegação principal">
        {navGroups.map((grp) => (
          <div key={grp.group}>
            <div className="sl px-1 mb-1.5">{grp.group}</div>
            <div className="flex flex-col gap-1.5">
              {grp.items.map((item) => {
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`nav-btn ${active ? 'on' : ''}`}
                  >
                    <span className="flex items-center gap-[11px] min-w-0">
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="pt-3 border-t border-white/[0.08] text-[11px] text-[#92939E] space-y-2.5">
        <div className="space-y-1">
          <div className="sl">Base operacional</div>
          <div>Data base: {dataBR()}</div>
          <div className="flex items-center justify-between gap-2">
            <span>Lista de prod.:</span>
            <span className={listaRefCount ? 'text-[#65DDA5] font-semibold' : 'opacity-70'}>
              {listaRefCount ? `${fmt(listaRefCount)} SKUs` : 'pendente'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Cadastro 01.11:</span>
            <span className={cadRefCount ? 'text-[#65DDA5] font-semibold' : 'opacity-70'}>
              {cadRefCount ? `${fmt(cadRefCount)} itens` : 'pendente'}
            </span>
          </div>
        </div>

        {currentUser && (
          <div className="rounded-[16px] border border-white/[0.08] bg-white/[0.03] p-2.5 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#F5F5F7] truncate">{currentUser.name}</div>
                <div className="text-[10.5px] text-[#92939E] truncate tabular-nums">
                  Matrícula: {currentUser.matricula}
                </div>
              </div>
              <span className={`${ROLE_BADGE[currentUser.role].cls} shrink-0 text-[10px]`}>
                {ROLE_BADGE[currentUser.role].label}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setUsersModalOpen(true);
                    setMobileNavOpen(false);
                  }}
                  className="bt flex-1 min-h-[42px] lg:min-h-0 lg:h-7 text-[11px] px-2"
                >
                  <Users className="w-3 h-3 text-[#B9A5FF]" />
                  <span>Usuários</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="bt flex-1 min-h-[42px] lg:min-h-0 lg:h-7 text-[11px] px-2"
                title="Encerrar sessão"
              >
                <LogOut className="w-3 h-3" />
                <span>Sair</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (authChecking) {
    return (
      <div className="relative z-[1] min-h-screen grid place-items-center p-6 text-sm text-[#92939E]">
        Conectando ao banco de dados...
      </div>
    );
  }

  if (!currentUser) {
    return (
      <AuthGateView
        authStatus={authStatus}
        initError={initError}
        onRetryCheck={() => {
          void checkBootstrapStatus()
            .then((st) => {
              setAuthStatus(st);
              setInitError('');
            })
            .catch((err) => {
              setInitError(
                formatFirebaseErrorForUi(
                  err,
                  'Verifique se o Firestore e o Authentication estão habilitados no projeto Firebase.'
                )
              );
            });
        }}
        onAuthenticated={(user) => {
          setCurrentUser(user);
          setAuthStatus({ initialized: true });
          setInitError('');
          void loadSharedWorkspace(user);
        }}
      />
    );
  }

  return (
    <AppErrorBoundary>
    <div className="relative z-[1] min-h-screen grid grid-cols-1 lg:grid-cols-[262px_1fr] gap-4 lg:gap-5 p-2.5 lg:p-4">
      {/* Desktop Floating Glass Sidebar */}
      <aside className="hidden lg:flex flex-col glass-sidebar px-[18px] py-[22px] sticky top-4 h-[calc(100vh-32px)] overflow-y-auto">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-50 w-[84vw] max-w-[300px] h-full glass-sidebar rounded-none rounded-r-[24px] px-4 py-5 overflow-y-auto">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Fechar menu"
              className="absolute right-3 top-3 min-w-[44px] min-h-[44px] grid place-items-center rounded-full text-[#92939E] hover:text-[#F5F5F7] hover:bg-white/[0.08]"
            >
              <X className="w-5 h-5" />
            </button>
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <main className="min-w-0 max-w-[1340px] w-full mx-auto px-0.5 sm:px-2 pt-1 sm:pt-2 pb-10">
        {/* Mobile / Tablet Top Utility Bar (< 1024px) */}
        <div className="flex lg:hidden flex-col gap-2 mb-4 rounded-[18px] border border-white/[0.08] bg-[#202127]/70 backdrop-blur-md p-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Abrir menu"
                className="bt min-w-[44px] min-h-[44px] px-0 shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-[#F5F5F7] truncate">
                  Revenda Guarabira
                </div>
                <div className="flex items-center gap-1.5 mt-0.5">
                  {workspaceMeta.status === 'expired' ? (
                    <span className="status-pill a gap-1 py-0.5 px-2 text-[10px] font-semibold">
                      <Clock className="w-2.5 h-2.5 text-[#FFBE78]" />
                      <span>EXPIRADA (24H)</span>
                    </span>
                  ) : workspaceMeta.status === 'active' || hasData ? (
                    <span className="status-pill g gap-1 py-0.5 px-2 text-[10px] font-semibold">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#65DDA5]" />
                      <span>
                        ATIVA{ttlInfo.text && ttlInfo.text !== '–' ? ` · ${ttlInfo.text}` : ''}
                      </span>
                    </span>
                  ) : (
                    <span className="status-pill n gap-1 py-0.5 px-2 text-[10px]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#92939E]/60" />
                      <span>BASE VAZIA</span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={syncingWorkspace}
                onClick={() => void loadSharedWorkspace(currentUser, true)}
                aria-label="Sincronizar dados"
                className={`bt min-w-[42px] min-h-[42px] px-2.5 ${
                  hasRemoteUpdate ? 'border-[#65DDA5]/60 text-[#65DDA5]' : ''
                }`}
              >
                <RefreshCw className={`w-4 h-4 ${syncingWorkspace ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">
                  {hasRemoteUpdate ? 'Atualizar' : 'Sincronizar'}
                </span>
              </button>

              {canEdit && (
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  aria-label="Importar relatórios"
                  className="bt bt-pri min-h-[42px] px-3"
                >
                  <Upload className="w-4 h-4" />
                  <span>Importar</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-white/[0.06] text-[11px]">
            <div
              className={`min-w-0 flex-1 leading-snug ${
                hasData || (listaRefCount && cadRefCount)
                  ? 'text-[#65DDA5]'
                  : listaRefCount || cadRefCount
                  ? 'text-[#B9A5FF]'
                  : 'text-[#92939E]'
              }`}
            >
              <span>{importSummaryText}</span>
              {(() => {
                const updatedParts = formatDateTimePartsBR(workspaceMeta.updatedAt);
                return (
                  updatedParts && (
                    <span className="text-[#92939E] ml-1.5">
                      · {updatedParts.date} às {updatedParts.time}
                    </span>
                  )
                );
              })()}
              {workspaceMeta.updatedBy && (
                <span className="text-[#92939E] ml-1">por {workspaceMeta.updatedBy}</span>
              )}
            </div>

            {!canEdit ? (
              <span className="status-pill c gap-1 py-0.5 px-2 text-[10px] shrink-0">
                <Eye className="w-3 h-3" />
                <span>Somente leitura</span>
              </span>
            ) : (
              hasData && (
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="text-[11px] font-semibold text-[#FF8FA3] hover:underline inline-flex items-center gap-1 py-1 px-1.5 shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Limpar</span>
                </button>
              )
            )}
          </div>
        </div>

        {/* Desktop Top Utility Bar (>= 1024px) — preserved 100% identically */}
        <div className="hidden lg:flex flex-wrap items-center gap-2 mb-[18px]">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Abrir menu"
            className="lg:hidden bt px-2.5"
          >
            <Menu className="w-4 h-4" />
          </button>

          {/* Shared Database + 24h TTL Status Pill */}
          {workspaceMeta.status === 'expired' ? (
            <span
              className="status-pill a gap-1.5 py-1 px-2.5 font-semibold shrink-0"
              title="Os relatórios diários expiraram após 24h. Base fixa (Lista e 01.11) e Metas foram preservadas."
            >
              <Clock className="w-3 h-3 text-[#FFBE78]" />
              <span>BASE EXPIRADA (24H)</span>
            </span>
          ) : workspaceMeta.status === 'active' || hasData ? (
            <span
              className="status-pill g gap-1.5 py-1 px-2.5 font-semibold shrink-0"
              title="Base centralizada compartilhada no Firestore (válida por 24h ou até nova atualização/exclusão)"
            >
              <span className="w-2 h-2 rounded-full bg-[#65DDA5]" />
              <span>
                BASE ATIVA
                {ttlInfo.text && ttlInfo.text !== '–' ? ` · expira em ${ttlInfo.text}` : ''}
              </span>
            </span>
          ) : (
            <span
              className="status-pill n gap-1.5 py-1 px-2.5 font-normal shrink-0"
              title="Aguardando importação de relatórios"
            >
              <span className="w-2 h-2 rounded-full bg-[#92939E]/60" />
              <span>BASE VAZIA</span>
            </span>
          )}

          <div
            className={`flex-1 min-w-[140px] text-[11.5px] truncate ${
              hasData || (listaRefCount && cadRefCount)
                ? 'text-[#65DDA5]'
                : listaRefCount || cadRefCount
                ? 'text-[#B9A5FF]'
                : 'text-[#92939E]'
            }`}
            title={importSummaryText}
          >
            {importSummaryText}
            {(() => {
              const updatedParts = formatDateTimePartsBR(workspaceMeta.updatedAt);
              return (
                updatedParts && (
                  <span className="text-[#92939E] ml-2 text-[11px]">
                    · importado em {updatedParts.date} às {updatedParts.time}
                  </span>
                )
              );
            })()}
            {workspaceMeta.updatedBy && (
              <span className="text-[#92939E] ml-1.5 text-[11px]">
                por {workspaceMeta.updatedBy}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 ml-auto flex-wrap">
            {!canEdit && (
              <span className="status-pill c gap-1.5 py-1 px-3">
                <Eye className="w-3 h-3" />
                <span>Somente visualização e download</span>
              </span>
            )}

            <button
              type="button"
              disabled={syncingWorkspace}
              onClick={() => void loadSharedWorkspace(currentUser, true)}
              className={`bt ${hasRemoteUpdate ? 'border-[#65DDA5]/60 text-[#65DDA5]' : ''}`}
              title="Recarregar últimos relatórios salvos no Firebase"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingWorkspace ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">
                {hasRemoteUpdate ? 'Atualizar dados' : 'Sincronizar'}
              </span>
            </button>

            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={handleClearAll}
                  disabled={!hasData}
                  className="bt"
                  title="Limpar dados importados"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Limpar</span>
                </button>

                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  aria-label="Importar relatórios"
                  className="bt bt-pri"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span className="sm:hidden">Importar</span>
                  <span className="hidden sm:inline">Importar relatórios</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Page Title & Active Filter Tags */}
        <div className="flex flex-wrap justify-between items-end gap-3.5 mb-6">
          <div>
            <div className="sl mb-1">{currentMeta.group}</div>
            <h1 className="m-0 text-[24px] sm:text-[28px] font-bold tracking-[-0.03em] leading-[1.15] text-[#F5F5F7]">
              {currentMeta.title}
            </h1>
            <div className="text-[#92939E] mt-0.5 text-[13.5px]">{pageSubtitle}</div>
          </div>

          {activeFilterTags.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap">
              {activeFilterTags.slice(0, 5).map((tag, i) => (
                <span key={`${tag}-${i}`} className="tag-pill">
                  {tag}
                </span>
              ))}
              {activeFilterTags.length > 5 && (
                <span className="tag-pill">+{activeFilterTags.length - 5}</span>
              )}
              <button
                type="button"
                onClick={() => {
                  if (
                    section === 'estoque-central' ||
                    section === 'estoque-custo' ||
                    section === 'estoque-fabrica'
                  ) {
                    setStockFiltersByTab((prev) => clearStockFilterForTab(prev, section));
                  } else if (section === 'sellin-painel') {
                    setSellInFiltersByTab((prev) => clearSellInAllFiltersForTab(prev, section));
                  }
                }}
                className="bt"
              >
                Limpar filtros
              </button>
            </div>
          )}
        </div>

        {syncingWorkspace && !skus.length && !notes.length && !toosBaseRows.length ? (
          <div className="glass-card flex flex-col items-center justify-center p-12 text-center my-6 min-h-[320px]">
            <RefreshCw className="w-9 h-9 text-[#B9A5FF] animate-spin mb-3.5" />
            <h3 className="text-base font-bold text-[#F5F5F7]">Sincronizando com a base central...</h3>
            <p className="text-xs text-[#92939E] mt-1 max-w-sm">
              Carregando os dados operacionais compartilhados do Firebase Firestore para todos os usuários.
            </p>
          </div>
        ) : workspaceLoadError && !skus.length && !notes.length && !toosBaseRows.length ? (
          <div className="glass-card border-[#FF8FA3]/30 bg-[#FF8FA3]/[0.05] flex flex-col items-center justify-center p-8 text-center my-6 min-h-[320px]">
            <AlertTriangle className="w-9 h-9 text-[#FF8FA3] mb-3.5" />
            <h3 className="text-base font-bold text-[#FF8FA3]">Falha na conexão com o banco de dados</h3>
            <p className="text-xs text-[#F5F5F7]/80 mt-1 max-w-md">{workspaceLoadError}</p>
            <button
              type="button"
              onClick={() => void loadSharedWorkspace(currentUser, true)}
              className="bt bt-pri mt-4"
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
              Tentar carregar novamente
            </button>
          </div>
        ) : (
          <>
            {section === 'estoque-central' && (
              <StockCentralView
                dados={skus}
                filters={stockFiltersByTab['estoque-central']}
                onFiltersChange={(next) =>
                  setStockFiltersByTab((prev) =>
                    updateStockFilterForTab(prev, 'estoque-central', next)
                  )
                }
                onClearFilters={() =>
                  setStockFiltersByTab((prev) =>
                    clearStockFilterForTab(prev, 'estoque-central')
                  )
                }
                filterOptions={stockFilterOptions}
                onOpenImport={() => setImportOpen(true)}
                canEdit={canEdit}
              />
            )}

        {section === 'estoque-custo' && (
          <StockCostView
            dados={skus}
            filters={stockFiltersByTab['estoque-custo']}
            onFiltersChange={(next) =>
              setStockFiltersByTab((prev) =>
                updateStockFilterForTab(prev, 'estoque-custo', next)
              )
            }
            onClearFilters={() =>
              setStockFiltersByTab((prev) =>
                clearStockFilterForTab(prev, 'estoque-custo')
              )
            }
            filterOptions={stockFilterOptions}
            onOpenImport={() => setImportOpen(true)}
            canEdit={canEdit}
          />
        )}

        {section === 'estoque-fabrica' && (
          <StockFactoryView
            dados={skus}
            fabrica={fabrica}
            prodMap={prodMap}
            prodMsg={prodMsg}
            filters={stockFiltersByTab['estoque-fabrica']}
            onFiltersChange={(next) =>
              setStockFiltersByTab((prev) =>
                updateStockFilterForTab(prev, 'estoque-fabrica', next)
              )
            }
            onClearFilters={() =>
              setStockFiltersByTab((prev) =>
                clearStockFilterForTab(prev, 'estoque-fabrica')
              )
            }
            filterOptions={stockFilterOptions}
            onOpenImport={() => setImportOpen(true)}
            canEdit={canEdit}
          />
        )}

        {section === 'estoque-toos' && (
          <ToosView
            baseRows={toosBaseRows}
            demOverrides={toosDemOverrides}
            onDemandChange={(cod, val) => {
              if (!canEdit) return;
              setToosDemOverrides((prev) => {
                const next = { ...prev, [cod]: val };
                if (toosSyncTimerRef.current) clearTimeout(toosSyncTimerRef.current);
                toosSyncTimerRef.current = setTimeout(() => {
                  void syncToServer({ toosDemOverrides: next });
                }, 600);
                return next;
              });
            }}
            onClearDemands={() => {
              if (!canEdit) return;
              if (toosSyncTimerRef.current) clearTimeout(toosSyncTimerRef.current);
              setToosDemOverrides({});
              void syncToServer({ toosDemOverrides: {} });
              showToast('Demandas digitadas manualmente foram limpas.');
            }}
            onOpenImport={() => setImportOpen(true)}
            canEdit={canEdit}
          />
        )}

        {section === 'programacao-puxada' && (
          <PuxadaScheduleView
            state={tempPuxadaState}
            skus={skus}
            hecto={activeHecto}
            fabricaData={fabrica}
            onImportAtlas={(fileName: string, orders: PuxadaReportOrder[]) => {
              updateTempPuxadaState((prev) => ({
                ...prev,
                fileName,
                importedAt: new Date().toISOString(),
                orders,
              }));
            }}
            onCreatePuxada={(doc: PuxadaDocument) => {
              updateTempPuxadaState((prev) => ({
                ...prev,
                puxadas: [doc, ...prev.puxadas],
                nextNumber: Math.max(prev.nextNumber + 1, doc.numero + 1),
              }));
            }}
            onUpdatePuxada={(doc: PuxadaDocument) => {
              updateTempPuxadaState((prev) => ({
                ...prev,
                puxadas: prev.puxadas.map((p) => (p.id === doc.id ? doc : p)),
              }));
            }}
            onDeletePuxada={(id: string) => {
              updateTempPuxadaState((prev) => ({
                ...prev,
                puxadas: prev.puxadas.filter((p) => p.id !== id),
              }));
              showToast('Puxada removida da programação temporária.');
            }}
            onClearTemp={() => {
              setTempPuxadaState(clearTempPuxadaState());
            }}
            onToast={(msg) => showToast(msg)}
          />
        )}

        {section === 'sellin-painel' && (
          <SellInPanelView
            notes={notes}
            hecto={activeHecto}
            lista={activeLista}
            metas={metas}
            selectedFab={sellInFiltersByTab['sellin-painel'].fab}
            onFabChange={(next) =>
              setSellInFiltersByTab((prev) =>
                updateSellInFabForTab(prev, 'sellin-painel', next)
              )
            }
            productFilters={sellInFiltersByTab['sellin-painel'].pf}
            onProductFilterChange={(dim: SellInProductDimKey, next: string[]) =>
              setSellInFiltersByTab((prev) =>
                updateSellInProductFilterForTab(prev, 'sellin-painel', dim, next)
              )
            }
            onClearProductFilters={() =>
              setSellInFiltersByTab((prev) =>
                clearSellInProductFiltersForTab(prev, 'sellin-painel')
              )
            }
            onOpenImport={() => setImportOpen(true)}
            canEdit={canEdit}
          />
        )}

            {section === 'sellin-metas' && (
              <SellInMetasView
                notes={notes}
                hecto={activeHecto}
                lista={activeLista}
                metas={metas}
                onSaveMeta={handleSaveMeta}
                onDuplicateMeta={handleDuplicateMeta}
                onDeleteMeta={handleDeleteMeta}
                onImportMetas={handleImportMetas}
                onNotify={(msg) => showToast(msg)}
                canEdit={canEdit}
              />
            )}
          </>
        )}
      </main>

      {/* Unified Import Modal (Editor / Admin only) */}
      {canEdit && (
        <ImportModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          files={files}
          onUpdateFiles={setFiles}
          savedRefs={savedRefs}
          dailyReportsMeta={dailyReportsMeta}
          ttlText={ttlInfo.text}
          workspaceStatus={workspaceMeta.status}
          onPickReferenceFile={handlePickReferenceFile}
          onRemoveReference={handleRemoveReference}
          onRemoveDailyReport={handleRemoveDailyReport}
          onRemoveSellInFile={handleRemoveSellInFile}
          onProcessStock={handleProcessStock}
          onProcessToosOnly={handleProcessToosOnly}
          onProcessSellIn={handleProcessSellIn}
          onClearAll={handleClearAll}
          stockStatus={stockStatus}
          sellInStatus={{ ...sellInStatus, noteFiles }}
        />
      )}

      {/* Admin User Management Modal */}
      {isAdmin && (
        <UserManagementModal
          open={usersModalOpen}
          onClose={() => setUsersModalOpen(false)}
          currentUser={currentUser}
          onNotify={(msg) => showToast(msg)}
        />
      )}

      {/* Undo / Status Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-24px)] flex items-center gap-3 sm:gap-4 px-4 sm:px-5 py-2.5 rounded-2xl sm:rounded-full border border-[#B9A5FF]/35 bg-[#16161E]/95 backdrop-blur-xl text-[#F5F5F7] text-xs font-semibold shadow-2xl"
        >
          <span className="break-words">{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                toast.undo?.();
                setToast(null);
              }}
              className="text-[#B9A5FF] font-bold hover:text-[#D0C4FF] hover:underline shrink-0 py-1"
            >
              Desfazer
            </button>
          )}
        </div>
      )}
    </div>
    </AppErrorBoundary>
  );
}
