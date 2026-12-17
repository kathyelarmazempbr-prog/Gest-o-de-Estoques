export type StockStatus = 'ZERADO' | 'OUT' | 'ATENÇÃO' | 'OK' | 'OVER';
export type AbcClass = 'A' | 'B' | 'C';

export interface SkuItem {
  sku: string;
  codS4: string;
  produto: string;
  embalagem: string;
  marketplace: 'SIM' | 'NÃO';
  marca: string;
  grupo: string;
  categoria: string;
  cestaStockOut: 'SIM' | 'NÃO';
  disponivel: number;
  paletes: number;
  hecto: number;
  vendaTotal: number;
  vendaMedia: number;
  vendaMediaBruta: number;
  entregaDia: number;
  diasEst: number;
  saidaDia: number;
  trans: number;
  saldoFinal: number;
  min: number;
  max: number;
  sugestaoPuxada: number;
  status: StockStatus;
  abc: AbcClass;
  abcAcum: number;
  cxPallet: number;
  fatorHecto: number;
  custo: number;
  valorDisp: number;
  valorVendaDia: number;
  pctValor: number;
  necessidadeCx: number;
}

export interface FabricaItem extends SkuItem {
  fabrica: string;
  codOrigem: string;
  puxada: string;
  fornMalha: number;
  estLibHl: number;
  estRetHl: number;
  fornHl: number;
  dispHl: number;
  hlPorPal: number;
  dispPal: number | null;
  semPainel: boolean;
}

export interface FabricaOrigem {
  cod: string;
  nome: string;
}

export interface CddStockCell {
  est: number;
  ret: number;
  forn: number;
  tra: number;
}

export interface FabricaSkuInfo {
  sap: string;
  s4: string;
  pca: string;
}

export interface ProductionEntry {
  ts: number;
  data: string;
  qtd: number;
}

export interface FabricaIgnoradoItem {
  codProd: string;
  fabrica: string;
  codOrigem: string;
  codS4?: string;
  codPca?: string;
  desc?: string;
  fornHl?: number;
  motivo?: string;
}

export interface FabricaProcessed {
  dadosFab: FabricaItem[];
  fabOrigens: FabricaOrigem[];
  fabMapC: Record<string, CddStockCell>;
  fabSkuInfo: Record<string, FabricaSkuInfo>;
  fabRowMap: Record<string, FabricaItem>;
  fabMsg: string;
  ignoradosList?: FabricaIgnoradoItem[];
}

export interface StockFilters {
  busca: string;
  status: string[];
  abc: string[];
  fabrica: string[];
  embalagem: string[];
  marketplace: string[];
  marca: string[];
  grupo: string[];
  categoria: string[];
  cestaStockOut: string[];
  diasEst: string[];
}

export interface NoteRecord {
  op: number;
  dt: string; // YYYY-MM-DD
  nf: number;
  orig: string;
  cod: string;
  desc: string;
  un: string;
  q: number;
  v: number;
  sourceFile?: string;
}

export interface NoteFileMeta {
  name: string;
  count: number;
}

export interface HectoEntry {
  f: number;
  pl: number | null;
  colV?: number | null;
  d: string;
  t: string;
}

export interface ListaEntry {
  c: string; // categoria
  m: string | null; // marca
  s: string; // subcategoria
  gr: string; // grupo
  rt: string; // retornabilidade
  e: string; // embalagem
  pl: number | null;
}

export interface EnrichedNote extends NoteRecord {
  f: number | null;
  desc: string;
  g: string;
  s: string;
  gr: string;
  rt: string;
  e: string;
  pl: number | null;
  m: string;
}

export interface SellInProductSummary {
  cod: string;
  desc: string;
  g: string;
  s: string;
  gr: string;
  rt: string;
  e: string;
  m: string;
  pl: number | null;
  pt: number | null;
  q: number;
  f: number;
  hl: number;
  v: number;
}

export interface SellInNoFactorItem {
  cod: string;
  desc: string;
  q: number;
  v: number;
}

export type MetaDimKey = 'g' | 's' | 'gr' | 'rt' | 'e' | 'm' | 'o' | 'p';

export type MetaRestrictions = Record<MetaDimKey, string[]>;

export interface SellInMeta {
  id: string;
  name: string;
  target: number;
  ini: string;
  fim: string;
  f: MetaRestrictions;
}

export interface MetaPeriodInfo {
  st: 'fut' | 'fim' | 'run';
  tot: number;
  rem: number;
  dec: number;
}

export type SectionId =
  | 'estoque-central'
  | 'estoque-custo'
  | 'estoque-fabrica'
  | 'estoque-toos'
  | 'programacao-puxada'
  | 'sellin-painel'
  | 'sellin-metas';

export interface PuxadaReportItem {
  id: string;
  pedido: string;
  codProduto: string;
  produto: string;
  statusItem: string;
  complemento: string;
  realocacao: string;
  ordemVenda: string;
  remessa: string;
  dataStatus: string;
  palletsPedidoItem: number;
  palletsMarcado: number;
  skusItem: number;
  skusMarcado: number;
  hectoItem: number;
  hectoMarcado: number;
  pesoItem: number;
}

export interface PuxadaReportOrder {
  pedido: string;
  dataPuxada: string;
  dataCriacao: string;
  revenda: string;
  comercial: string;
  fabrica: string;
  equipamentoPallets: number;
  equipamentoEixos: number;
  placaVeiculo: string;
  numeroViagem: string;
  palletsPedido: number;
  hectoPedido: number;
  pesoPedido: number;
  origemPedido: string;
  statusPedido: string;
  numeroFreteFo: string;
  palletsMarcadosTotal: number;
  skusMarcadosTotal: number;
  hectoMarcadosTotal: number;
  itensMarcadosCount: number;
  itens: PuxadaReportItem[];
}

export type PuxadaStatus = 'rascunho' | 'confirmada';

export interface PuxadaReguaConfig {
  minimo: number;
  alvo: number;
  maximo: number;
}

export interface PuxadaLoadItem {
  id: string;
  codProduto: string;
  produto: string;
  caixas: number;
  pedido: string;
  cxPalletAtlas?: number;
  paletesManual?: number;
  hectoManual?: number;
}

export interface PuxadaLoad {
  id: string;
  numero: number;
  fabrica: string;
  placa: string;
  motorista: string;
  motorista2?: string;
  dataSaida: string;
  dataPrevisao: string;
  lancadaSistema: boolean;
  chegou: boolean;
  chegouEm: string;
  editing?: boolean;
  itens: PuxadaLoadItem[];
}

export interface PuxadaDocument {
  id: string;
  numero: number;
  revenda: string;
  status: PuxadaStatus;
  anotacao: string;
  regua: PuxadaReguaConfig;
  cargas: PuxadaLoad[];
  createdAt: string;
  confirmedAt?: string;
}

export interface TempPuxadaState {
  fileName: string;
  importedAt: string;
  orders: PuxadaReportOrder[];
  puxadas: PuxadaDocument[];
  nextNumber: number;
}

export type SavedReferenceKind = 'lista' | 'cad0111';

export interface SavedReferenceReport {
  kind: SavedReferenceKind;
  fileName: string;
  updatedAt: string;
  rowCount: number;
  rows: Record<string, unknown>[];
}

export type ToosStatus = 'ressuprimento' | 'ok' | 'sem fator' | 'sem demanda';

export interface ToosBaseRow {
  cod: number;
  desc: string;
  un: string;
  cesta: boolean;
  auto: number;
  fh: number;
  cpal: number;
  estq: number;
  estHl: number;
  saida: number;
  saldo: number;
  saldoHl: number;
  semF: boolean;
}

export interface ToosComputedRow extends ToosBaseRow {
  dem: number;
  falta: number;
  toos: number;
  toosPal: number;
  toosCx: number;
  st: ToosStatus;
}

export type UserRole = 'viewer' | 'editor' | 'admin';

export interface UserProfile {
  id: string;
  name: string;
  matricula: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthStatusResponse {
  initialized: boolean;
}

export interface SavedRefSummary {
  kind: SavedReferenceKind;
  fileName: string;
  updatedAt: string;
  rowCount: number;
}

export type DailyReportKind =
  | 'estoque'
  | 'vendas'
  | 'saida'
  | 'transito'
  | 'custo'
  | 'malha'
  | 'cdd'
  | 'producao'
  | 'demanda';

export interface SavedDailyReportSummary {
  kind: DailyReportKind;
  fileName: string;
  updatedAt: string;
  rowCount: number;
}

export type DailyReportsMetaMap = Partial<Record<DailyReportKind, SavedDailyReportSummary | null>>;

export interface SavedDailyReportPayload {
  kind: DailyReportKind;
  fileName: string;
  updatedAt: string;
  rowCount: number;
  rows?: Record<string, unknown>[];
  entregaDiaObj?: Record<string, number>;
  custoRaw?: unknown[][];
}

export type SavedDailyReportsData = Partial<Record<DailyReportKind, SavedDailyReportPayload | null>>;

export type WorkspaceStatus = 'active' | 'expired' | 'empty';

export interface WorkspaceMeta {
  versionId: string;
  updatedAt: string;
  expiresAt: string;
  status: WorkspaceStatus;
  updatedBy: string;
  updatedByMatricula?: string;
  savedRefsMeta: {
    lista: SavedRefSummary | null;
    cad0111: SavedRefSummary | null;
  };
  dailyReportsMeta?: DailyReportsMetaMap;
}

export interface WorkspaceSnapshot {
  versionId?: string;
  expiresAt?: string;
  status?: WorkspaceStatus;
  skus: SkuItem[];
  fabrica: FabricaProcessed;
  prodMap: Record<string, ProductionEntry[]>;
  prodMsg: string;
  toosBaseRows: ToosBaseRow[];
  toosDemOverrides: Record<number, string>;
  notes: NoteRecord[];
  hecto: Record<string, HectoEntry>;
  lista: Record<string, ListaEntry>;
  noteFiles: NoteFileMeta[];
  metas: SellInMeta[];
  savedRefs?: {
    lista: SavedReferenceReport | null;
    cad0111: SavedReferenceReport | null;
  };
  savedRefsMeta: {
    lista: SavedRefSummary | null;
    cad0111: SavedRefSummary | null;
  };
  dailyReportsMeta?: DailyReportsMetaMap;
  isDemo: boolean;
  updatedAt: string;
  updatedBy: string;
}
