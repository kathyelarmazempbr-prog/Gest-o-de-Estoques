import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  Package,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import {
  FabricaProcessed,
  HectoEntry,
  PuxadaDocument,
  PuxadaLoad,
  PuxadaLoadItem,
  PuxadaReportOrder,
  SkuItem,
  TempPuxadaState,
} from '../types/dashboard';
import { chave, fmt, formatIsoDateBR, numeroBR } from '../utils/formatters';
import { readSpreadsheetFile, rowsFromWorkbook } from '../utils/excelIo';
import {
  buildAtlasPalletDivisorMap,
  buildSkuLookupMap,
  canonicalFactoryKey,
  convertAtlasOrderItemsToLoadItems,
  createEmptyLoad,
  createId,
  createNewPuxadaDocument,
  formatShortWeekdayDateBR,
  getAssignedOrderTokens,
  getMalhaPaletesForFactory,
  getOrderDistinctRemessas,
  isAtlasOrderInAnyCarga,
  isItemMarkedInFactory,
  lookupSkuByCode,
  normalizePlate,
  parsePuxadaReportRows,
  ReguaItemStatus,
  resolveAtlasItemUnits,
  resolveCanonicalFactory,
  resolveLoadItemMetrics,
  resolvePalletDivisor,
  summarizeLoad,
  summarizePuxadaConferencia,
} from '../utils/puxadaProcessor';

interface PuxadaScheduleViewProps {
  state: TempPuxadaState;
  skus: SkuItem[];
  hecto?: Record<string, HectoEntry>;
  fabricaData: FabricaProcessed;
  onImportAtlas: (fileName: string, orders: PuxadaReportOrder[]) => void;
  onCreatePuxada: (doc: PuxadaDocument) => void;
  onUpdatePuxada: (doc: PuxadaDocument) => void;
  onDeletePuxada: (id: string) => void;
  onClearTemp: () => void;
  onToast: (msg: string) => void;
}

interface DraftRowInputs {
  skuQuery: string;
  selectedSku: SkuItem | null;
  caixas: string;
  pedido: string;
  palete: string;
  showDropdown: boolean;
}

const EMPTY_DRAFT_ROW: DraftRowInputs = {
  skuQuery: '',
  selectedSku: null,
  caixas: '',
  pedido: '',
  palete: '',
  showDropdown: false,
};

const TODAY_ISO = () => new Date().toISOString().slice(0, 10);

export const PuxadaScheduleView: React.FC<PuxadaScheduleViewProps> = ({
  state,
  skus,
  hecto,
  fabricaData,
  onImportAtlas,
  onCreatePuxada,
  onUpdatePuxada,
  onDeletePuxada,
  onClearTemp,
  onToast,
}) => {
  const atlasFileInputRef = useRef<HTMLInputElement | null>(null);
  const modalAtlasInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedPuxadaId, setSelectedPuxadaId] = useState<string | null>(null);
  const [importingAtlas, setImportingAtlas] = useState(false);
  const [importError, setImportError] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // List filters
  const [listSearch, setListSearch] = useState('');
  const [listStatusTab, setListStatusTab] = useState<'all' | 'rascunho' | 'confirmada'>('all');

  // Detail state
  const [activeReguaFilter, setActiveReguaFilter] = useState<ReguaItemStatus | null>(null);
  const [secondDriverOpen, setSecondDriverOpen] = useState<Record<string, boolean>>({});
  const [customFactoryLoads, setCustomFactoryLoads] = useState<Record<string, boolean>>({});
  const [draftRowByLoad, setDraftRowByLoad] = useState<Record<string, DraftRowInputs>>({});
  const [vasilhamesOpen, setVasilhamesOpen] = useState(false);
  const [atlasModalLoadId, setAtlasModalLoadId] = useState<string | null>(null);
  const [atlasImportOnlyMarked, setAtlasImportOnlyMarked] = useState(true);

  const skuMap = useMemo(() => buildSkuLookupMap(skus), [skus]);
  const atlasDivisors = useMemo(
    () => buildAtlasPalletDivisorMap(state.orders, skuMap),
    [state.orders, skuMap]
  );

  const selectedPuxada = useMemo(
    () => state.puxadas.find((p) => p.id === selectedPuxadaId) ?? null,
    [state.puxadas, selectedPuxadaId]
  );

  // Available factory names deduplicated canonically ("950 - F. Pernambuco" == "F. PERNAMBUCO")
  const factoryOptions = useMemo(() => {
    const byKey = new Map<string, string>();
    const registerFactory = (raw: string, prefer: boolean) => {
      const clean = raw.trim();
      if (!clean) return;
      const key = canonicalFactoryKey(clean) || clean.toUpperCase();
      if (prefer || !byKey.has(key)) {
        byKey.set(key, clean);
      }
    };
    fabricaData.fabOrigens.forEach((f) => registerFactory(f.nome, true));
    state.orders.forEach((o) => registerFactory(o.fabrica, false));
    state.puxadas.forEach((p) =>
      p.cargas.forEach((c) => registerFactory(c.fabrica, false))
    );
    return Array.from(byKey.values()).sort((a, b) => a.localeCompare(b));
  }, [fabricaData.fabOrigens, state.orders, state.puxadas]);

  useEffect(() => {
    setActiveReguaFilter(null);
    setConfirmDeleteId(null);
  }, [selectedPuxadaId]);

  useEffect(() => {
    if (!vasilhamesOpen && !atlasModalLoadId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setVasilhamesOpen(false);
        setAtlasModalLoadId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [vasilhamesOpen, atlasModalLoadId]);

  const handleAtlasUpload = async (
    file: File | undefined,
    targetLoadId?: string | null
  ) => {
    if (!file) return;
    setImportingAtlas(true);
    setImportError('');
    try {
      const wb = await readSpreadsheetFile(file, { cellDates: true });
      const rows = rowsFromWorkbook(wb);
      const orders = parsePuxadaReportRows(rows);
      if (!orders.length) {
        const msg = 'Nenhum pedido encontrado no arquivo do Atlas.';
        setImportError(msg);
        onToast(msg);
        return;
      }
      onImportAtlas(file.name, orders);
      const markedCount = orders.reduce((s, o) => s + o.itensMarcadosCount, 0);
      onToast(
        `Atlas importado: ${orders.length} pedido(s) e ${markedCount} item(ns) marcado(s) na fábrica.`
      );
      if (targetLoadId && orders.length === 1 && selectedPuxada) {
        handleApplyAtlasOrderToLoad(targetLoadId, orders[0], atlasImportOnlyMarked);
        setAtlasModalLoadId(null);
      }
    } catch (err) {
      const msg = (err as Error).message || 'Não foi possível ler o arquivo do Atlas.';
      setImportError(msg);
      onToast(msg);
    } finally {
      setImportingAtlas(false);
    }
  };

  const handleCreateBlankPuxada = () => {
    const doc = createNewPuxadaDocument(state.nextNumber, 'Guarabira');
    onCreatePuxada(doc);
    setSelectedPuxadaId(doc.id);
  };

  const handleApplyAtlasOrderToLoad = (
    loadId: string,
    order: PuxadaReportOrder,
    onlyMarked: boolean
  ) => {
    if (!selectedPuxada) return;
    const newItems = convertAtlasOrderItemsToLoadItems(order, onlyMarked, skuMap, hecto);
    if (!newItems.length) {
      onToast('Este pedido não possui itens marcados para importar.');
      return;
    }

    const canonicalFab = resolveCanonicalFactory(order.fabrica, fabricaData);
    const updated: PuxadaDocument = {
      ...selectedPuxada,
      cargas: selectedPuxada.cargas.map((load) => {
        if (load.id !== loadId) return load;
        return {
          ...load,
          fabrica: load.fabrica ? resolveCanonicalFactory(load.fabrica, fabricaData) : canonicalFab,
          // Placa e motorista são preenchidos manualmente
          dataSaida: load.dataSaida || order.dataPuxada,
          itens: [...load.itens, ...newItems],
        };
      }),
    };
    onUpdatePuxada(updated);
    setAtlasModalLoadId(null);
    onToast(
      `${newItems.length} produto(s) do pedido ${order.pedido} adicionados à Carga.`
    );
  };

  const updateCarga = (loadId: string, patch: Partial<PuxadaLoad>) => {
    if (!selectedPuxada) return;
    onUpdatePuxada({
      ...selectedPuxada,
      cargas: selectedPuxada.cargas.map((c) => (c.id === loadId ? { ...c, ...patch } : c)),
    });
  };

  const handleCardQuickToggleArrived = (doc: PuxadaDocument) => {
    const nextChegou = !doc.cargas.every((c) => c.chegou);
    const today = TODAY_ISO();
    onUpdatePuxada({
      ...doc,
      cargas: doc.cargas.map((c) => ({
        ...c,
        chegou: nextChegou,
        chegouEm: nextChegou ? c.chegouEm || c.dataPrevisao || today : c.chegouEm,
      })),
    });
    onToast(
      nextChegou
        ? `Chegada marcada na Puxada nº ${doc.numero}.`
        : `Marcação de chegada removida da Puxada nº ${doc.numero}.`
    );
  };

  const handleCardQuickDateChange = (doc: PuxadaDocument, newDate: string) => {
    onUpdatePuxada({
      ...doc,
      cargas: doc.cargas.map((c) => ({ ...c, chegouEm: newDate })),
    });
  };

  const handleCardQuickToggleLancada = (doc: PuxadaDocument) => {
    const nextLancada = !doc.cargas.every((c) => c.lancadaSistema);
    onUpdatePuxada({
      ...doc,
      cargas: doc.cargas.map((c) => ({ ...c, lancadaSistema: nextLancada })),
    });
    onToast(
      nextLancada
        ? `Puxada nº ${doc.numero} marcada como lançada no sistema.`
        : `Lançamento no sistema desmarcado na Puxada nº ${doc.numero}.`
    );
  };

  const getDraftRow = (loadId: string): DraftRowInputs =>
    draftRowByLoad[loadId] ?? EMPTY_DRAFT_ROW;

  const setDraftRow = (loadId: string, patch: Partial<DraftRowInputs>) => {
    setDraftRowByLoad((prev) => ({
      ...prev,
      [loadId]: { ...(prev[loadId] ?? EMPTY_DRAFT_ROW), ...patch },
    }));
  };

  const handleAddManualItem = (load: PuxadaLoad) => {
    const draft = getDraftRow(load.id);
    const sku = draft.selectedSku;
    const rawQuery = draft.skuQuery.trim();
    const typedCaixas = Math.round(numeroBR(draft.caixas));
    const typedPal = numeroBR(draft.palete);

    let finalCaixas = typedCaixas;
    const skuDivisor = sku
      ? resolvePalletDivisor(sku.sku, sku, hecto, undefined, atlasDivisors)
      : 0;
    if (finalCaixas <= 0 && typedPal > 0 && skuDivisor > 0) {
      finalCaixas = Math.round(typedPal * skuDivisor);
    }

    if (!sku && !rawQuery) {
      onToast('Digite ou selecione o produto antes de adicionar.');
      return;
    }
    if (finalCaixas <= 0) {
      onToast('Informe a quantidade de caixas (ou paletes).');
      return;
    }

    const codProduto = sku ? sku.sku : chave(rawQuery.split(' ')[0]) || rawQuery;
    const produto = sku ? sku.produto : rawQuery;

    const newItem: PuxadaLoadItem = {
      id: createId('it'),
      codProduto,
      produto,
      caixas: finalCaixas,
      pedido: draft.pedido.trim(),
      paletesManual: typedPal > 0 ? typedPal : undefined,
    };

    updateCarga(load.id, { itens: [...load.itens, newItem] });
    setDraftRowByLoad((prev) => ({ ...prev, [load.id]: EMPTY_DRAFT_ROW }));
  };

  const filteredPuxadas = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    return state.puxadas.filter((p) => {
      if (listStatusTab !== 'all' && p.status !== listStatusTab) return false;
      if (!q) return true;
      const numMatch = `puxada ${p.numero}`.includes(q) || String(p.numero) === q;
      if (numMatch) return true;
      return p.cargas.some(
        (c) =>
          c.placa.toLowerCase().includes(q) ||
          c.motorista.toLowerCase().includes(q) ||
          (c.motorista2 || '').toLowerCase().includes(q) ||
          c.fabrica.toLowerCase().includes(q) ||
          c.itens.some(
            (it) =>
              it.codProduto.toLowerCase().includes(q) ||
              it.produto.toLowerCase().includes(q) ||
              it.pedido.toLowerCase().includes(q)
          )
      );
    });
  }, [state.puxadas, listSearch, listStatusTab]);

  const conferencia = useMemo(
    () =>
      selectedPuxada
        ? summarizePuxadaConferencia(selectedPuxada, skuMap, hecto, atlasDivisors)
        : null,
    [selectedPuxada, skuMap, hecto, atlasDivisors]
  );

  // ============================================================================
  // DETAIL / EDITOR VIEW (Matches Images 2 & 4)
  // ============================================================================
  if (selectedPuxada && conferencia) {
    const isConfirmed = selectedPuxada.status === 'confirmada';
    const regua = selectedPuxada.regua;
    const confirmedDateText = selectedPuxada.confirmedAt
      ? formatIsoDateBR(selectedPuxada.confirmedAt.slice(0, 10))
      : '';
    const emptyLoadNumbers = selectedPuxada.cargas
      .filter((c) => c.itens.length === 0)
      .map((c) => c.numero);

    return (
      <div className="space-y-4">
        <input
          ref={modalAtlasInputRef}
          type="file"
          accept=".csv,.xlsx,.xls"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            void handleAtlasUpload(f, atlasModalLoadId);
          }}
          className="hidden"
        />

        {/* Top Editor Header */}
        <div className="glass-card-static flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSelectedPuxadaId(null)}
              className="bt h-9 px-3 shrink-0"
              aria-label="Voltar para lista de puxadas"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Voltar</span>
            </button>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-[#F5F5F7]">
                  Puxada nº {selectedPuxada.numero} · {selectedPuxada.revenda}
                </h2>
                <span
                  className={`rounded-[6px] border px-2 py-0.5 text-[11px] font-semibold ${
                    isConfirmed
                      ? 'border-[#65DDA5]/35 bg-[#65DDA5]/15 text-[#65DDA5]'
                      : 'border-[#FBBF24]/35 bg-[#FBBF24]/10 text-[#FBBF24]'
                  }`}
                >
                  {isConfirmed ? 'Confirmada' : 'Rascunho'}
                </span>
              </div>
              <p className="text-xs text-[#92939E] mt-0.5">
                {isConfirmed
                  ? `Confirmada em ${confirmedDateText} — conferência salva localmente.`
                  : 'Rascunho temporário local · alterações salvas automaticamente neste navegador.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 text-xs text-[#65DDA5] font-medium mr-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#65DDA5]" />
              Tudo salvo
            </span>

            <button
              type="button"
              onClick={() => setVasilhamesOpen(true)}
              className="bt h-9 px-3.5"
              title="Ver resumo de garrafeiras/vasilhames retornáveis desta puxada"
            >
              <Package className="w-3.5 h-3.5" />
              <span>Vasilhames ({conferencia.vasilhames.length})</span>
            </button>

            {confirmDeleteId === selectedPuxada.id ? (
              <div className="inline-flex items-center gap-2 rounded-full border border-[#FF8FA3]/40 bg-[#FF8FA3]/10 px-3 py-1">
                <span className="text-[11px] font-semibold text-[#FF8FA3]">Excluir puxada?</span>
                <button
                  type="button"
                  onClick={() => {
                    onDeletePuxada(selectedPuxada.id);
                    setSelectedPuxadaId(null);
                  }}
                  className="text-[11px] font-bold text-[#FF8FA3] hover:underline"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="text-[11px] text-[#92939E] hover:text-[#F5F5F7]"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteId(selectedPuxada.id)}
                className="bt h-9 px-3 text-[#FF8FA3]"
                title="Excluir esta puxada"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Anotação da puxada */}
        <div className="glass-card-static space-y-1.5 py-4">
          <label htmlFor="puxada-anotacao" className="block text-xs font-semibold text-[#F5F5F7]">
            Anotação da puxada{' '}
            <span className="font-normal text-[#92939E]">
              — lembrete para quem acompanha (aparece no quadro)
            </span>
          </label>
          <textarea
            id="puxada-anotacao"
            rows={2}
            value={selectedPuxada.anotacao}
            onChange={(e) =>
              onUpdatePuxada({ ...selectedPuxada, anotacao: e.target.value })
            }
            placeholder="Ex.: manutenção de pneus da QFT5743 marcada para quinta; motorista troca em Campina"
            className="w-full rounded-[12px] border border-white/[0.12] bg-white/[0.04] px-3.5 py-2 text-[13px] text-[#F5F5F7] placeholder:text-[#92939E]/60 focus:outline-none focus:border-[#B9A5FF]"
          />
        </div>

        {/* Main 2-Column Editor + Conferência */}
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-4 items-start">
          {/* LEFT: CARGAS */}
          <div className="space-y-4 min-w-0">
            {selectedPuxada.cargas.map((load) => {
              const loadSummary = summarizeLoad(load, skuMap, regua, hecto, atlasDivisors);
              const malhaPaletes = getMalhaPaletesForFactory(fabricaData, load.fabrica);
              const canEditLoad = !isConfirmed || Boolean(load.editing);
              const resolvedSelectFactory = (() => {
                if (!load.fabrica) return '';
                if (factoryOptions.includes(load.fabrica)) return load.fabrica;
                const lk = canonicalFactoryKey(load.fabrica);
                return factoryOptions.find((f) => canonicalFactoryKey(f) === lk) ?? load.fabrica;
              })();
              const isCustomFac =
                Boolean(customFactoryLoads[load.id]) ||
                (Boolean(resolvedSelectFactory) && !factoryOptions.includes(resolvedSelectFactory));
              const draft = getDraftRow(load.id);
              const matchingSkus =
                draft.skuQuery.trim().length > 0 && draft.showDropdown
                  ? skus
                      .filter((s) => {
                        const q = draft.skuQuery.trim().toLowerCase();
                        return (
                          s.sku.toLowerCase().includes(q) ||
                          s.codS4.toLowerCase().includes(q) ||
                          s.produto.toLowerCase().includes(q)
                        );
                      })
                      .slice(0, 8)
                  : [];

              return (
                <section
                  key={load.id}
                  className="glass-card-static space-y-4"
                >
                  {/* Carga Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-white/[0.08]">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#F5F5F7]">
                        <Truck className="w-4 h-4 text-[#B9A5FF]" />
                        Carga {load.numero}
                      </span>
                      <span className="text-xs text-[#92939E] tabular-nums">
                        {loadSummary.totalItens} {loadSummary.totalItens === 1 ? 'item' : 'itens'} ·{' '}
                        {fmt(loadSummary.totalCaixas, 0)} cx · {fmt(loadSummary.totalHl, 2)} hl
                      </span>
                      {(loadSummary.totalPaletes > 0 || isConfirmed) && (
                        <span className="rounded-[6px] border border-white/[0.12] bg-white/[0.04] px-2 py-0.5 text-[11px] font-semibold text-[#D0C4FF] tabular-nums">
                          {fmt(loadSummary.totalPaletes, 1)} de 28 paletes
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {isConfirmed && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              updateCarga(load.id, { lancadaSistema: !load.lancadaSistema })
                            }
                            className={`bt h-8 px-3 text-[11.5px] ${
                              load.lancadaSistema
                                ? 'border-[#65DDA5]/45 bg-[#65DDA5]/15 text-[#65DDA5]'
                                : ''
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Lançada no sistema</span>
                          </button>

                          <div className="flex items-center gap-1.5">
                            <input
                              type="date"
                              aria-label={`Data de chegada efetiva da Carga ${load.numero}`}
                              value={load.chegouEm}
                              onChange={(e) => updateCarga(load.id, { chegouEm: e.target.value })}
                              className="h-8 rounded-[10px] border border-white/[0.14] bg-white/[0.04] px-2.5 text-xs tabular-nums text-[#F5F5F7] focus:outline-none focus:border-[#B9A5FF]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const nextChegou = !load.chegou;
                                updateCarga(load.id, {
                                  chegou: nextChegou,
                                  chegouEm: nextChegou
                                    ? load.chegouEm || load.dataPrevisao || TODAY_ISO()
                                    : load.chegouEm,
                                });
                              }}
                              className={`bt h-8 px-3 text-[11.5px] ${
                                load.chegou
                                  ? 'border-[#FF8FA3]/40 bg-[#9F1239] text-white font-bold'
                                  : ''
                              }`}
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Chegou</span>
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => updateCarga(load.id, { editing: !load.editing })}
                            className={`bt h-8 px-3 text-[11.5px] ${
                              load.editing ? 'border-[#B9A5FF]/50 text-[#D0C4FF]' : ''
                            }`}
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            <span>{load.editing ? 'Fechar ajuste' : 'Ajustar carga'}</span>
                          </button>
                        </>
                      )}

                      {canEditLoad && (
                        <button
                          type="button"
                          onClick={() => {
                            const remaining = selectedPuxada.cargas
                              .filter((c) => c.id !== load.id)
                              .map((c, idx) => ({ ...c, numero: idx + 1 }));
                            onUpdatePuxada({ ...selectedPuxada, cargas: remaining });
                          }}
                          aria-label={`Remover Carga ${load.numero}`}
                          className="bt h-8 px-2.5 text-[#FF8FA3]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Carga Form Row */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.1fr_0.8fr_1fr_1fr_1.2fr] gap-3 items-start">
                    <div>
                      <label className="sl block mb-1 whitespace-nowrap">Fábrica</label>
                      {isCustomFac ? (
                        <div className="flex gap-1">
                          <input
                            type="text"
                            value={load.fabrica}
                            disabled={!canEditLoad}
                            onChange={(e) => updateCarga(load.id, { fabrica: e.target.value })}
                            placeholder="Nome da fábrica"
                            className="w-full h-9 rounded-[10px] border border-white/[0.14] bg-white/[0.04] px-2.5 text-xs text-[#F5F5F7] disabled:opacity-65 focus:outline-none focus:border-[#B9A5FF]"
                          />
                          {factoryOptions.length > 0 && canEditLoad && (
                            <button
                              type="button"
                              onClick={() =>
                                setCustomFactoryLoads((p) => ({ ...p, [load.id]: false }))
                              }
                              className="bt h-9 px-2 text-[10px]"
                              title="Escolher da lista"
                            >
                              Lista
                            </button>
                          )}
                        </div>
                      ) : (
                        <select
                          value={resolvedSelectFactory}
                          disabled={!canEditLoad}
                          onChange={(e) => {
                            if (e.target.value === '__CUSTOM__') {
                              setCustomFactoryLoads((p) => ({ ...p, [load.id]: true }));
                              updateCarga(load.id, { fabrica: '' });
                            } else {
                              updateCarga(load.id, { fabrica: e.target.value });
                            }
                          }}
                          className="w-full h-9 rounded-[10px] border border-white/[0.14] bg-white/[0.04] px-2.5 text-xs text-[#F5F5F7] disabled:opacity-65 focus:outline-none focus:border-[#B9A5FF]"
                        >
                          <option value="" className="bg-[#181920]">
                            fábrica...
                          </option>
                          {factoryOptions.map((f) => (
                            <option key={f} value={f} className="bg-[#181920]">
                              {f}
                            </option>
                          ))}
                          <option value="__CUSTOM__" className="bg-[#181920]">
                            + Outra fábrica...
                          </option>
                        </select>
                      )}
                      {malhaPaletes !== null && (
                        <div className="text-[10.5px] text-[#92939E] mt-1 tabular-nums">
                          malha da semana: {fmt(malhaPaletes, 0)} paletas
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="sl block mb-1 whitespace-nowrap">Placa</label>
                      <input
                        type="text"
                        value={load.placa}
                        disabled={!canEditLoad}
                        onChange={(e) =>
                          updateCarga(load.id, { placa: normalizePlate(e.target.value) })
                        }
                        placeholder="QFT5743"
                        className="w-full h-9 rounded-[10px] border border-white/[0.14] bg-white/[0.04] px-2.5 font-mono text-xs uppercase text-[#F5F5F7] disabled:opacity-65 focus:outline-none focus:border-[#B9A5FF]"
                      />
                    </div>

                    <div>
                      <label className="sl block mb-1 whitespace-nowrap">Motorista</label>
                      <input
                        type="text"
                        value={load.motorista}
                        disabled={!canEditLoad}
                        onChange={(e) => updateCarga(load.id, { motorista: e.target.value })}
                        placeholder="Nome do motorista"
                        className="w-full h-9 rounded-[10px] border border-white/[0.14] bg-white/[0.04] px-2.5 text-xs text-[#F5F5F7] disabled:opacity-65 focus:outline-none focus:border-[#B9A5FF]"
                      />
                      {secondDriverOpen[load.id] || load.motorista2 ? (
                        <input
                          type="text"
                          value={load.motorista2 || ''}
                          disabled={!canEditLoad}
                          onChange={(e) => updateCarga(load.id, { motorista2: e.target.value })}
                          placeholder="2º motorista (opcional)"
                          className="w-full h-8 mt-1.5 rounded-[10px] border border-white/[0.12] bg-white/[0.03] px-2.5 text-[11.5px] text-[#F5F5F7] disabled:opacity-65 focus:outline-none focus:border-[#B9A5FF]"
                        />
                      ) : (
                        canEditLoad && (
                          <button
                            type="button"
                            onClick={() =>
                              setSecondDriverOpen((p) => ({ ...p, [load.id]: true }))
                            }
                            className="text-[11px] font-semibold text-[#D0C4FF] hover:underline mt-1 inline-block"
                          >
                            + 2º motorista
                          </button>
                        )
                      )}
                    </div>

                    <div>
                      <label className="sl block mb-1 whitespace-nowrap">Saída</label>
                      <input
                        type="date"
                        value={load.dataSaida}
                        disabled={!canEditLoad}
                        onChange={(e) => updateCarga(load.id, { dataSaida: e.target.value })}
                        className="w-full h-9 rounded-[10px] border border-white/[0.14] bg-white/[0.04] px-2.5 text-xs tabular-nums text-[#F5F5F7] disabled:opacity-65 focus:outline-none focus:border-[#B9A5FF]"
                      />
                    </div>

                    <div>
                      <label className="sl block mb-1 whitespace-nowrap">Previsão de chegada</label>
                      <input
                        type="date"
                        value={load.dataPrevisao}
                        disabled={!canEditLoad}
                        onChange={(e) => updateCarga(load.id, { dataPrevisao: e.target.value })}
                        className="w-full h-9 rounded-[10px] border border-white/[0.14] bg-white/[0.04] px-2.5 text-xs tabular-nums text-[#F5F5F7] disabled:opacity-65 focus:outline-none focus:border-[#B9A5FF]"
                      />
                      {!load.dataPrevisao && (
                        <div className="text-[10.5px] text-[#FBBF24] mt-1">
                          sem data: fica fora da conta
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Carga Products Table / Empty State */}
                  {load.itens.length === 0 ? (
                    <div className="border-t border-white/[0.08] pt-5 pb-3 text-center text-xs text-[#92939E]">
                      Nenhum produto nesta carga ainda.
                    </div>
                  ) : (
                    <>
                      {/* Mobile Item Cards */}
                      <div className="md:hidden space-y-2">
                        {load.itens.map((item) => {
                          const m = resolveLoadItemMetrics(
                            item,
                            skuMap,
                            regua,
                            hecto,
                            atlasDivisors
                          );
                          const displayCod = m.skuMatch ? m.skuMatch.sku : item.codProduto;
                          const displayName = m.skuMatch?.produto || item.produto;
                          const highlighted = activeReguaFilter === m.reguaStatus;
                          return (
                            <div
                              key={item.id}
                              className={`rounded-[14px] border p-3 space-y-2 ${
                                highlighted
                                  ? 'border-[#B9A5FF]/70 bg-[#B9A5FF]/[0.1]'
                                  : 'border-white/[0.08] bg-white/[0.02]'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-[#F5F5F7] break-words">
                                    <span className="text-[#92939E] tabular-nums mr-1.5">
                                      {displayCod}
                                    </span>
                                    {displayName}
                                  </div>
                                  <div className="text-[11px] text-[#92939E] mt-0.5 tabular-nums">
                                    {m.estoqueAtual !== null
                                      ? `estoque ${fmt(m.estoqueAtual, 0)} · venda ${fmt(
                                          m.vendaDia,
                                          1
                                        )}/dia útil · `
                                      : ''}
                                    {fmt(m.hl, 2)} hl
                                  </div>
                                </div>
                                {canEditLoad && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateCarga(load.id, {
                                        itens: load.itens.filter((x) => x.id !== item.id),
                                      })
                                    }
                                    className="text-[#92939E] hover:text-[#FF8FA3] p-1"
                                    aria-label={`Remover ${item.produto}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>

                              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/[0.06] text-xs tabular-nums">
                                <div>
                                  <span className="block text-[10.5px] text-[#92939E]">Caixas</span>
                                  {canEditLoad ? (
                                    <input
                                      type="number"
                                      min="0"
                                      value={item.caixas}
                                      onChange={(e) => {
                                        const val = Math.max(0, Math.round(Number(e.target.value) || 0));
                                        updateCarga(load.id, {
                                          itens: load.itens.map((x) =>
                                            x.id === item.id ? { ...x, caixas: val } : x
                                          ),
                                        });
                                      }}
                                      className="w-20 h-7 mt-0.5 rounded-[8px] border border-white/[0.14] bg-white/[0.05] px-2 text-xs text-[#F5F5F7]"
                                    />
                                  ) : (
                                    <strong>{fmt(item.caixas, 0)}</strong>
                                  )}
                                </div>
                                <div>
                                  <span className="block text-[10.5px] text-[#92939E]">Pedido</span>
                                  <strong className="text-[#F5F5F7]">{item.pedido || '–'}</strong>
                                </div>
                                <div>
                                  <span className="block text-[10.5px] text-[#92939E]">Paletes</span>
                                  <strong className="text-[#F5F5F7]">= {fmt(m.paletes, 1)}</strong>
                                </div>
                              </div>

                              <div className="flex items-center justify-between pt-1 text-xs tabular-nums">
                                <span className="text-[#92939E]">Estoque depois:</span>
                                <span
                                  className={`font-semibold ${
                                    m.reguaStatus === 'curto'
                                      ? 'text-[#FBBF24]'
                                      : m.reguaStatus === 'acima'
                                      ? 'text-[#22D3EE]'
                                      : m.reguaStatus === 'na_regua'
                                      ? 'text-[#65DDA5]'
                                      : 'text-[#92939E]'
                                  }`}
                                >
                                  {m.diasDepois !== null
                                    ? `${fmt(m.diasDepois, 1)} dias`
                                    : 'Sem giro'}
                                  {m.reguaStatus === 'curto' && ' · Curto'}
                                  {m.reguaStatus === 'acima' && ` · sobra ${fmt(m.sobraCaixas, 0)}`}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Desktop Items Table */}
                      <div className="hidden md:block overflow-x-auto">
                        <table className="glass-table [&_th]:py-1.5 [&_td]:py-2">
                          <thead>
                            <tr>
                              <th className="text-left">Produto</th>
                              <th className="text-right">Caixas</th>
                              <th className="text-center">Pedido</th>
                              <th className="text-right">Paletes</th>
                              <th className="text-left">Estoque depois</th>
                              {canEditLoad && <th className="text-right"></th>}
                            </tr>
                          </thead>
                          <tbody>
                            {load.itens.map((item) => {
                              const m = resolveLoadItemMetrics(
                                item,
                                skuMap,
                                regua,
                                hecto,
                                atlasDivisors
                              );
                              const displayCod = m.skuMatch ? m.skuMatch.sku : item.codProduto;
                              const displayName = m.skuMatch?.produto || item.produto;
                              const highlighted = activeReguaFilter === m.reguaStatus;
                              const maxBarScale = Math.max(regua.maximo * 1.35, m.diasDepois ?? 0, 20);
                              const markerPct =
                                m.diasDepois !== null
                                  ? Math.min(100, Math.max(2, (m.diasDepois / maxBarScale) * 100))
                                  : 0;
                              const minPct = Math.min(95, (regua.minimo / maxBarScale) * 100);
                              const maxPct = Math.min(98, (regua.maximo / maxBarScale) * 100);

                              return (
                                <tr
                                  key={item.id}
                                  className={
                                    highlighted ? 'ring-1 ring-inset ring-[#B9A5FF]/60 bg-[#B9A5FF]/[0.08]' : ''
                                  }
                                >
                                  <td className="text-left">
                                    <div className="font-semibold text-[#F5F5F7]">
                                      <span className="tabular-nums text-xs text-[#92939E] mr-1.5">
                                        {displayCod}
                                      </span>
                                      {displayName}
                                    </div>
                                    <div className="text-[11px] text-[#92939E] tabular-nums mt-0.5">
                                      {m.estoqueAtual !== null
                                        ? `estoque ${fmt(m.estoqueAtual, 0)} · venda ${fmt(
                                            m.vendaDia,
                                            1
                                          )}/dia útil · `
                                        : 'SKU fora do cadastro de estoque · '}
                                      {fmt(m.hl, 2)} hl
                                    </div>
                                  </td>

                                  <td className="text-right tabular-nums">
                                    {canEditLoad ? (
                                      <input
                                        type="number"
                                        min="0"
                                        aria-label={`Caixas de ${item.produto}`}
                                        value={item.caixas}
                                        onChange={(e) => {
                                          const val = Math.max(
                                            0,
                                            Math.round(Number(e.target.value) || 0)
                                          );
                                          updateCarga(load.id, {
                                            itens: load.itens.map((x) =>
                                              x.id === item.id ? { ...x, caixas: val } : x
                                            ),
                                          });
                                        }}
                                        className="w-[74px] h-8 rounded-[8px] border border-white/[0.14] bg-white/[0.05] px-2 text-right text-xs font-semibold text-[#F5F5F7] tabular-nums focus:outline-none focus:border-[#B9A5FF]"
                                      />
                                    ) : (
                                      <span className="font-semibold text-[#F5F5F7]">
                                        {fmt(item.caixas, 0)}
                                      </span>
                                    )}
                                  </td>

                                  <td className="text-center tabular-nums">
                                    {canEditLoad ? (
                                      <input
                                        type="text"
                                        value={item.pedido}
                                        onChange={(e) =>
                                          updateCarga(load.id, {
                                            itens: load.itens.map((x) =>
                                              x.id === item.id
                                                ? { ...x, pedido: e.target.value }
                                                : x
                                            ),
                                          })
                                        }
                                        placeholder="Pedido"
                                        className="w-[104px] h-8 rounded-[8px] border border-white/[0.12] bg-white/[0.04] px-2 text-center text-xs text-[#F5F5F7] tabular-nums focus:outline-none focus:border-[#B9A5FF]"
                                      />
                                    ) : (
                                      <span className="inline-block rounded-[8px] border border-white/[0.12] bg-white/[0.03] px-2.5 py-1 text-xs text-[#F5F5F7]">
                                        {item.pedido || '–'}
                                      </span>
                                    )}
                                  </td>

                                  <td className="text-right tabular-nums font-semibold text-[#F5F5F7]">
                                    = {fmt(m.paletes, 1)}
                                  </td>

                                  <td className="text-left min-w-[165px]">
                                    <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                                      <span className="font-bold text-[#F5F5F7]">
                                        {m.diasDepois !== null
                                          ? `${fmt(m.diasDepois, 1)} dias`
                                          : 'Sem giro'}
                                      </span>
                                      {m.reguaStatus === 'curto' && (
                                        <span className="rounded-[5px] bg-[#FBBF24]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#FBBF24]">
                                          Curto
                                        </span>
                                      )}
                                      {m.reguaStatus === 'acima' && (
                                        <span className="rounded-[5px] bg-[#22D3EE]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#22D3EE]">
                                          sobra {fmt(m.sobraCaixas, 0)}
                                        </span>
                                      )}
                                    </div>
                                    {m.diasDepois !== null && (
                                      <div className="relative h-2 mt-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                                        {/* Safe zone highlight between min & max */}
                                        <div
                                          className="absolute top-0 bottom-0 bg-[#65DDA5]/25"
                                          style={{
                                            left: `${minPct}%`,
                                            width: `${Math.max(4, maxPct - minPct)}%`,
                                          }}
                                        />
                                        {/* Marker dot */}
                                        <div
                                          className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full border border-[#17181E] ${
                                            m.reguaStatus === 'curto'
                                              ? 'bg-[#FBBF24]'
                                              : m.reguaStatus === 'acima'
                                              ? 'bg-[#22D3EE]'
                                              : 'bg-[#65DDA5]'
                                          }`}
                                          style={{ left: `${markerPct}%` }}
                                        />
                                      </div>
                                    )}
                                  </td>

                                  {canEditLoad && (
                                    <td className="text-right">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateCarga(load.id, {
                                            itens: load.itens.filter((x) => x.id !== item.id),
                                          })
                                        }
                                        className="text-[#92939E] hover:text-[#FF8FA3] p-1"
                                        aria-label={`Remover ${item.produto}`}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}

                  {/* Add Product + Import Atlas Order Bar */}
                  {canEditLoad && (
                    <div className="pt-2 border-t border-white/[0.07] space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative flex-1 min-w-[200px]">
                          <Search className="w-3.5 h-3.5 text-[#92939E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={draft.skuQuery}
                            onFocus={() => setDraftRow(load.id, { showDropdown: true })}
                            onChange={(e) =>
                              setDraftRow(load.id, {
                                skuQuery: e.target.value,
                                selectedSku: null,
                                showDropdown: true,
                              })
                            }
                            placeholder="Adicionar produto: nome ou código"
                            className="w-full h-9 rounded-[10px] border border-white/[0.14] bg-white/[0.04] pl-8 pr-3 text-xs text-[#F5F5F7] placeholder:text-[#92939E]/70 focus:outline-none focus:border-[#B9A5FF]"
                          />

                          {matchingSkus.length > 0 && (
                            <div className="absolute left-0 right-0 top-10 z-30 rounded-[12px] border border-white/[0.14] bg-[#1C1D24] shadow-2xl max-h-56 overflow-y-auto divide-y divide-white/[0.06]">
                              {matchingSkus.map((s) => (
                                <button
                                  key={s.sku}
                                  type="button"
                                  onClick={() =>
                                    setDraftRow(load.id, {
                                      selectedSku: s,
                                      skuQuery: `${s.sku} · ${s.produto}`,
                                      showDropdown: false,
                                    })
                                  }
                                  className="w-full text-left px-3 py-2 hover:bg-[#B9A5FF]/15 text-xs flex items-center justify-between gap-2"
                                >
                                  <span className="truncate font-medium text-[#F5F5F7]">
                                    <strong className="text-[#B9A5FF] tabular-nums mr-1.5">
                                      {s.sku}
                                    </strong>
                                    {s.produto}
                                  </span>
                                  <span className="text-[10.5px] text-[#92939E] shrink-0 tabular-nums">
                                    estq {fmt(s.disponivel, 0)} ·{' '}
                                    {resolvePalletDivisor(
                                      s.sku,
                                      s,
                                      hecto,
                                      undefined,
                                      atlasDivisors
                                    ) || s.cxPallet}{' '}
                                    cx/pl
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        <input
                          type="number"
                          min="0"
                          value={draft.caixas}
                          onChange={(e) => {
                            const cx = numeroBR(e.target.value);
                            const div = draft.selectedSku
                              ? resolvePalletDivisor(
                                  draft.selectedSku.sku,
                                  draft.selectedSku,
                                  hecto,
                                  undefined,
                                  atlasDivisors
                                )
                              : 0;
                            const palStr = div > 0 && cx > 0 ? (cx / div).toFixed(1) : '';
                            setDraftRow(load.id, { caixas: e.target.value, palete: palStr });
                          }}
                          placeholder="caixas"
                          className="w-[82px] h-9 rounded-[10px] border border-white/[0.14] bg-white/[0.04] px-2.5 text-xs tabular-nums text-[#F5F5F7] focus:outline-none focus:border-[#B9A5FF]"
                        />

                        <input
                          type="text"
                          value={draft.pedido}
                          onChange={(e) => setDraftRow(load.id, { pedido: e.target.value })}
                          placeholder="pedido"
                          className="w-[100px] h-9 rounded-[10px] border border-white/[0.14] bg-white/[0.04] px-2.5 text-xs tabular-nums text-[#F5F5F7] focus:outline-none focus:border-[#B9A5FF]"
                        />

                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={draft.palete}
                          onChange={(e) => {
                            const pal = numeroBR(e.target.value);
                            const div = draft.selectedSku
                              ? resolvePalletDivisor(
                                  draft.selectedSku.sku,
                                  draft.selectedSku,
                                  hecto,
                                  undefined,
                                  atlasDivisors
                                )
                              : 0;
                            const cxStr =
                              div > 0 && pal > 0 ? String(Math.round(pal * div)) : draft.caixas;
                            setDraftRow(load.id, { palete: e.target.value, caixas: cxStr });
                          }}
                          placeholder="palete"
                          className="w-[76px] h-9 rounded-[10px] border border-white/[0.14] bg-white/[0.04] px-2.5 text-xs tabular-nums text-[#F5F5F7] focus:outline-none focus:border-[#B9A5FF]"
                        />

                        <button
                          type="button"
                          onClick={() => handleAddManualItem(load)}
                          className="bt h-9 px-3.5 text-xs text-[#F5F5F7]"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Adicionar</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => setAtlasModalLoadId(load.id)}
                          className="bt h-9 px-3.5 text-xs border-[#B9A5FF]/40 text-[#D0C4FF]"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Adicionar pedido do Atlas</span>
                        </button>
                        <span className="text-[11.5px] text-[#92939E]">
                          todos os produtos do pedido de uma vez, com a quantidade aprovada/marcada e a
                          remessa
                        </span>
                      </div>
                    </div>
                  )}
                </section>
              );
            })}

            {/* + Nova carga button */}
            {!isConfirmed && (
              <button
                type="button"
                onClick={() =>
                  onUpdatePuxada({
                    ...selectedPuxada,
                    cargas: [
                      ...selectedPuxada.cargas,
                      createEmptyLoad(selectedPuxada.cargas.length + 1),
                    ],
                  })
                }
                className="w-full py-3 rounded-[18px] border border-dashed border-white/[0.18] bg-white/[0.015] hover:bg-white/[0.04] hover:border-[#B9A5FF]/50 text-xs font-semibold text-[#D0C4FF] inline-flex items-center justify-center gap-2 transition"
              >
                <Plus className="w-4 h-4" />
                <span>Nova carga</span>
              </button>
            )}
          </div>

          {/* RIGHT SIDEBAR: CONFERÊNCIA & RÉGUA (Matches Images 2 & 4) */}
          <aside className="space-y-4 xl:sticky xl:top-4">
            <div className="glass-card-static space-y-4">
              <div className="flex items-center gap-1.5 text-sm font-bold text-[#F5F5F7]">
                <Check className="w-4 h-4 text-[#65DDA5]" />
                <span>Conferência</span>
              </div>

              {/* 5 Mini Stats */}
              <div className="grid grid-cols-5 gap-1.5">
                {[
                  { label: 'cargas', val: fmt(conferencia.totalCargas, 0) },
                  { label: 'produtos', val: fmt(conferencia.totalProdutos, 0) },
                  { label: 'caixas', val: fmt(conferencia.totalCaixas, 0) },
                  { label: 'paletes', val: fmt(conferencia.totalPaletes, 1) },
                  { label: 'hl', val: fmt(conferencia.totalHl, 2) },
                ].map((m) => (
                  <div
                    key={m.label}
                    className="rounded-[10px] border border-white/[0.08] bg-white/[0.03] px-1.5 py-2 text-center"
                  >
                    <div className="text-[13px] font-bold text-[#F5F5F7] tabular-nums leading-tight">
                      {m.val}
                    </div>
                    <div className="text-[9.5px] text-[#92939E] mt-0.5">{m.label}</div>
                  </div>
                ))}
              </div>

              {/* HL por cesta */}
              {conferencia.hlPorCesta.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-white/[0.08]">
                  <div>
                    <div className="text-xs font-semibold text-[#F5F5F7]">HL por cesta</div>
                    <div className="text-[10.5px] text-[#92939E]">
                      (uma cesta pode estar dentro da outra)
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {conferencia.hlPorCesta.map((b) => (
                      <div key={b.label} className="flex items-center gap-2 text-[11px]">
                        <span className="w-[88px] truncate text-[#92939E]">{b.label}</span>
                        <div className="flex-1 h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#FBBF24] to-[#22D3EE]"
                            style={{ width: `${Math.max(4, b.pct)}%` }}
                          />
                        </div>
                        <span className="w-[46px] text-right font-semibold tabular-nums text-[#F5F5F7]">
                          {fmt(b.hl, 2)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Régua desta puxada */}
              <div className="space-y-3 pt-2 border-t border-white/[0.08]">
                <div className="text-xs font-semibold text-[#F5F5F7]">
                  Régua desta puxada <span className="font-normal text-[#92939E]">(dias de venda)</span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label htmlFor="regua-min" className="block text-[10.5px] text-[#92939E] mb-1">
                      Mínimo
                    </label>
                    <input
                      id="regua-min"
                      type="number"
                      min="1"
                      value={regua.minimo}
                      onChange={(e) =>
                        onUpdatePuxada({
                          ...selectedPuxada,
                          regua: { ...regua, minimo: Math.max(1, Number(e.target.value) || 1) },
                        })
                      }
                      className="w-full h-8 rounded-[10px] border border-white/[0.14] bg-white/[0.04] text-center text-xs font-bold tabular-nums text-[#F5F5F7] focus:outline-none focus:border-[#B9A5FF]"
                    />
                  </div>
                  <div>
                    <label htmlFor="regua-alvo" className="block text-[10.5px] text-[#92939E] mb-1">
                      Alvo
                    </label>
                    <input
                      id="regua-alvo"
                      type="number"
                      min="1"
                      value={regua.alvo}
                      onChange={(e) =>
                        onUpdatePuxada({
                          ...selectedPuxada,
                          regua: { ...regua, alvo: Math.max(1, Number(e.target.value) || 1) },
                        })
                      }
                      className="w-full h-8 rounded-[10px] border border-white/[0.14] bg-white/[0.04] text-center text-xs font-bold tabular-nums text-[#F5F5F7] focus:outline-none focus:border-[#B9A5FF]"
                    />
                  </div>
                  <div>
                    <label htmlFor="regua-max" className="block text-[10.5px] text-[#92939E] mb-1">
                      Máximo
                    </label>
                    <input
                      id="regua-max"
                      type="number"
                      min="1"
                      value={regua.maximo}
                      onChange={(e) =>
                        onUpdatePuxada({
                          ...selectedPuxada,
                          regua: { ...regua, maximo: Math.max(1, Number(e.target.value) || 1) },
                        })
                      }
                      className="w-full h-8 rounded-[10px] border border-white/[0.14] bg-white/[0.04] text-center text-xs font-bold tabular-nums text-[#F5F5F7] focus:outline-none focus:border-[#B9A5FF]"
                    />
                  </div>
                </div>

                {/* Ruler Band */}
                <div className="grid grid-cols-[1fr_2fr_1fr] rounded-[8px] overflow-hidden text-[10px] font-semibold text-center">
                  <div className="bg-[#FBBF24]/15 text-[#FBBF24] py-1">curto</div>
                  <div className="bg-[#65DDA5]/15 text-[#65DDA5] py-1 tabular-nums">
                    na régua · alvo {regua.alvo}
                  </div>
                  <div className="bg-[#22D3EE]/15 text-[#22D3EE] py-1">acima</div>
                </div>

                {/* 4 Clickable Highlight Filter Cards */}
                <div className="grid grid-cols-2 gap-2">
                  {[
                    {
                      key: 'na_regua' as ReguaItemStatus,
                      label: 'Na régua',
                      count: conferencia.reguaCounts.naRegua,
                      cls: 'border-[#65DDA5]/25 bg-[#65DDA5]/10 text-[#65DDA5]',
                    },
                    {
                      key: 'acima' as ReguaItemStatus,
                      label: 'Acima da régua',
                      count: conferencia.reguaCounts.acima,
                      cls: 'border-[#22D3EE]/25 bg-[#22D3EE]/10 text-[#22D3EE]',
                    },
                    {
                      key: 'curto' as ReguaItemStatus,
                      label: 'Ainda curtos',
                      count: conferencia.reguaCounts.curto,
                      cls: 'border-[#FBBF24]/25 bg-[#FBBF24]/10 text-[#FBBF24]',
                    },
                    {
                      key: 'sem_giro' as ReguaItemStatus,
                      label: 'Sem giro',
                      count: conferencia.reguaCounts.semGiro,
                      cls: 'border-white/[0.12] bg-white/[0.04] text-[#92939E]',
                    },
                  ].map((box) => {
                    const active = activeReguaFilter === box.key;
                    return (
                      <button
                        key={box.key}
                        type="button"
                        onClick={() =>
                          setActiveReguaFilter((prev) => (prev === box.key ? null : box.key))
                        }
                        className={`rounded-[12px] border px-3 py-2 flex items-center justify-between text-xs font-semibold transition ${
                          box.cls
                        } ${active ? 'ring-2 ring-[#B9A5FF]' : ''}`}
                      >
                        <span>{box.label}</span>
                        <strong className="tabular-nums text-sm">{box.count}</strong>
                      </button>
                    );
                  })}
                </div>

                <p className="text-[10.5px] text-[#92939E]">
                  Toque num resultado para destacar os produtos nas cargas.
                </p>
              </div>
            </div>

            {/* Bottom Confirmation / Draft Control Card */}
            <div className="glass-card-static space-y-2.5">
              {!isConfirmed ? (
                <>
                  {emptyLoadNumbers.length > 0 && (
                    <div className="flex items-center gap-2 rounded-[10px] border border-[#FBBF24]/35 bg-[#FBBF24]/10 px-3 py-2 text-xs text-[#FBBF24]">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {emptyLoadNumbers.length === 1
                          ? `A carga ${emptyLoadNumbers[0]} está vazia.`
                          : `As cargas ${emptyLoadNumbers.join(', ')} estão vazias.`}
                      </span>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={conferencia.totalProdutos === 0}
                    onClick={() => {
                      onUpdatePuxada({
                        ...selectedPuxada,
                        status: 'confirmada',
                        confirmedAt: new Date().toISOString(),
                        cargas: selectedPuxada.cargas.map((c) => ({ ...c, editing: false })),
                      });
                      onToast(`Puxada nº ${selectedPuxada.numero} confirmada.`);
                    }}
                    className="bt bt-pri w-full h-10 text-xs font-bold"
                  >
                    <Check className="w-4 h-4" />
                    <span>Confirmar puxada</span>
                  </button>
                  <p className="text-[11px] text-center text-[#92939E]">
                    Rascunho ainda não entra na conta final.
                  </p>
                </>
              ) : (
                <>
                  <div className="flex items-start gap-2 rounded-[12px] border border-[#65DDA5]/30 bg-[#65DDA5]/10 px-3 py-2.5 text-xs text-[#65DDA5]">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <strong>Confirmada</strong> — use <em>Ajustar carga</em> se a fábrica alterar
                      itens ou quantidades.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdatePuxada({
                        ...selectedPuxada,
                        status: 'rascunho',
                      });
                      onToast(`Puxada nº ${selectedPuxada.numero} reaberta como rascunho.`);
                    }}
                    className="bt w-full h-9 text-xs"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reabrir como rascunho</span>
                  </button>
                </>
              )}
            </div>
          </aside>
        </div>

        {/* Modal: Vasilhames Retornáveis */}
        {vasilhamesOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
            onClick={() => setVasilhamesOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="vasilhames-title"
              className="glass-card-static w-full max-w-lg max-h-[85vh] overflow-y-auto space-y-4 border border-white/[0.14]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 id="vasilhames-title" className="text-base font-bold text-[#F5F5F7]">
                    Vasilhames / Garrafeiras · Puxada nº {selectedPuxada.numero}
                  </h3>
                  <p className="text-xs text-[#92939E]">
                    Itens retornáveis identificados nas cargas para retorno de casco
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setVasilhamesOpen(false)}
                  aria-label="Fechar vasilhames"
                  className="bt w-8 h-8 p-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {conferencia.vasilhames.length === 0 ? (
                <div className="py-6 text-center text-xs text-[#92939E]">
                  Nenhum item retornável identificado nas cargas desta puxada.
                </div>
              ) : (
                <table className="glass-table">
                  <thead>
                    <tr>
                      <th className="text-left">Cód.</th>
                      <th className="text-left">Produto</th>
                      <th className="text-right">Garrafeiras (Cx)</th>
                      <th className="text-right">Paletes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {conferencia.vasilhames.map((v) => (
                      <tr key={v.codProduto}>
                        <td className="text-left tabular-nums text-xs text-[#92939E]">
                          {v.codProduto}
                        </td>
                        <td className="text-left font-medium text-[#F5F5F7]">{v.produto}</td>
                        <td className="text-right tabular-nums font-bold text-[#F5F5F7]">
                          {fmt(v.caixas, 0)}
                        </td>
                        <td className="text-right tabular-nums text-[#D0C4FF]">
                          {fmt(v.paletes, 1)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {/* Drawer lateral: Pedidos do Atlas · Guarabira (Matches Reference Screenshot) */}
        {atlasModalLoadId && (() => {
          const targetLoad =
            selectedPuxada.cargas.find((c) => c.id === atlasModalLoadId) ?? null;
          const assignedTokens = getAssignedOrderTokens(state.puxadas);
          const pendingOrders = state.orders.filter(
            (o) => !isAtlasOrderInAnyCarga(o, assignedTokens)
          );
          const assignedOrders = state.orders.filter((o) =>
            isAtlasOrderInAnyCarga(o, assignedTokens)
          );

          const renderOrderCard = (order: PuxadaReportOrder, alreadyAssigned: boolean) => {
            const useMarkedOnly = atlasImportOnlyMarked && order.itensMarcadosCount > 0;
            const visibleOrderItems = useMarkedOnly
              ? order.itens.filter((it) => isItemMarkedInFactory(it))
              : order.itens;
            const totalPal = visibleOrderItems.reduce((s, it) => {
              const skuM = lookupSkuByCode(skuMap, it.codProduto);
              return s + resolveAtlasItemUnits(it, useMarkedOnly, skuM, hecto).paletes;
            }, 0);
            const displayFactory = resolveCanonicalFactory(order.fabrica, fabricaData);
            const dateLabel =
              formatShortWeekdayDateBR(order.dataPuxada) ||
              formatIsoDateBR(order.dataPuxada) ||
              'Sem data';
            const remessas = getOrderDistinctRemessas(order);
            const metaLine = [
              remessas ? `Remessa ${remessas}` : '',
              `pedido ${order.pedido}`,
              order.origemPedido || order.statusPedido,
            ]
              .filter(Boolean)
              .join(' · ');

            return (
              <div
                key={order.pedido}
                className={`rounded-[16px] border p-4 space-y-2.5 ${
                  alreadyAssigned
                    ? 'border-white/[0.08] bg-white/[0.015] opacity-80'
                    : 'border-white/[0.12] bg-white/[0.03]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="text-sm font-bold text-[#F5F5F7] leading-snug">
                    {dateLabel}
                    {displayFactory ? ` · ${displayFactory}` : ''}
                  </div>
                  <div className="text-xs font-semibold text-[#D0C4FF] tabular-nums shrink-0">
                    {fmt(totalPal, totalPal % 1 === 0 ? 0 : 1)} paletes
                  </div>
                </div>

                <div className="text-xs text-[#92939E] tabular-nums break-words">
                  {metaLine}
                </div>

                <div className="text-xs text-[#D8D9E2] leading-relaxed">
                  {visibleOrderItems.map((it, idx) => {
                    const skuM = lookupSkuByCode(skuMap, it.codProduto);
                    const resolved = resolveAtlasItemUnits(it, useMarkedOnly, skuM, hecto);
                    return (
                      <React.Fragment key={it.id}>
                        {idx > 0 && <span className="text-[#92939E]"> · </span>}
                        <span>{skuM?.produto || it.produto} </span>
                        <strong className="font-bold text-[#F5F5F7] tabular-nums">
                          {fmt(resolved.caixas, 0)}
                        </strong>
                        {resolved.engrOriginal !== null && (
                          <span className="text-[#92939E] tabular-nums">
                            {' '}
                            ({fmt(resolved.engrOriginal, 0)} engr. = {fmt(resolved.caixas, 0)} dz)
                          </span>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>

                <div className="pt-1 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleApplyAtlasOrderToLoad(
                        atlasModalLoadId,
                        order,
                        useMarkedOnly
                      )
                    }
                    className="bt bt-pri h-9 px-4 text-xs font-bold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar à carga {targetLoad?.numero ?? 1}</span>
                  </button>
                  {alreadyAssigned && (
                    <span className="text-[11px] text-[#65DDA5] font-medium">
                      Já em uma carga
                    </span>
                  )}
                </div>
              </div>
            );
          };

          return (
            <div
              className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-xs"
              onClick={() => setAtlasModalLoadId(null)}
            >
              <aside
                role="dialog"
                aria-modal="true"
                aria-labelledby="atlas-modal-title"
                className="w-full max-w-[480px] h-full bg-[#15161D] border-l border-white/[0.12] shadow-2xl flex flex-col"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="p-5 pb-4 border-b border-white/[0.08] space-y-3 shrink-0">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3
                        id="atlas-modal-title"
                        className="text-base font-bold text-[#F5F5F7]"
                      >
                        Pedidos do Atlas · {selectedPuxada.revenda}
                      </h3>
                      <p className="text-xs text-[#92939E] mt-1 leading-relaxed">
                        {pendingOrders.length}{' '}
                        {pendingOrders.length === 1
                          ? 'pedido aprovado ainda sem carga'
                          : 'pedidos aprovados ainda sem carga'}{' '}
                        de {selectedPuxada.revenda}. Você escolhe o que vai na carga{' '}
                        {targetLoad?.numero ?? 1}.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAtlasModalLoadId(null)}
                      aria-label="Fechar seleção do Atlas"
                      className="bt w-9 h-9 p-0 shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs text-[#D8D9E2] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={atlasImportOnlyMarked}
                        onChange={(e) => setAtlasImportOnlyMarked(e.target.checked)}
                        className="accent-[#B9A5FF]"
                      />
                      <span>Somente marcados na fábrica</span>
                    </label>

                    <button
                      type="button"
                      disabled={importingAtlas}
                      onClick={() => modalAtlasInputRef.current?.click()}
                      className="bt h-8 px-3 text-xs border-[#B9A5FF]/40 text-[#D0C4FF]"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{importingAtlas ? 'Lendo...' : 'Importar do Atlas'}</span>
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
                  {state.orders.length === 0 ? (
                    <div className="py-10 text-center space-y-3">
                      <p className="text-xs text-[#92939E] leading-relaxed">
                        Nenhum pedido importado ainda. Importe o relatório do Atlas na primeira
                        tela ou clique abaixo para carregar o arquivo agora.
                      </p>
                      <button
                        type="button"
                        onClick={() => modalAtlasInputRef.current?.click()}
                        className="bt bt-pri h-9 px-4 text-xs"
                      >
                        <Upload className="w-4 h-4" />
                        <span>Importar do Atlas</span>
                      </button>
                    </div>
                  ) : (
                    <>
                      {pendingOrders.map((o) => renderOrderCard(o, false))}

                      {pendingOrders.length === 0 && assignedOrders.length > 0 && (
                        <div className="rounded-[12px] border border-[#65DDA5]/25 bg-[#65DDA5]/10 px-3.5 py-2.5 text-xs text-[#65DDA5]">
                          Todos os pedidos importados do Atlas já foram adicionados a uma carga.
                        </div>
                      )}

                      {assignedOrders.length > 0 && (
                        <div className="pt-2 space-y-2.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#92939E]">
                            Já vinculados a uma carga ({assignedOrders.length})
                          </div>
                          {assignedOrders.map((o) => renderOrderCard(o, true))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </aside>
            </div>
          );
        })()}
      </div>
    );
  }

  // ============================================================================
  // LIST / OVERVIEW VIEW (Matches Images 1 & 3 + Atlas Marked Products Table)
  // ============================================================================
  const hasAnyData = state.puxadas.length > 0 || state.orders.length > 0;

  return (
    <div className="space-y-5">
      <input
        ref={atlasFileInputRef}
        type="file"
        accept=".csv,.xlsx,.xls"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          void handleAtlasUpload(f);
        }}
        className="hidden"
        aria-label="Importar arquivo do Atlas"
      />

      {/* Top Action Header (Matches Image 3) */}
      <div className="glass-card-static flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-[#F5F5F7]">Puxadas</h2>
            {state.fileName && (
              <span className="text-xs text-[#92939E] break-words">
                · Atlas temporário: {state.fileName}
              </span>
            )}
          </div>
          <p className="text-xs text-[#92939E]">
            Carga da fábrica para a revenda, conferida contra a régua do portal.
          </p>
        </div>

        <div className="w-full lg:w-auto flex flex-wrap items-center gap-2">
          {hasAnyData &&
            (confirmClearAll ? (
              <div className="inline-flex items-center gap-2 rounded-full border border-[#FF8FA3]/40 bg-[#FF8FA3]/10 px-3 py-1">
                <span className="text-[11px] font-semibold text-[#FF8FA3]">Limpar tudo?</span>
                <button
                  type="button"
                  onClick={() => {
                    onClearTemp();
                    setConfirmClearAll(false);
                    onToast('Programação temporária limpa.');
                  }}
                  className="text-[11px] font-bold text-[#FF8FA3] hover:underline"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="text-[11px] text-[#92939E] hover:text-[#F5F5F7]"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="bt h-[38px]"
                title="Limpar dados temporários desta aba"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpar temporário</span>
              </button>
            ))}

          <button
            type="button"
            disabled={importingAtlas}
            onClick={() => atlasFileInputRef.current?.click()}
            className="bt h-[38px] border-[#B9A5FF]/40 text-[#D0C4FF]"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{importingAtlas ? 'Lendo Atlas...' : 'Importar do Atlas'}</span>
          </button>

          <button
            type="button"
            onClick={handleCreateBlankPuxada}
            className="bt bt-pri h-[38px]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nova puxada de Guarabira</span>
          </button>
        </div>
      </div>

      {importError && (
        <div className="flex items-center justify-between gap-3 rounded-[16px] border border-[#FF8FA3]/40 bg-[#FF8FA3]/10 px-4 py-2.5 text-xs text-[#FF8FA3]">
          <span>{importError}</span>
          <button
            type="button"
            onClick={() => setImportError('')}
            aria-label="Fechar aviso"
            className="text-[#FF8FA3] hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Empty State without duplicate action buttons */}
      {state.puxadas.length === 0 ? (
        <div className="note-dashed py-8 px-6 text-center space-y-1.5">
          <Truck className="w-8 h-8 mx-auto text-[#B9A5FF]/80" />
          <p className="text-sm font-semibold text-[#F5F5F7]">
            {state.orders.length > 0
              ? `Atlas carregado (${state.orders.length} ${
                  state.orders.length === 1 ? 'pedido' : 'pedidos'
                })`
              : 'Nenhuma puxada programada ainda'}
          </p>
          <p className="text-xs text-[#92939E] max-w-lg mx-auto">
            {state.orders.length > 0 ? (
              <>
                Clique em <strong>+ Nova puxada de Guarabira</strong> acima, crie uma carga e use{' '}
                <strong>Adicionar pedido do Atlas</strong> para selecionar o pedido importado.
              </>
            ) : (
              <>
                Use <strong>Importar do Atlas</strong> ou{' '}
                <strong>+ Nova puxada de Guarabira</strong> acima para começar. Os dados ficam
                salvos apenas temporariamente neste navegador.
              </>
            )}
          </p>
        </div>
      ) : (
        <>
          {/* Puxadas Cards Section (Matches Image 1) */}
          <section className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    className="inline-flex items-center rounded-[12px] border border-white/[0.1] bg-white/[0.03] p-0.5"
                    role="tablist"
                    aria-label="Filtrar puxadas por status"
                  >
                    {[
                      { id: 'all' as const, label: `Todas (${state.puxadas.length})` },
                      {
                        id: 'rascunho' as const,
                        label: `Rascunhos (${
                          state.puxadas.filter((p) => p.status === 'rascunho').length
                        })`,
                      },
                      {
                        id: 'confirmada' as const,
                        label: `Confirmadas (${
                          state.puxadas.filter((p) => p.status === 'confirmada').length
                        })`,
                      },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={listStatusTab === tab.id}
                        onClick={() => setListStatusTab(tab.id)}
                        className={`px-3 py-1.5 rounded-[10px] text-xs font-semibold transition ${
                          listStatusTab === tab.id
                            ? 'bg-[#B9A5FF]/20 text-[#D0C4FF]'
                            : 'text-[#92939E] hover:text-[#F5F5F7]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-[#92939E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={listSearch}
                    onChange={(e) => setListSearch(e.target.value)}
                    placeholder="Filtrar placa, motorista, nº..."
                    className="w-full h-9 rounded-[10px] border border-white/[0.12] bg-white/[0.04] pl-8 pr-3 text-xs text-[#F5F5F7] focus:outline-none focus:border-[#B9A5FF]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {filteredPuxadas.map((doc) => {
                  const conf = summarizePuxadaConferencia(doc, skuMap, hecto, atlasDivisors);
                  const mainLoad = doc.cargas[0];
                  const plates = Array.from(
                    new Set(doc.cargas.map((c) => c.placa).filter(Boolean))
                  ).join(', ');
                  const drivers = Array.from(
                    new Set(
                      doc.cargas
                        .flatMap((c) => [c.motorista, c.motorista2])
                        .filter((d): d is string => Boolean(d && d.trim()))
                    )
                  ).join(' / ');
                  const factories = Array.from(
                    new Set(doc.cargas.map((c) => c.fabrica).filter(Boolean))
                  ).join(', ');

                  const allChegou = doc.cargas.length > 0 && doc.cargas.every((c) => c.chegou);
                  const allLancada =
                    doc.cargas.length > 0 && doc.cargas.every((c) => c.lancadaSistema);
                  const saidaFmt = mainLoad?.dataSaida
                    ? formatShortWeekdayDateBR(mainLoad.dataSaida)
                    : '';
                  const prevFmt = mainLoad?.dataPrevisao
                    ? formatShortWeekdayDateBR(mainLoad.dataPrevisao)
                    : '';

                  return (
                    <article
                      key={doc.id}
                      className="glass-card-static p-4 flex flex-col justify-between gap-3 hover:border-[#B9A5FF]/40 transition"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono text-base font-bold text-[#F5F5F7] truncate">
                              {plates || 'SEM PLACA'}
                            </span>
                            <span className="rounded-[6px] border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[11px] text-[#92939E]">
                              {doc.revenda}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => setSelectedPuxadaId(doc.id)}
                            className="inline-flex items-center gap-0.5 text-xs font-bold text-[#D0C4FF] hover:text-white shrink-0"
                          >
                            <span>Puxada nº {doc.numero}</span>
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="text-xs text-[#92939E] truncate">
                          {[drivers || 'Motorista pendente', factories || 'Fábrica pendente']
                            .filter(Boolean)
                            .join(' · ')}
                        </div>

                        <div className="text-xs text-[#92939E] tabular-nums">
                          {saidaFmt ? `Saiu ${saidaFmt}` : 'Saída pendente'} ·{' '}
                          {prevFmt ? (
                            <>
                              Chega <strong className="text-[#F5F5F7]">{prevFmt}</strong>
                            </>
                          ) : (
                            'Previsão pendente'
                          )}
                        </div>

                        <div className="text-xs text-[#F5F5F7]/85 tabular-nums flex flex-wrap items-center gap-x-1.5">
                          <span>{conf.totalProdutos} itens</span>
                          <span>·</span>
                          <span>{fmt(conf.totalCaixas, 0)} cx</span>
                          <span>·</span>
                          <span>{fmt(conf.totalPaletes, 1)} paletes</span>
                          {doc.cargas.length > 1 && (
                            <>
                              <span>·</span>
                              <span className="text-[#B9A5FF]">{doc.cargas.length} cargas</span>
                            </>
                          )}
                          <span>·</span>
                          <span
                            className={
                              doc.status === 'confirmada'
                                ? 'text-[#65DDA5] font-semibold'
                                : 'text-[#FBBF24] font-semibold'
                            }
                          >
                            {doc.status === 'confirmada' ? 'Confirmada' : 'Rascunho'}
                          </span>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-white/[0.08] space-y-2.5">
                        <div>
                          <span className="block text-[11px] text-[#92939E] mb-1">Chegou em</span>
                          <div className="flex items-center gap-2">
                            <input
                              type="date"
                              aria-label={`Data de chegada da Puxada nº ${doc.numero}`}
                              value={mainLoad?.chegouEm || ''}
                              onChange={(e) => handleCardQuickDateChange(doc, e.target.value)}
                              className="flex-1 h-9 rounded-[10px] border border-white/[0.14] bg-white/[0.04] px-2.5 text-xs tabular-nums text-[#F5F5F7] focus:outline-none focus:border-[#B9A5FF]"
                            />
                            <button
                              type="button"
                              onClick={() => handleCardQuickToggleArrived(doc)}
                              className={`bt h-9 px-3.5 text-xs ${
                                allChegou
                                  ? 'bg-[#9F1239] border-[#9F1239] text-white font-bold'
                                  : ''
                              }`}
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Chegou</span>
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleCardQuickToggleLancada(doc)}
                            className={`bt h-9 px-3.5 text-xs ${
                              allLancada
                                ? 'border-[#65DDA5]/45 bg-[#65DDA5]/15 text-[#65DDA5]'
                                : ''
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Lançada no sistema</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setSelectedPuxadaId(doc.id)}
                            className="text-xs font-semibold text-[#D0C4FF] hover:underline"
                          >
                            Abrir conferência
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
        </>
      )}
    </div>
  );
};
