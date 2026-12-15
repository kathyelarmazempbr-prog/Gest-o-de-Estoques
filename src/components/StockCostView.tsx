import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, FileSpreadsheet } from 'lucide-react';
import { SkuItem, StockFilters, StockStatus } from '../types/dashboard';
import { brl, brl2, fmt } from '../utils/formatters';
import { buildStockCsv } from '../utils/stockProcessor';
import { downloadCsv } from '../utils/excelIo';
import { getPaginationSlice, MOBILE_PAGE_SIZE } from '../utils/pagination';
import { MobilePaginationBar, MobileViewToggle } from './MobileTableControls';
import { StockFilterBar } from './StockFilterBar';

interface StockCostViewProps {
  dados: SkuItem[];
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

type CostSortKey =
  | 'sku'
  | 'produto'
  | 'abc'
  | 'disponivel'
  | 'custo'
  | 'valorDisp'
  | 'pctValor'
  | 'vendaMedia'
  | 'valorVendaDia'
  | 'diasEst'
  | 'status';

function statusPillClass(status: StockStatus): string {
  switch (status) {
    case 'ZERADO':
      return 'status-pill r';
    case 'OUT':
      return 'status-pill y';
    case 'ATENÇÃO':
      return 'status-pill n';
    case 'OK':
      return 'status-pill g';
    case 'OVER':
      return 'status-pill c';
  }
}

export const StockCostView: React.FC<StockCostViewProps> = ({
  dados,
  filters,
  onFiltersChange,
  onClearFilters,
  filterOptions,
  onOpenImport,
  canEdit = true,
}) => {
  const [sortKey, setSortKey] = useState<CostSortKey>('valorDisp');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [verMais, setVerMais] = useState(false);
  const [mobileView, setMobileView] = useState<'cards' | 'table'>('cards');
  const [mobilePage, setMobilePage] = useState(1);
  const tableRef = useRef<HTMLDivElement>(null);

  const filteredWithPct = useMemo(() => {
    const q = filters.busca.trim().toLowerCase();
    const base = dados.filter((x) => {
      if (q && !x.sku.toLowerCase().includes(q) && !x.produto.toLowerCase().includes(q)) {
        return false;
      }
      if (filters.status.length && !filters.status.includes(x.status)) return false;
      if (filters.abc.length && !filters.abc.includes(x.abc)) return false;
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

    const totalValor = base.reduce((s, x) => s + x.valorDisp, 0);
    return base
      .map((x) => ({
        ...x,
        pctValor: totalValor > 0 ? (x.valorDisp / totalValor) * 100 : 0,
      }))
      .sort((a, b) => {
        const va = a[sortKey];
        const vb = b[sortKey];
        if (typeof va === 'string' && typeof vb === 'string') {
          const cmp = va.localeCompare(vb, undefined, { numeric: true, sensitivity: 'base' });
          return sortDir === 'asc' ? cmp : -cmp;
        }
        const na = Number(va || 0);
        const nb = Number(vb || 0);
        return sortDir === 'asc' ? na - nb : nb - na;
      });
  }, [dados, filters, sortKey, sortDir]);

  useEffect(() => {
    setMobilePage(1);
  }, [filteredWithPct.length, filters]);

  const mobilePageData = useMemo(
    () => getPaginationSlice(filteredWithPct, mobilePage, MOBILE_PAGE_SIZE),
    [filteredWithPct, mobilePage]
  );

  if (!dados.length) {
    return (
      <div className="note-dashed p-12 text-center">
        <FileSpreadsheet className="w-10 h-10 mx-auto text-[#B9A5FF] mb-3" />
        <h2 className="text-lg font-bold text-[#F5F5F7]">Nenhum dado de estoque carregado</h2>
        <p className="text-sm text-[#92939E] max-w-md mx-auto mt-1.5 mb-5">
          {canEdit
            ? 'Importe os relatórios de estoque junto com a Tabela de preço Promax (opcional) para visualizar a valorização.'
            : 'Nenhum dado de custo publicado ainda. Aguarde a importação por um perfil Atualizador ou Administrador.'}
        </p>
        {canEdit && (
          <button type="button" onClick={onOpenImport} className="bt bt-pri h-9 px-5">
            Importar relatórios
          </button>
        )}
      </div>
    );
  }

  const totalValor = filteredWithPct.reduce((s, x) => s + x.valorDisp, 0);
  const vendaDiaValor = filteredWithPct.reduce((s, x) => s + x.valorVendaDia, 0);
  const semValor = filteredWithPct.filter((x) => x.custo <= 0).length;
  const semNenhumCusto = dados.every((x) => x.custo <= 0);

  const excCx = (x: SkuItem) => Math.max(0, x.saldoFinal - x.vendaMedia * x.max);
  const sobras = filteredWithPct
    .filter((x) => excCx(x) > 0)
    .sort((a, b) => excCx(b) * b.custo - excCx(a) * a.custo);
  const totalSobraValor = sobras.reduce((s, x) => s + excCx(x) * x.custo, 0);
  const topValor = [...filteredWithPct].sort((a, b) => b.valorDisp - a.valorDisp);
  const lim = verMais ? 15 : 5;

  const handleSort = (key: CostSortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const handleExport = () => {
    const cols: { key: keyof SkuItem; label: string }[] = [
      { key: 'sku', label: 'COD' },
      { key: 'produto', label: 'PROD' },
      { key: 'abc', label: 'ABC' },
      { key: 'disponivel', label: 'DISP CX' },
      { key: 'custo', label: 'VALOR MERCADORIA (CX)' },
      { key: 'valorDisp', label: 'VALOR EM ESTOQUE' },
      { key: 'pctValor', label: '% DO VALOR' },
      { key: 'vendaMedia', label: 'VENDA MÉDIA (CX)' },
      { key: 'valorVendaDia', label: 'VENDA MÉDIA (R$/DIA)' },
      { key: 'diasEst', label: 'DIAS EST' },
      { key: 'status', label: 'STATUS' },
    ];
    downloadCsv(
      buildStockCsv(filteredWithPct as unknown as Record<string, unknown>[], cols),
      'custo_estoque.csv'
    );
  };

  const renderTh = (
    key: CostSortKey,
    label: string,
    align: 'left' | 'center' | 'right' = 'right'
  ) => (
    <th
      key={key}
      onClick={() => handleSort(key)}
      className={`sticky top-0 z-10 cursor-pointer select-none hover:text-[#D0C4FF] ${
        align === 'left' ? 'text-left' : align === 'center' ? 'text-center' : 'text-right'
      }`}
    >
      <span className="inline-flex items-center gap-1">
        <span>{label}</span>
        {sortKey === key &&
          (sortDir === 'asc' ? (
            <ArrowUp className="w-3 h-3 text-[#B9A5FF]" />
          ) : (
            <ArrowDown className="w-3 h-3 text-[#B9A5FF]" />
          ))}
      </span>
    </th>
  );

  return (
    <div className="space-y-5">
      {semNenhumCusto && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[18px] border border-[#FBBF24]/35 bg-[#FBBF24]/[0.08] px-4 py-3 text-xs text-[#FBBF24]">
          <div className="flex items-start sm:items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              Nenhum valor de mercadoria carregado.
              {canEdit
                ? ' Selecione o arquivo 7 · Tabela de preço Promax e processe novamente.'
                : ' Aguardando atualização da Tabela de preço Promax.'}
            </span>
          </div>
          {canEdit && (
            <button type="button" onClick={onOpenImport} className="bt w-full sm:w-auto justify-center shrink-0">
              Importar tabela
            </button>
          )}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-[18px]">
        <div className="glass-card kpi-card">
          <div className="text-[13px] sm:text-[14px] font-bold text-[#B9A5FF]">Valor em estoque</div>
          <div className="mt-2 sm:mt-3 text-[24px] sm:text-[32px] font-bold tracking-[-0.035em] leading-[1.05] text-[#F5F5F7] tabular-nums break-words">
            {brl(totalValor)}
          </div>
        </div>
        <div className="glass-card kpi-card">
          <div className="text-[13px] sm:text-[14px] font-bold text-[#65DDA5]">Venda média (R$/dia)</div>
          <div className="mt-2 sm:mt-3 text-[24px] sm:text-[32px] font-bold tracking-[-0.035em] leading-[1.05] text-[#F5F5F7] tabular-nums break-words">
            {brl(vendaDiaValor)}
          </div>
        </div>
        <div className="glass-card kpi-card">
          <div className="text-[13px] sm:text-[14px] font-bold text-[#FBBF24]">SKUs sem valor</div>
          <div className="mt-2 sm:mt-3 text-[24px] sm:text-[32px] font-bold tracking-[-0.035em] leading-[1.05] text-[#F5F5F7] tabular-nums">
            {fmt(semValor)}
          </div>
        </div>
      </div>

      {/* Decision blocks */}
      {!semNenhumCusto && filteredWithPct.length > 0 && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-[18px]">
            <section className="glass-card">
              <div className="mb-3.5">
                <h2 className="card-title-grad">Maiores valores em estoque</h2>
                <p className="text-xs text-[#92939E] mt-0.5">
                  Total de {brl(totalValor)}. Os {Math.min(lim, topValor.length)} abaixo somam{' '}
                  {fmt(
                    totalValor
                      ? (topValor.slice(0, lim).reduce((s, x) => s + x.valorDisp, 0) / totalValor) *
                          100
                      : 0
                  )}
                  %.
                </p>
              </div>
              <div className="space-y-1.5">
                {topValor.slice(0, lim).map((x) => {
                  const sit =
                    excCx(x) > 0
                      ? 'Sobra: não pedir'
                      : x.sugestaoPuxada > 0
                      ? `Falta: pedir ${fmt(x.sugestaoPuxada)} PL`
                      : 'Sem ação';
                  const cob =
                    x.saldoFinal <= 0
                      ? 'Zerado'
                      : x.diasEst > 365
                      ? 'Dura mais de 1 ano'
                      : `Dura ${fmt(Math.max(0, x.diasEst), 0)} dias`;
                  return (
                    <button
                      key={x.sku}
                      type="button"
                      onClick={() => {
                        onFiltersChange({ ...filters, busca: x.produto });
                        tableRef.current?.scrollIntoView({ behavior: 'smooth' });
                      }}
                      className="w-full py-2.5 px-3 flex items-center justify-between gap-3 text-left rounded-[14px] bg-white/[0.025] hover:bg-[#B9A5FF]/[0.1] transition-colors"
                    >
                      <div className="min-w-0 flex items-center gap-2.5">
                        <span className="tabular-nums text-xs font-bold text-[#B9A5FF] w-4 shrink-0">
                          {x.abc}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#F5F5F7] truncate">
                            {x.produto}
                          </div>
                          <div className="text-[11px] text-[#92939E] truncate">
                            <strong className="text-[#D0C4FF]">{sit}</strong> · {cob} ·{' '}
                            {fmt(x.pctValor, 1)}% do total
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-bold tabular-nums text-[#F5F5F7] shrink-0">
                        {brl(x.valorDisp)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="glass-card">
              <div className="mb-3.5">
                <h2 className="card-title-grad">Dinheiro parado em sobra</h2>
                <p className="text-xs text-[#92939E] mt-0.5">
                  {brl(totalSobraValor)} acima do máximo ·{' '}
                  {fmt(totalValor ? (totalSobraValor / totalValor) * 100 : 0)}% do valor (inclui
                  trânsito).
                </p>
              </div>
              {sobras.length === 0 ? (
                <p className="text-xs text-[#92939E] py-2">Nenhuma sobra neste filtro.</p>
              ) : (
                <div className="space-y-1.5">
                  {sobras.slice(0, lim).map((x) => {
                    const exc = excCx(x);
                    return (
                      <button
                        key={x.sku}
                        type="button"
                        onClick={() => {
                          onFiltersChange({ ...filters, busca: x.produto });
                          tableRef.current?.scrollIntoView({ behavior: 'smooth' });
                        }}
                        className="w-full py-2.5 px-3 flex items-center justify-between gap-3 text-left rounded-[14px] bg-white/[0.025] hover:bg-[#B9A5FF]/[0.1] transition-colors"
                      >
                        <div className="min-w-0 flex items-center gap-2.5">
                          <span className="tabular-nums text-xs font-bold text-[#92939E] w-4 shrink-0">
                            {x.abc}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#F5F5F7] truncate">
                              {x.produto}
                            </div>
                            <div className="text-[11px] text-[#92939E] truncate">
                              Máx. {fmt(x.max)} dias · sobram {fmt(exc)} cx
                              {x.cxPallet > 0 ? ` = ${fmt(exc / x.cxPallet, 1)} PL` : ''}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-bold tabular-nums text-[#FBBF24] shrink-0">
                          {x.custo > 0 ? brl(exc * x.custo) : `${fmt(exc)} cx`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
          <div className="flex justify-end px-2">
            <button
              type="button"
              onClick={() => setVerMais((v) => !v)}
              className="text-xs font-semibold text-[#B9A5FF] hover:text-[#D0C4FF] hover:underline"
            >
              {verMais ? 'Mostrar só 5' : 'Mostrar 15 por quadro'}
            </button>
          </div>
        </div>
      )}

      {/* Filter bar + Table */}
      <div ref={tableRef} className="glass-card-static space-y-4">
        <div>
          <h2 className="card-title-grad">Valorização detalhada por SKU</h2>
          <p className="text-xs text-[#92939E] mt-0.5">
            Exibindo{' '}
            <strong className="tabular-nums text-[#F5F5F7]">{fmt(filteredWithPct.length)}</strong>{' '}
            de <strong className="tabular-nums text-[#F5F5F7]">{fmt(dados.length)}</strong> SKUs ·
            Valorização = caixas × valor de mercadoria Promax
          </p>
        </div>

        <StockFilterBar
          filters={filters}
          onChange={onFiltersChange}
          onClear={onClearFilters}
          onExportCsv={handleExport}
          options={filterOptions}
        />

        {filteredWithPct.length === 0 ? (
          <div className="py-10 text-center text-sm text-[#92939E]">
            Nenhum item corresponde aos filtros atuais.
          </div>
        ) : (
          <>
            <MobileViewToggle mode={mobileView} onChange={setMobileView} />

            {/* Mobile Card List (< 768px) */}
            <div className={mobileView === 'cards' ? 'md:hidden space-y-2.5' : 'hidden'}>
              {mobilePageData.slice.map((x) => (
                <article
                  key={x.sku}
                  className="rounded-[16px] border border-white/[0.08] bg-white/[0.025] p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] text-[#92939E]">
                        <span className="tabular-nums font-bold text-[#B9A5FF]">{x.sku}</span>
                        <span>·</span>
                        <span className="font-bold text-[#D0C4FF]">Curva {x.abc}</span>
                        <span>·</span>
                        <span className="tabular-nums">{fmt(x.pctValor, 1)}% do valor</span>
                      </div>
                      <h3 className="text-[13.5px] font-bold text-[#F5F5F7] leading-snug mt-0.5 break-words">
                        {x.produto}
                      </h3>
                    </div>
                    <span className={`${statusPillClass(x.status)} shrink-0`}>{x.status}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/[0.06] text-xs">
                    <div>
                      <span className="block text-[10.5px] text-[#92939E]">Valor em estoque</span>
                      <strong className="tabular-nums text-[13px] text-[#F5F5F7]">
                        {x.custo > 0 ? brl2(x.valorDisp) : '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[10.5px] text-[#92939E]">Mercadoria (cx)</span>
                      <strong className="tabular-nums text-[#F5F5F7]/90">
                        {x.custo > 0 ? brl2(x.custo) : '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[10.5px] text-[#92939E]">Disp. (cx) · Dias est.</span>
                      <strong className="tabular-nums text-[#F5F5F7]/90">
                        {fmt(x.disponivel)} cx ·{' '}
                        {x.vendaMedia > 0 ? `${fmt(Math.max(0, x.diasEst), 0)}d` : '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[10.5px] text-[#92939E]">Venda (cx · R$/dia)</span>
                      <strong className="tabular-nums text-[#65DDA5]">
                        {fmt(x.vendaMedia)} · {x.custo > 0 ? brl2(x.valorVendaDia) : '—'}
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
                mobileView === 'cards'
                  ? 'hidden md:block overflow-x-auto max-h-[600px]'
                  : 'overflow-x-auto max-h-[600px]'
              }
            >
              <table className="glass-table">
            <thead>
              <tr>
                {renderTh('sku', 'Cód.', 'left')}
                {renderTh('produto', 'Produto', 'left')}
                {renderTh('abc', 'ABC', 'center')}
                {renderTh('disponivel', 'Disp. CX')}
                {renderTh('custo', 'Mercadoria')}
                {renderTh('valorDisp', 'Valor estoque')}
                {renderTh('pctValor', '% valor')}
                {renderTh('vendaMedia', 'Venda (CX)')}
                {renderTh('valorVendaDia', 'Venda (R$/dia)')}
                {renderTh('diasEst', 'Dias est.')}
                {renderTh('status', 'Status', 'center')}
              </tr>
            </thead>
            <tbody>
              {filteredWithPct.map((x) => (
                <tr key={x.sku}>
                  <td className="tabular-nums text-xs text-[#92939E]">{x.sku}</td>
                  <td className="font-semibold text-[#F5F5F7] min-w-[190px] max-w-[260px]">
                    <div className="truncate">{x.produto}</div>
                  </td>
                  <td className="text-center tabular-nums text-xs font-bold text-[#D0C4FF]">
                    {x.abc}
                  </td>
                  <td className="text-right tabular-nums text-[#F5F5F7]/85">
                    {fmt(x.disponivel)}
                  </td>
                  <td className="text-right tabular-nums text-[#F5F5F7]/85">
                    {x.custo > 0 ? brl2(x.custo) : '—'}
                  </td>
                  <td className="text-right tabular-nums font-bold text-[#F5F5F7]">
                    {x.custo > 0 ? brl2(x.valorDisp) : '—'}
                  </td>
                  <td className="text-right tabular-nums text-[#92939E]">{fmt(x.pctValor, 1)}%</td>
                  <td className="text-right tabular-nums text-[#F5F5F7]/85">
                    {fmt(x.vendaMedia)}
                  </td>
                  <td className="text-right tabular-nums text-[#F5F5F7]/85">
                    {x.custo > 0 ? brl2(x.valorVendaDia) : '—'}
                  </td>
                  <td className="text-right tabular-nums text-[#F5F5F7]/85">
                    {x.vendaMedia > 0 ? fmt(Math.max(0, x.diasEst), 0) : '—'}
                  </td>
                  <td className="text-center whitespace-nowrap">
                    <span className={statusPillClass(x.status)}>{x.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
          </>
        )}
      </div>
    </div>
  );
};
