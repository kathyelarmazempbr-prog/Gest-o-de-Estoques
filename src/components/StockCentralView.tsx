import React, { useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Columns3, FileSpreadsheet, Sparkles } from 'lucide-react';
import { SkuItem, StockFilters, StockStatus } from '../types/dashboard';
import { brl, fmt } from '../utils/formatters';
import { buildStockCsv } from '../utils/stockProcessor';
import { downloadCsv } from '../utils/excelIo';
import { StockFilterBar } from './StockFilterBar';

interface StockCentralViewProps {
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
  onLoadDemo: () => void;
  canEdit?: boolean;
}

type SortKey =
  | 'sku'
  | 'produto'
  | 'status'
  | 'abc'
  | 'diasEst'
  | 'sugestaoPuxada'
  | 'saldoFinal'
  | 'vendaMedia'
  | 'trans'
  | 'saidaDia'
  | 'disponivel'
  | 'entregaDia'
  | 'paletes'
  | 'hecto'
  | 'min'
  | 'max';

const STATUS_META: {
  key: StockStatus | '';
  label: string;
  rule: string;
  color: string;
  barColor: string;
}[] = [
  {
    key: '',
    label: 'Todos',
    rule: 'SKUs no filtro',
    color: '#B9A5FF',
    barColor: '#8B7CFF',
  },
  {
    key: 'ZERADO',
    label: 'Zerado',
    rule: 'Saldo zero ou negativo',
    color: '#FF8FA3',
    barColor: '#FF8FA3',
  },
  {
    key: 'OUT',
    label: 'Out',
    rule: 'Abaixo do mínimo',
    color: '#FBBF24',
    barColor: '#FBBF24',
  },
  {
    key: 'ATENÇÃO',
    label: 'Atenção',
    rule: 'Menos de 10 dias',
    color: '#D0C4FF',
    barColor: '#B9A5FF',
  },
  {
    key: 'OK',
    label: 'OK',
    rule: 'Até o máximo',
    color: '#65DDA5',
    barColor: '#34D399',
  },
  {
    key: 'OVER',
    label: 'Over',
    rule: 'Acima do máximo',
    color: '#22D3EE',
    barColor: '#22D3EE',
  },
];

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

function statusHexColor(status: StockStatus): string {
  switch (status) {
    case 'ZERADO':
      return '#FF8FA3';
    case 'OUT':
      return '#FBBF24';
    case 'ATENÇÃO':
      return '#B9A5FF';
    case 'OK':
      return '#65DDA5';
    case 'OVER':
      return '#22D3EE';
  }
}

export const StockCentralView: React.FC<StockCentralViewProps> = ({
  dados,
  filters,
  onFiltersChange,
  onClearFilters,
  filterOptions,
  onOpenImport,
  onLoadDemo,
  canEdit = true,
}) => {
  const [sortKey, setSortKey] = useState<SortKey>('diasEst');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [showAllCols, setShowAllCols] = useState(false);
  const [verMais, setVerMais] = useState(false);
  const tableRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = filters.busca.trim().toLowerCase();
    return dados
      .filter((x) => {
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
      })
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

  const kpis = useMemo(() => {
    const criticos = filtered.filter((x) => x.status === 'ZERADO' || x.status === 'OUT').length;
    const sumVm = filtered.reduce((s, x) => s + x.vendaMedia, 0);
    const sumSaldo = filtered.reduce((s, x) => s + x.saldoFinal, 0);
    const cobertura = sumVm > 0 ? sumSaldo / sumVm : 0;
    const puxadaPl = filtered.reduce((s, x) => s + x.sugestaoPuxada, 0);
    const estHl = filtered.reduce((s, x) => s + x.hecto, 0);
    const estPl = filtered.reduce((s, x) => s + x.paletes, 0);
    const estCx = filtered.reduce((s, x) => s + x.disponivel, 0);
    return { criticos, cobertura, puxadaPl, estHl, estPl, estCx };
  }, [filtered]);

  const statusCounts = useMemo(() => {
    const map: Record<string, number> = {
      '': filtered.length,
      ZERADO: 0,
      OUT: 0,
      ATENÇÃO: 0,
      OK: 0,
      OVER: 0,
    };
    filtered.forEach((x) => {
      map[x.status] = (map[x.status] || 0) + 1;
    });
    return map;
  }, [filtered]);

  const { puxarList, sobrasList, temCusto, sobrasValor } = useMemo(() => {
    const excCx = (x: SkuItem) => Math.max(0, x.saldoFinal - x.vendaMedia * x.max);
    const puxar = filtered
      .filter((x) => x.sugestaoPuxada > 0)
      .sort((a, b) => a.abc.localeCompare(b.abc) || a.diasEst - b.diasEst);
    const hasCost = filtered.some((x) => x.custo > 0);
    const sobras = filtered
      .filter((x) => excCx(x) > 0)
      .sort((a, b) =>
        hasCost
          ? excCx(b) * b.custo - excCx(a) * a.custo
          : excCx(b) / (b.cxPallet || Infinity) - excCx(a) / (a.cxPallet || Infinity)
      );
    const totalSobraVal = sobras.reduce((s, x) => s + excCx(x) * x.custo, 0);
    return { puxarList: puxar, sobrasList: sobras, temCusto: hasCost, sobrasValor: totalSobraVal };
  }, [filtered]);

  if (!dados.length) {
    return (
      <div className="note-dashed p-12 text-center">
        <FileSpreadsheet className="w-10 h-10 mx-auto text-[#B9A5FF] mb-3" />
        <h2 className="text-lg font-bold text-[#F5F5F7]">Nenhum dado de estoque carregado</h2>
        <p className="text-sm text-[#92939E] max-w-md mx-auto mt-1.5 mb-6">
          {canEdit
            ? 'Importe os relatórios obrigatórios de estoque (Lista de SKUs, 02.05.02, 03.05.09, Saída do Dia, Trânsito e 01.11) ou carregue o conjunto de demonstração para explorar todas as funcionalidades.'
            : 'Nenhum relatório de estoque publicado ainda. Solicite a um perfil Atualizador ou Administrador que importe os dados.'}
        </p>
        {canEdit && (
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button type="button" onClick={onOpenImport} className="bt bt-pri h-9 px-5">
              Importar relatórios
            </button>
            <button type="button" onClick={onLoadDemo} className="bt h-9 px-5">
              <Sparkles className="w-4 h-4 text-[#B9A5FF]" />
              <span>Carregar dados de exemplo</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const handleExport = () => {
    const cols: { key: keyof SkuItem; label: string }[] = [
      { key: 'sku', label: 'Cód.' },
      { key: 'produto', label: 'Produto' },
      { key: 'status', label: 'Status' },
      { key: 'abc', label: 'Curva' },
      { key: 'diasEst', label: 'Cobertura (dias)' },
      { key: 'sugestaoPuxada', label: 'Puxar (paletes)' },
      { key: 'saldoFinal', label: 'Saldo (cx)' },
      { key: 'vendaMedia', label: 'Venda média/dia' },
      { key: 'trans', label: 'Trânsito (cx)' },
      { key: 'saidaDia', label: 'Saída do dia' },
      { key: 'disponivel', label: 'Disponível (cx)' },
      { key: 'entregaDia', label: 'Entrega do dia' },
      { key: 'paletes', label: 'Paletes' },
      { key: 'hecto', label: 'HL' },
      { key: 'min', label: 'Dias mín.' },
      { key: 'max', label: 'Dias máx.' },
    ];
    const csv = buildStockCsv(
      filtered as unknown as Record<string, unknown>[],
      cols as { key: string; label: string }[]
    );
    downloadCsv(csv, 'estoque_central.csv');
  };

  const renderSortHeader = (
    key: SortKey,
    label: string,
    align: 'left' | 'right' | 'center' = 'right',
    title?: string
  ) => (
    <th
      key={key}
      title={title}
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

  const lim = verMais ? 15 : 5;
  const porAbc = (arr: SkuItem[]) =>
    ['A', 'B', 'C'].map((c) => `${c}: ${arr.filter((x) => x.abc === c).length}`).join(' · ');

  return (
    <div className="space-y-5">
      {/* Executive KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {[
          { label: 'SKUs críticos', val: fmt(kpis.criticos), color: '#FF8FA3' },
          { label: 'Cobertura (dias)', val: fmt(kpis.cobertura, 1), color: '#B9A5FF' },
          { label: 'Puxada (PL)', val: fmt(kpis.puxadaPl), color: '#FBBF24' },
          { label: 'Estoque (HL)', val: fmt(kpis.estHl), color: '#22D3EE' },
          { label: 'Estoque (PL)', val: fmt(kpis.estPl), color: '#D0C4FF' },
          { label: 'Estoque (CX)', val: fmt(kpis.estCx), color: '#65DDA5' },
        ].map((item) => (
          <div key={item.label} className="glass-card kpi-card px-4 py-4">
            <div className="text-[13px] font-bold tracking-[0.01em]" style={{ color: item.color }}>
              {item.label}
            </div>
            <div className="mt-2.5 text-[28px] font-bold tracking-[-0.035em] leading-[1.05] text-[#F5F5F7] tabular-nums">
              {item.val}
            </div>
          </div>
        ))}
      </div>

      {/* Interactive Status Filter Cards */}
      <div className="space-y-2.5">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {STATUS_META.map((st) => {
            const count = statusCounts[st.key] ?? 0;
            const pct =
              st.key !== '' && filtered.length > 0
                ? `${((count / filtered.length) * 100).toFixed(0)}%`
                : '';
            const isSelected =
              st.key === ''
                ? filters.status.length === 0
                : filters.status.length === 1 && filters.status[0] === st.key;

            return (
              <button
                key={st.label}
                type="button"
                onClick={() =>
                  onFiltersChange({
                    ...filters,
                    status: st.key === '' ? [] : [st.key],
                  })
                }
                className={`text-left rounded-[18px] border px-4 py-3 transition-all backdrop-blur-md ${
                  isSelected
                    ? 'border-[#B9A5FF]/45 bg-gradient-to-br from-[#B9A5FF]/[0.20] to-[#7C6CF0]/[0.08] shadow-[0_0_24px_-8px_rgba(185,165,255,0.5)]'
                    : 'border-white/[0.08] bg-[#202127]/55 hover:border-[#B9A5FF]/30 hover:-translate-y-0.5'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold" style={{ color: st.color }}>
                    {st.label}
                  </span>
                  {pct && <span className="tabular-nums text-[#92939E]">{pct}</span>}
                </div>
                <div className="mt-1 text-xl font-bold tabular-nums text-[#F5F5F7]">
                  {fmt(count)}
                </div>
                <div className="text-[11px] text-[#92939E] truncate">{st.rule}</div>
              </button>
            );
          })}
        </div>

        {/* Distribution bar */}
        {filtered.length > 0 && (
          <div
            className="flex h-2 w-full overflow-hidden rounded-full bg-white/[0.06] gap-0.5 p-0.5"
            aria-label="Distribuição de status"
          >
            {STATUS_META.slice(1).map((st) => {
              const count = statusCounts[st.key] ?? 0;
              if (!count) return null;
              return (
                <div
                  key={st.key}
                  style={{ flex: count, backgroundColor: st.barColor }}
                  className="rounded-full"
                  title={`${st.label}: ${count} SKUs (${((count / filtered.length) * 100).toFixed(0)}%)`}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Decision Quadrants */}
      {filtered.length > 0 && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-[18px]">
            {/* Falta: pedir agora */}
            <section className="glass-card">
              <div className="mb-3.5">
                <h2 className="card-title-grad">Falta: pedir agora</h2>
                <p className="text-xs text-[#92939E] mt-0.5">
                  {puxarList.length} produtos ·{' '}
                  {fmt(puxarList.reduce((s, x) => s + x.sugestaoPuxada, 0))} paletes (
                  {porAbc(puxarList)}). Curva A primeiro.
                </p>
              </div>
              {puxarList.length === 0 ? (
                <p className="text-xs text-[#92939E] py-2">Nada a pedir neste filtro.</p>
              ) : (
                <div className="space-y-1.5">
                  {puxarList.slice(0, lim).map((x) => {
                    const cob =
                      x.saldoFinal <= 0
                        ? 'Zerado'
                        : x.diasEst > 365
                        ? 'Dura mais de 1 ano'
                        : `Dura ${fmt(Math.max(0, x.diasEst), 0)} dias`;
                    const giro =
                      x.vendaMediaBruta < 0.5
                        ? 'quase sem venda'
                        : `vende ${fmt(x.vendaMedia, x.vendaMedia < 10 ? 1 : 0)} cx/dia`;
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
                              {cob} (mín. {fmt(x.min)}) · {giro} · saldo {fmt(x.saldoFinal)} cx
                              {x.trans > 0 ? ` · inclui ${fmt(x.trans)} em trânsito` : ''}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-bold tabular-nums text-[#22D3EE] shrink-0 whitespace-nowrap">
                          Pedir {fmt(x.sugestaoPuxada)} PL
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Sobra: não pedir */}
            <section className="glass-card">
              <div className="mb-3.5">
                <h2 className="card-title-grad">Sobra: não pedir</h2>
                <p className="text-xs text-[#92939E] mt-0.5">
                  {sobrasList.length} produtos acima do máximo ({porAbc(sobrasList)})
                  {temCusto ? ` · ${brl(sobrasValor)} parados` : ''}.
                </p>
              </div>
              {sobrasList.length === 0 ? (
                <p className="text-xs text-[#92939E] py-2">Nenhuma sobra neste filtro.</p>
              ) : (
                <div className="space-y-1.5">
                  {sobrasList.slice(0, lim).map((x) => {
                    const exc = Math.max(0, x.saldoFinal - x.vendaMedia * x.max);
                    const cob =
                      x.diasEst > 365
                        ? 'Dura mais de 1 ano'
                        : `Dura ${fmt(Math.max(0, x.diasEst), 0)} dias`;
                    const giro =
                      x.vendaMediaBruta < 0.5
                        ? 'quase sem venda'
                        : `vende ${fmt(x.vendaMedia, x.vendaMedia < 10 ? 1 : 0)} cx/dia`;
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
                              {cob} (máx. {fmt(x.max)}) · {giro} · sobram {fmt(exc)} cx
                              {x.cxPallet > 0 ? ` = ${fmt(exc / x.cxPallet, 1)} PL` : ''}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-bold tabular-nums text-[#FBBF24] shrink-0 whitespace-nowrap">
                          {temCusto && x.custo > 0 ? brl(exc * x.custo) : `${fmt(exc)} cx`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#92939E] px-2">
            <span>
              Curva A: vende mais · B: intermediário · C: vende menos. Clique em um produto para
              filtrá-lo na tabela.
            </span>
            <button
              type="button"
              onClick={() => setVerMais((v) => !v)}
              className="font-semibold text-[#B9A5FF] hover:text-[#D0C4FF] hover:underline"
            >
              {verMais ? 'Mostrar só 5' : 'Mostrar 15 por quadro'}
            </button>
          </div>
        </div>
      )}

      {/* Filter Bar + Table Card */}
      <div ref={tableRef} className="glass-card-static space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="card-title-grad">Posição de estoque por SKU</h2>
            <p className="text-xs text-[#92939E] mt-0.5">
              Exibindo <strong className="text-[#F5F5F7] tabular-nums">{fmt(filtered.length)}</strong>{' '}
              de <strong className="text-[#F5F5F7] tabular-nums">{fmt(dados.length)}</strong> SKUs ·
              use Disp. Marketplace para separar
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAllCols((v) => !v)}
            className="bt"
          >
            <Columns3 className="w-3.5 h-3.5" />
            <span>{showAllCols ? 'Menos colunas' : 'Todas as colunas'}</span>
          </button>
        </div>

        <StockFilterBar
          filters={filters}
          onChange={onFiltersChange}
          onClear={onClearFilters}
          onExportCsv={handleExport}
          options={filterOptions}
        />

        {filtered.length === 0 ? (
          <div className="py-12 text-center text-sm text-[#92939E]">
            Nenhum item corresponde aos filtros atuais.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[600px]">
            <table className="glass-table">
              <thead>
                <tr>
                  {renderSortHeader('sku', 'Cód.', 'left')}
                  {renderSortHeader('produto', 'Produto', 'left')}
                  {renderSortHeader('status', 'Status', 'center')}
                  {renderSortHeader(
                    'abc',
                    'Curva',
                    'center',
                    'Curva ABC: A = 80% do volume, B = próximos 15%, C = últimos 5%'
                  )}
                  {renderSortHeader('diasEst', 'Cobertura')}
                  {renderSortHeader(
                    'sugestaoPuxada',
                    'Puxar (PL)',
                    'right',
                    '(venda média × dias mín − saldo) ÷ caixas por palete'
                  )}
                  {renderSortHeader('saldoFinal', 'Saldo (cx)', 'right', 'Disponível − saída + trânsito')}
                  {renderSortHeader('vendaMedia', 'Venda/dia')}
                  {renderSortHeader('trans', 'Trânsito')}
                  {renderSortHeader('saidaDia', 'Saída dia')}
                  {renderSortHeader('disponivel', 'Disp. (cx)')}
                  {showAllCols && (
                    <>
                      {renderSortHeader('entregaDia', 'Entrega')}
                      {renderSortHeader('paletes', 'Paletes')}
                      {renderSortHeader('hecto', 'HL')}
                      {renderSortHeader('min', 'Mín.')}
                      {renderSortHeader('max', 'Máx.')}
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {filtered.map((x) => {
                  const esc = Math.max(x.max || 45, 1);
                  const fillPct = Math.min(100, (Math.max(0, x.diasEst) / esc) * 100);
                  const minPos = Math.min(98, (x.min / esc) * 100);
                  return (
                    <tr key={x.sku}>
                      <td className="tabular-nums text-xs text-[#92939E] whitespace-nowrap">
                        {x.sku}
                      </td>
                      <td
                        className="font-semibold text-[#F5F5F7] min-w-[140px] max-w-[205px]"
                        title={`Categoria: ${x.categoria} | Marca: ${x.marca}`}
                      >
                        <div className="truncate">{x.produto}</div>
                      </td>
                      <td className="text-center whitespace-nowrap">
                        <span className={statusPillClass(x.status)}>{x.status}</span>
                      </td>
                      <td
                        className="text-center tabular-nums text-xs font-bold text-[#D0C4FF]"
                        title={`Acumulado: ${fmt(x.abcAcum, 1)}%`}
                      >
                        {x.abc}
                      </td>
                      <td className="text-right tabular-nums">
                        {x.vendaMedia > 0 ? (
                          <div className="inline-flex flex-col items-end gap-0.5">
                            <span className="text-xs font-bold text-[#F5F5F7]">
                              {fmt(Math.max(0, x.diasEst), 0)}d
                            </span>
                            <div className="relative w-16 h-1 rounded-full bg-white/[0.08] overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${fillPct.toFixed(0)}%`,
                                  backgroundColor: statusHexColor(x.status),
                                }}
                              />
                              <span
                                className="absolute top-0 bottom-0 w-0.5 bg-[#F5F5F7]"
                                style={{ left: `${minPos}%` }}
                              />
                            </div>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="text-right tabular-nums font-bold text-[#22D3EE]">
                        {x.sugestaoPuxada > 0 ? fmt(x.sugestaoPuxada) : '—'}
                      </td>
                      <td
                        className={`text-right tabular-nums font-semibold ${
                          x.saldoFinal < 0 ? 'text-[#FF8FA3]' : 'text-[#F5F5F7]'
                        }`}
                      >
                        {fmt(x.saldoFinal)}
                      </td>
                      <td className="text-right tabular-nums text-[#F5F5F7]/85">
                        {fmt(x.vendaMedia)}
                      </td>
                      <td className="text-right tabular-nums text-[#F5F5F7]/85">{fmt(x.trans)}</td>
                      <td className="text-right tabular-nums text-[#F5F5F7]/85">
                        {fmt(x.saidaDia)}
                      </td>
                      <td className="text-right tabular-nums text-[#F5F5F7]/85">
                        {fmt(x.disponivel)}
                      </td>
                      {showAllCols && (
                        <>
                          <td className="text-right tabular-nums text-[#92939E]">
                            {fmt(x.entregaDia)}
                          </td>
                          <td className="text-right tabular-nums text-[#92939E]">
                            {fmt(x.paletes, 1)}
                          </td>
                          <td className="text-right tabular-nums text-[#92939E]">
                            {fmt(x.hecto, 1)}
                          </td>
                          <td className="text-right tabular-nums text-[#92939E]">{fmt(x.min)}</td>
                          <td className="text-right tabular-nums text-[#92939E]">{fmt(x.max)}</td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Methodology disclosure */}
      <details className="note-dashed">
        <summary className="cursor-pointer font-semibold text-[#F5F5F7]">
          Metodologia e observações
        </summary>
        <p className="mt-2 leading-relaxed">
          <b className="text-[#F5F5F7]">Dias úteis:</b> segunda a sexta-feira (feriados não são
          descontados automaticamente). <b className="text-[#F5F5F7]">Curva ABC:</b> calculada sobre
          a venda média de todos os SKUs ativos (A = até 80%, B = próximos 15%, C = últimos 5%).{' '}
          <b className="text-[#F5F5F7]">Saldo final:</b> Disponível − Saída do dia + Trânsito.
        </p>
      </details>
    </div>
  );
};
