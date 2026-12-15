import React, { useEffect, useMemo, useState } from 'react';
import { Download, PackagePlus, Search, Trash2 } from 'lucide-react';
import { ToosBaseRow, ToosComputedRow } from '../types/dashboard';
import { fmt } from '../utils/formatters';
import { downloadCsv } from '../utils/excelIo';
import { getPaginationSlice, MOBILE_PAGE_SIZE } from '../utils/pagination';
import { buildToosCsv, calcToosRow, TOOS_COLS } from '../utils/toosProcessor';
import { MobilePaginationBar, MobileViewToggle } from './MobileTableControls';

interface ToosViewProps {
  baseRows: ToosBaseRow[];
  demOverrides: Record<number, string>;
  onDemandChange: (cod: number, val: string) => void;
  onClearDemands: () => void;
  onOpenImport: () => void;
  canEdit?: boolean;
}

type StatusFilter = 'all' | 'need' | 'ok' | 'nd';
type CestaFilter = 'all' | 'in' | 'out';

function fmtToos(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '–';
  return fmt(v, dec);
}

export const ToosView: React.FC<ToosViewProps> = ({
  baseRows,
  demOverrides,
  onDemandChange,
  onClearDemands,
  onOpenImport,
  canEdit = true,
}) => {
  const [busca, setBusca] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [cestaFilter, setCestaFilter] = useState<CestaFilter>('all');
  const [sortK, setSortK] = useState<keyof ToosComputedRow>('falta');
  const [sortD, setSortD] = useState<1 | -1>(-1);
  const [confirmClear, setConfirmClear] = useState(false);
  const [mobileView, setMobileView] = useState<'cards' | 'table'>('cards');
  const [mobilePage, setMobilePage] = useState(1);

  const computedRows = useMemo(
    () => baseRows.map((r) => calcToosRow(r, demOverrides)),
    [baseRows, demOverrides]
  );

  const baseForKpis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return computedRows.filter(
      (r) =>
        (cestaFilter === 'all' || (cestaFilter === 'in') === r.cesta) &&
        (!q || String(r.cod).includes(q) || r.desc.toLowerCase().includes(q))
    );
  }, [computedRows, busca, cestaFilter]);

  const filtered = useMemo(() => {
    const v = baseForKpis.filter(
      (r) =>
        statusFilter === 'all' ||
        (statusFilter === 'need' && r.st === 'ressuprimento') ||
        (statusFilter === 'ok' && r.st === 'ok') ||
        (statusFilter === 'nd' && r.st !== 'ressuprimento' && r.st !== 'ok')
    );

    return [...v].sort((a, b) => {
      const x = a[sortK];
      const y = b[sortK];
      const nx = x == null || (typeof x === 'number' && !Number.isFinite(x));
      const ny = y == null || (typeof y === 'number' && !Number.isFinite(y));
      if (nx !== ny) return nx ? 1 : -1;
      if (nx && ny) return 0;
      if (x > y) return 1 * sortD;
      if (x < y) return -1 * sortD;
      return 0;
    });
  }, [baseForKpis, statusFilter, sortK, sortD]);

  useEffect(() => {
    setMobilePage(1);
  }, [filtered.length, busca, statusFilter, cestaFilter]);

  const mobilePageData = useMemo(
    () => getPaginationSlice(filtered, mobilePage, MOBILE_PAGE_SIZE),
    [filtered, mobilePage]
  );

  const kpiStats = useMemo(() => {
    const tot = (arr: ToosComputedRow[], key: 'toos') =>
      arr.reduce(
        (s, r) => s + (typeof r[key] === 'number' && Number.isFinite(r[key]) ? r[key] : 0),
        0
      );
    const nr = (arr: ToosComputedRow[]) => arr.filter((r) => r.st === 'ressuprimento');

    const needBase = nr(baseForKpis);
    const noDemCount = baseForKpis.filter((r) => r.st === 'sem demanda').length;
    const totalToosHl = tot(needBase, 'toos');

    const ci = computedRows.filter((r) => r.cesta);
    const fo = computedRows.filter((r) => !r.cesta);
    const ciNeed = nr(ci);
    const foNeed = nr(fo);

    return {
      totalProdutos: baseForKpis.length,
      needCount: needBase.length,
      noDemCount,
      totalToosHl,
      ciToosHl: tot(ciNeed, 'toos'),
      ciNeedCount: ciNeed.length,
      ciTotalCount: ci.length,
      foToosHl: tot(foNeed, 'toos'),
      foNeedCount: foNeed.length,
      foTotalCount: fo.length,
    };
  }, [baseForKpis, computedRows]);

  const handleSort = (key: keyof ToosComputedRow) => {
    if (sortK === key) {
      setSortD((d) => (d === 1 ? -1 : 1));
    } else {
      setSortK(key);
      setSortD(1);
    }
  };

  const handleKpiAction = (action: 'all' | 'need' | 'nd' | 'in' | 'out', isActive: boolean) => {
    if (action === 'all') {
      setStatusFilter('all');
      setCestaFilter('all');
      setBusca('');
    } else if (action === 'in' || action === 'out') {
      setCestaFilter(isActive ? 'all' : action);
    } else {
      setStatusFilter(isActive ? 'all' : action);
    }
  };

  if (!baseRows.length) {
    return (
      <div className="note-dashed p-12 text-center">
        <PackagePlus className="w-10 h-10 mx-auto text-[#B9A5FF] mb-3" />
        <h2 className="text-lg font-bold text-[#F5F5F7]">
          Nenhum dado de Ressuprimento (TOOS) carregado
        </h2>
        <p className="text-sm text-[#92939E] max-w-lg mx-auto mt-1.5 mb-5">
          {canEdit ? (
            <>
              O painel TOOS reaproveita automaticamente <strong>Lista de produto</strong>,{' '}
              <strong>01.11</strong>, <strong>02.05.02</strong> e <strong>Saída</strong>. Basta
              processar o estoque (ou adicionar <strong>Demanda TOOS</strong> opcional) na Central
              de Importação.
            </>
          ) : (
            'Nenhum cálculo de Ressuprimento (TOOS) publicado ainda. Aguarde atualização por um perfil autorizado.'
          )}
        </p>
        {canEdit && (
          <div className="flex flex-wrap justify-center gap-3">
            <button type="button" onClick={onOpenImport} className="bt bt-pri h-9 px-5">
              Importar relatórios
            </button>
          </div>
        )}
      </div>
    );
  }

  const kpiCards: {
    action: 'all' | 'need' | 'nd' | 'in' | 'out';
    active: boolean;
    title: string;
    value: string;
    sub: string;
    accent: string;
  }[] = [
    {
      action: 'all',
      active: statusFilter === 'all' && cestaFilter === 'all',
      title: 'Produtos',
      value: fmt(kpiStats.totalProdutos, 0),
      sub: 'Itens ativos (não marketplace)',
      accent: '#B9A5FF',
    },
    {
      action: 'need',
      active: statusFilter === 'need',
      title: 'Em ressuprimento',
      value: fmt(kpiStats.needCount, 0),
      sub: 'Abaixo da demanda (HL)',
      accent: '#FF8FA3',
    },
    {
      action: 'nd',
      active: statusFilter === 'nd',
      title: 'Sem demanda informada',
      value: fmt(kpiStats.noDemCount, 0),
      sub: 'Aguardando Demanda (HL)',
      accent: '#FBBF24',
    },
    {
      action: 'need',
      active: false,
      title: 'Necessidade TOOS total (HL)',
      value: fmt(kpiStats.totalToosHl, 2),
      sub: 'Inclui +2 HL por item crítico',
      accent: '#FF8FA3',
    },
    {
      action: 'in',
      active: cestaFilter === 'in',
      title: 'Cesta Stock Out',
      value: `${fmt(kpiStats.ciToosHl, 2)} HL`,
      sub: `${kpiStats.ciNeedCount} de ${kpiStats.ciTotalCount} itens em ressuprimento`,
      accent: '#22D3EE',
    },
    {
      action: 'out',
      active: cestaFilter === 'out',
      title: 'Fora da cesta',
      value: `${fmt(kpiStats.foToosHl, 2)} HL`,
      sub: `${kpiStats.foNeedCount} de ${kpiStats.foTotalCount} itens em ressuprimento`,
      accent: '#65DDA5',
    },
  ];

  const hasSavedDemands = Object.keys(demOverrides).length > 0;

  return (
    <div className="space-y-5">
      {/* 6 Interactive KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 sm:gap-3.5">
        {kpiCards.map((c) => (
          <button
            key={c.title}
            type="button"
            onClick={() => handleKpiAction(c.action, c.active)}
            className={`glass-card kpi-card text-left px-3 py-3 sm:px-4 sm:py-4 transition-all ${
              c.active
                ? 'border-[#B9A5FF]/60 bg-[#B9A5FF]/[0.12] ring-1 ring-[#B9A5FF]/40'
                : ''
            }`}
          >
            <div
              className="text-[11.5px] sm:text-[12.5px] font-bold leading-snug"
              style={{ color: c.accent }}
            >
              {c.title}
            </div>
            <div className="mt-1.5 sm:mt-2 text-[20px] sm:text-[26px] font-bold tracking-[-0.03em] leading-[1.08] text-[#F5F5F7] tabular-nums">
              {c.value}
            </div>
            <div className="text-[10.5px] sm:text-[11px] text-[#92939E] mt-1 sm:mt-1.5 leading-snug">
              {c.sub}
            </div>
          </button>
        ))}
      </div>

      {/* Main Table Card */}
      <div className="glass-card-static space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="card-title-grad">Cálculo de ressuprimento teórico por SKU</h2>
            <p className="text-xs text-[#92939E] mt-0.5">
              Exibindo <strong className="tabular-nums text-[#F5F5F7]">{fmt(filtered.length)}</strong>{' '}
              de <strong className="tabular-nums text-[#F5F5F7]">{fmt(computedRows.length)}</strong>{' '}
              produtos ·{' '}
              {canEdit
                ? 'Demanda editável sincronizada no banco de dados'
                : 'Modo consulta (somente leitura e exportação)'}
            </p>
          </div>
        </div>

        {/* Filter & Action Bar */}
        <div className="flex flex-wrap items-end gap-2.5">
          <div className="w-full sm:flex-1 sm:min-w-[210px]">
            <label htmlFor="toos-search" className="sl block mb-1.5">
              Buscar código ou descrição
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#92939E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="toos-search"
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Ex.: 982 ou SKOL 600ML"
                className="w-full h-[42px] sm:h-[38px] rounded-full border border-white/[0.12] bg-white/[0.04] pl-9 pr-4 text-[13px] text-[#F5F5F7] placeholder:text-[#92939E]/60 focus:outline-none focus:border-[#B9A5FF] focus:bg-[#B9A5FF]/[0.07]"
              />
            </div>
          </div>

          <div className="w-[calc(50%-5px)] sm:w-auto sm:min-w-[165px]">
            <label htmlFor="toos-status" className="sl block mb-1.5">
              Status
            </label>
            <select
              id="toos-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="w-full h-[42px] sm:h-[38px] rounded-full border border-white/[0.12] bg-white/[0.04] px-3.5 text-[13px] text-[#F5F5F7] focus:outline-none focus:border-[#B9A5FF]"
            >
              <option value="all" className="bg-[#181920]">
                Todos
              </option>
              <option value="need" className="bg-[#181920]">
                Só ressuprimento
              </option>
              <option value="ok" className="bg-[#181920]">
                Só OK
              </option>
              <option value="nd" className="bg-[#181920]">
                Sem demanda
              </option>
            </select>
          </div>

          <div className="w-[calc(50%-5px)] sm:w-auto sm:min-w-[175px]">
            <label htmlFor="toos-cesta" className="sl block mb-1.5">
              Cesta Stock Out
            </label>
            <select
              id="toos-cesta"
              value={cestaFilter}
              onChange={(e) => setCestaFilter(e.target.value as CestaFilter)}
              className="w-full h-[42px] sm:h-[38px] rounded-full border border-white/[0.12] bg-white/[0.04] px-3.5 text-[13px] text-[#F5F5F7] focus:outline-none focus:border-[#B9A5FF]"
            >
              <option value="all" className="bg-[#181920]">
                Cesta: todos
              </option>
              <option value="in" className="bg-[#181920]">
                Só itens da cesta
              </option>
              <option value="out" className="bg-[#181920]">
                Só fora da cesta
              </option>
            </select>
          </div>

          <div className="w-full sm:w-auto flex flex-wrap items-center gap-2 sm:ml-auto">
            {canEdit &&
              (confirmClear ? (
                <div className="inline-flex flex-wrap items-center gap-1.5 rounded-full border border-[#FF8FA3]/40 bg-[#FF8FA3]/10 px-3 py-1.5 min-h-[42px] sm:min-h-0">
                  <span className="text-[11px] text-[#FF8FA3] font-semibold">
                    Apagar demandas?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClearDemands();
                      setConfirmClear(false);
                    }}
                    className="text-[11px] font-bold text-[#FF8FA3] hover:underline px-1.5"
                  >
                    Confirmar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="text-[11px] text-[#92939E] hover:text-[#F5F5F7] px-1"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  disabled={!hasSavedDemands}
                  className="bt flex-1 sm:flex-initial justify-center h-[42px] sm:h-[38px]"
                  title="Limpar demandas digitadas manualmente"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Limpar demandas</span>
                </button>
              ))}

            <button
              type="button"
              onClick={() => downloadCsv(buildToosCsv(filtered), 'toos_necessidade.csv')}
              className="bt bt-pri flex-1 sm:flex-initial justify-center h-[42px] sm:h-[38px]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar CSV</span>
            </button>
          </div>
        </div>

        <MobileViewToggle mode={mobileView} onChange={setMobileView} />

        {/* Mobile Card List (< 768px) */}
        <div className={mobileView === 'cards' ? 'md:hidden space-y-2.5' : 'hidden'}>
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#92939E]">
              Nenhum produto encontrado com os filtros atuais.
            </div>
          ) : (
            <>
              {mobilePageData.slice.map((r) => {
                const inputVal =
                  demOverrides[r.cod] ??
                  (typeof r.auto === 'number' && Number.isFinite(r.auto)
                    ? String(Number(r.auto.toFixed(3)))
                    : '');
                const statusClass = r.st === 'ressuprimento' ? 'r' : r.st === 'ok' ? 'g' : 'w';

                return (
                  <article
                    key={r.cod}
                    className="rounded-[16px] border border-white/[0.08] bg-white/[0.025] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#92939E]">
                          <span className="tabular-nums font-bold text-[#B9A5FF]">{r.cod}</span>
                          <span>·</span>
                          <span>{r.un}</span>
                          {r.cesta && (
                            <>
                              <span>·</span>
                              <span className="text-[#65DDA5] font-semibold">Cesta Stock Out</span>
                            </>
                          )}
                        </div>
                        <h3 className="text-[13.5px] font-bold text-[#F5F5F7] leading-snug mt-0.5 break-words">
                          {r.desc}
                        </h3>
                      </div>
                      <span className={`status-pill ${statusClass} shrink-0`}>{r.st}</span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/[0.06] text-xs">
                      <div>
                        <span className="block text-[10.5px] text-[#92939E]">TOOS (HL)</span>
                        <strong
                          className={`tabular-nums ${
                            r.st === 'ressuprimento' ? 'text-[#FF8FA3]' : 'text-[#F5F5F7]'
                          }`}
                        >
                          {fmtToos(r.toos, 2)}
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[10.5px] text-[#92939E]">TOOS (PL)</span>
                        <strong
                          className={`tabular-nums ${
                            r.st === 'ressuprimento' ? 'text-[#FF8FA3]' : 'text-[#F5F5F7]/90'
                          }`}
                        >
                          {fmtToos(r.toosPal, 2)}
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[10.5px] text-[#92939E]">TOOS (CX)</span>
                        <strong
                          className={`tabular-nums ${
                            r.st === 'ressuprimento' ? 'text-[#FF8FA3]' : 'text-[#F5F5F7]/90'
                          }`}
                        >
                          {fmtToos(r.toosCx, 0)}
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[10.5px] text-[#92939E]">Saldo (HL)</span>
                        <strong
                          className={`tabular-nums ${
                            r.saldoHl < 0 ? 'text-[#FF8FA3]' : 'text-[#F5F5F7]'
                          }`}
                        >
                          {fmtToos(r.saldoHl, 2)}
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[10.5px] text-[#92939E]">Estq / Saída</span>
                        <strong className="tabular-nums text-[#F5F5F7]/85">
                          {fmtToos(r.estq, 0)} / {fmtToos(r.saida, 0)}
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[10.5px] text-[#92939E]">Falta (HL)</span>
                        <strong className="tabular-nums text-[#F5F5F7]/85">
                          {fmtToos(r.falta, 2)}
                        </strong>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                      <span className="text-xs font-medium text-[#92939E]">Demanda (HL)</span>
                      {canEdit ? (
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          min="0"
                          aria-label={`Demanda HL mobile do código ${r.cod}`}
                          value={inputVal}
                          onChange={(e) => onDemandChange(r.cod, e.target.value)}
                          className="w-28 min-h-[42px] rounded-xl border border-white/[0.16] bg-white/[0.06] px-3 py-1.5 text-right text-sm font-semibold text-[#F5F5F7] tabular-nums focus:outline-none focus:border-[#B9A5FF] focus:bg-[#B9A5FF]/10"
                        />
                      ) : (
                        <strong className="text-sm tabular-nums text-[#F5F5F7]">
                          {fmtToos(r.dem, 2)}
                        </strong>
                      )}
                    </div>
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
            </>
          )}
        </div>

        {/* Table */}
        <div
          className={
            mobileView === 'cards'
              ? 'hidden md:block overflow-x-auto max-h-[600px]'
              : 'overflow-x-auto max-h-[600px]'
          }
        >
          <table className="glass-table [&_th]:px-1.5 [&_th]:text-[9.5px] [&_th]:tracking-[0.04em] [&_td]:px-1.5 [&_td]:py-2 [&_td]:text-[11.5px]">
            <thead>
              <tr>
                {TOOS_COLS.map((col, idx) => {
                  const alignClass =
                    idx <= 1 ? 'text-left' : idx === 3 || idx === 14 ? 'text-center' : 'text-right';
                  return (
                    <th
                      key={col.key}
                      onClick={() => handleSort(col.key)}
                      title={col.label}
                      className={`${alignClass} cursor-pointer select-none whitespace-nowrap`}
                    >
                      {col.shortLabel}
                      {sortK === col.key ? (sortD === 1 ? ' ↑' : ' ↓') : ''}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={TOOS_COLS.length} className="text-center py-8 text-[#92939E]">
                    Nenhum produto encontrado com os filtros atuais.
                  </td>
                </tr>
              ) : (
                filtered.map((r) => {
                  const inputVal =
                    demOverrides[r.cod] ??
                    (typeof r.auto === 'number' && Number.isFinite(r.auto)
                      ? String(Number(r.auto.toFixed(3)))
                      : '');
                  const statusClass =
                    r.st === 'ressuprimento' ? 'r' : r.st === 'ok' ? 'g' : 'w';

                  return (
                    <tr key={r.cod}>
                      <td className="text-left tabular-nums text-xs text-[#92939E]">{r.cod}</td>
                      <td className="text-left font-semibold text-[#F5F5F7] min-w-[125px] max-w-[175px] whitespace-normal leading-snug">
                        {r.desc}
                      </td>
                      <td className="text-right text-xs text-[#92939E]">{r.un}</td>
                      <td className="text-center">
                        {r.cesta ? (
                          <span className="status-pill g">SIM</span>
                        ) : (
                          <span className="text-[#92939E]">–</span>
                        )}
                      </td>
                      <td className="text-right tabular-nums text-[#F5F5F7]/85">
                        {fmtToos(r.estq, 0)}
                      </td>
                      <td className="text-right tabular-nums text-[#F5F5F7]/85">
                        {fmtToos(r.estHl, 2)}
                      </td>
                      <td className="text-right tabular-nums text-[#F5F5F7]/85">
                        {fmtToos(r.saida, 0)}
                      </td>
                      <td
                        className={`text-right tabular-nums ${
                          r.saldo < 0 ? 'text-[#FF8FA3] font-semibold' : 'text-[#F5F5F7]/85'
                        }`}
                      >
                        {fmtToos(r.saldo, 0)}
                      </td>
                      <td
                        className={`text-right tabular-nums font-bold ${
                          r.saldoHl < 0 ? 'text-[#FF8FA3]' : 'text-[#F5F5F7]'
                        }`}
                      >
                        {fmtToos(r.saldoHl, 2)}
                      </td>
                      <td className="text-right tabular-nums text-[#F5F5F7]/85">
                        {canEdit ? (
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            aria-label={`Demanda HL do código ${r.cod}`}
                            value={inputVal}
                            onChange={(e) => onDemandChange(r.cod, e.target.value)}
                            className="w-[76px] md:w-[62px] rounded-lg border border-white/[0.14] bg-white/[0.06] px-1.5 py-1 text-right text-[11.5px] text-[#F5F5F7] tabular-nums focus:outline-none focus:border-[#B9A5FF] focus:bg-[#B9A5FF]/10"
                          />
                        ) : (
                          fmtToos(r.dem, 2)
                        )}
                      </td>
                      <td className="text-right tabular-nums text-[#F5F5F7]/85">
                        {fmtToos(r.falta, 2)}
                      </td>
                      <td
                        className={`text-right tabular-nums font-bold ${
                          r.st === 'ressuprimento' ? 'text-[#FF8FA3]' : 'text-[#F5F5F7]/85'
                        }`}
                      >
                        {fmtToos(r.toos, 2)}
                      </td>
                      <td
                        className={`text-right tabular-nums ${
                          r.st === 'ressuprimento' ? 'text-[#FF8FA3] font-semibold' : 'text-[#F5F5F7]/85'
                        }`}
                      >
                        {fmtToos(r.toosPal, 2)}
                      </td>
                      <td
                        className={`text-right tabular-nums ${
                          r.st === 'ressuprimento' ? 'text-[#FF8FA3] font-semibold' : 'text-[#F5F5F7]/85'
                        }`}
                      >
                        {fmtToos(r.toosCx, 0)}
                      </td>
                      <td className="text-center">
                        <span className={`status-pill ${statusClass}`}>{r.st}</span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Methodology Note */}
      <details className="note-dashed p-4 text-xs text-[#92939E]">
        <summary className="cursor-pointer font-semibold text-[#D0C4FF] select-none">
          Regras de cálculo do Ressuprimento TOOS &amp; relatórios reutilizados
        </summary>
        <div className="mt-2.5 leading-relaxed space-y-1.5">
          <p>
            A demanda (HL) depende do item: para os itens da <strong>cesta especial</strong>{' '}
            (coluna “CESTA STOCK OUT 2026” = SIM na Lista de Produtos) é o valor da coluna “PE Min
            (Hl)” do arquivo de Demanda; para todos os <strong>demais itens</strong> (com{' '}
            <code>DISP MKTPLACE = NÃO</code>) é o valor da coluna “Demanda” × 1,5.
          </p>
          <p>
            Necessidade = Demanda − Saldo (HL); Necessidade TOOS = Necessidade + 2 HL (quando
            maior que zero), convertida para caixas (arredondadas para cima) e paletes (sem
            arredondar). Saldo = Disponível (02.05.02, parte inteira antes da barra, negativos
            zerados) − Saída. HL = quantidade × Fator Hecto (01.11).
          </p>
          <p>
            A demanda é ligada pelo código SAP da 01.11 (com fallback para “Política de estoque mín.
            HL” da 01.11 para a cesta). Qualquer valor editado na tabela fica salvo no banco de dados.
            Os arquivos <strong>Lista de produto</strong>, <strong>01.11</strong>,{' '}
            <strong>02.05.02</strong> e <strong>Saída</strong> são reaproveitados automaticamente
            do módulo de Estoque.
          </p>
        </div>
      </details>
    </div>
  );
};
