import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Download,
  FileSpreadsheet,
  Search,
} from 'lucide-react';
import {
  EnrichedNote,
  HectoEntry,
  ListaEntry,
  NoteRecord,
  SellInMeta,
  SellInProductSummary,
} from '../types/dashboard';
import { cnCategory, fmt } from '../utils/formatters';
import { aggregateSellIn, enrichNote } from '../utils/sellInProcessor';
import { exportSellInWorkbook } from '../utils/excelIo';
import { getPaginationSlice, MOBILE_PAGE_SIZE } from '../utils/pagination';
import { MobilePaginationBar, MobileViewToggle } from './MobileTableControls';
import { MultiSelect } from './MultiSelect';
import {
  SellInProductDimKey,
  SellInProductFilters,
  SellInSharedFilters,
} from './SellInSharedFilters';

interface SellInPanelViewProps {
  notes: NoteRecord[];
  hecto: Record<string, HectoEntry>;
  lista: Record<string, ListaEntry>;
  metas: SellInMeta[];
  selectedFab: string[];
  onFabChange: (next: string[]) => void;
  productFilters: SellInProductFilters;
  onProductFilterChange: (dim: SellInProductDimKey, next: string[]) => void;
  onClearProductFilters: () => void;
  onOpenImport: () => void;
  canEdit?: boolean;
}

type SortKey = keyof Pick<
  SellInProductSummary,
  'cod' | 'desc' | 'g' | 's' | 'gr' | 'rt' | 'e' | 'q' | 'pt' | 'f' | 'hl' | 'v'
>;

const PAL = ['#8B7CFF', '#22D3EE', '#34D399', '#FBBF24', '#FB7185', '#F472B6'];

export const SellInPanelView: React.FC<SellInPanelViewProps> = ({
  notes,
  hecto,
  lista,
  metas,
  selectedFab,
  onFabChange,
  productFilters,
  onProductFilterChange,
  onClearProductFilters,
  onOpenImport,
  canEdit = true,
}) => {
  const [selYears, setSelYears] = useState<string[]>([]);
  const [selMonths, setSelMonths] = useState<string[]>([]);
  const [selDays, setSelDays] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('hl');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [showCharts, setShowCharts] = useState(true);
  const [mobileView, setMobileView] = useState<'cards' | 'table'>('cards');
  const [mobilePage, setMobilePage] = useState(1);

  const fabOptions = useMemo(
    () =>
      [...new Set(notes.map((r) => r.orig).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, 'pt-BR')
      ),
    [notes]
  );

  // Cascading date options
  const validDates = useMemo(
    () => notes.map((r) => r.dt).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)),
    [notes]
  );

  const yearOptions = useMemo(
    () => [...new Set(validDates.map((d) => d.slice(0, 4)))].sort().reverse(),
    [validDates]
  );

  const activeYears = useMemo(
    () => selYears.filter((y) => yearOptions.includes(y)),
    [selYears, yearOptions]
  );

  const monthOptions = useMemo(() => {
    if (!activeYears.length) return [];
    const yd = validDates.filter((d) => activeYears.includes(d.slice(0, 4)));
    return [...new Set(yd.map((d) => d.slice(5, 7)))].sort();
  }, [validDates, activeYears]);

  const activeMonths = useMemo(
    () => (activeYears.length ? selMonths.filter((m) => monthOptions.includes(m)) : []),
    [selMonths, monthOptions, activeYears.length]
  );

  const dayOptions = useMemo(() => {
    if (!activeYears.length || !activeMonths.length) return [];
    const md = validDates.filter(
      (d) => activeYears.includes(d.slice(0, 4)) && activeMonths.includes(d.slice(5, 7))
    );
    return [...new Set(md.map((d) => d.slice(8, 10)))].sort();
  }, [validDates, activeYears, activeMonths]);

  const activeDays = useMemo(
    () => (activeMonths.length ? selDays.filter((d) => dayOptions.includes(d)) : []),
    [selDays, dayOptions, activeMonths.length]
  );

  const baseDateNotes = useMemo(() => {
    return notes.filter(
      (r) =>
        (!activeYears.length || activeYears.includes(r.dt.slice(0, 4))) &&
        (!activeMonths.length || activeMonths.includes(r.dt.slice(5, 7))) &&
        (!activeDays.length || activeDays.includes(r.dt.slice(8, 10)))
    );
  }, [notes, activeYears, activeMonths, activeDays]);

  const allEnrichedInDate = useMemo(
    () => baseDateNotes.map((r) => enrichNote(r, hecto, lista)),
    [baseDateNotes, hecto, lista]
  );

  const allEnrichedTotal = useMemo(
    () => notes.map((r) => enrichNote(r, hecto, lista)),
    [notes, hecto, lista]
  );

  const passProductFilters = (r: EnrichedNote, skip?: SellInProductDimKey) => {
    if (selectedFab.length && !selectedFab.includes(r.orig)) return false;
    const dims: SellInProductDimKey[] = ['g', 's', 'gr', 'rt', 'e'];
    return dims.every(
      (d) => d === skip || !productFilters[d].length || productFilters[d].includes(r[d])
    );
  };

  const productOptions = useMemo(() => {
    const dims: SellInProductDimKey[] = ['g', 's', 'gr', 'rt', 'e'];
    const out: Record<SellInProductDimKey, string[]> = {
      g: [],
      s: [],
      gr: [],
      rt: [],
      e: [],
    };
    dims.forEach((d) => {
      out[d] = [
        ...new Set(
          allEnrichedInDate.filter((r) => passProductFilters(r, d)).map((r) => r[d])
        ),
      ].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    });
    return out;
  }, [allEnrichedInDate, selectedFab, productFilters]);

  const filteredNotes = useMemo(() => {
    const tq = search.trim().toLowerCase();
    return allEnrichedInDate.filter((r) => {
      if (!passProductFilters(r)) return false;
      if (!tq) return true;
      return [r.cod, r.desc, r.m, r.g, r.s, r.gr, r.rt, r.e]
        .map((x) => (x == null ? '' : String(x)))
        .join(' ')
        .toLowerCase()
        .includes(tq);
    });
  }, [allEnrichedInDate, selectedFab, productFilters, search]);

  const agg = useMemo(() => aggregateSellIn(filteredNotes), [filteredNotes]);

  const sortedProducts = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...agg.products].sort((a, b) => {
      const va = a[sortKey];
      const vb = b[sortKey];
      if (typeof va === 'string' && typeof vb === 'string') {
        return va.localeCompare(vb) * dir;
      }
      return (Number(va ?? -1) - Number(vb ?? -1)) * dir;
    });
  }, [agg.products, sortKey, sortDir]);

  useEffect(() => {
    setMobilePage(1);
  }, [
    sortedProducts.length,
    search,
    activeYears,
    activeMonths,
    activeDays,
    selectedFab,
    productFilters,
  ]);

  const mobilePageData = useMemo(
    () => getPaginationSlice(sortedProducts, mobilePage, MOBILE_PAGE_SIZE),
    [sortedProducts, mobilePage]
  );

  const periodSubtitle = useMemo(() => {
    const mesNome = (m: string) =>
      new Date(2000, +m - 1, 1).toLocaleDateString('pt-BR', { month: 'long' });
    const y = [...activeYears].sort();
    const m = [...activeMonths].sort();
    const d = [...activeDays].sort();
    if (y.length === 1 && m.length === 1 && d.length === 1) {
      return `Hectolitragem adquirida em ${d[0]}/${m[0]}/${y[0]}.`;
    }
    const mn = m.map(mesNome).join(', ');
    if (d.length) return `Hectolitragem nos dias ${d.join(', ')} de ${mn} de ${y.join(', ')}.`;
    if (m.length) return `Hectolitragem em ${mn} de ${y.join(', ')}.`;
    if (y.length)
      return `Hectolitragem ${y.length === 1 ? 'no ano ' + y[0] : 'nos anos ' + y.join(', ')}.`;
    return 'Hectolitragem consolidada de todos os períodos importados.';
  }, [activeYears, activeMonths, activeDays]);

  if (!notes.length) {
    return (
      <div className="note-dashed p-12 text-center">
        <FileSpreadsheet className="w-10 h-10 mx-auto text-[#B9A5FF] mb-3" />
        <h2 className="text-lg font-bold text-[#F5F5F7]">Nenhum relatório 03.02.37 carregado</h2>
        <p className="text-sm text-[#92939E] max-w-md mx-auto mt-1.5 mb-6">
          {canEdit
            ? 'Importe os relatórios de Sell-In (03.02.37, 01.11 e Lista de produto) para analisar volumes em HL, origens e metas.'
            : 'Nenhuma nota 03.02.37 publicada ainda. Aguarde atualização por um perfil Atualizador ou Administrador.'}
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
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const handleExportExcel = () => {
    const prodDescMap: Record<string, string> = {};
    allEnrichedTotal.forEach((r) => {
      prodDescMap[r.cod] = r.desc;
    });
    exportSellInWorkbook(
      sortedProducts,
      filteredNotes,
      allEnrichedTotal,
      metas,
      prodDescMap
    );
  };

  const mesNomeFmt = (m: string) =>
    new Date(2000, +m - 1, 1).toLocaleDateString('pt-BR', { month: 'long' });

  // Donut gradient
  const catEntries = Object.entries(agg.byCategory).sort((a, b) => b[1] - a[1]);
  const catTotal = catEntries.reduce((s, [, v]) => s + v, 0);
  let accDeg = 0;
  const donutGradient = catEntries
    .map(([, v], idx) => {
      const start = accDeg;
      accDeg += catTotal > 0 ? (v / catTotal) * 100 : 0;
      return `${PAL[idx % PAL.length]} ${start}% ${accDeg}%`;
    })
    .join(', ');

  const brandTop10 = Object.entries(agg.byBrand)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);
  const maxBrand = brandTop10.length ? brandTop10[0][1] : 1;

  const originTop8 = Object.entries(agg.byOrigin)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);
  const maxOrigin = originTop8.length ? originTop8[0][1] : 1;

  const sampleDt = baseDateNotes.length
    ? new Date(baseDateNotes.map((r) => r.dt).sort()[0] + 'T12:00:00')
    : new Date();
  const daysInMonth = new Date(sampleDt.getFullYear(), sampleDt.getMonth() + 1, 0).getDate();
  const maxDayHl = Math.max(1, ...Object.values(agg.byDay));
  const peakDay = Object.keys(agg.byDay).find((k) => agg.byDay[+k] === maxDayHl);

  const shareText = (val: number) =>
    agg.totHl > 0 ? `${fmt((val / agg.totHl) * 100, 1)}% do total` : '—';

  const renderTh = (key: SortKey, label: string, align: 'left' | 'right' = 'left') => (
    <th
      key={key}
      onClick={() => handleSort(key)}
      className={`sticky top-0 z-10 cursor-pointer select-none hover:text-[#D0C4FF] ${
        align === 'right' ? 'text-right' : 'text-left'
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
      {/* Period & Shared Filters */}
      <div className="glass-card-static space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="w-full sm:w-auto flex flex-wrap items-center gap-2 sm:gap-2.5">
            <span className="sl w-full sm:w-auto sm:mr-1">Período:</span>
            <div className="flex-1 min-w-[115px] sm:flex-initial sm:w-36">
              <MultiSelect
                label="Ano"
                options={yearOptions}
                selected={activeYears}
                onChange={setSelYears}
                allText="Todos anos"
              />
            </div>
            {activeYears.length > 0 && (
              <div className="flex-1 min-w-[115px] sm:flex-initial sm:w-36">
                <MultiSelect
                  label="Mês"
                  options={monthOptions}
                  selected={activeMonths}
                  onChange={setSelMonths}
                  allText="Todos meses"
                  formatOption={mesNomeFmt}
                />
              </div>
            )}
            {activeMonths.length > 0 && (
              <div className="flex-1 min-w-[115px] sm:flex-initial sm:w-36">
                <MultiSelect
                  label="Dia"
                  options={dayOptions}
                  selected={activeDays}
                  onChange={setSelDays}
                  allText="Todos dias"
                />
              </div>
            )}
            <span className="text-xs text-[#92939E] w-full sm:w-auto sm:ml-1">
              {new Set(notes.map((r) => r.dt)).size} datas disponíveis
            </span>
          </div>

          <div className="w-full sm:w-auto flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCharts((s) => !s)}
              className="bt flex-1 sm:flex-initial justify-center h-10 sm:h-9"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>{showCharts ? 'Ocultar gráficos' : 'Mostrar gráficos'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="bt bt-pri flex-1 sm:flex-initial justify-center h-10 sm:h-9"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar Excel</span>
            </button>
          </div>
        </div>

        <SellInSharedFilters
          fabOptions={fabOptions}
          selectedFab={selectedFab}
          onFabChange={onFabChange}
          productOptions={productOptions}
          productFilters={productFilters}
          onProductFilterChange={onProductFilterChange}
          onClearProductFilters={onClearProductFilters}
        />

        <p className="text-xs text-[#92939E]">{periodSubtitle}</p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-[18px]">
        <div className="glass-card kpi-card">
          <div className="text-[13px] sm:text-[14px] font-bold text-[#B9A5FF]">HL total</div>
          <div className="mt-2 sm:mt-3.5 mb-1 text-[24px] sm:text-[28px] lg:text-[34px] font-bold tracking-[-0.035em] leading-[1.05] text-[#F5F5F7] tabular-nums">
            {fmt(agg.totHl)} <span className="text-sm font-semibold text-[#92939E]">HL</span>
          </div>
          <div className="text-xs text-[#92939E] break-words">
            {agg.nfCount} notas fiscais · {agg.products.length} produtos · R${' '}
            {fmt(agg.totalValor, 0)}
          </div>
        </div>

        {[
          { label: 'HL cerveja', key: 'CERVEJA', color: '#22D3EE' },
          { label: 'HL NAB', key: 'NAB', color: '#34D399' },
          { label: 'HL Match', key: 'MATCH', color: '#FBBF24' },
        ].map((item) => {
          const val = agg.byCategory[item.key] || 0;
          return (
            <div key={item.key} className="glass-card kpi-card">
              <div className="text-[13px] sm:text-[14px] font-bold" style={{ color: item.color }}>
                {item.label}
              </div>
              <div className="mt-2 sm:mt-3.5 mb-1 text-[24px] sm:text-[28px] lg:text-[34px] font-bold tracking-[-0.035em] leading-[1.05] text-[#F5F5F7] tabular-nums">
                {fmt(val)}
              </div>
              <div className="text-xs text-[#92939E]">{shareText(val)}</div>
            </div>
          );
        })}
      </div>

      {/* Analytical Charts */}
      {showCharts && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-[18px]">
          {/* Category Donut */}
          <section className="glass-card">
            <h2 className="card-title-grad">HL por categoria</h2>
            <p className="text-xs text-[#92939E] mt-0.5 mb-4">Participação no período</p>
            {catTotal <= 0 ? (
              <p className="text-xs text-[#92939E]">Sem dados.</p>
            ) : (
              <div className="flex flex-col sm:flex-row sm:flex-wrap items-center gap-5 sm:gap-6">
                <div
                  className="w-32 h-32 sm:w-36 sm:h-36 rounded-full grid place-items-center shrink-0 mx-auto sm:mx-0"
                  style={{ background: `conic-gradient(${donutGradient})` }}
                >
                  <div className="w-[84px] h-[84px] sm:w-24 sm:h-24 rounded-full bg-[#1C1D24] flex flex-col items-center justify-center border border-white/[0.08]">
                    <span className="text-base sm:text-lg font-bold tabular-nums text-[#F5F5F7]">
                      {fmt(catTotal, 0)}
                    </span>
                    <span className="text-[10px] tracking-wider text-[#92939E]">HL</span>
                  </div>
                </div>
                <ul className="w-full sm:w-auto flex-1 min-w-0 sm:min-w-[180px] space-y-2.5 text-xs">
                  {catEntries.map(([k, v], idx) => {
                    const color = PAL[idx % PAL.length];
                    return (
                      <li
                        key={k}
                        className="grid grid-cols-[10px_1fr_auto_auto] gap-2.5 items-center"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{
                            backgroundColor: color,
                            boxShadow: `0 0 10px ${color}`,
                          }}
                        />
                        <span className="text-[#F5F5F7] font-medium truncate">
                          {cnCategory(k)}
                        </span>
                        <span className="tabular-nums font-semibold text-[#F5F5F7]">
                          {fmt(v, 1)}
                        </span>
                        <span className="tabular-nums text-[#92939E] w-11 text-right">
                          {fmt((v / catTotal) * 100, 1)}%
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </section>

          {/* Brand Top 10 */}
          <section className="glass-card">
            <h2 className="card-title-grad">HL por marca (top 10)</h2>
            <p className="text-xs text-[#92939E] mt-0.5 mb-4">Volume consolidado</p>
            {brandTop10.length === 0 ? (
              <p className="text-xs text-[#92939E]">Sem dados.</p>
            ) : (
              <div className="space-y-2.5">
                {brandTop10.map(([k, v], idx) => {
                  const color = PAL[idx % PAL.length];
                  return (
                    <div
                      key={k}
                      className="grid grid-cols-[minmax(76px,34%)_1fr_56px] sm:grid-cols-[minmax(80px,32%)_1fr_64px] gap-2 sm:gap-3 items-center text-xs"
                    >
                      <span className="truncate text-[#F5F5F7] font-medium">{k}</span>
                      <div className="h-2 bg-white/[0.06] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max((v / maxBrand) * 100, 3)}%`,
                            background: `linear-gradient(90deg, ${color}66, ${color})`,
                          }}
                        />
                      </div>
                      <span className="text-right tabular-nums font-semibold text-[#F5F5F7]">
                        {fmt(v, 1)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Origin Bars */}
          <section className="glass-card">
            <h2 className="card-title-grad">HL por origem da nota</h2>
            <p className="text-xs text-[#92939E] mt-0.5 mb-4">Fábricas remetentes</p>
            {originTop8.length === 0 ? (
              <p className="text-xs text-[#92939E]">Sem dados.</p>
            ) : (
              <div className="space-y-2.5">
                {originTop8.map(([k, v], idx) => {
                  const color = PAL[(idx + 1) % PAL.length];
                  return (
                    <div
                      key={k}
                      className="grid grid-cols-[minmax(76px,36%)_1fr_56px] sm:grid-cols-[minmax(80px,36%)_1fr_64px] gap-2 sm:gap-3 items-center text-xs"
                    >
                      <span className="truncate text-[#F5F5F7] font-medium">{k}</span>
                      <div className="h-2 bg-white/[0.06] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max((v / maxOrigin) * 100, 3)}%`,
                            background: `linear-gradient(90deg, ${color}66, ${color})`,
                          }}
                        />
                      </div>
                      <span className="text-right tabular-nums font-semibold text-[#F5F5F7]">
                        {fmt(v, 1)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Day of Entry */}
          <section className="glass-card flex flex-col justify-between">
            <div>
              <h2 className="card-title-grad">HL por dia de entrada</h2>
              <p className="text-xs text-[#92939E] mt-0.5 mb-4">Distribuição diária no mês</p>
            </div>
            <div className="flex items-end gap-[2px] sm:gap-1 h-32 sm:h-40">
              {Array.from({ length: daysInMonth }, (_, i) => {
                const v = agg.byDay[i + 1] || 0;
                const isPeak = v === maxDayHl && v > 0;
                return (
                  <div
                    key={i}
                    title={`Dia ${i + 1}: ${fmt(v, 1)} HL`}
                    className="flex-1 rounded-t-md transition-all min-h-[4px]"
                    style={{
                      height: `${Math.max((v / maxDayHl) * 100, 4)}%`,
                      background: isPeak
                        ? 'linear-gradient(180deg, #FBBF24, #F59E0B66)'
                        : v > 0
                        ? 'linear-gradient(180deg, #22D3EE, #8B7CFF88)'
                        : 'rgba(255,255,255,0.06)',
                    }}
                  />
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#92939E] mt-3 pt-2.5 border-t border-white/[0.08]">
              <span>Dia 1</span>
              <span className="tabular-nums text-[#D0C4FF]">
                {peakDay ? `Pico: dia ${peakDay} · ${fmt(maxDayHl, 1)} HL` : ''}
              </span>
              <span>Dia {daysInMonth}</span>
            </div>
          </section>
        </div>
      )}

      {/* Items without HL factor */}
      {agg.noFactorItems.length > 0 && (
        <section className="note-dashed">
          <h3 className="text-xs font-semibold text-[#F5F5F7] mb-2">
            Itens sem fator de HL (não entram no total)
          </h3>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#92939E]">
            {agg.noFactorItems.map((s) => (
              <span key={s.cod}>
                <strong className="tabular-nums text-[#F5F5F7]">{s.cod}</strong> · {s.desc} ·{' '}
                {fmt(s.q, 0)} un
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Products Table */}
      <section className="glass-card-static space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="card-title-grad">Produtos</h2>
            <p className="text-xs text-[#92939E] mt-0.5">
              Clique no cabeçalho para ordenar · HL = quantidade × fator 01.11
            </p>
          </div>
          <div className="relative w-full sm:w-80">
            <Search className="w-3.5 h-3.5 text-[#92939E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar produto, marca ou código"
              aria-label="Buscar produto Sell-In"
              className="w-full h-10 sm:h-9 pl-9 pr-3.5 text-xs rounded-full border border-white/[0.08] bg-white/[0.04] text-[#F5F5F7] placeholder:text-[#92939E] focus:outline-none focus:border-[#B9A5FF]/50 focus:bg-[#B9A5FF]/[0.06] transition-colors"
            />
          </div>
        </div>

        <MobileViewToggle mode={mobileView} onChange={setMobileView} />

        {/* Mobile Card List (< 768px) */}
        <div className={mobileView === 'cards' ? 'md:hidden space-y-2.5' : 'hidden'}>
          {sortedProducts.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#92939E]">
              Nenhum produto encontrado.
            </div>
          ) : (
            <>
              {mobilePageData.slice.map((p) => (
                <article
                  key={p.cod}
                  className="rounded-[16px] border border-white/[0.08] bg-white/[0.025] p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#92939E]">
                        <span className="tabular-nums font-bold text-[#B9A5FF]">{p.cod}</span>
                        <span>·</span>
                        <span>{cnCategory(p.g)}</span>
                        {p.e && (
                          <>
                            <span>·</span>
                            <span>{p.e}</span>
                          </>
                        )}
                      </div>
                      <h3 className="text-[13.5px] font-bold text-[#F5F5F7] leading-snug mt-0.5 break-words">
                        {p.desc}
                      </h3>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="block text-[10px] text-[#92939E]">Volume</span>
                      <strong className="tabular-nums text-sm font-bold text-[#22D3EE]">
                        {fmt(p.hl)} HL
                      </strong>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/[0.06] text-xs">
                    <div>
                      <span className="block text-[10.5px] text-[#92939E]">Qtde</span>
                      <strong className="tabular-nums text-[#F5F5F7]">{fmt(p.q, 0)}</strong>
                    </div>
                    <div>
                      <span className="block text-[10.5px] text-[#92939E]">Paletes</span>
                      <strong className="tabular-nums text-[#F5F5F7]">
                        {p.pt == null ? '—' : fmt(p.pt, 2)}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[10.5px] text-[#92939E]">Valor (R$)</span>
                      <strong className="tabular-nums text-[#F5F5F7]/90">{fmt(p.v)}</strong>
                    </div>
                    <div>
                      <span className="block text-[10.5px] text-[#92939E]">Subcat.</span>
                      <strong className="text-[#92939E] truncate block">{p.s || '—'}</strong>
                    </div>
                    <div>
                      <span className="block text-[10.5px] text-[#92939E]">Grupo</span>
                      <strong className="text-[#92939E] truncate block">{p.gr || '—'}</strong>
                    </div>
                    <div>
                      <span className="block text-[10.5px] text-[#92939E]">Fator · Ret.</span>
                      <strong className="tabular-nums text-[#92939E]">
                        {fmt(p.f, 3)} · {p.rt || '—'}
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
            </>
          )}
        </div>

        <div
          className={
            mobileView === 'cards'
              ? 'hidden md:block overflow-x-auto max-h-[540px]'
              : 'overflow-x-auto max-h-[540px]'
          }
        >
          <table className="glass-table">
            <thead>
              <tr>
                {renderTh('cod', 'Cód.')}
                {renderTh('desc', 'Produto')}
                {renderTh('g', 'Categoria')}
                {renderTh('s', 'Subcat.')}
                {renderTh('gr', 'Grupo')}
                {renderTh('rt', 'Retornab.')}
                {renderTh('e', 'Emb.')}
                {renderTh('q', 'Qtde', 'right')}
                {renderTh('pt', 'Paletes', 'right')}
                {renderTh('f', 'Fator', 'right')}
                {renderTh('hl', 'HL', 'right')}
                {renderTh('v', 'Valor (R$)', 'right')}
              </tr>
            </thead>
            <tbody>
              {sortedProducts.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-10 text-center text-[#92939E]">
                    Nenhum produto encontrado.
                  </td>
                </tr>
              ) : (
                sortedProducts.map((p) => (
                  <tr key={p.cod}>
                    <td className="tabular-nums text-xs text-[#92939E]">{p.cod}</td>
                    <td className="font-semibold text-[#F5F5F7] min-w-[190px]">{p.desc}</td>
                    <td className="text-xs text-[#F5F5F7]/85">{cnCategory(p.g)}</td>
                    <td className="text-xs text-[#92939E]">{p.s}</td>
                    <td className="text-xs text-[#92939E]">{p.gr}</td>
                    <td className="text-xs text-[#92939E]">{p.rt}</td>
                    <td className="text-xs text-[#92939E]">{p.e}</td>
                    <td className="text-right tabular-nums text-[#F5F5F7]/85">{fmt(p.q, 0)}</td>
                    <td className="text-right tabular-nums font-semibold text-[#F5F5F7]">
                      {p.pt == null ? '—' : fmt(p.pt, 2)}
                    </td>
                    <td className="text-right tabular-nums text-[#92939E]">{fmt(p.f, 3)}</td>
                    <td className="text-right tabular-nums font-bold text-[#22D3EE]">
                      {fmt(p.hl)}
                    </td>
                    <td className="text-right tabular-nums text-[#F5F5F7]/85">{fmt(p.v)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
