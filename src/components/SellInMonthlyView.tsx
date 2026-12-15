import React, { useMemo } from 'react';
import { BarChart3 } from 'lucide-react';
import { HectoEntry, ListaEntry, NoteRecord } from '../types/dashboard';
import { fmt } from '../utils/formatters';
import { aggregateMonthly, enrichNote } from '../utils/sellInProcessor';
import {
  SellInProductDimKey,
  SellInProductFilters,
  SellInSharedFilters,
} from './SellInSharedFilters';

interface SellInMonthlyViewProps {
  notes: NoteRecord[];
  hecto: Record<string, HectoEntry>;
  lista: Record<string, ListaEntry>;
  selectedFab: string[];
  onFabChange: (next: string[]) => void;
  productFilters: SellInProductFilters;
  onProductFilterChange: (dim: SellInProductDimKey, next: string[]) => void;
  onClearProductFilters: () => void;
  onOpenImport: () => void;
  canEdit?: boolean;
}

export const SellInMonthlyView: React.FC<SellInMonthlyViewProps> = ({
  notes,
  hecto,
  lista,
  selectedFab,
  onFabChange,
  productFilters,
  onProductFilterChange,
  onClearProductFilters,
  onOpenImport,
  canEdit = true,
}) => {
  const fabOptions = useMemo(
    () =>
      [...new Set(notes.map((r) => r.orig).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, 'pt-BR')
      ),
    [notes]
  );

  const enriched = useMemo(
    () => notes.map((r) => enrichNote(r, hecto, lista)),
    [notes, hecto, lista]
  );

  const passFilters = (r: ReturnType<typeof enrichNote>, skip?: SellInProductDimKey) => {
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
        ...new Set(enriched.filter((r) => passFilters(r, d)).map((r) => r[d])),
      ].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    });
    return out;
  }, [enriched, selectedFab, productFilters]);

  const filteredNotes = useMemo(
    () => enriched.filter((r) => passFilters(r)),
    [enriched, selectedFab, productFilters]
  );

  const entries = useMemo(() => aggregateMonthly(filteredNotes), [filteredNotes]);

  if (!notes.length) {
    return (
      <div className="note-dashed p-12 text-center">
        <BarChart3 className="w-10 h-10 mx-auto text-[#B9A5FF] mb-3" />
        <h2 className="text-lg font-bold text-[#F5F5F7]">Hectolitragem mensal indisponível</h2>
        <p className="text-sm text-[#92939E] max-w-md mx-auto mt-1.5 mb-5">
          {canEdit
            ? 'Importe os relatórios 03.02.37 e o cadastro 01.11 para visualizar a evolução mês a mês.'
            : 'Nenhum dado mensal de Sell-In publicado ainda. Aguarde atualização por um perfil autorizado.'}
        </p>
        {canEdit && (
          <button type="button" onClick={onOpenImport} className="bt bt-pri h-9 px-5">
            Importar relatórios
          </button>
        )}
      </div>
    );
  }

  const max = Math.max(1, ...entries.map((x) => x[1]));
  const total = entries.reduce((a, x) => a + x[1], 0);
  const peak = entries.length
    ? entries.reduce((a, b) => (b[1] > a[1] ? b : a), entries[0])
    : null;

  return (
    <div className="space-y-5">
      <div className="glass-card-static">
        <SellInSharedFilters
          fabOptions={fabOptions}
          selectedFab={selectedFab}
          onFabChange={onFabChange}
          productOptions={productOptions}
          productFilters={productFilters}
          onProductFilterChange={onProductFilterChange}
          onClearProductFilters={onClearProductFilters}
        />
      </div>

      <section className="glass-card space-y-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="card-title-grad">Hectolitragem mês a mês</h2>
            <p className="text-xs text-[#92939E] mt-0.5">Volume total adquirido em cada mês</p>
          </div>
        </div>

        {entries.length > 0 && peak && (
          <div className="flex flex-wrap gap-2 sm:gap-3 text-xs">
            <div className="w-full sm:w-auto rounded-2xl sm:rounded-full border border-white/[0.08] bg-white/[0.04] px-3.5 py-2 sm:px-4 text-[#92939E]">
              Total no período{' '}
              <strong className="ml-1 tabular-nums text-sm text-[#F5F5F7]">
                {fmt(total)} HL
              </strong>
            </div>
            <div className="w-full sm:w-auto rounded-2xl sm:rounded-full border border-white/[0.08] bg-white/[0.04] px-3.5 py-2 sm:px-4 text-[#92939E]">
              Meses com movimento{' '}
              <strong className="ml-1 tabular-nums text-sm text-[#B9A5FF]">
                {entries.length}
              </strong>
            </div>
            <div className="w-full sm:w-auto rounded-2xl sm:rounded-full border border-[#B9A5FF]/35 bg-[#B9A5FF]/[0.12] px-3.5 py-2 sm:px-4 text-[#D0C4FF]">
              Maior mês{' '}
              <strong className="ml-1 tabular-nums text-sm text-[#65DDA5]">
                {fmt(peak[1])} HL ·{' '}
                {new Date(+peak[0].slice(0, 4), +peak[0].slice(5, 7) - 1, 1).toLocaleDateString(
                  'pt-BR',
                  { month: 'short', year: 'numeric' }
                )}
              </strong>
            </div>
          </div>
        )}

        {entries.length === 0 ? (
          <p className="py-10 text-center text-sm text-[#92939E]">
            Nenhum volume encontrado para a(s) fábrica(s) e filtros selecionados.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-[20px] border border-white/[0.08] bg-white/[0.025] p-3.5 sm:p-5">
            <div
              className="flex items-end gap-3 sm:gap-5 min-h-[240px] sm:min-h-[290px] min-w-max px-1 sm:px-2"
              role="img"
              aria-label="Gráfico de barras da hectolitragem mensal"
            >
              {entries.map(([key, value]) => {
                const date = new Date(+key.slice(0, 4), +key.slice(5, 7) - 1, 1);
                const label = date
                  .toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' })
                  .replace('.', '');
                const heightPct = Math.max((value / max) * 100, 4);
                const isPeak = peak && peak[0] === key;
                return (
                  <div
                    key={key}
                    title={`${label}: ${fmt(value)} HL`}
                    className="w-14 sm:w-20 flex flex-col items-center gap-2"
                  >
                    <div className="text-[11px] sm:text-xs tabular-nums font-bold text-[#F5F5F7]">
                      {fmt(value, 0)}
                    </div>
                    <div className="h-44 sm:h-56 w-9 sm:w-11 flex items-end justify-center border-b border-white/[0.08]">
                      <div
                        className="w-full rounded-t-[8px] transition-all"
                        style={{
                          height: `${heightPct}%`,
                          background: isPeak
                            ? 'linear-gradient(180deg, #65DDA5, #22D3EE88)'
                            : 'linear-gradient(180deg, #8B7CFF, #8B7CFF55)',
                        }}
                      />
                    </div>
                    <div className="text-[11px] sm:text-xs text-[#92939E] capitalize">{label}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <p className="text-xs text-[#92939E]">
          O gráfico considera todos os relatórios 03.02.37 importados, agrupados por mês e ano,
          respeitando os filtros de fábrica e produto.
        </p>
      </section>
    </div>
  );
};
