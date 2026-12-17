import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  Factory,
  Info,
  LayoutGrid,
  Table as TableIcon,
  X,
} from 'lucide-react';
import {
  FabricaItem,
  FabricaProcessed,
  ProductionEntry,
  SkuItem,
  StockFilters,
} from '../types/dashboard';
import { chave, fmt, normFab } from '../utils/formatters';
import { buildStockCsv } from '../utils/stockProcessor';
import { downloadCsv } from '../utils/excelIo';
import { getPaginationSlice, MOBILE_PAGE_SIZE } from '../utils/pagination';
import { MobilePaginationBar, MobileViewToggle } from './MobileTableControls';
import { StockFilterBar } from './StockFilterBar';

interface StockFactoryViewProps {
  dados: SkuItem[];
  fabrica: FabricaProcessed;
  prodMap: Record<string, ProductionEntry[]>;
  prodMsg: string;
  filters: StockFilters;
  onFiltersChange: (next: StockFilters) => void;
  onClearFilters: () => void;
  filterOptions: {
    embalagem: string[];
    marca: string[];
    grupo: string[];
    categoria: string[];
    diasEst: string[];
    fabrica: string[];
  };
  onOpenImport: () => void;
  canEdit?: boolean;
}

export const StockFactoryView: React.FC<StockFactoryViewProps> = ({
  dados,
  fabrica,
  prodMap,
  prodMsg,
  filters,
  onFiltersChange,
  onClearFilters,
  filterOptions,
  onOpenImport,
  canEdit = true,
}) => {
  const [viewMode, setViewMode] = useState<'matrix' | 'table'>('matrix');
  const [mobileTableView, setMobileTableView] = useState<'cards' | 'table'>('cards');
  const [mobilePage, setMobilePage] = useState(1);
  const [showIgnoradosModal, setShowIgnoradosModal] = useState(false);

  const ignoradosList = fabrica.ignoradosList ?? [];

  useEffect(() => {
    if (!showIgnoradosModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowIgnoradosModal(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showIgnoradosModal]);

  const filtered = useMemo(() => {
    const q = filters.busca.trim().toLowerCase();
    return fabrica.dadosFab.filter((x) => {
      if (q && !x.sku.toLowerCase().includes(q) && !x.produto.toLowerCase().includes(q)) {
        return false;
      }
      if (filters.status.length && !filters.status.includes(x.status)) return false;
      if (filters.abc.length && !filters.abc.includes(x.abc)) return false;
      if (filters.fabrica.length && !filters.fabrica.includes(x.fabrica)) return false;
      if (filters.embalagem.length && !filters.embalagem.includes(x.embalagem)) return false;
      if (filters.marketplace.length && !filters.marketplace.includes(x.marketplace)) return false;
      if (filters.marca.length && !filters.marca.includes(x.marca)) return false;
      if (filters.grupo.length && !filters.grupo.includes(x.grupo)) return false;
      if (filters.categoria.length && !filters.categoria.includes(x.categoria)) return false;
      if (filters.cestaStockOut.length && !filters.cestaStockOut.includes(x.cestaStockOut)) {
        return false;
      }
      if (filters.diasEst.length && !filters.diasEst.includes(String(Math.round(x.diasEst)))) {
        return false;
      }
      return true;
    });
  }, [fabrica.dadosFab, filters]);

  const necPorSku = useMemo(() => {
    const m = new Map<string, number>();
    dados.forEach((x) => m.set(x.sku, x.sugestaoPuxada));
    return m;
  }, [dados]);

  const uniqueSkus = useMemo(() => {
    const seen = new Set<string>();
    let skus: FabricaItem[] = [];
    filtered.forEach((x) => {
      if (!seen.has(x.sku)) {
        seen.add(x.sku);
        skus.push(x);
      }
    });
    const bq = filters.busca.trim().toLowerCase();
    if (bq) {
      const exact = skus.filter(
        (x) => x.sku.toLowerCase() === bq || String(x.codS4 || '').toLowerCase() === bq
      );
      if (exact.length) skus = exact;
    }
    return skus.sort((a, b) =>
      a.produto.localeCompare(b.produto, undefined, { numeric: true, sensitivity: 'base' })
    );
  }, [filtered, filters.busca]);

  const kpis = useMemo(() => {
    const skuCount = new Set(filtered.map((x) => x.sku)).size;
    const rowsCount = filtered.length;
    const dispHl = filtered.reduce((s, x) => s + Math.max(0, x.dispHl), 0);
    const dispPal = filtered.reduce((s, x) => s + (x.dispPal || 0), 0);
    const semPainel = filtered.filter((x) => x.semPainel).length;
    return { skuCount, rowsCount, dispHl, dispPal, semPainel };
  }, [filtered]);

  useEffect(() => {
    setMobilePage(1);
  }, [filtered.length, filters]);

  const mobilePageData = useMemo(
    () => getPaginationSlice(filtered, mobilePage, MOBILE_PAGE_SIZE),
    [filtered, mobilePage]
  );

  const handleExport = () => {
    const cols: { key: keyof FabricaItem; label: string }[] = [
      { key: 'sku', label: 'COD' },
      { key: 'produto', label: 'PROD' },
      { key: 'codS4', label: 'COD S4' },
      { key: 'fabrica', label: 'FÁBRICA' },
      { key: 'puxada', label: 'PUXADA' },
      { key: 'fornMalha', label: 'FORNEC. MALHA' },
      { key: 'estLibHl', label: 'ESTOQUE LIBERADO (HL)' },
      { key: 'estRetHl', label: 'RETIDO (HL)' },
      { key: 'fornHl', label: 'FORNECIMENTO (HL)' },
      { key: 'dispHl', label: 'DISPONÍVEL (HL)' },
      { key: 'dispPal', label: 'PALETES DISPONÍVEIS' },
    ];
    downloadCsv(
      buildStockCsv(filtered as unknown as Record<string, unknown>[], cols),
      'estoque_fabrica.csv'
    );
  };

  if (!fabrica.dadosFab.length) {
    return (
      <div className="space-y-4">
        {fabrica.fabMsg && (
          <div className="flex items-center gap-2.5 rounded-[18px] border border-[#FBBF24]/35 bg-[#FBBF24]/[0.08] px-4 py-3 text-xs text-[#FBBF24]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{fabrica.fabMsg}</span>
          </div>
        )}
        <div className="note-dashed p-12 text-center">
          <Factory className="w-10 h-10 mx-auto text-[#B9A5FF] mb-3" />
          <h2 className="text-lg font-bold text-[#F5F5F7]">Estoque de fábrica indisponível</h2>
          <p className="text-sm text-[#92939E] max-w-md mx-auto mt-1.5 mb-5">
            {canEdit ? (
              <>
                Envie os arquivos <strong>Malha da semana</strong>, <strong>Painel CDD</strong> e
                opcionalmente <strong>Produção</strong> junto aos relatórios de estoque.
              </>
            ) : (
              'Nenhum dado de fábrica publicado ainda. Aguarde atualização por um perfil autorizado.'
            )}
          </p>
          {canEdit && (
            <button type="button" onClick={onOpenImport} className="bt bt-pri h-9 px-5">
              Importar arquivos de fábrica
            </button>
          )}
        </div>
      </div>
    );
  }

  const hojeUtc = (() => {
    const t = new Date();
    return Date.UTC(t.getFullYear(), t.getMonth(), t.getDate());
  })();

  const getProdEntry = (
    origNome: string,
    origCod: string,
    d: FabricaItem,
    inf: { sap?: string; s4?: string; pca?: string }
  ): ProductionEntry | undefined => {
    const candidates = [d.sku, d.codS4, inf.sap, inf.s4, inf.pca];
    for (const c of candidates) {
      if (!c) continue;
      const list =
        prodMap[`${chave(c)}|N:${normFab(origNome)}`] ||
        prodMap[`${chave(c)}|B:${String(origCod).toUpperCase()}`];
      if (list && list.length) {
        return list.find((it) => it.ts >= hojeUtc);
      }
    }
    return undefined;
  };

  const hasProdData = Object.keys(prodMap).length > 0;
  const MAX_MATRIX = 60;

  return (
    <div className="space-y-5">
      {(fabrica.fabMsg || prodMsg) && (
        <div className="space-y-2">
          {(fabrica.fabMsg || ignoradosList.length > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-[#FBBF24]/35 bg-[#FBBF24]/[0.08] px-4 py-2.5 text-xs text-[#FBBF24]">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-relaxed">
                  {ignoradosList.length > 0
                    ? ignoradosList.length === 1
                      ? '1 combinação da Malha foi ignorada por não estar na lista de SKUs ativos.'
                      : `${ignoradosList.length} combinações da Malha foram ignoradas por não estarem na lista de SKUs ativos.`
                    : fabrica.fabMsg}
                </span>
              </div>
              {ignoradosList.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowIgnoradosModal(true)}
                  className="inline-flex items-center gap-1.5 shrink-0 rounded-[12px] border border-[#FBBF24]/45 bg-[#FBBF24]/15 hover:bg-[#FBBF24]/25 px-3 py-1.5 text-[11px] font-bold text-[#FDE68A] transition cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Ver quais itens ({ignoradosList.length})
                </button>
              )}
            </div>
          )}
          {prodMsg && (
            <div className="flex items-center gap-2 rounded-[18px] border border-[#FBBF24]/35 bg-[#FBBF24]/[0.08] px-4 py-2.5 text-xs text-[#FBBF24]">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{prodMsg}</span>
            </div>
          )}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 sm:gap-3.5 max-sm:[&>*:last-child]:col-span-2">
        {[
          { label: 'SKUs na malha', val: fmt(kpis.skuCount), color: '#B9A5FF' },
          { label: 'SKU × fábrica', val: fmt(kpis.rowsCount), color: '#22D3EE' },
          { label: 'Disponível (HL)', val: fmt(kpis.dispHl, 1), color: '#65DDA5' },
          { label: 'Paletes disp.', val: fmt(kpis.dispPal, 1), color: '#D0C4FF' },
          { label: 'Sem dado CDD', val: fmt(kpis.semPainel), color: '#FBBF24' },
        ].map((k) => (
          <div key={k.label} className="glass-card kpi-card px-3 py-3 sm:px-4 sm:py-4">
            <div className="text-[12px] sm:text-[13px] font-bold" style={{ color: k.color }}>
              {k.label}
            </div>
            <div className="mt-1.5 sm:mt-2.5 text-[22px] sm:text-[28px] font-bold tracking-[-0.035em] leading-[1.05] text-[#F5F5F7] tabular-nums">
              {k.val}
            </div>
          </div>
        ))}
      </div>

      <div className="glass-card-static space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="card-title-grad">Disponibilidade nas fábricas</h2>
            <p className="text-xs text-[#92939E] mt-0.5">
              Exibindo{' '}
              <strong className="tabular-nums text-[#F5F5F7]">{fmt(uniqueSkus.length)}</strong>{' '}
              SKUs na malha (destino Guarabira). A primeira coluna é sempre a fábrica alocada.
            </p>
          </div>

          <div className="flex sm:inline-flex w-full sm:w-auto rounded-full border border-white/[0.08] p-0.5 bg-white/[0.03]">
            <button
              type="button"
              onClick={() => setViewMode('matrix')}
              className={`flex-1 sm:flex-initial justify-center min-h-[38px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                viewMode === 'matrix'
                  ? 'bg-[#B9A5FF]/20 text-[#D0C4FF] border border-[#B9A5FF]/35'
                  : 'text-[#92939E] hover:text-[#F5F5F7] border border-transparent'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Quadros por SKU</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`flex-1 sm:flex-initial justify-center min-h-[38px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                viewMode === 'table'
                  ? 'bg-[#B9A5FF]/20 text-[#D0C4FF] border border-[#B9A5FF]/35'
                  : 'text-[#92939E] hover:text-[#F5F5F7] border border-transparent'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" />
              <span>Tabela consolidada</span>
            </button>
          </div>
        </div>

        <StockFilterBar
          filters={filters}
          onChange={onFiltersChange}
          onClear={onClearFilters}
          onExportCsv={handleExport}
          showFabricaFilter
          options={filterOptions}
        />

        {uniqueSkus.length === 0 ? (
          <div className="py-12 text-center text-sm text-[#92939E]">
            Nenhum SKU encontrado com os filtros atuais.
          </div>
        ) : viewMode === 'matrix' ? (
          <div className="space-y-4">
            {uniqueSkus.length > MAX_MATRIX && (
              <p className="text-xs text-[#92939E]">
                Mostrando {MAX_MATRIX} de {uniqueSkus.length} SKUs — use a busca ou os filtros para
                refinar.
              </p>
            )}
            <div
              className={`grid gap-[18px] ${
                fabrica.fabOrigens.length <= 3 ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
              }`}
            >
              {uniqueSkus.slice(0, MAX_MATRIX).map((d) => {
                const inf = fabrica.fabSkuInfo[d.sku] || { sap: '', s4: '', pca: '' };
                const hlPal = d.hlPorPal || 0;
                const nec = (necPorSku.get(d.sku) ?? d.sugestaoPuxada) || 0;

                const cel = fabrica.fabOrigens
                  .map((o) => {
                    const c = fabrica.fabMapC[`${inf.sap || ''}|${o.cod}`];
                    const rm = fabrica.fabRowMap[`${d.sku}|${o.cod}`];
                    const lib = c ? c.est - c.forn : null;
                    return {
                      o,
                      c,
                      rm,
                      lib,
                      pal: lib !== null && hlPal > 0 ? lib / hlPal : null,
                    };
                  })
                  .sort((a, b) => (a.rm ? 0 : 1) - (b.rm ? 0 : 1));

                const fmtCell = (val: number | null | undefined) =>
                  val === null || val === undefined ? '—' : fmt(val, 0);

                const dense = cel.length >= 6;
                const cellPad = dense ? 'px-1.5 py-1.5' : 'px-2.5 py-1.5';

                return (
                  <div
                    key={d.sku}
                    className="rounded-[18px] sm:rounded-[20px] border border-white/[0.08] bg-white/[0.025] p-3 sm:p-4 overflow-x-auto hover:border-[#B9A5FF]/35 transition-colors"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs mb-3">
                      <span className="tabular-nums font-bold text-[#B9A5FF]">{d.sku}</span>
                      <span className="tabular-nums text-[#92939E]">S4 {d.codS4 || '—'}</span>
                      <span className="font-bold text-[#F5F5F7] break-words">{d.produto}</span>
                      <span className="text-[#92939E]">
                        {hlPal ? `${fmt(hlPal, 1)} hl/plt` : ''}
                        {d.cxPallet ? ` · ${fmt(d.cxPallet, 0)} cx/plt` : ''}
                      </span>
                      <span className="w-full sm:w-auto sm:ml-auto text-[#92939E]">
                        Necessidade:{' '}
                        <strong className="tabular-nums text-[#22D3EE]">
                          {nec > 0 ? `${fmt(nec, 0)} PL` : '—'}
                        </strong>
                      </span>
                    </div>

                    <table className="w-full border-collapse text-[11.5px] tabular-nums">
                      <thead>
                        <tr>
                          <th className="w-[1%] whitespace-nowrap max-md:sticky max-md:left-0 max-md:z-[1] max-md:bg-[#1B1C24]" />
                          {cel.map((z) => (
                            <th
                              key={z.o.cod}
                              className={`${cellPad} text-center border border-white/[0.08] font-semibold leading-tight ${
                                z.rm
                                  ? 'bg-[#8B7CFF]/25 text-[#D0C4FF]'
                                  : 'bg-white/[0.04] text-[#92939E]'
                              }`}
                            >
                              <div className="whitespace-nowrap">{z.o.nome}</div>
                              <div className="text-[10px] font-normal opacity-75">{z.o.cod}</div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="pr-2.5 py-1.5 text-right font-sans text-[#92939E] whitespace-nowrap max-md:sticky max-md:left-0 max-md:z-[1] max-md:bg-[#1B1C24]">
                            Estoque Inicial
                          </td>
                          {cel.map((z) => (
                            <td
                              key={z.o.cod}
                              className={`${cellPad} text-center border border-white/[0.06] text-[#F5F5F7]/85`}
                            >
                              {fmtCell(z.c?.est)}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="pr-2.5 py-1.5 text-right font-sans text-[#92939E] whitespace-nowrap max-md:sticky max-md:left-0 max-md:z-[1] max-md:bg-[#1B1C24]">
                            Fornecimento
                          </td>
                          {cel.map((z) => (
                            <td
                              key={z.o.cod}
                              className={`${cellPad} text-center border border-white/[0.06] text-[#F5F5F7]/85`}
                            >
                              {fmtCell(z.c?.forn)}
                            </td>
                          ))}
                        </tr>
                        <tr className="font-bold">
                          <td className="pr-2.5 py-1.5 text-right font-sans text-[#F5F5F7] whitespace-nowrap max-md:sticky max-md:left-0 max-md:z-[1] max-md:bg-[#1B1C24]">
                            Estoque Liberado (hl)
                          </td>
                          {cel.map((z) => (
                            <td
                              key={z.o.cod}
                              className={`${cellPad} text-center border border-white/[0.06] ${
                                z.lib === null
                                  ? 'text-[#92939E]'
                                  : z.lib > 0
                                  ? 'bg-[#65DDA5]/15 text-[#65DDA5]'
                                  : 'bg-[#FF8FA3]/15 text-[#FF8FA3]'
                              }`}
                            >
                              {fmtCell(z.lib)}
                            </td>
                          ))}
                        </tr>
                        <tr className="font-bold">
                          <td className="pr-2.5 py-1.5 text-right font-sans text-[#F5F5F7] whitespace-nowrap max-md:sticky max-md:left-0 max-md:z-[1] max-md:bg-[#1B1C24]">
                            Estoque Liberado (Plts)
                          </td>
                          {cel.map((z) => (
                            <td
                              key={z.o.cod}
                              className={`${cellPad} text-center border border-white/[0.06] ${
                                z.lib === null
                                  ? 'text-[#92939E]'
                                  : z.lib > 0
                                  ? 'bg-[#65DDA5]/15 text-[#65DDA5]'
                                  : 'bg-[#FF8FA3]/15 text-[#FF8FA3]'
                              }`}
                            >
                              {fmtCell(z.pal)}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="pr-2.5 py-1.5 text-right font-sans text-[#92939E] whitespace-nowrap max-md:sticky max-md:left-0 max-md:z-[1] max-md:bg-[#1B1C24]">
                            Retido
                          </td>
                          {cel.map((z) => (
                            <td
                              key={z.o.cod}
                              className={`${cellPad} text-center border border-white/[0.06] text-[#F5F5F7]/80`}
                            >
                              {fmtCell(z.c?.ret)}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="pr-2.5 py-1.5 text-right font-sans text-[#92939E] whitespace-nowrap max-md:sticky max-md:left-0 max-md:z-[1] max-md:bg-[#1B1C24]">
                            Trânsito
                          </td>
                          {cel.map((z) => (
                            <td
                              key={z.o.cod}
                              className={`${cellPad} text-center border border-white/[0.06] text-[#F5F5F7]/80`}
                            >
                              {fmtCell(z.c?.tra)}
                            </td>
                          ))}
                        </tr>
                        {hasProdData && (
                          <>
                            <tr>
                              <td className="pr-2.5 py-1.5 text-right font-sans text-[#92939E] whitespace-nowrap max-md:sticky max-md:left-0 max-md:z-[1] max-md:bg-[#1B1C24]">
                                Plano Produção (hl)
                              </td>
                              {cel.map((z) => {
                                const it = getProdEntry(z.o.nome, z.o.cod, d, inf);
                                return (
                                  <td
                                    key={z.o.cod}
                                    className={`${cellPad} text-center border border-white/[0.06] text-[#F5F5F7]/80`}
                                  >
                                    {it ? fmt(it.qtd, 0) : '—'}
                                  </td>
                                );
                              })}
                            </tr>
                            <tr>
                              <td className="pr-2.5 py-1.5 text-right font-sans text-[#92939E] whitespace-nowrap max-md:sticky max-md:left-0 max-md:z-[1] max-md:bg-[#1B1C24]">
                                Dt Produção
                              </td>
                              {cel.map((z) => {
                                const it = getProdEntry(z.o.nome, z.o.cod, d, inf);
                                return (
                                  <td
                                    key={z.o.cod}
                                    className={`${cellPad} text-center border border-white/[0.06] text-[#F5F5F7]/80`}
                                  >
                                    {it ? it.data : '—'}
                                  </td>
                                );
                              })}
                            </tr>
                          </>
                        )}
                      </tbody>
                    </table>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <>
            <MobileViewToggle mode={mobileTableView} onChange={setMobileTableView} />

            {/* Mobile Card List (< 768px) */}
            <div className={mobileTableView === 'cards' ? 'md:hidden space-y-2.5' : 'hidden'}>
              {mobilePageData.slice.map((x, idx) => (
                <article
                  key={`${x.sku}-${x.codOrigem}-${idx}`}
                  className="rounded-[16px] border border-white/[0.08] bg-white/[0.025] p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#92939E]">
                        <span className="tabular-nums font-bold text-[#B9A5FF]">{x.sku}</span>
                        <span>·</span>
                        <span className="tabular-nums">S4 {x.codS4 || '—'}</span>
                        <span>·</span>
                        <span className="text-[#F5F5F7]">
                          {x.fabrica} ({x.codOrigem})
                        </span>
                      </div>
                      <h3 className="text-[13.5px] font-bold text-[#F5F5F7] leading-snug mt-0.5 break-words">
                        {x.produto}
                      </h3>
                    </div>
                    <span
                      className={`${
                        x.puxada === 'DENTRO' ? 'status-pill g' : 'status-pill n'
                      } shrink-0`}
                    >
                      {x.puxada}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/[0.06] text-xs">
                    <div>
                      <span className="block text-[10.5px] text-[#92939E]">Disp. (HL)</span>
                      <strong
                        className={`tabular-nums ${
                          x.dispHl < 0 ? 'text-[#FF8FA3]' : 'text-[#F5F5F7]'
                        }`}
                      >
                        {x.semPainel ? '—' : fmt(x.dispHl, 1)}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[10.5px] text-[#92939E]">Paletes disp.</span>
                      <strong className="tabular-nums text-[#22D3EE]">
                        {x.semPainel ? '—' : x.dispPal === null ? 's/ fator' : fmt(x.dispPal, 1)}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[10.5px] text-[#92939E]">Fornec. Malha</span>
                      <strong className="tabular-nums text-[#F5F5F7]/90">
                        {fmt(x.fornMalha, 1)}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[10.5px] text-[#92939E]">Est. Inicial</span>
                      <strong className="tabular-nums text-[#F5F5F7]/85">
                        {x.semPainel ? '—' : fmt(x.estLibHl, 1)}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[10.5px] text-[#92939E]">Retido</span>
                      <strong className="tabular-nums text-[#F5F5F7]/85">
                        {x.semPainel ? '—' : fmt(x.estRetHl, 1)}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[10.5px] text-[#92939E]">Fornec.</span>
                      <strong className="tabular-nums text-[#F5F5F7]/85">
                        {x.semPainel ? '—' : fmt(x.fornHl, 1)}
                      </strong>
                    </div>
                  </div>
                </article>
              ))}

              <MobilePaginationBar
                page={mobilePageData.page}
                totalPages={mobilePageData.totalPages}
                totalItems={mobilePageData.totalItems}
                startIndex={mobilePageData.startIndex}
                endIndex={mobilePageData.endIndex}
                onPageChange={setMobilePage}
              />
            </div>

            <div
              className={
                mobileTableView === 'cards'
                  ? 'hidden md:block overflow-x-auto max-h-[600px]'
                  : 'overflow-x-auto max-h-[600px]'
              }
            >
              <table className="glass-table">
              <thead>
                <tr>
                  <th className="text-left">Cód.</th>
                  <th className="text-left">Produto</th>
                  <th className="text-left">Cód. S4</th>
                  <th className="text-left">Fábrica</th>
                  <th className="text-center">Puxada</th>
                  <th className="text-right">Fornec. Malha</th>
                  <th className="text-right">Est. Inicial</th>
                  <th className="text-right">Retido</th>
                  <th className="text-right">Fornec.</th>
                  <th className="text-right">Disp. (HL)</th>
                  <th className="text-right">Paletes disp.</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((x, idx) => (
                  <tr key={`${x.sku}-${x.codOrigem}-${idx}`}>
                    <td className="tabular-nums text-xs text-[#92939E]">{x.sku}</td>
                    <td className="font-semibold text-[#F5F5F7]">{x.produto}</td>
                    <td className="tabular-nums text-xs text-[#92939E]">{x.codS4 || '—'}</td>
                    <td className="text-[#F5F5F7]">
                      <span className="font-medium">{x.fabrica}</span>{' '}
                      <span className="text-xs text-[#92939E]">({x.codOrigem})</span>
                    </td>
                    <td className="text-center">
                      <span className={x.puxada === 'DENTRO' ? 'status-pill g' : 'status-pill n'}>
                        {x.puxada}
                      </span>
                    </td>
                    <td className="text-right tabular-nums text-[#F5F5F7]/85">
                      {fmt(x.fornMalha, 1)}
                    </td>
                    <td className="text-right tabular-nums text-[#F5F5F7]/85">
                      {x.semPainel ? '—' : fmt(x.estLibHl, 1)}
                    </td>
                    <td className="text-right tabular-nums text-[#F5F5F7]/85">
                      {x.semPainel ? '—' : fmt(x.estRetHl, 1)}
                    </td>
                    <td className="text-right tabular-nums text-[#F5F5F7]/85">
                      {x.semPainel ? '—' : fmt(x.fornHl, 1)}
                    </td>
                    <td
                      className={`text-right tabular-nums font-semibold ${
                        x.dispHl < 0 ? 'text-[#FF8FA3]' : 'text-[#F5F5F7]'
                      }`}
                    >
                      {x.semPainel ? '—' : fmt(x.dispHl, 1)}
                    </td>
                    <td className="text-right tabular-nums font-bold text-[#22D3EE]">
                      {x.semPainel ? '—' : x.dispPal === null ? 's/ fator' : fmt(x.dispPal, 1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      {showIgnoradosModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-5"
          onClick={() => setShowIgnoradosModal(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="ignorados-modal-title"
        >
          <div
            className="w-full max-w-5xl max-h-[88vh] flex flex-col rounded-[24px] border border-white/[0.12] bg-[#121218] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-white/[0.08] bg-white/[0.02]">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#FBBF24] shrink-0" />
                  <h3
                    id="ignorados-modal-title"
                    className="text-base font-bold text-[#F5F5F7] tracking-tight"
                  >
                    Combinações da Malha ignoradas ({ignoradosList.length})
                  </h3>
                </div>
                <p className="text-xs text-[#92939E] mt-1 leading-relaxed">
                  Estes itens têm destino Guarabira na Malha da semana, mas não foram cruzados com a
                  Lista de SKUs ativos (<code className="text-[#FDE68A]">ATIVO = SIM</code>).
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowIgnoradosModal(false)}
                  aria-label="Fechar"
                  className="inline-flex items-center justify-center w-8 h-8 rounded-[12px] border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.1] text-[#92939E] hover:text-[#F5F5F7] transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
              {/* Mobile cards */}
              <div className="md:hidden space-y-2.5">
                {ignoradosList.map((it, idx) => (
                  <div
                    key={`${it.codProd}-${it.codOrigem}-${idx}`}
                    className="rounded-[16px] border border-white/[0.08] bg-white/[0.03] p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-mono text-[#FBBF24]">
                          Cód. {it.codProd}
                        </span>
                        <div className="text-sm font-semibold text-[#F5F5F7] mt-0.5">
                          {it.desc || 'Descrição não informada na Malha'}
                        </div>
                      </div>
                      <span className="text-xs font-bold tabular-nums text-[#22D3EE] shrink-0">
                        {fmt(it.fornHl ?? 0, 1)} HL
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#92939E]">
                      <span>
                        Fábrica: <strong className="text-[#F5F5F7]">{it.fabrica || it.codOrigem}</strong>
                      </span>
                      {(it.codPca || it.codS4) && (
                        <span>
                          S4/PCA:{' '}
                          <strong className="font-mono text-[#F5F5F7]">
                            {it.codPca || it.codS4}
                          </strong>
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#FDE68A]/90 bg-[#FBBF24]/[0.08] border border-[#FBBF24]/20 rounded-[10px] px-2.5 py-1.5">
                      {it.motivo || 'Não encontrado na lista de SKUs ativos'}
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block rounded-[16px] border border-white/[0.08] bg-white/[0.02] overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-white/[0.08] bg-white/[0.03] text-[11px] uppercase tracking-wider text-[#92939E]">
                      <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">Cód. Malha</th>
                      <th className="px-3.5 py-2.5 font-semibold">Produto</th>
                      <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">Fábrica</th>
                      <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">Cód. S4 / PCA</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right whitespace-nowrap">
                        Fornec. (HL)
                      </th>
                      <th className="px-3.5 py-2.5 font-semibold">Motivo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-[13px]">
                    {ignoradosList.map((it, idx) => (
                      <tr key={`${it.codProd}-${it.codOrigem}-${idx}`} className="hover:bg-white/[0.02]">
                        <td className="px-3 py-2.5 font-mono text-xs text-[#FBBF24] font-semibold whitespace-nowrap">
                          {it.codProd}
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-[#F5F5F7]">
                          {it.desc || (
                            <span className="text-[#92939E] font-normal italic">
                              Não informado na planilha
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-[#F5F5F7]/90 whitespace-nowrap">
                          {it.fabrica || it.codOrigem}
                          {it.fabrica && it.codOrigem && it.fabrica !== it.codOrigem && (
                            <span className="ml-1.5 text-[11px] text-[#92939E]">
                              ({it.codOrigem})
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-xs text-[#92939E] whitespace-nowrap">
                          {it.codPca || it.codS4 ? (
                            <span className="text-[#F5F5F7]">
                              {it.codPca || it.codS4}
                            </span>
                          ) : (
                            'Sem de-para CDD'
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums font-semibold text-[#22D3EE] whitespace-nowrap">
                          {fmt(it.fornHl ?? 0, 1)}
                        </td>
                        <td className="px-3 py-2.5 text-xs text-[#FDE68A]/90">
                          {it.motivo || 'Não encontrado na lista de SKUs ativos'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-start gap-2.5 rounded-[14px] border border-white/[0.08] bg-white/[0.02] px-3.5 py-2.5 text-xs text-[#92939E]">
                <Info className="w-4 h-4 text-[#22D3EE] shrink-0 mt-0.5" />
                <span>
                  Para exibir um item ignorado na matriz de fábricas, cadastre ou marque o produto
                  com <strong className="text-[#F5F5F7]">ATIVO = SIM</strong> e o respectivo{' '}
                  <strong className="text-[#F5F5F7]">COD S4</strong> na Lista de SKUs e importe os
                  relatórios novamente.
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
