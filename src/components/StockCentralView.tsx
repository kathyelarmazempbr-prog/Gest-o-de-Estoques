import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Columns3, FileSpreadsheet } from 'lucide-react';
import { SkuItem, StockFilters, StockStatus } from '../types/dashboard';
import { fmt } from '../utils/formatters';
import { buildStockCsv } from '../utils/stockProcessor';
import { downloadCsv } from '../utils/excelIo';
import { getPaginationSlice, MOBILE_PAGE_SIZE } from '../utils/pagination';
import { MobilePaginationBar, MobileViewToggle } from './MobileTableControls';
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
  canEdit = true,
}) => {
  const [sortKey, setSortKey] = useState<SortKey>('diasEst');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [showAllCols, setShowAllCols] = useState(false);
  const [mobileView, setMobileView] = useState<'cards' | 'table'>('cards');
  const [mobilePage, setMobilePage] = useState(1);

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

  useEffect(() => {
    setMobilePage(1);
  }, [filtered.length, filters]);

  const mobilePageData = useMemo(
    () => getPaginationSlice(filtered, mobilePage, MOBILE_PAGE_SIZE),
    [filtered, mobilePage]
  );

  if (!dados.length) {
    return (
      <div className="note-dashed p-12 text-center">
        <FileSpreadsheet className="w-10 h-10 mx-auto text-[#B9A5FF] mb-3" />
        <h2 className="text-lg font-bold text-[#F5F5F7]">Nenhum dado de estoque carregado</h2>
        <p className="text-sm text-[#92939E] max-w-md mx-auto mt-1.5 mb-6">
          {canEdit
            ? 'Importe os relatórios obrigatórios de estoque (Lista de SKUs, 02.05.02, 03.05.09, Saída do Dia, Trânsito e 01.11) na Central de Importação.'
            : 'Nenhum relatório de estoque publicado ainda. Solicite a um perfil Atualizador ou Administrador que importe os dados.'}
        </p>
        {canEdit && (
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button type="button" onClick={onOpenImport} className="bt bt-pri h-9 px-5">
              Importar relatórios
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
      { key: 'sku', label: 'COD' },
      { key: 'produto', label: 'PRODUTO' },
      { key: 'status', label: 'STATUS' },
      { key: 'abc', label: 'CURVA' },
      { key: 'disponivel', label: 'DISP' },
      { key: 'hecto', label: 'HL' },
      { key: 'paletes', label: 'PL' },
      { key: 'trans', label: 'TRÂNSITO' },
      { key: 'vendaMedia', label: 'VM' },
      { key: 'diasEst', label: 'DIAS EST' },
      { key: 'min', label: 'MIN' },
      { key: 'max', label: 'MAX' },
      { key: 'saidaDia', label: 'SAIDA DO DIA' },
      { key: 'entregaDia', label: 'ENTREGA' },
      { key: 'saldoFinal', label: 'SALDO' },
      { key: 'sugestaoPuxada', label: 'NECESSIDADE' },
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

  return (
    <div className="space-y-5">
      {/* Executive KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
        {[
          { label: 'ESTOQUE HL', val: fmt(kpis.estHl, 1), color: '#22D3EE' },
          { label: 'COBERTURA DE DIAS', val: fmt(kpis.cobertura, 1), color: '#B9A5FF' },
          { label: 'ESTOQUE PL', val: fmt(kpis.estPl, 1), color: '#D0C4FF' },
          { label: 'QTDE DE SKUS', val: fmt(filtered.length), color: '#65DDA5' },
          { label: 'QTDE DE SKUS CRITICOS', val: fmt(kpis.criticos), color: '#FF8FA3' },
          {
            label: 'OCUPAÇÃO DE ESTOQUE',
            val: `${fmt((kpis.estHl / 10000) * 100, 1)}%`,
            color: '#FBBF24',
            title: 'Estoque HL dividido por 10.000 em porcentagem',
          },
        ].map((item) => (
          <div
            key={item.label}
            title={item.title}
            className="glass-card kpi-card px-3 py-3 sm:px-4 sm:py-4"
          >
            <div
              className="text-[11.5px] sm:text-[12.5px] font-bold tracking-[0.01em] leading-snug"
              style={{ color: item.color }}
            >
              {item.label}
            </div>
            <div className="mt-1.5 sm:mt-2.5 text-[22px] sm:text-[28px] font-bold tracking-[-0.035em] leading-[1.05] text-[#F5F5F7] tabular-nums">
              {item.val}
            </div>
          </div>
        ))}
      </div>

      {/* Interactive Status Filter Cards */}
      <div className="space-y-2.5">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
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
                className={`text-left rounded-[16px] sm:rounded-[18px] border px-3 py-2.5 sm:px-4 sm:py-3 transition-all backdrop-blur-md ${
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
                <div className="mt-1 text-lg sm:text-xl font-bold tabular-nums text-[#F5F5F7]">
                  {fmt(count)}
                </div>
                <div className="text-[11px] text-[#92939E] leading-snug line-clamp-2 sm:truncate">
                  {st.rule}
                </div>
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

      {/* Filter Bar + Table Card */}
      <div className="glass-card-static space-y-4">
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
            className="bt w-full sm:w-auto justify-center"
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
          <>
            <MobileViewToggle mode={mobileView} onChange={setMobileView} />

            {/* Mobile Card List (< 768px when Cartões selected) */}
            <div className={mobileView === 'cards' ? 'md:hidden space-y-2.5' : 'hidden'}>
              {mobilePageData.slice.map((x) => {
                const esc = Math.max(x.max || 45, 1);
                const fillPct = Math.min(100, (Math.max(0, x.diasEst) / esc) * 100);
                const minPos = Math.min(98, (x.min / esc) * 100);
                return (
                  <article
                    key={x.sku}
                    className="rounded-[18px] border border-white/[0.08] bg-[#202127]/60 p-3.5 space-y-3 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#92939E]">
                          <span className="text-[10px] font-bold text-[#92939E] tracking-wider uppercase">COD</span>
                          <span className="tabular-nums font-bold text-[#B9A5FF]">{x.sku}</span>
                          <span>·</span>
                          <span className="font-bold text-[#D0C4FF] tracking-wide">CURVA {x.abc}</span>
                          {x.marca && (
                            <>
                              <span>·</span>
                              <span className="truncate">{x.marca}</span>
                            </>
                          )}
                        </div>
                        <h3 className="text-[13.5px] font-bold text-[#F5F5F7] leading-snug mt-0.5 break-words">
                          {x.produto}
                        </h3>
                      </div>
                      <span className={`${statusPillClass(x.status)} shrink-0`}>{x.status}</span>
                    </div>

                    {x.vendaMedia > 0 && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[10.5px] font-bold text-[#92939E] tracking-wider uppercase">
                            DIAS EST <span className="text-[10px] normal-case text-[#92939E]/80 font-normal">(MIN {fmt(x.min)}d · MAX {fmt(x.max)}d)</span>
                          </span>
                          <strong className="tabular-nums text-[#F5F5F7] font-bold text-xs">
                            {fmt(Math.max(0, x.diasEst), 0)}d
                          </strong>
                        </div>
                        <div className="relative w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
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
                    )}

                    {!showAllCols ? (
                      /* Menos colunas: PL, DIAS EST, NECESSIDADE (com COD, PRODUTO, STATUS, CURVA no topo) */
                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/[0.06]">
                        <div className="rounded-xl bg-white/[0.03] border border-white/[0.05] p-2.5 flex flex-col justify-between">
                          <span className="block text-[10px] font-bold text-[#92939E] tracking-wider uppercase">
                            PL
                          </span>
                          <strong className="tabular-nums text-base font-bold text-[#F5F5F7] mt-1">
                            {fmt(x.paletes, 1)}
                          </strong>
                        </div>
                        <div className="rounded-xl bg-white/[0.03] border border-white/[0.05] p-2.5 flex flex-col justify-between">
                          <span className="block text-[10px] font-bold text-[#92939E] tracking-wider uppercase">
                            DIAS EST
                          </span>
                          <strong className="tabular-nums text-base font-bold text-[#F5F5F7] mt-1">
                            {x.vendaMedia > 0 ? `${fmt(Math.max(0, x.diasEst), 0)}d` : '—'}
                          </strong>
                        </div>
                        <div
                          className={`rounded-xl p-2.5 flex flex-col justify-between ${
                            x.sugestaoPuxada > 0
                              ? 'bg-[#22D3EE]/[0.10] border border-[#22D3EE]/35'
                              : 'bg-white/[0.03] border border-white/[0.05]'
                          }`}
                        >
                          <span className="block text-[10px] font-bold text-[#22D3EE] tracking-wider uppercase">
                            NECESSIDADE
                          </span>
                          <strong className="tabular-nums text-base font-extrabold text-[#22D3EE] mt-1">
                            {x.sugestaoPuxada > 0 ? fmt(x.sugestaoPuxada) : '—'}
                          </strong>
                        </div>
                      </div>
                    ) : (
                      /* Todas as colunas ordenadas: DISP, HL, PL, TRÂNSITO, VM, DIAS EST, MIN, MAX, SAIDA DO DIA, ENTREGA, SALDO, NECESSIDADE */
                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/[0.06]">
                        <div className="rounded-xl bg-white/[0.03] border border-white/[0.05] p-2 flex flex-col justify-between">
                          <span className="block text-[10px] font-bold text-[#92939E] tracking-wider uppercase">
                            DISP
                          </span>
                          <strong className="tabular-nums text-xs font-semibold text-[#F5F5F7] mt-0.5">
                            {fmt(x.disponivel)}
                          </strong>
                        </div>
                        <div className="rounded-xl bg-white/[0.03] border border-white/[0.05] p-2 flex flex-col justify-between">
                          <span className="block text-[10px] font-bold text-[#92939E] tracking-wider uppercase">
                            HL
                          </span>
                          <strong className="tabular-nums text-xs font-semibold text-[#F5F5F7] mt-0.5">
                            {fmt(x.hecto, 1)}
                          </strong>
                        </div>
                        <div className="rounded-xl bg-white/[0.03] border border-white/[0.05] p-2 flex flex-col justify-between">
                          <span className="block text-[10px] font-bold text-[#92939E] tracking-wider uppercase">
                            PL
                          </span>
                          <strong className="tabular-nums text-xs font-semibold text-[#F5F5F7] mt-0.5">
                            {fmt(x.paletes, 1)}
                          </strong>
                        </div>
                        <div className="rounded-xl bg-white/[0.03] border border-white/[0.05] p-2 flex flex-col justify-between">
                          <span className="block text-[10px] font-bold text-[#92939E] tracking-wider uppercase">
                            TRÂNSITO
                          </span>
                          <strong className="tabular-nums text-xs font-semibold text-[#F5F5F7] mt-0.5">
                            {fmt(x.trans)}
                          </strong>
                        </div>
                        <div className="rounded-xl bg-white/[0.03] border border-white/[0.05] p-2 flex flex-col justify-between">
                          <span className="block text-[10px] font-bold text-[#92939E] tracking-wider uppercase">
                            VM
                          </span>
                          <strong className="tabular-nums text-xs font-semibold text-[#F5F5F7] mt-0.5">
                            {fmt(x.vendaMedia)}
                          </strong>
                        </div>
                        <div className="rounded-xl bg-white/[0.03] border border-white/[0.05] p-2 flex flex-col justify-between">
                          <span className="block text-[10px] font-bold text-[#92939E] tracking-wider uppercase">
                            DIAS EST
                          </span>
                          <strong className="tabular-nums text-xs font-semibold text-[#F5F5F7] mt-0.5">
                            {x.vendaMedia > 0 ? `${fmt(Math.max(0, x.diasEst), 0)}d` : '—'}
                          </strong>
                        </div>
                        <div className="rounded-xl bg-white/[0.03] border border-white/[0.05] p-2 flex flex-col justify-between">
                          <span className="block text-[10px] font-bold text-[#92939E] tracking-wider uppercase">
                            MIN
                          </span>
                          <strong className="tabular-nums text-xs font-semibold text-[#92939E] mt-0.5">
                            {fmt(x.min)}
                          </strong>
                        </div>
                        <div className="rounded-xl bg-white/[0.03] border border-white/[0.05] p-2 flex flex-col justify-between">
                          <span className="block text-[10px] font-bold text-[#92939E] tracking-wider uppercase">
                            MAX
                          </span>
                          <strong className="tabular-nums text-xs font-semibold text-[#92939E] mt-0.5">
                            {fmt(x.max)}
                          </strong>
                        </div>
                        <div className="rounded-xl bg-white/[0.03] border border-white/[0.05] p-2 flex flex-col justify-between">
                          <span className="block text-[10px] font-bold text-[#92939E] tracking-wider uppercase">
                            SAIDA DO DIA
                          </span>
                          <strong className="tabular-nums text-xs font-semibold text-[#F5F5F7] mt-0.5">
                            {fmt(x.saidaDia)}
                          </strong>
                        </div>
                        <div className="rounded-xl bg-white/[0.03] border border-white/[0.05] p-2 flex flex-col justify-between">
                          <span className="block text-[10px] font-bold text-[#92939E] tracking-wider uppercase">
                            ENTREGA
                          </span>
                          <strong className="tabular-nums text-xs font-semibold text-[#92939E] mt-0.5">
                            {fmt(x.entregaDia)}
                          </strong>
                        </div>
                        <div
                          className={`rounded-xl p-2 flex flex-col justify-between ${
                            x.saldoFinal < 0
                              ? 'bg-[#FF8FA3]/[0.10] border border-[#FF8FA3]/35'
                              : 'bg-white/[0.03] border border-white/[0.05]'
                          }`}
                        >
                          <span className="block text-[10px] font-bold text-[#92939E] tracking-wider uppercase">
                            SALDO
                          </span>
                          <strong
                            className={`tabular-nums text-xs font-bold mt-0.5 ${
                              x.saldoFinal < 0 ? 'text-[#FF8FA3]' : 'text-[#F5F5F7]'
                            }`}
                          >
                            {fmt(x.saldoFinal)}
                          </strong>
                        </div>
                        <div
                          className={`rounded-xl p-2 flex flex-col justify-between ${
                            x.sugestaoPuxada > 0
                              ? 'bg-[#22D3EE]/[0.10] border border-[#22D3EE]/35'
                              : 'bg-white/[0.03] border border-white/[0.05]'
                          }`}
                        >
                          <span className="block text-[10px] font-bold text-[#22D3EE] tracking-wider uppercase">
                            NECESSIDADE
                          </span>
                          <strong className="tabular-nums text-xs font-extrabold text-[#22D3EE] mt-0.5">
                            {x.sugestaoPuxada > 0 ? fmt(x.sugestaoPuxada) : '—'}
                          </strong>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}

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
                  {renderSortHeader('sku', 'COD', 'left')}
                  {renderSortHeader('produto', 'PRODUTO', 'left')}
                  {renderSortHeader('status', 'STATUS', 'center')}
                  {renderSortHeader(
                    'abc',
                    'CURVA',
                    'center',
                    'Curva ABC: A = 80% do volume, B = próximos 15%, C = últimos 5%'
                  )}
                  {showAllCols && renderSortHeader('disponivel', 'DISP')}
                  {showAllCols && renderSortHeader('hecto', 'HL')}
                  {renderSortHeader('paletes', 'PL')}
                  {showAllCols && renderSortHeader('trans', 'TRÂNSITO')}
                  {showAllCols && renderSortHeader('vendaMedia', 'VM')}
                  {renderSortHeader('diasEst', 'DIAS EST')}
                  {showAllCols && renderSortHeader('min', 'MIN')}
                  {showAllCols && renderSortHeader('max', 'MAX')}
                  {showAllCols && renderSortHeader('saidaDia', 'SAIDA DO DIA')}
                  {showAllCols && renderSortHeader('entregaDia', 'ENTREGA')}
                  {showAllCols && renderSortHeader('saldoFinal', 'SALDO', 'right', 'Disponível − saída + trânsito')}
                  {renderSortHeader(
                    'sugestaoPuxada',
                    'NECESSIDADE',
                    'right',
                    '(venda média × dias mín − saldo) ÷ caixas por palete'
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
                      {showAllCols && (
                        <td className="text-right tabular-nums text-[#F5F5F7]/85">
                          {fmt(x.disponivel)}
                        </td>
                      )}
                      {showAllCols && (
                        <td className="text-right tabular-nums text-[#F5F5F7]/85">
                          {fmt(x.hecto, 1)}
                        </td>
                      )}
                      <td className="text-right tabular-nums text-[#F5F5F7]/85">
                        {fmt(x.paletes, 1)}
                      </td>
                      {showAllCols && (
                        <td className="text-right tabular-nums text-[#F5F5F7]/85">{fmt(x.trans)}</td>
                      )}
                      {showAllCols && (
                        <td className="text-right tabular-nums text-[#F5F5F7]/85">
                          {fmt(x.vendaMedia)}
                        </td>
                      )}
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
                      {showAllCols && (
                        <td className="text-right tabular-nums text-[#92939E]">{fmt(x.min)}</td>
                      )}
                      {showAllCols && (
                        <td className="text-right tabular-nums text-[#92939E]">{fmt(x.max)}</td>
                      )}
                      {showAllCols && (
                        <td className="text-right tabular-nums text-[#F5F5F7]/85">
                          {fmt(x.saidaDia)}
                        </td>
                      )}
                      {showAllCols && (
                        <td className="text-right tabular-nums text-[#92939E]">
                          {fmt(x.entregaDia)}
                        </td>
                      )}
                      {showAllCols && (
                        <td
                          className={`text-right tabular-nums font-semibold ${
                            x.saldoFinal < 0 ? 'text-[#FF8FA3]' : 'text-[#F5F5F7]'
                          }`}
                        >
                          {fmt(x.saldoFinal)}
                        </td>
                      )}
                      <td className="text-right tabular-nums font-bold text-[#22D3EE]">
                        {x.sugestaoPuxada > 0 ? fmt(x.sugestaoPuxada) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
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
