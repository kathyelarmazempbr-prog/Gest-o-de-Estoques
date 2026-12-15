import React, { useState } from 'react';
import { ChevronDown, Filter, RotateCcw } from 'lucide-react';
import { cnCategory } from '../utils/formatters';
import { MultiSelect } from './MultiSelect';

export type SellInProductDimKey = 'g' | 's' | 'gr' | 'rt' | 'e';

export type SellInProductFilters = Record<SellInProductDimKey, string[]>;

interface SellInSharedFiltersProps {
  fabOptions: string[];
  selectedFab: string[];
  onFabChange: (next: string[]) => void;
  productOptions: Record<SellInProductDimKey, string[]>;
  productFilters: SellInProductFilters;
  onProductFilterChange: (dim: SellInProductDimKey, next: string[]) => void;
  onClearProductFilters: () => void;
}

const DIM_LABELS: [SellInProductDimKey, string][] = [
  ['g', 'Categoria'],
  ['s', 'Subcategoria'],
  ['gr', 'Grupo'],
  ['rt', 'Retornabilidade'],
  ['e', 'Embalagem'],
];

export const SellInSharedFilters: React.FC<SellInSharedFiltersProps> = ({
  fabOptions,
  selectedFab,
  onFabChange,
  productOptions,
  productFilters,
  onProductFilterChange,
  onClearProductFilters,
}) => {
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const hasAnyProd = DIM_LABELS.some(([k]) => productFilters[k].length > 0);
  const activeCount =
    (selectedFab.length > 0 ? 1 : 0) +
    DIM_LABELS.reduce((acc, [k]) => acc + (productFilters[k].length > 0 ? 1 : 0), 0);

  return (
    <div className="space-y-3">
      <div className="md:hidden">
        <button
          type="button"
          onClick={() => setMobileExpanded((p) => !p)}
          aria-expanded={mobileExpanded}
          className={`bt w-full justify-between min-h-[42px] px-3.5 ${
            mobileExpanded || activeCount > 0
              ? 'border-[#B9A5FF]/40 bg-[#B9A5FF]/[0.14] text-[#D0C4FF]'
              : ''
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <Filter className="w-3.5 h-3.5" />
            <span>Filtros de fábrica e produto</span>
            {activeCount > 0 && (
              <span className="tabular-nums font-bold text-[#B9A5FF]">({activeCount})</span>
            )}
          </span>
          <ChevronDown
            className={`w-4 h-4 transition-transform ${mobileExpanded ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      <div
        className={`${
          mobileExpanded ? 'grid' : 'hidden md:grid'
        } grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 md:gap-3 items-end`}
      >
        <div>
          <span className="sl block mb-1.5">Fábrica (origem)</span>
          <MultiSelect
            label="Fábrica (origem)"
            options={fabOptions}
            selected={selectedFab}
            onChange={onFabChange}
            allText="Todas"
            showSelectAll
          />
        </div>

        {DIM_LABELS.map(([dim, label]) => (
          <div key={dim}>
            <span className="sl block mb-1.5">{label}</span>
            <MultiSelect
              label={label}
              options={productOptions[dim]}
              selected={productFilters[dim]}
              onChange={(next) => onProductFilterChange(dim, next)}
              allText="Todas"
              formatOption={dim === 'g' ? cnCategory : (v) => v}
            />
          </div>
        ))}
      </div>

      {hasAnyProd && (mobileExpanded || true) && (
        <div className={`${mobileExpanded ? 'flex' : 'hidden md:flex'} justify-end`}>
          <button type="button" onClick={onClearProductFilters} className="bt w-full md:w-auto">
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Limpar filtros de produto</span>
          </button>
        </div>
      )}
    </div>
  );
};
