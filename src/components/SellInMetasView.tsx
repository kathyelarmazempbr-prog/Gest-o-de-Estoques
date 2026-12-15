import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Copy,
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  HectoEntry,
  ListaEntry,
  MetaDimKey,
  MetaRestrictions,
  NoteRecord,
  SellInMeta,
} from '../types/dashboard';
import { fmt, formatIsoDateBR } from '../utils/formatters';
import {
  autoMetaName,
  calcMetaReal,
  dimVal,
  emptyRestrictions,
  enrichNote,
  getMetaPeriodInfo,
  hitMeta,
  inMetaPeriod,
  lblDim,
  META_DIM_LABELS,
  META_DIMS,
  subtMeta,
} from '../utils/sellInProcessor';

interface SellInMetasViewProps {
  notes: NoteRecord[];
  hecto: Record<string, HectoEntry>;
  lista: Record<string, ListaEntry>;
  metas: SellInMeta[];
  onSaveMeta: (meta: SellInMeta) => void;
  onDuplicateMeta: (meta: SellInMeta) => void;
  onDeleteMeta: (meta: SellInMeta) => void;
  onImportMetas: (imported: SellInMeta[]) => number;
  onNotify: (msg: string) => void;
  canEdit?: boolean;
}

type FilterStatus = 'all' | 'and' | 'ok';
type SortOption = 'pct-' | 'pct' | 'fal-' | 'tgt-' | 'fim' | 'nome' | 'ord';

const CHIP_DIMS: MetaDimKey[] = ['g', 's', 'gr', 'rt', 'e'];

export const SellInMetasView: React.FC<SellInMetasViewProps> = ({
  notes,
  hecto,
  lista,
  metas,
  onSaveMeta,
  onDuplicateMeta,
  onDeleteMeta,
  onImportMetas,
  onNotify,
  canEdit = true,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');
  const [sortBy, setSortBy] = useState<SortOption>('pct-');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  // Dialog state
  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formTarget, setFormTarget] = useState('');
  const [formIni, setFormIni] = useState('');
  const [formFim, setFormFim] = useState('');
  const [formRes, setFormRes] = useState<MetaRestrictions>(emptyRestrictions);
  const [formError, setFormError] = useState('');

  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (modalOpen && !dlg.open) dlg.showModal();
    else if (!modalOpen && dlg.open) dlg.close();
  }, [modalOpen]);

  const enriched = useMemo(
    () => notes.map((r) => enrichNote(r, hecto, lista)),
    [notes, hecto, lista]
  );

  const prodDescMap = useMemo(() => {
    const m: Record<string, string> = {};
    enriched.forEach((r) => {
      m[r.cod] = r.desc;
    });
    return m;
  }, [enriched]);

  const metasComputed = useMemo(() => {
    return metas.map((m, ix) => {
      const real = calcMetaReal(enriched, m.f, m);
      const pct = m.target ? (real / m.target) * 100 : 0;
      return {
        ...m,
        ix,
        real,
        pct,
        fal: Math.max(m.target - real, 0),
      };
    });
  }, [metas, enriched]);

  const totals = useMemo(() => {
    const tT = metasComputed.reduce((s, m) => s + m.target, 0);
    const tR = metasComputed.reduce((s, m) => s + m.real, 0);
    const nOk = metasComputed.filter((m) => m.pct >= 100).length;
    const faltam = metasComputed.reduce((s, m) => s + m.fal, 0);
    return { tT, tR, nOk, faltam, pctGeral: tT ? (tR / tT) * 100 : 0 };
  }, [metasComputed]);

  const visibleMetas = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = metasComputed.filter((m) => {
      if (statusFilter === 'ok' && m.pct < 100) return false;
      if (statusFilter === 'and' && m.pct >= 100) return false;
      if (!q) return true;
      return (m.name + ' ' + subtMeta(m.f, prodDescMap)).toLowerCase().includes(q);
    });

    const sk = sortBy.replace('-', '');
    const sd = sortBy.endsWith('-') ? -1 : 1;
    const cmp: Record<string, (a: typeof filtered[0], b: typeof filtered[0]) => number> = {
      pct: (a, b) => a.pct - b.pct,
      fal: (a, b) => a.fal - b.fal,
      tgt: (a, b) => a.target - b.target,
      fim: (a, b) => (a.fim || '9999').localeCompare(b.fim || '9999'),
      nome: (a, b) => a.name.localeCompare(b.name, 'pt-BR'),
      ord: (a, b) => a.ix - b.ix,
    };
    return [...filtered].sort((a, b) => cmp[sk](a, b) * sd);
  }, [metasComputed, statusFilter, search, sortBy, prodDescMap]);

  // Cascading chip options inside modal
  const chipOptions = useMemo(() => {
    const out: Record<MetaDimKey, string[]> = {
      g: [],
      s: [],
      gr: [],
      rt: [],
      e: [],
      m: [],
      o: [],
      p: [],
    };
    CHIP_DIMS.forEach((d) => {
      const fCopy: MetaRestrictions = { ...formRes, [d]: [] };
      const set = new Set<string>(formRes[d]);
      enriched.forEach((r) => {
        if (r.f != null && hitMeta(r, fCopy)) {
          set.add(dimVal(r, d));
        }
      });
      out[d] = [...set].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    });
    return out;
  }, [enriched, formRes]);

  const openNewModal = () => {
    setEditId(null);
    setFormName('');
    setFormTarget('');
    setFormIni('');
    setFormFim('');
    setFormRes(emptyRestrictions());
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (m: SellInMeta) => {
    setEditId(m.id);
    setFormName(m.name);
    setFormTarget(String(m.target).replace('.', ','));
    setFormIni(m.ini || '');
    setFormFim(m.fim || '');
    setFormRes({ ...emptyRestrictions(), ...m.f });
    setFormError('');
    setModalOpen(true);
  };

  const toggleChip = (d: MetaDimKey, val: string) => {
    setFormError('');
    setFormRes((prev) => {
      const cur = prev[d] || [];
      const next = cur.includes(val) ? cur.filter((x) => x !== val) : [...cur, val];
      return { ...prev, [d]: next };
    });
  };

  const handleSave = () => {
    const raw = formTarget.trim();
    const t = parseFloat(raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : raw);
    if (!(t > 0)) {
      setFormError('Informe uma meta em HL maior que zero.');
      return;
    }
    if (formIni && formFim && formFim < formIni) {
      setFormError('A data final não pode ser anterior à inicial.');
      return;
    }
    const id = editId || Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    onSaveMeta({
      id,
      name: formName.trim() || autoMetaName(formRes),
      target: t,
      ini: formIni,
      fim: formFim,
      f: formRes,
    });
    setModalOpen(false);
  };

  const handleExportJson = () => {
    if (!metas.length) {
      onNotify('Não há metas para exportar.');
      return;
    }
    const blob = new Blob([JSON.stringify(metas, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'metas_painel.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed)) throw new Error('invalid');
        const valid = parsed.filter((m) => m && m.name != null && m.target > 0 && m.f);
        const added = onImportMetas(valid);
        onNotify(`${added} meta${added === 1 ? '' : 's'} importada${added === 1 ? '' : 's'}.`);
      } catch {
        onNotify('Arquivo de metas inválido.');
      }
    };
    reader.readAsText(f);
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-5">
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-[18px]">
        <div className="glass-card kpi-card px-3 py-3 sm:px-5 sm:py-5">
          <div className="text-[12.5px] sm:text-[14px] font-bold text-[#B9A5FF]">
            Atingimento geral
          </div>
          <div className="mt-2 sm:mt-3.5 mb-1 text-[22px] sm:text-[28px] lg:text-[34px] font-bold tracking-[-0.035em] leading-[1.05] text-[#F5F5F7] tabular-nums">
            {fmt(totals.pctGeral, 1)}%
          </div>
          <div className="text-[11px] sm:text-xs text-[#92939E] break-words">
            {fmt(totals.tR)} de {fmt(totals.tT)} HL
          </div>
        </div>

        <div className="glass-card kpi-card px-3 py-3 sm:px-5 sm:py-5">
          <div className="text-[12.5px] sm:text-[14px] font-bold text-[#22D3EE]">Meta total</div>
          <div className="mt-2 sm:mt-3.5 mb-1 text-[22px] sm:text-[28px] lg:text-[34px] font-bold tracking-[-0.035em] leading-[1.05] text-[#F5F5F7] tabular-nums">
            {fmt(totals.tT)} <span className="text-xs sm:text-sm font-normal text-[#92939E]">HL</span>
          </div>
          <div className="text-[11px] sm:text-xs text-[#92939E]">
            {metasComputed.length} meta{metasComputed.length === 1 ? '' : 's'} cadastrada
            {metasComputed.length === 1 ? '' : 's'}
          </div>
        </div>

        <div className="glass-card kpi-card px-3 py-3 sm:px-5 sm:py-5">
          <div className="text-[12.5px] sm:text-[14px] font-bold text-[#FBBF24]">Falta atingir</div>
          <div className="mt-2 sm:mt-3.5 mb-1 text-[22px] sm:text-[28px] lg:text-[34px] font-bold tracking-[-0.035em] leading-[1.05] text-[#F5F5F7] tabular-nums">
            {fmt(totals.faltam)} <span className="text-xs sm:text-sm font-normal text-[#92939E]">HL</span>
          </div>
          <div className="text-[11px] sm:text-xs text-[#92939E]">Soma do que falta em cada meta</div>
        </div>

        <div className="glass-card kpi-card px-3 py-3 sm:px-5 sm:py-5">
          <div className="text-[12.5px] sm:text-[14px] font-bold text-[#65DDA5]">
            Metas atingidas
          </div>
          <div className="mt-2 sm:mt-3.5 mb-1 text-[22px] sm:text-[28px] lg:text-[34px] font-bold tracking-[-0.035em] leading-[1.05] text-[#F5F5F7] tabular-nums">
            {totals.nOk}{' '}
            <span className="text-xs sm:text-sm font-normal text-[#92939E]">
              de {metasComputed.length}
            </span>
          </div>
          <div className="text-[11px] sm:text-xs text-[#92939E]">
            {metasComputed.length - totals.nOk} em andamento
          </div>
        </div>
      </div>

      {/* Main Container */}
      <section className="glass-card-static space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="card-title-grad">Acompanhamento das metas</h2>
            <p className="text-xs text-[#92939E] mt-0.5">
              Metas salvas no banco de dados · cálculo automático sobre notas 03.02.37
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={openNewModal}
              className="bt bt-pri w-full sm:w-auto justify-center h-10 sm:h-9 px-4"
            >
              <Plus className="w-4 h-4" />
              <span>Cadastrar meta</span>
            </button>
          )}
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <div className="relative w-full sm:flex-1 sm:min-w-[200px] sm:max-w-xs">
            <Search className="w-3.5 h-3.5 text-[#92939E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar meta"
              aria-label="Buscar meta"
              className="w-full h-10 sm:h-9 pl-9 pr-3.5 text-xs rounded-full border border-white/[0.08] bg-white/[0.04] text-[#F5F5F7] placeholder:text-[#92939E] focus:outline-none focus:border-[#B9A5FF]/50 focus:bg-[#B9A5FF]/[0.06]"
            />
          </div>

          <div
            className="flex sm:inline-flex w-full sm:w-auto rounded-full border border-white/[0.08] p-0.5 bg-white/[0.03]"
            role="group"
            aria-label="Filtrar por situação"
          >
            {[
              ['all', 'Todas'],
              ['and', 'Em andamento'],
              ['ok', 'Atingidas'],
            ].map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val as FilterStatus)}
                className={`flex-1 sm:flex-initial justify-center min-h-[38px] sm:min-h-0 px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-full transition-colors whitespace-nowrap ${
                  statusFilter === val
                    ? 'bg-[#B9A5FF]/20 text-[#D0C4FF] border border-[#B9A5FF]/35'
                    : 'text-[#92939E] hover:text-[#F5F5F7] border border-transparent'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            aria-label="Ordenar metas"
            className="w-full sm:w-auto h-10 sm:h-9 px-3.5 text-xs rounded-full border border-white/[0.08] bg-[#202127] text-[#F5F5F7] focus:outline-none focus:border-[#B9A5FF]/50"
          >
            <option value="pct-">Maior progresso</option>
            <option value="pct">Menor progresso</option>
            <option value="fal-">Mais HL faltando</option>
            <option value="tgt-">Maior meta</option>
            <option value="fim">Prazo mais próximo</option>
            <option value="nome">Nome (A–Z)</option>
            <option value="ord">Ordem de cadastro</option>
          </select>

          <div className="w-full sm:w-auto sm:ml-auto flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              className="bt flex-1 sm:flex-initial justify-center h-10 sm:h-9"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar JSON</span>
            </button>
            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="bt flex-1 sm:flex-initial justify-center h-10 sm:h-9"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Importar JSON</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportJson}
                  className="hidden"
                />
              </>
            )}
          </div>
        </div>

        {/* Goal Cards */}
        {visibleMetas.length === 0 ? (
          <div className="py-12 text-center text-sm text-[#92939E]">
            {metasComputed.length
              ? 'Nenhuma meta encontrada com esse filtro.'
              : 'Nenhuma meta cadastrada ainda. Clique em “Cadastrar meta” para começar.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-[18px] items-start">
            {visibleMetas.map((m) => {
              const ok = m.pct >= 100;
              const low = !ok && m.pct < 40;
              const open = expandedIds.has(m.id);
              const dif = m.real - m.target;
              const pz = getMetaPeriodInfo(m);

              const statusLabel = ok ? 'Atingida' : low ? 'Atenção' : 'Em andamento';
              const pillCls = ok ? 'status-pill g' : low ? 'status-pill r' : 'status-pill y';
              const barGrad = ok
                ? 'linear-gradient(90deg, #34D399, #65DDA5)'
                : low
                ? 'linear-gradient(90deg, #FB7185, #FF8FA3)'
                : 'linear-gradient(90deg, #8B7CFF, #22D3EE)';

              // Top 5 contributing products when expanded
              let topContribs: { cod: string; d: string; h: number }[] = [];
              if (open) {
                const aggMap: Record<string, { cod: string; d: string; h: number }> = {};
                enriched.forEach((r) => {
                  if (r.f != null && hitMeta(r, m.f) && inMetaPeriod(r, m)) {
                    if (!aggMap[r.cod]) aggMap[r.cod] = { cod: r.cod, d: r.desc, h: 0 };
                    aggMap[r.cod].h += r.q * r.f;
                  }
                });
                topContribs = Object.values(aggMap)
                  .filter((x) => x.h > 0)
                  .sort((a, b) => b.h - a.h)
                  .slice(0, 5);
              }
              const maxContrib = topContribs.length ? topContribs[0].h : 1;

              return (
                <article
                  key={m.id}
                  className="rounded-[20px] border border-white/[0.08] bg-white/[0.03] hover:border-[#B9A5FF]/35 p-3.5 sm:p-4 flex flex-col gap-3.5 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-bold text-[#F5F5F7] leading-snug break-words">
                        {m.name}
                      </h3>
                      <p className="text-xs text-[#92939E] mt-0.5 line-clamp-2">
                        {subtMeta(m.f, prodDescMap)}
                      </p>
                    </div>
                    <span className={`${pillCls} shrink-0`}>{statusLabel}</span>
                  </div>

                  {/* Period */}
                  {(pz || m.ini || m.fim) && (
                    <div className="flex items-center gap-1.5 text-xs text-[#92939E]">
                      <Calendar className="w-3.5 h-3.5 shrink-0 text-[#B9A5FF]" />
                      {pz ? (
                        <span>
                          {formatIsoDateBR(m.ini)} → {formatIsoDateBR(m.fim)} ·{' '}
                          <strong className={pz.st === 'fim' ? 'text-[#FF8FA3]' : 'text-[#FBBF24]'}>
                            {pz.st === 'fut'
                              ? `começa em ${formatIsoDateBR(m.ini)} (${pz.tot} dias)`
                              : pz.st === 'fim'
                              ? 'encerrada'
                              : pz.rem === 1
                              ? 'último dia'
                              : `${pz.rem} dias restantes`}
                          </strong>
                        </span>
                      ) : (
                        <span>
                          {m.ini && !m.fim
                            ? `A partir de ${formatIsoDateBR(m.ini)}`
                            : `Até ${formatIsoDateBR(m.fim)}`}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Progress bar */}
                  <div className="flex items-center gap-3">
                    <span className="text-2xl font-bold tabular-nums text-[#F5F5F7]">
                      {fmt(m.pct, 1)}
                      <span className="text-xs font-normal text-[#92939E] ml-0.5">%</span>
                    </span>
                    <div className="flex-1 h-2.5 rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(m.pct, 100)}%`,
                          background: barGrad,
                        }}
                      />
                    </div>
                  </div>

                  {/* Real / Meta / Falta */}
                  <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-white/[0.08] text-xs">
                    <div>
                      <span className="block text-[#92939E]">Real</span>
                      <strong className="tabular-nums text-sm text-[#F5F5F7]">
                        {fmt(m.real)} HL
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[#92939E]">Meta</span>
                      <strong className="tabular-nums text-sm text-[#F5F5F7]">
                        {fmt(m.target)} HL
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[#92939E]">
                        {ok ? (dif > 0 ? 'Excedente' : 'Resultado') : 'Faltam'}
                      </span>
                      <strong
                        className={`tabular-nums text-sm ${
                          ok ? 'text-[#65DDA5]' : 'text-[#FBBF24]'
                        }`}
                      >
                        {ok ? (dif > 0 ? `+${fmt(dif)} HL` : 'Atingida') : `${fmt(m.fal)} HL`}
                      </strong>
                    </div>
                  </div>

                  {/* Pace Insight */}
                  {pz && (
                    <div className="rounded-[14px] border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-xs">
                      {ok ? (
                        <div>
                          <strong className="text-[#65DDA5]">Meta atingida</strong>
                          <div className="text-[#92939E] mt-0.5">
                            {pz.st === 'fim'
                              ? `Período encerrado em ${formatIsoDateBR(m.fim)}`
                              : `Restam ${pz.rem} dias no período`}
                            {dif > 0 ? ` · ${fmt(dif)} HL acima da meta` : ''}
                          </div>
                        </div>
                      ) : pz.st === 'fim' ? (
                        <div>
                          <strong className="text-[#FF8FA3]">Período encerrado</strong>
                          <div className="text-[#92939E] mt-0.5">
                            Faltaram {fmt(m.fal)} HL · média de{' '}
                            {fmt(pz.dec ? m.real / pz.dec : 0)} HL/dia
                          </div>
                        </div>
                      ) : (
                        <div>
                          <span className="text-[#92939E]">Faltam {fmt(m.fal)} HL → </span>
                          <strong className="text-[#F5F5F7] tabular-nums">
                            média de {fmt(m.fal / pz.rem)} HL/dia
                          </strong>
                          <div className="text-[#92939E] mt-0.5">
                            até o final ({pz.rem} dias)
                            {pz.dec ? ` · ritmo atual ${fmt(m.real / pz.dec)} HL/dia` : ''}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Expandable Details */}
                  {open && (
                    <div className="pt-3 border-t border-dashed border-white/[0.08] space-y-3 text-xs">
                      <div>
                        <div className="font-semibold text-[#D0C4FF] mb-1.5">Restrições</div>
                        <div className="space-y-1 text-[#92939E]">
                          <div>
                            Período:{' '}
                            <strong className="text-[#F5F5F7]">
                              {m.ini && m.fim
                                ? `${formatIsoDateBR(m.ini)} a ${formatIsoDateBR(m.fim)}`
                                : m.ini
                                ? `A partir de ${formatIsoDateBR(m.ini)}`
                                : m.fim
                                ? `Até ${formatIsoDateBR(m.fim)}`
                                : 'Sem período definido'}
                            </strong>
                          </div>
                          {META_DIMS.filter((d) => m.f[d]?.length).map((d) => (
                            <div key={d}>
                              {META_DIM_LABELS[d]}:{' '}
                              <strong className="text-[#F5F5F7]">
                                {m.f[d].map((v) => lblDim(d, v)).join(', ')}
                              </strong>
                            </div>
                          ))}
                          {!META_DIMS.some((d) => m.f[d]?.length) && !m.f.p?.length && (
                            <div>
                              Escopo: <strong className="text-[#F5F5F7]">Todos os produtos</strong>
                            </div>
                          )}
                        </div>
                      </div>

                      <div>
                        <div className="font-semibold text-[#D0C4FF] mb-1.5">
                          Maiores contribuições
                        </div>
                        {topContribs.length === 0 ? (
                          <p className="text-[#92939E]">Nenhum produto com movimento nesta meta.</p>
                        ) : (
                          <div className="space-y-2">
                            {topContribs.map((x, idx) => (
                              <div key={x.cod} className="space-y-0.5">
                                <div className="flex justify-between gap-2">
                                  <span className="truncate text-[#F5F5F7]/85">
                                    {idx + 1}. {x.d}
                                  </span>
                                  <span className="tabular-nums font-semibold text-[#F5F5F7] shrink-0">
                                    {fmt(x.h)} HL ({fmt(m.real ? (x.h / m.real) * 100 : 0, 1)}%)
                                  </span>
                                </div>
                                <div className="h-1 bg-white/[0.06] rounded-full overflow-hidden">
                                  <div
                                    className="h-full rounded-full"
                                    style={{
                                      width: `${Math.max((x.h / maxContrib) * 100, 3)}%`,
                                      background: 'linear-gradient(90deg, #8B7CFF, #22D3EE)',
                                    }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-1 pt-2 border-t border-white/[0.08] text-xs">
                    <button
                      type="button"
                      onClick={() => toggleExpand(m.id)}
                      className="min-h-[38px] sm:min-h-0 px-3 sm:px-2.5 py-2 sm:py-1.5 rounded-full font-medium text-[#92939E] hover:text-[#F5F5F7] hover:bg-white/[0.06]"
                    >
                      {open ? 'Recolher' : 'Detalhar'}
                    </button>
                    {canEdit && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(m)}
                          aria-label={`Editar meta ${m.name}`}
                          className="min-h-[38px] sm:min-h-0 inline-flex items-center gap-1 px-3 sm:px-2.5 py-2 sm:py-1.5 rounded-full font-medium text-[#92939E] hover:text-[#F5F5F7] hover:bg-white/[0.06]"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateMeta(m)}
                          aria-label={`Duplicar meta ${m.name}`}
                          className="min-h-[38px] sm:min-h-0 inline-flex items-center gap-1 px-3 sm:px-2.5 py-2 sm:py-1.5 rounded-full font-medium text-[#92939E] hover:text-[#F5F5F7] hover:bg-white/[0.06]"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Duplicar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteMeta(m)}
                          aria-label={`Excluir meta ${m.name}`}
                          className="ml-auto min-h-[38px] sm:min-h-0 inline-flex items-center gap-1 px-3 sm:px-2.5 py-2 sm:py-1.5 rounded-full font-medium text-[#FF8FA3] hover:bg-[#FF8FA3]/10"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Excluir</span>
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Native Dialog Modal for Create/Edit Goal */}
      <dialog
        ref={dialogRef}
        onClose={() => setModalOpen(false)}
        className="w-[calc(100%-16px)] sm:w-[calc(100%-24px)] max-w-lg max-h-[92dvh] sm:max-h-[90vh] overflow-y-auto rounded-[20px] sm:rounded-[24px] border border-[#B9A5FF]/30 bg-[#181920]/95 backdrop-blur-2xl text-[#F5F5F7] p-4 sm:p-6 backdrop:bg-black/70 backdrop:backdrop-blur-xs m-auto shadow-[0_24px_64px_-12px_rgba(0,0,0,0.85)]"
      >
        <div className="flex items-center justify-between gap-3 mb-4 sm:mb-5">
          <h2 className="card-title-grad text-lg">{editId ? 'Editar meta' : 'Nova meta'}</h2>
          <button
            type="button"
            onClick={() => setModalOpen(false)}
            aria-label="Fechar modal"
            className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 inline-flex items-center justify-center p-1.5 rounded-full text-[#92939E] hover:text-[#F5F5F7] hover:bg-white/[0.08]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-[#92939E]">
              Nome da meta
              <input
                type="text"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Ex.: BL NABZERO"
                className="mt-1.5 w-full min-h-[42px] sm:min-h-0 px-3.5 py-2 text-xs rounded-[12px] border border-white/[0.08] bg-white/[0.04] text-[#F5F5F7] placeholder:text-[#92939E]/60 focus:outline-none focus:border-[#B9A5FF]/50"
              />
            </label>
            <label className="block text-xs font-medium text-[#92939E]">
              Quantidade (HL)
              <input
                type="text"
                inputMode="decimal"
                value={formTarget}
                onChange={(e) => setFormTarget(e.target.value)}
                placeholder="Ex.: 1.200"
                className="mt-1.5 w-full min-h-[42px] sm:min-h-0 px-3.5 py-2 text-xs rounded-[12px] border border-white/[0.08] bg-white/[0.04] text-[#F5F5F7] placeholder:text-[#92939E]/60 focus:outline-none focus:border-[#B9A5FF]/50"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-[#92939E]">
              Início da meta
              <input
                type="date"
                value={formIni}
                onChange={(e) => setFormIni(e.target.value)}
                className="mt-1.5 w-full min-h-[42px] sm:min-h-0 px-3.5 py-2 text-xs rounded-[12px] border border-white/[0.08] bg-white/[0.04] text-[#F5F5F7] focus:outline-none focus:border-[#B9A5FF]/50"
              />
            </label>
            <label className="block text-xs font-medium text-[#92939E]">
              Fim da meta (opcional)
              <input
                type="date"
                value={formFim}
                onChange={(e) => setFormFim(e.target.value)}
                className="mt-1.5 w-full min-h-[42px] sm:min-h-0 px-3.5 py-2 text-xs rounded-[12px] border border-white/[0.08] bg-white/[0.04] text-[#F5F5F7] focus:outline-none focus:border-[#B9A5FF]/50"
              />
            </label>
          </div>

          <div>
            <div className="text-xs font-semibold text-[#F5F5F7] mb-2">
              Restrições <span className="font-normal text-[#92939E]">· sem seleção, entra tudo</span>
            </div>
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {CHIP_DIMS.map((d) => {
                const selected = formRes[d] || [];
                const opts = chipOptions[d] || [];
                return (
                  <details
                    key={d}
                    className="rounded-[14px] border border-white/[0.08] bg-white/[0.025]"
                  >
                    <summary className="cursor-pointer px-3.5 py-2.5 text-xs font-medium flex items-center justify-between gap-2">
                      <span>{META_DIM_LABELS[d]}</span>
                      <span
                        className={`truncate max-w-[200px] ${
                          selected.length ? 'text-[#B9A5FF] font-semibold' : 'text-[#92939E]'
                        }`}
                      >
                        {selected.length
                          ? selected.map((v) => lblDim(d, v)).join(', ')
                          : 'Todas'}
                      </span>
                    </summary>
                    <div className="px-3.5 pb-3 pt-1 flex flex-wrap gap-1.5">
                      {opts.length === 0 ? (
                        <span className="text-xs text-[#92939E]">
                          Sem opções. Importe relatórios 03.02.37.
                        </span>
                      ) : (
                        opts.map((val) => {
                          const active = selected.includes(val);
                          return (
                            <button
                              key={val}
                              type="button"
                              aria-pressed={active}
                              onClick={() => toggleChip(d, val)}
                              className={`min-h-[36px] sm:min-h-0 px-3 py-2 sm:px-2.5 sm:py-1 text-xs rounded-[8px] border transition-colors ${
                                active
                                  ? 'border-[#B9A5FF]/45 bg-[#8B7CFF]/25 text-[#D0C4FF] font-semibold'
                                  : 'border-white/[0.08] bg-white/[0.03] text-[#92939E] hover:text-[#F5F5F7] hover:border-white/20'
                              }`}
                            >
                              {lblDim(d, val)}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </details>
                );
              })}
            </div>
          </div>

          {formError && (
            <p role="alert" className="text-xs font-semibold text-[#FF8FA3]">
              {formError}
            </p>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-3 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="bt w-full sm:w-auto justify-center h-11 sm:h-9"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="bt bt-pri w-full sm:w-auto justify-center h-11 sm:h-9 px-5"
            >
              {editId ? 'Salvar alterações' : 'Cadastrar meta'}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
};
