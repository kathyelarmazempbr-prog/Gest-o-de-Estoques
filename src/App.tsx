import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  Clock,
  DollarSign,
  Eye,
  Factory,
  LogOut,
  Menu,
  PackagePlus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { PAU_BRASIL_LOGO } from './assets/pauBrasilLogo';
import {
  AuthStatusResponse,
  FabricaProcessed,
  HectoEntry,
  ListaEntry,
  NoteFileMeta,
  NoteRecord,
  ProductionEntry,
  SavedReferenceKind,
  SavedReferenceReport,
  SavedRefSummary,
  SectionId,
  SellInMeta,
  SkuItem,
  StockFilters,
  ToosBaseRow,
  UserProfile,
  UserRole,
  WorkspaceMeta,
  WorkspaceSnapshot,
  WorkspaceStatus,
} from './types/dashboard';
import { acharColuna, cnCategory, dataBR, diasUteisAteHoje, fmt } from './utils/formatters';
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
import { buildDemoDataset } from './utils/demoData';
import { extractCad0111Rows, extractListaProdutosRows } from './utils/referenceStorage';
import { processToosData } from './utils/toosProcessor';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, formatFirebaseErrorForUi } from './firebase';
import {
  checkBootstrapStatus,
  fetchUserProfile,
  logoutFirebaseUser,
} from './services/firebaseAuthService';
import {
  clearDailyWorkspaceInFirestore,
  fetchWorkspaceFromFirestore,
  getWorkspaceTtlRemaining,
  isWorkspaceExpired,
  saveWorkspaceToFirestore,
  subscribeToWorkspaceSummary,
  SummaryDocData,
} from './services/firebaseWorkspaceService';
import { AuthGateView } from './components/AuthGateView';
import { ImportFilesState, ImportModal } from './components/ImportModal';
import { StockCentralView } from './components/StockCentralView';
import { StockCostView } from './components/StockCostView';
import { StockFactoryView } from './components/StockFactoryView';
import { ToosView } from './components/ToosView';
import { SellInPanelView } from './components/SellInPanelView';
import { SellInMonthlyView } from './components/SellInMonthlyView';
import { SellInMetasView } from './components/SellInMetasView';
import { SellInProductDimKey, SellInProductFilters } from './components/SellInSharedFilters';
import { UserManagementModal } from './components/UserManagementModal';

const EMPTY_STOCK_FILTERS: StockFilters = {
  busca: '',
  status: [],
  abc: [],
  fabrica: [],
  embalagem: [],
  marketplace: [],
  marca: [],
  grupo: [],
  categoria: [],
  cestaStockOut: [],
  diasEst: [],
};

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

const EMPTY_SELLIN_PF: SellInProductFilters = {
  g: [],
  s: [],
  gr: [],
  rt: [],
  e: [],
};

const SECTION_TITLES: Record<SectionId, { group: string; title: string }> = {
  'estoque-central': { group: 'Gestão de Estoque', title: 'Estoque central' },
  'estoque-custo': { group: 'Gestão de Estoque', title: 'Custo de estoque' },
  'estoque-fabrica': { group: 'Gestão de Estoque', title: 'Estoque fábrica' },
  'estoque-toos': { group: 'Gestão de Estoque', title: 'Ressuprimento (TOOS)' },
  'sellin-painel': { group: 'Sell-In & Metas', title: 'Painel Sell-In' },
  'sellin-mensal': { group: 'Sell-In & Metas', title: 'Hectolitragem mensal' },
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
  const [stockFilters, setStockFilters] = useState<StockFilters>(EMPTY_STOCK_FILTERS);
  const [toosBaseRows, setToosBaseRows] = useState<ToosBaseRow[]>([]);
  const [toosDemOverrides, setToosDemOverrides] = useState<Record<number, string>>({});

  // Sell-In State
  const [notes, setNotes] = useState<NoteRecord[]>([]);
  const [hecto, setHecto] = useState<Record<string, HectoEntry>>({});
  const [lista, setLista] = useState<Record<string, ListaEntry>>({});
  const [noteFiles, setNoteFiles] = useState<NoteFileMeta[]>([]);
  const [sellInFab, setSellInFab] = useState<string[]>([]);
  const [sellInPF, setSellInPF] = useState<SellInProductFilters>(EMPTY_SELLIN_PF);

  // Metas State (persisted in Firestore)
  const [metas, setMetas] = useState<SellInMeta[]>([]);

  // Persistent Reference Reports (Lista de produto & 01.11)
  const [savedRefs, setSavedRefs] = useState<{
    lista: SavedReferenceReport | null;
    cad0111: SavedReferenceReport | null;
  }>({ lista: null, cad0111: null });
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

  const applyWorkspaceSnapshot = useCallback(
    (snap: WorkspaceSnapshot, userRole: UserRole) => {
      setSkus(snap.skus || []);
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
      setWorkspaceMeta({
        versionId: snap.versionId || '',
        updatedAt: snap.updatedAt || '',
        expiresAt: snap.expiresAt || '',
        status: snap.status || (snap.updatedAt ? 'active' : 'empty'),
        updatedBy: snap.updatedBy || '',
        updatedByMatricula: '',
        savedRefsMeta: snap.savedRefsMeta || { lista: null, cad0111: null },
      });

      const nextLista = snap.savedRefs?.lista ?? null;
      const nextCad = snap.savedRefs?.cad0111 ?? null;
      setSavedRefs({ lista: nextLista, cad0111: nextCad });
      setHecto(
        Object.keys(snap.hecto || {}).length
          ? snap.hecto
          : nextCad?.rows.length
          ? parseHectoRows(nextCad.rows)
          : {}
      );
      setLista(
        Object.keys(snap.lista || {}).length
          ? snap.lista
          : nextLista?.rows.length
          ? parseListaRows(nextLista.rows)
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
    async (patch: Partial<WorkspaceSnapshot>) => {
      if (!currentUser || !canEdit) return null;
      isSyncingRef.current = true;
      try {
        const saved = await saveWorkspaceToFirestore(patch, currentUser);
        setHasRemoteUpdate(false);
        setWorkspaceMeta({
          versionId: saved.versionId,
          status: saved.status,
          expiresAt: saved.expiresAt,
          updatedAt: saved.updatedAt,
          updatedBy: saved.updatedBy,
          updatedByMatricula: saved.updatedByMatricula,
          savedRefsMeta: saved.savedRefsMeta,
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
        setFabrica(processFabricaData(processedSkus, daily.malha, daily.cdd));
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

  // Handlers: Process Stock (+ TOOS automatically)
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

      if (!fileEstoque || !fileVendas || !fileSaida || !fileTransito) {
        throw new Error('Os 4 relatórios diários (02.05.02, 03.05.09, Saída e Trânsito) precisam ser selecionados.');
      }

      const [estObj, venObj, saiObj, transitoRows, demObj] = await Promise.all([
        readSpreadsheetFile(fileEstoque),
        readSpreadsheetFile(fileVendas),
        readSpreadsheetFile(fileSaida),
        readTransitoRows(fileTransito),
        fileDemanda ? readSpreadsheetFile(fileDemanda) : Promise.resolve(null),
      ]);

      const estoque = rowsFromWorkbook(estObj);
      const vendas = rowsFromWorkbook(venObj);
      const saida = rowsFromWorkbook(saiObj);
      const demandaRows = demObj ? rowsFromWorkbook(demObj) : undefined;

      const ecod = estoque[0] ? acharColuna(estoque[0], ['Produto', 'Cod', 'COD']) : null;
      const entregaDiaMap = ecod
        ? await readEntregaDiaFromFile(fileEstoque, ecod)
        : new Map<string, number>();

      const custoRaw = fileCusto ? await readRawRowsFromFile(fileCusto) : undefined;
      const diasUteis = diasUteisAteHoje();

      const processedSkus = processStockData({
        produtos,
        estoque,
        vendas,
        saida,
        transito: transitoRows,
        cadProdutos,
        entregaDiaMap,
        custoRaw,
        diasUteis,
      });

      const computedToos = processToosData({
        lista: produtos,
        cad0111: cadProdutos,
        estoque,
        saida,
        demanda: demandaRows,
      });

      const malhaRows = fileMalha ? rowsFromWorkbook(await readSpreadsheetFile(fileMalha)) : undefined;
      const cddRows = fileCDD ? rowsFromWorkbook(await readSpreadsheetFile(fileCDD)) : undefined;

      lastDailyStockRef.current = {
        estoque,
        vendas,
        saida,
        transito: transitoRows,
        entregaDiaMap,
        custoRaw,
        malha: malhaRows,
        cdd: cddRows,
        demanda: demandaRows,
      };
      lastToosInputsRef.current = {
        estoque,
        saida,
        demanda: demandaRows,
      };

      const nextHecto = parseHectoRows(cadProdutos);
      const nextLista = parseListaRows(produtos);

      let processedFab = EMPTY_FABRICA;
      if (malhaRows && cddRows) {
        processedFab = processFabricaData(processedSkus, malhaRows, cddRows);
      } else {
        processedFab = {
          ...EMPTY_FABRICA,
          fabMsg:
            'Selecione os arquivos Malha da semana e Painel CDD e processe novamente.',
        };
      }

      let nextProdMap: Record<string, ProductionEntry[]> = {};
      let nextProdMsg = '';
      if (fileProducao) {
        const pObj = await readSpreadsheetFile(fileProducao);
        const res = processProducaoData(rowsFromWorkbook(pObj));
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
        isDemo: false,
      });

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

      setStockStatus({
        text: `Atualizado no Firebase: ${processedSkus.length} SKUs ativos · ${computedToos.length} itens TOOS.`,
        type: 'ok',
      });
      showToast(
        `Estoque (${processedSkus.length} SKUs) e TOOS (${computedToos.length} itens) gravados no Firebase para todos os usuários.`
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
      if (!fileEstoque || !fileSaida) {
        throw new Error('Selecione 02.05.02 e Saída do Dia para calcular o TOOS.');
      }

      const [estObj, saiObj, demObj] = await Promise.all([
        readSpreadsheetFile(fileEstoque),
        readSpreadsheetFile(fileSaida),
        fileDemanda ? readSpreadsheetFile(fileDemanda) : Promise.resolve(null),
      ]);

      const estoque = rowsFromWorkbook(estObj);
      const saida = rowsFromWorkbook(saiObj);
      const demandaRows = demObj ? rowsFromWorkbook(demObj) : undefined;

      const computedToos = processToosData({
        lista: produtos,
        cad0111: cadProdutos,
        estoque,
        saida,
        demanda: demandaRows,
      });

      lastToosInputsRef.current = {
        estoque,
        saida,
        demanda: demandaRows,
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
        isDemo: false,
      });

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

      setStockStatus({
        text: `TOOS atualizado no Firebase: ${computedToos.length} itens calculados.`,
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
        const parsed = parseNoteRows(rows);
        newNotes.push(...parsed);
        const cleanName =
          f.name
            .replace(/\.[^.]+$/, '')
            .replace(/^03[._-]?02[._-]?37[\s_-]*/i, '')
            .trim() || f.name;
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
        text: 'Gravando linhas Sell-In no Firebase Firestore...',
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
      showToast(`Sell-In publicado com ${existingNotesCount + newNotes.length} linhas.`);
      return true;
    }
  };

  // Load Demo Dataset (keeps saved real reference files untouched)
  const handleLoadDemo = () => {
    if (!canEdit) return;
    const demo = buildDemoDataset();
    const nextMetas = metas.length ? metas : demo.metas;
    const nextNoteFiles = [{ name: 'Demo 03.02.37 (4 meses)', count: demo.notes.length }];
    lastDailyStockRef.current = null;
    lastToosInputsRef.current = null;
    isDemoRef.current = true;
    setIsDemo(true);
    setSkus(demo.skus);
    setFabrica(demo.fabrica);
    setProdMap(demo.prodMap);
    setProdMsg('');
    setToosBaseRows(demo.toosRows);
    setNotes(demo.notes);
    setHecto(demo.hecto);
    setLista(demo.lista);
    setNoteFiles(nextNoteFiles);
    setMetas(nextMetas);
    setStockStatus({
      text: `Dados de exemplo carregados (${demo.skus.length} SKUs ativos).`,
      type: 'ok',
    });
    setSellInStatus({
      text: `Dados de exemplo carregados (${demo.notes.length} linhas).`,
      type: 'ok',
    });
    void syncToServer({
      skus: demo.skus,
      fabrica: demo.fabrica,
      prodMap: demo.prodMap,
      prodMsg: '',
      toosBaseRows: demo.toosRows,
      notes: demo.notes,
      hecto: demo.hecto,
      lista: demo.lista,
      noteFiles: nextNoteFiles,
      metas: nextMetas,
      isDemo: true,
    });
    showToast('Dados de exemplo carregados e publicados.');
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
    };
    const nextHecto = savedRefs.cad0111?.rows.length ? parseHectoRows(savedRefs.cad0111.rows) : {};
    const nextLista = savedRefs.lista?.rows.length ? parseListaRows(savedRefs.lista.rows) : {};
    lastDailyStockRef.current = null;
    lastToosInputsRef.current = null;
    setIsDemo(false);
    setSkus([]);
    setFabrica(EMPTY_FABRICA);
    setProdMap({});
    setProdMsg('');
    setToosBaseRows([]);
    setStockFilters(EMPTY_STOCK_FILTERS);
    setNotes([]);
    setHecto(nextHecto);
    setLista(nextLista);
    setNoteFiles([]);
    setSellInFab([]);
    setSellInPF(EMPTY_SELLIN_PF);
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
          setWorkspaceMeta({
            versionId: saved.versionId,
            status: saved.status,
            expiresAt: saved.expiresAt,
            updatedAt: saved.updatedAt,
            updatedBy: saved.updatedBy,
            updatedByMatricula: saved.updatedByMatricula,
            savedRefsMeta: saved.savedRefsMeta,
          });
        })
        .catch((e) => {
          showToast(formatFirebaseErrorForUi(e, 'Erro ao limpar dados no Firebase.'));
        });
    }

    showToast('Relatórios diários limpos (base fixa e metas mantidas).', () => {
      lastDailyStockRef.current = snap.lastDaily;
      lastToosInputsRef.current = snap.lastToos;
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
    void checkBootstrapStatus().then(setAuthStatus).catch(() => {});
  };

  const navGroups: {
    group: string;
    items: { id: SectionId; label: string; icon: React.ReactNode; count?: number }[];
  }[] = [
    {
      group: 'Gestão de Estoque',
      items: [
        {
          id: 'estoque-central',
          label: 'Estoque central',
          icon: <Boxes className="w-[18px] h-[18px] shrink-0" />,
          count: skus.length,
        },
        {
          id: 'estoque-custo',
          label: 'Custo de estoque',
          icon: <DollarSign className="w-[18px] h-[18px] shrink-0" />,
          count: skus.length,
        },
        {
          id: 'estoque-fabrica',
          label: 'Estoque fábrica',
          icon: <Factory className="w-[18px] h-[18px] shrink-0" />,
          count: new Set(fabrica.dadosFab.map((x) => x.sku)).size,
        },
        {
          id: 'estoque-toos',
          label: 'Ressuprimento TOOS',
          icon: <PackagePlus className="w-[18px] h-[18px] shrink-0" />,
          count: toosBaseRows.length,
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
          count: notes.length,
        },
        {
          id: 'sellin-mensal',
          label: 'Hectolitragem mensal',
          icon: <BarChart3 className="w-[18px] h-[18px] shrink-0" />,
        },
        {
          id: 'sellin-metas',
          label: 'Metas de Sell-In',
          icon: <Target className="w-[18px] h-[18px] shrink-0" />,
          count: metas.length,
        },
      ],
    },
  ];

  const currentMeta = SECTION_TITLES[section];
  const isStockSection =
    section === 'estoque-central' ||
    section === 'estoque-custo' ||
    section === 'estoque-fabrica';
  const isSellInSection = section === 'sellin-painel' || section === 'sellin-mensal';

  const hasData =
    skus.length > 0 ||
    toosBaseRows.length > 0 ||
    notes.length > 0 ||
    fabrica.dadosFab.length > 0;

  const activeFilterTags = useMemo(() => {
    if (isStockSection) {
      return [
        ...(stockFilters.busca.trim() ? [`Busca: ${stockFilters.busca.trim()}`] : []),
        ...stockFilters.status,
        ...stockFilters.abc.map((a) => `Curva ${a}`),
        ...stockFilters.fabrica,
        ...stockFilters.embalagem,
        ...stockFilters.marca,
        ...stockFilters.grupo,
        ...stockFilters.categoria,
        ...stockFilters.marketplace.map((v) => `Mkt ${v}`),
        ...stockFilters.cestaStockOut.map((v) => `Cesta ${v}`),
        ...stockFilters.diasEst.map((d) => `${d}d`),
      ];
    }
    if (isSellInSection) {
      return [
        ...sellInFab,
        ...sellInPF.g.map((v) => cnCategory(v)),
        ...sellInPF.s,
        ...sellInPF.gr,
        ...sellInPF.rt,
        ...sellInPF.e,
      ];
    }
    return [];
  }, [isStockSection, isSellInSection, stockFilters, sellInFab, sellInPF]);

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
    if (section === 'sellin-painel' || section === 'sellin-mensal') {
      return notes.length
        ? `${fmt(notes.length)} linhas de notas · ${noteFiles.length || 1} arquivo(s)`
        : 'Aguardando importação de notas 03.02.37';
    }
    return metas.length
      ? `${fmt(metas.length)} meta${metas.length === 1 ? '' : 's'} cadastrada${metas.length === 1 ? '' : 's'}`
      : 'Configure metas personalizadas por categoria, marca ou período';
  }, [section, skus.length, fabrica, toosBaseRows.length, notes.length, noteFiles.length, metas.length]);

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
          Estoque &amp; Sell-In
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
                    {typeof item.count === 'number' && item.count > 0 && (
                      <span
                        className={`tabular-nums text-[11px] font-semibold ${
                          active ? 'text-[#D0C4FF]' : 'text-[#92939E]/80'
                        }`}
                      >
                        {item.count.toLocaleString('pt-BR')}
                      </span>
                    )}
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
                  className="bt flex-1 h-7 text-[11px] px-2"
                >
                  <Users className="w-3 h-3 text-[#B9A5FF]" />
                  <span>Usuários</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="bt flex-1 h-7 text-[11px] px-2"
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
          <aside className="relative z-50 w-72 max-w-[85vw] h-full glass-sidebar rounded-none rounded-r-[26px] px-[18px] py-[22px]">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Fechar menu"
              className="absolute right-3 top-4 p-1.5 rounded-full text-[#92939E] hover:text-[#F5F5F7] hover:bg-white/[0.08]"
            >
              <X className="w-5 h-5" />
            </button>
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <main className="min-w-0 max-w-[1340px] w-full mx-auto px-0.5 sm:px-2 pt-1 sm:pt-2 pb-10">
        {/* Top Utility Bar */}
        <div className="flex flex-wrap items-center gap-2 mb-[18px]">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Abrir menu"
            className="lg:hidden bt px-2.5"
          >
            <Menu className="w-4 h-4" />
          </button>

          {/* Permanent Shared Database Status Pill */}
          {workspaceMeta.status === 'active' || hasData ? (
            <span
              className="status-pill g gap-1.5 py-1 px-2.5 font-semibold shrink-0"
              title="Base centralizada compartilhada permanentemente no Firestore"
            >
              <span className="w-2 h-2 rounded-full bg-[#65DDA5]" />
              <span>BASE COMPARTILHADA (ONLINE)</span>
            </span>
          ) : (
            <span
              className="status-pill n gap-1.5 py-1 px-2.5 font-normal shrink-0"
              title="Aguardando importação de relatórios pelo administrador"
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
            {workspaceMeta.updatedAt && (
              <span className="text-[#92939E] ml-2 text-[11px]">
                · importado em {workspaceMeta.updatedAt.slice(0, 10).split('-').reverse().join('/')} às {workspaceMeta.updatedAt.slice(11, 16)}
              </span>
            )}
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

            {isAdmin && (
              <button
                type="button"
                onClick={() => setUsersModalOpen(true)}
                className="bt"
                title="Gerenciar usuários e permissões"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#B9A5FF]" />
                <span className="hidden md:inline">Gerenciar usuários</span>
              </button>
            )}

            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={handleLoadDemo}
                  className="bt"
                  title="Carregar conjunto de demonstração"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#B9A5FF]" />
                  <span>Carregar demo</span>
                </button>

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
                  if (isStockSection) setStockFilters(EMPTY_STOCK_FILTERS);
                  else if (isSellInSection) {
                    setSellInFab([]);
                    setSellInPF(EMPTY_SELLIN_PF);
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
                filters={stockFilters}
                onFiltersChange={setStockFilters}
                onClearFilters={() => setStockFilters(EMPTY_STOCK_FILTERS)}
                filterOptions={stockFilterOptions}
                onOpenImport={() => setImportOpen(true)}
                onLoadDemo={handleLoadDemo}
                canEdit={canEdit}
              />
            )}

        {section === 'estoque-custo' && (
          <StockCostView
            dados={skus}
            filters={stockFilters}
            onFiltersChange={setStockFilters}
            onClearFilters={() => setStockFilters(EMPTY_STOCK_FILTERS)}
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
            filters={stockFilters}
            onFiltersChange={setStockFilters}
            onClearFilters={() => setStockFilters(EMPTY_STOCK_FILTERS)}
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
            onLoadDemo={handleLoadDemo}
            canEdit={canEdit}
          />
        )}

        {section === 'sellin-painel' && (
          <SellInPanelView
            notes={notes}
            hecto={hecto}
            lista={lista}
            metas={metas}
            selectedFab={sellInFab}
            onFabChange={setSellInFab}
            productFilters={sellInPF}
            onProductFilterChange={(dim: SellInProductDimKey, next: string[]) =>
              setSellInPF((prev) => ({ ...prev, [dim]: next }))
            }
            onClearProductFilters={() => setSellInPF(EMPTY_SELLIN_PF)}
            onOpenImport={() => setImportOpen(true)}
            onLoadDemo={handleLoadDemo}
            canEdit={canEdit}
          />
        )}

        {section === 'sellin-mensal' && (
          <SellInMonthlyView
            notes={notes}
            hecto={hecto}
            lista={lista}
            selectedFab={sellInFab}
            onFabChange={setSellInFab}
            productFilters={sellInPF}
            onProductFilterChange={(dim: SellInProductDimKey, next: string[]) =>
              setSellInPF((prev) => ({ ...prev, [dim]: next }))
            }
            onClearProductFilters={() => setSellInPF(EMPTY_SELLIN_PF)}
            onOpenImport={() => setImportOpen(true)}
            canEdit={canEdit}
          />
        )}

            {section === 'sellin-metas' && (
              <SellInMetasView
                notes={notes}
                hecto={hecto}
                lista={lista}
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
          onPickReferenceFile={handlePickReferenceFile}
          onRemoveReference={handleRemoveReference}
          onProcessStock={handleProcessStock}
          onProcessToosOnly={handleProcessToosOnly}
          onProcessSellIn={handleProcessSellIn}
          onLoadDemo={handleLoadDemo}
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
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-4 px-5 py-2.5 rounded-full border border-[#B9A5FF]/35 bg-[#16161E]/95 backdrop-blur-xl text-[#F5F5F7] text-xs font-semibold shadow-2xl"
        >
          <span>{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                toast.undo?.();
                setToast(null);
              }}
              className="text-[#B9A5FF] font-bold hover:text-[#D0C4FF] hover:underline"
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
