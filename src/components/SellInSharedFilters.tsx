import React from 'react';
import { RotateCcw } from 'lucide-react';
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
  const hasAnyProd = DIM_LABELS.some(([k]) => productFilters[k].length > 0);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end">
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

      {hasAnyProd && (
        <div className="flex justify-end">
          <button type="button" onClick={onClearProductFilters} className="bt">
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Limpar filtros de produto</span>
          </button>
        </div>
      )}
    </div>
  );
};
