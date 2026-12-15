import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Database,
  FileSpreadsheet,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DailyReportKind,
  DailyReportsMetaMap,
  SavedReferenceKind,
  SavedReferenceReport,
  WorkspaceStatus,
} from '../types/dashboard';
import { getDailySlotReadiness } from '../utils/incrementalImport';

export interface ImportFilesState {
  // Estoque diário & complementares
  fileEstoque: File | null;
  fileVendas: File | null;
  fileSaida: File | null;
  fileTransito: File | null;
  fileCusto: File | null;
  fileMalha: File | null;
  fileCDD: File | null;
  fileProducao: File | null;
  fileDemanda: File | null;
  // Sell-In
  sellInNotes: File[];
}

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  files: ImportFilesState;
  onUpdateFiles: (updater: (prev: ImportFilesState) => ImportFilesState) => void;
  savedRefs: {
    lista: SavedReferenceReport | null;
    cad0111: SavedReferenceReport | null;
  };
  dailyReportsMeta: DailyReportsMetaMap;
  ttlText?: string;
  workspaceStatus?: WorkspaceStatus;
  onPickReferenceFile: (kind: SavedReferenceKind, file: File) => Promise<void>;
  onRemoveReference: (kind: SavedReferenceKind) => Promise<void>;
  onRemoveDailyReport: (kind: DailyReportKind) => Promise<void>;
  onRemoveSellInFile: (index: number) => Promise<void>;
  onProcessStock: () => Promise<boolean>;
  onProcessToosOnly: () => Promise<boolean>;
  onProcessSellIn: () => Promise<boolean>;
  onClearAll: () => void;
  stockStatus: { text: string; type: 'idle' | 'ok' | 'err' };
  sellInStatus: {
    text: string;
    type: 'idle' | 'ok' | 'err';
    noteFiles: { name: string; count: number }[];
  };
}

function formatSavedTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ImportModal: React.FC<ImportModalProps> = ({
  open,
  onClose,
  files,
  onUpdateFiles,
  savedRefs,
  dailyReportsMeta,
  ttlText,
  workspaceStatus,
  onPickReferenceFile,
  onRemoveReference,
  onRemoveDailyReport,
  onRemoveSellInFile,
  onProcessStock,
  onProcessToosOnly,
  onProcessSellIn,
  onClearAll,
  stockStatus,
  sellInStatus,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [busyStock, setBusyStock] = useState(false);
  const [busyToos, setBusyToos] = useState(false);
  const [busySellIn, setBusySellIn] = useState(false);
  const [busyRef, setBusyRef] = useState<SavedReferenceKind | null>(null);
  const [busyDailyKind, setBusyDailyKind] = useState<DailyReportKind | null>(null);
  const [busySellInIdx, setBusySellInIdx] = useState<number | null>(null);
  const [refError, setRefError] = useState<string | null>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    else if (!open && dlg.open) dlg.close();
  }, [open]);

  const setStockFile = (key: keyof ImportFilesState, file: File | null) => {
    onUpdateFiles((prev) => ({ ...prev, [key]: file }));
  };

  const fixedSavedCount = (savedRefs.lista ? 1 : 0) + (savedRefs.cad0111 ? 1 : 0);

  const stagedKinds: Partial<Record<DailyReportKind, boolean>> = {
    estoque: Boolean(files.fileEstoque),
    vendas: Boolean(files.fileVendas),
    saida: Boolean(files.fileSaida),
    transito: Boolean(files.fileTransito),
    custo: Boolean(files.fileCusto),
    malha: Boolean(files.fileMalha),
    cdd: Boolean(files.fileCDD),
    producao: Boolean(files.fileProducao),
    demanda: Boolean(files.fileDemanda),
  };

  const stagedStockCount = Object.values(stagedKinds).filter(Boolean).length;

  const {
    requiredReadyCount,
    totalStockReadyCount,
    canProcessStock,
    canProcessToosOnly: canProcessToos,
    hasAnyStagedStockFile,
    hasAllSavedDaily,
  } = getDailySlotReadiness({
    dailyReportsMeta,
    stagedKinds,
    fixedSavedCount,
  });

  const sellInPendingCount = files.sellInNotes.length;

  const handlePickRef = async (kind: SavedReferenceKind, file: File) => {
    setBusyRef(kind);
    setRefError(null);
    try {
      await onPickReferenceFile(kind, file);
    } catch (e) {
      setRefError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyRef(null);
    }
  };

  const handleRemoveRef = async (kind: SavedReferenceKind) => {
    setBusyRef(kind);
    setRefError(null);
    try {
      await onRemoveReference(kind);
    } finally {
      setBusyRef(null);
    }
  };

  const handleRemoveDaily = async (kind: DailyReportKind) => {
    setBusyDailyKind(kind);
    try {
      await onRemoveDailyReport(kind);
    } finally {
      setBusyDailyKind(null);
    }
  };

  const handleRemoveSellIn = async (idx: number) => {
    setBusySellInIdx(idx);
    try {
      await onRemoveSellInFile(idx);
    } finally {
      setBusySellInIdx(null);
    }
  };

  const renderReferenceCard = (
    kind: SavedReferenceKind,
    title: string,
    subtitle: string,
    saved: SavedReferenceReport | null,
    removeAriaLabel: string
  ) => {
    const isBusy = busyRef === kind;
    return (
      <div
        className={`rounded-[16px] border px-4 py-3 transition-colors ${
          saved
            ? 'border-[#65DDA5]/35 bg-[#65DDA5]/[0.07]'
            : 'border-dashed border-white/[0.14] bg-white/[0.03]'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-[#F5F5F7]">{title}</span>
              {saved ? (
                <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold bg-[#65DDA5]/15 text-[#65DDA5] border border-[#65DDA5]/30">
                  <CheckCircle2 className="w-3 h-3" />
                  Salvo
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold bg-white/[0.06] text-[#92939E] border border-white/[0.08]">
                  Pendente
                </span>
              )}
            </div>
            <div className="text-[11px] text-[#92939E] mt-0.5">{subtitle}</div>

            {saved ? (
              <div className="mt-2 text-[11px] text-[#F5F5F7]/90 space-y-0.5">
                <div className="font-semibold truncate" title={saved.fileName}>
                  {saved.fileName}
                </div>
                <div className="text-[#92939E] tabular-nums">
                  {saved.rowCount.toLocaleString('pt-BR')} registros · atualizado em{' '}
                  {formatSavedTimestamp(saved.updatedAt)}
                </div>
              </div>
            ) : (
              <div className="mt-2 text-[11px] text-[#92939E]">
                Importe uma única vez; fica salvo até haver alteração.
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <label
              className={`bt cursor-pointer text-[11px] px-3 py-1.5 flex-1 sm:flex-initial justify-center ${
                saved ? '' : 'bt-pri'
              } ${isBusy ? 'opacity-60 pointer-events-none' : ''}`}
            >
              {isBusy ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : saved ? (
                <RefreshCw className="w-3.5 h-3.5 text-[#B9A5FF]" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              <span>{isBusy ? 'Salvando...' : saved ? 'Atualizar' : 'Importar'}</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                aria-label={saved ? `Atualizar ${title}` : `Importar ${title}`}
                disabled={isBusy}
                onChange={(e) => {
                  const picked = e.target.files?.[0] ?? null;
                  if (picked) {
                    void handlePickRef(kind, picked);
                  }
                  e.target.value = '';
                }}
              />
            </label>

            {saved && (
              <button
                type="button"
                onClick={() => void handleRemoveRef(kind)}
                disabled={isBusy}
                aria-label={removeAriaLabel}
                title="Remover arquivo salvo"
                className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 sm:p-1.5 grid place-items-center rounded-full border border-white/[0.1] bg-white/[0.04] text-[#92939E] hover:text-[#FF8FA3] hover:border-[#FF8FA3]/40 hover:bg-[#FF8FA3]/10 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderDailySlot = (
    kind: DailyReportKind,
    label: string,
    fileKey: keyof ImportFilesState,
    optional = false
  ) => {
    const file = files[fileKey] as File | null;
    const saved = dailyReportsMeta[kind] || null;
    const isBusy = busyDailyKind === kind;

    return (
      <div
        className={`rounded-[14px] border px-3 py-2.5 transition-colors ${
          file
            ? 'border-[#B9A5FF]/50 bg-[#B9A5FF]/[0.10]'
            : saved
            ? 'border-[#65DDA5]/35 bg-[#65DDA5]/[0.07]'
            : 'border-white/[0.08] bg-white/[0.03] hover:border-[#B9A5FF]/35'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-semibold text-[#F5F5F7] truncate">{label}</span>
              {optional && !file && !saved && (
                <span className="text-[10px] font-normal text-[#92939E]">(opcional)</span>
              )}
              {file ? (
                <span className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9.5px] font-bold bg-[#B9A5FF]/20 text-[#D0C4FF] border border-[#B9A5FF]/35">
                  Novo selecionado
                </span>
              ) : saved ? (
                <span className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9.5px] font-bold bg-[#65DDA5]/15 text-[#65DDA5] border border-[#65DDA5]/30">
                  <CheckCircle2 className="w-2.5 h-2.5" />
                  Salvo
                </span>
              ) : null}
            </div>

            {file ? (
              <div className="text-[11px] text-[#D0C4FF] truncate mt-0.5 font-medium" title={file.name}>
                {file.name}
              </div>
            ) : saved ? (
              <div className="mt-0.5 space-y-0.5">
                <div className="text-[11px] text-[#F5F5F7]/90 truncate font-medium" title={saved.fileName}>
                  {saved.fileName}
                </div>
                <div className="text-[10px] text-[#92939E] tabular-nums">
                  {saved.rowCount.toLocaleString('pt-BR')} linhas · {formatSavedTimestamp(saved.updatedAt)}
                </div>
              </div>
            ) : (
              <div className="text-[11px] text-[#92939E] truncate mt-0.5">
                Selecionar .xlsx, .xls ou .csv
              </div>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0 pt-0.5">
            <label
              title={saved || file ? `Substituir ${label}` : `Selecionar ${label}`}
              className={`cursor-pointer p-1.5 rounded-full border transition-colors ${
                saved || file
                  ? 'border-white/[0.1] bg-white/[0.05] text-[#D0C4FF] hover:border-[#B9A5FF]/50 hover:bg-[#B9A5FF]/15'
                  : 'border-white/[0.1] bg-white/[0.04] text-[#92939E] hover:text-[#F5F5F7] hover:border-[#B9A5FF]/40'
              } ${isBusy ? 'opacity-50 pointer-events-none' : ''}`}
            >
              {isBusy ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : saved || file ? (
                <RefreshCw className="w-3.5 h-3.5" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                aria-label={saved ? `Atualizar ${label}` : `Selecionar ${label}`}
                className="hidden"
                disabled={isBusy}
                onChange={(e) => {
                  const picked = e.target.files?.[0] ?? null;
                  if (picked) setStockFile(fileKey, picked);
                  e.target.value = '';
                }}
              />
            </label>

            {file && (
              <button
                type="button"
                onClick={() => setStockFile(fileKey, null)}
                aria-label={`Cancelar seleção de ${label}`}
                title="Cancelar seleção"
                className="p-1.5 rounded-full border border-white/[0.1] bg-white/[0.04] text-[#92939E] hover:text-[#F5F5F7] hover:bg-white/[0.1] transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {!file && saved && (
              <button
                type="button"
                onClick={() => void handleRemoveDaily(kind)}
                disabled={isBusy || busyStock || busyToos}
                aria-label={`Excluir ${label} salvo`}
                title="Excluir este relatório salvo"
                className="p-1.5 rounded-full border border-white/[0.1] bg-white/[0.04] text-[#92939E] hover:text-[#FF8FA3] hover:border-[#FF8FA3]/40 hover:bg-[#FF8FA3]/10 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const handleRunStock = async () => {
    setBusyStock(true);
    try {
      await onProcessStock();
    } finally {
      setBusyStock(false);
    }
  };

  const handleRunToosOnly = async () => {
    setBusyToos(true);
    try {
      await onProcessToosOnly();
    } finally {
      setBusyToos(false);
    }
  };

  const [busyAll, setBusyAll] = useState(false);
  const [allError, setAllError] = useState<string | null>(null);

  const hasStagedToosFile = Boolean(files.fileEstoque || files.fileSaida || files.fileDemanda);
  const hasPendingStockAction = canProcessStock && (hasAnyStagedStockFile || !hasAllSavedDaily);
  const hasPendingToosAction = !canProcessStock && canProcessToos && hasStagedToosFile;
  const hasAnyPending = hasPendingStockAction || hasPendingToosAction || sellInPendingCount > 0;

  const handleRunSellIn = async () => {
    setBusySellIn(true);
    try {
      await onProcessSellIn();
    } finally {
      setBusySellIn(false);
    }
  };

  const handleProcessAllAndFinish = async () => {
    setBusyAll(true);
    setAllError(null);
    try {
      if (hasPendingStockAction) {
        const okStock = await onProcessStock();
        if (okStock === false) {
          setAllError('Verifique o erro no Módulo 1 antes de concluir.');
          return;
        }
      } else if (hasPendingToosAction) {
        const okToos = await onProcessToosOnly();
        if (okToos === false) {
          setAllError('Verifique o erro no cálculo de TOOS antes de concluir.');
          return;
        }
      }
      if (sellInPendingCount > 0) {
        const okSellIn = await onProcessSellIn();
        if (okSellIn === false) {
          setAllError('Verifique o erro no Módulo 2 antes de concluir.');
          return;
        }
      }
      onClose();
    } catch (err) {
      setAllError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAll(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      className="w-[calc(100%-16px)] sm:w-[calc(100%-24px)] max-w-4xl max-h-[92dvh] sm:max-h-[90vh] rounded-[20px] sm:rounded-[24px] border border-[#B9A5FF]/30 bg-[#181920]/95 backdrop-blur-2xl text-[#F5F5F7] p-0 backdrop:bg-black/70 backdrop:backdrop-blur-xs m-auto shadow-[0_24px_64px_-12px_rgba(0,0,0,0.85)] overflow-hidden"
    >
      <div className="flex flex-col max-h-[92dvh] sm:max-h-[90vh]">
        {/* Header */}
        <div className="flex items-start sm:items-center justify-between gap-3 sm:gap-4 px-4 py-3.5 sm:px-6 sm:py-4 border-b border-white/[0.08]">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl grid place-items-center bg-[#B9A5FF]/15 border border-[#B9A5FF]/25 text-[#B9A5FF] shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="card-title-grad text-base">Central de Importação de Relatórios</h2>
                {workspaceStatus === 'expired' ? (
                  <span className="status-pill a text-[10px] py-0.5 px-2 gap-1">
                    <Clock className="w-3 h-3" />
                    Diários expirados (24h)
                  </span>
                ) : ttlText && ttlText !== '–' ? (
                  <span className="status-pill g text-[10px] py-0.5 px-2 gap-1">
                    <Clock className="w-3 h-3" />
                    Válido por {ttlText}
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-[#92939E] mt-0.5">
                Atualize ou exclua apenas o arquivo desejado — relatórios diários ficam salvos por
                24h e a Base fixa permanece salva.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar central de importação"
            className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 grid place-items-center rounded-full text-[#92939E] hover:text-[#F5F5F7] hover:bg-white/[0.06] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-4 sm:p-6 space-y-5 sm:space-y-6">
          {/* Base Fixa Permanente */}
          <section className="rounded-[18px] border border-[#B9A5FF]/20 bg-[#B9A5FF]/[0.04] p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Database className="w-4 h-4 text-[#B9A5FF] shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-[#F5F5F7]">
                    Base fixa · Lista de produto &amp; 01.11
                  </h3>
                  <p className="text-[11px] text-[#92939E]">
                    Atualize apenas quando houver alteração cadastral; os próximos carregamentos já
                    aproveitam esta base.
                  </p>
                </div>
              </div>
              <span
                className={`status-pill tabular-nums ${
                  fixedSavedCount === 2 ? 'ok' : 'n'
                }`}
              >
                {fixedSavedCount}/2 salvos
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {renderReferenceCard(
                'lista',
                'Lista de produto / SKUs',
                'Categorias, marcas, S4, dias mín./máx.',
                savedRefs.lista,
                'Remover Lista de produto salva'
              )}
              {renderReferenceCard(
                'cad0111',
                '01.11 · Cadastro de Produtos',
                'Fator Hecto, caixas/pallet e descrições',
                savedRefs.cad0111,
                'Remover 01.11 salvo'
              )}
            </div>

            {refError && (
              <div
                role="alert"
                className="rounded-xl border border-[#FF8FA3]/35 bg-[#FF8FA3]/10 px-3 py-2 text-xs text-[#FF8FA3] font-medium"
              >
                {refError}
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Estoque Section */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#F5F5F7]">Módulo 1 · Gestão de Estoque</h3>
                <span
                  className={`status-pill tabular-nums ${
                    canProcessStock ? 'ok' : 'n'
                  }`}
                >
                  {requiredReadyCount}/4 diários · {totalStockReadyCount}/6 prontos
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {renderDailySlot('estoque', '1 · Estoque 02.05.02', 'fileEstoque')}
                {renderDailySlot('vendas', '2 · Venda Média 03.05.09', 'fileVendas')}
                {renderDailySlot('saida', '3 · Saída do Dia · Stock Product', 'fileSaida')}
                {renderDailySlot('transito', '4 · Trânsito', 'fileTransito')}
              </div>

              <div className="pt-1">
                <div className="sl mb-2">Complementares (Custo, Fábrica &amp; TOOS)</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {renderDailySlot('custo', '5 · Tabela de preço Promax', 'fileCusto', true)}
                  {renderDailySlot('malha', '6 · Malha da semana', 'fileMalha', true)}
                  {renderDailySlot('cdd', '7 · Painel CDD', 'fileCDD', true)}
                  {renderDailySlot('producao', '8 · Produção', 'fileProducao', true)}
                  {renderDailySlot('demanda', '9 · Demanda TOOS (HL)', 'fileDemanda', true)}
                </div>
                <p className="text-[11px] text-[#92939E] mt-2">
                  Você pode substituir ou excluir apenas 1 arquivo; os demais já salvos são
                  reaproveitados automaticamente durante 24h.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <span
                  className={`text-xs flex-1 min-w-[160px] ${
                    stockStatus.type === 'err'
                      ? 'text-[#FF8FA3] font-semibold'
                      : stockStatus.type === 'ok'
                      ? 'text-[#65DDA5] font-semibold'
                      : 'text-[#92939E]'
                  }`}
                >
                  {!savedRefs.lista || !savedRefs.cad0111
                    ? 'Importe a base fixa acima e os relatórios diários.'
                    : stockStatus.text}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  {canProcessToos && !canProcessStock && (
                    <button
                      type="button"
                      disabled={busyToos || busyStock}
                      onClick={handleRunToosOnly}
                      className="bt shrink-0 border-[#B9A5FF]/40 text-[#D0C4FF]"
                      title="Processar apenas Ressuprimento TOOS com 02.05.02, Saída e base fixa"
                    >
                      {busyToos ? 'Calculando...' : 'Processar só TOOS'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyStock || !canProcessStock}
                    onClick={handleRunStock}
                    className="bt bt-pri shrink-0"
                  >
                    {busyStock
                      ? 'Processando...'
                      : stagedStockCount > 0 && hasAllSavedDaily
                      ? `Atualizar (${stagedStockCount})`
                      : hasAllSavedDaily && stagedStockCount === 0
                      ? 'Reprocessar base'
                      : 'Processar estoque'}
                  </button>
                </div>
              </div>
            </section>

            {/* Sell-In Section */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#F5F5F7]">
                  Módulo 2 · Sell-In &amp; Hectolitragem
                </h3>
                <span className="status-pill n tabular-nums">
                  {sellInPendingCount} pendente(s)
                </span>
              </div>

              <div className="space-y-2">
                <label
                  className={`flex items-center justify-between gap-3 rounded-[14px] border px-3.5 py-2.5 cursor-pointer transition-colors ${
                    files.sellInNotes.length > 0
                      ? 'border-[#65DDA5]/35 bg-[#65DDA5]/[0.07]'
                      : 'border-white/[0.08] bg-white/[0.03] hover:border-[#B9A5FF]/40 hover:bg-[#B9A5FF]/[0.06]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#F5F5F7]">
                      03.02.37 (Notas de entrada · múltiplos arquivos)
                    </div>
                    <div className="text-[11px] text-[#92939E] mt-0.5">
                      {files.sellInNotes.length > 0
                        ? `${files.sellInNotes.length} arquivo(s) aguardando processamento`
                        : sellInStatus.noteFiles.length > 0
                        ? `${sellInStatus.noteFiles.length} arquivo(s) já salvos (validade 24h)`
                        : 'Selecione um ou mais arquivos .xlsx/.xls'}
                    </div>
                  </div>
                  <Upload className="w-4 h-4 text-[#92939E] shrink-0" />
                  <input
                    type="file"
                    accept=".xlsx,.xls"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      const picked = Array.from(e.target.files || []);
                      if (picked.length) {
                        onUpdateFiles((prev) => ({
                          ...prev,
                          sellInNotes: [
                            ...prev.sellInNotes,
                            ...picked.filter(
                              (p) =>
                                !prev.sellInNotes.some(
                                  (x) => x.name === p.name && x.size === p.size
                                )
                            ),
                          ],
                        }));
                      }
                      e.target.value = '';
                    }}
                  />
                </label>

                {files.sellInNotes.length > 0 && (
                  <div className="rounded-[14px] border border-[#B9A5FF]/30 bg-[#B9A5FF]/[0.06] p-2.5 text-xs space-y-1 max-h-24 overflow-y-auto">
                    {files.sellInNotes.map((f, idx) => (
                      <div key={`${f.name}-${idx}`} className="flex items-center justify-between gap-2">
                        <span className="truncate text-[#D0C4FF] font-medium">{f.name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateFiles((prev) => ({
                              ...prev,
                              sellInNotes: prev.sellInNotes.filter((_, i) => i !== idx),
                            }))
                          }
                          aria-label={`Remover ${f.name} da fila`}
                          className="p-1 rounded-full text-[#92939E] hover:text-[#FF8FA3] hover:bg-white/[0.06]"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="rounded-[14px] border border-white/[0.08] bg-white/[0.02] px-3.5 py-2.5 text-[11px] text-[#92939E] flex items-center justify-between gap-2">
                  <span>Cruzamento automático com base fixa:</span>
                  <span className="font-semibold text-[#F5F5F7] tabular-nums">
                    01.11 {savedRefs.cad0111 ? '✓' : '· pendente'} · Lista{' '}
                    {savedRefs.lista ? '✓' : '· pendente'}
                  </span>
                </div>
              </div>

              {sellInStatus.noteFiles.length > 0 && (
                <div className="rounded-[14px] border border-white/[0.08] bg-white/[0.02] p-3 text-xs text-[#92939E] space-y-1.5 max-h-32 overflow-y-auto">
                  {sellInStatus.noteFiles.map((nf, idx) => (
                    <div key={`${nf.name}-${idx}`} className="flex items-center justify-between gap-2">
                      <span className="truncate text-[#F5F5F7]">{nf.name}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="tabular-nums">{nf.count} linhas</span>
                        <button
                          type="button"
                          disabled={busySellInIdx === idx || busySellIn}
                          onClick={() => void handleRemoveSellIn(idx)}
                          aria-label={`Excluir arquivo Sell-In ${nf.name}`}
                          title="Excluir este arquivo salvo"
                          className="p-1 rounded-full text-[#92939E] hover:text-[#FF8FA3] hover:bg-[#FF8FA3]/10 transition-colors"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-2">
                <span
                  className={`text-xs ${
                    sellInStatus.type === 'err'
                      ? 'text-[#FF8FA3] font-semibold'
                      : sellInStatus.type === 'ok'
                      ? 'text-[#65DDA5] font-semibold'
                      : 'text-[#92939E]'
                  }`}
                >
                  {sellInStatus.text}
                </span>
                <button
                  type="button"
                  disabled={busySellIn || sellInPendingCount === 0}
                  onClick={handleRunSellIn}
                  className="bt bt-pri shrink-0"
                >
                  {busySellIn ? 'Processando...' : `Processar Sell-In (${sellInPendingCount})`}
                </button>
              </div>
            </section>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-col-reverse sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2.5 sm:gap-3 px-4 py-3.5 sm:px-6 sm:py-4 border-t border-white/[0.08] bg-white/[0.02]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClearAll}
              className="bt w-full sm:w-auto border-[#FF8FA3]/30 text-[#FF8FA3] hover:border-[#FF8FA3]/60 hover:bg-[#FF8FA3]/10"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Limpar diários</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            {allError && (
              <span className="text-xs text-[#FF8FA3] font-semibold sm:mr-2">{allError}</span>
            )}
            {hasAnyPending ? (
              <button
                type="button"
                onClick={handleProcessAllAndFinish}
                disabled={busyAll || busyStock || busySellIn}
                className="bt bt-pri bg-gradient-to-r from-[#8B5CF6] via-[#7C3AED] to-[#6366F1] font-bold text-white shadow-lg hover:brightness-110 active:scale-[0.98] transition-all px-4 py-2.5 h-auto min-h-[42px] whitespace-normal text-center"
              >
                {busyAll ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin mr-1.5 inline" />
                    Processando relatórios...
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5 mr-1.5 inline" />
                    {stagedStockCount > 0 && hasAllSavedDaily && sellInPendingCount === 0
                      ? 'ATUALIZAR E CONCLUIR'
                      : 'IMPORTAR TODOS OS RELATÓRIOS E CONCLUIR'}
                  </>
                )}
              </button>
            ) : (
              <button type="button" onClick={onClose} className="bt bt-pri w-full sm:w-auto">
                Concluir
              </button>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
};
