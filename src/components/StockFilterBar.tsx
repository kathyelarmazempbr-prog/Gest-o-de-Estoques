import React, { useState } from 'react';
import { Download, Filter, RotateCcw, Search } from 'lucide-react';
import { StockFilters } from '../types/dashboard';
import { MultiSelect } from './MultiSelect';

interface StockFilterBarProps {
  filters: StockFilters;
  onChange: (next: StockFilters) => void;
  onClear: () => void;
  onExportCsv: () => void;
  showFabricaFilter?: boolean;
  options: {
    embalagem: string[];
    marca: string[];
    grupo: string[];
    categoria: string[];
    diasEst: string[];
    fabrica: string[];
  };
}

export const StockFilterBar: React.FC<StockFilterBarProps> = ({
  filters,
  onChange,
  onClear,
  onExportCsv,
  showFabricaFilter = false,
  options,
}) => {
  const [showMore, setShowMore] = useState(false);

  const extraActiveCount = [
    filters.embalagem,
    filters.marketplace,
    filters.marca,
    filters.grupo,
    filters.categoria,
    filters.cestaStockOut,
    filters.diasEst,
  ].reduce((acc, arr) => acc + (arr.length > 0 ? 1 : 0), 0);

  const hasAnyFilter =
    filters.busca.trim() !== '' ||
    filters.status.length > 0 ||
    filters.abc.length > 0 ||
    filters.fabrica.length > 0 ||
    extraActiveCount > 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[240px]">
          <label htmlFor="stock-search" className="sl block mb-1.5">
            Buscar SKU ou produto
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#92939E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="stock-search"
              type="search"
              value={filters.busca}
              onChange={(e) => onChange({ ...filters, busca: e.target.value })}
              placeholder="Ex.: 982 ou SKOL 600ML"
              className="w-full h-9 pl-9 pr-3.5 text-xs rounded-full border border-white/[0.08] bg-white/[0.04] text-[#F5F5F7] placeholder:text-[#92939E] focus:outline-none focus:border-[#B9A5FF]/50 focus:bg-[#B9A5FF]/[0.06] transition-colors"
            />
          </div>
        </div>

        <div className="w-40 sm:w-44">
          <span className="sl block mb-1.5">Status</span>
          <MultiSelect
            label="Status"
            options={['ZERADO', 'OUT', 'ATENÇÃO', 'OK', 'OVER']}
            selected={filters.status}
            onChange={(status) => onChange({ ...filters, status })}
            allText="Todos"
          />
        </div>

        <div className="w-36 sm:w-40">
          <span className="sl block mb-1.5">Curva ABC</span>
          <MultiSelect
            label="Curva ABC"
            options={['A', 'B', 'C']}
            selected={filters.abc}
            onChange={(abc) => onChange({ ...filters, abc })}
            allText="Todas"
          />
        </div>

        {showFabricaFilter && (
          <div className="w-44">
            <span className="sl block mb-1.5">Fábrica</span>
            <MultiSelect
              label="Fábrica"
              options={options.fabrica}
              selected={filters.fabrica}
              onChange={(fabrica) => onChange({ ...filters, fabrica })}
              allText="Todas"
            />
          </div>
        )}

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setShowMore((p) => !p)}
            aria-expanded={showMore}
            className={`bt h-9 ${
              showMore || extraActiveCount > 0
                ? 'border-[#B9A5FF]/40 bg-[#B9A5FF]/[0.16] text-[#D0C4FF]'
                : ''
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Mais filtros</span>
            {extraActiveCount > 0 && (
              <span className="ml-0.5 tabular-nums font-bold">({extraActiveCount})</span>
            )}
          </button>

          {hasAnyFilter && (
            <button type="button" onClick={onClear} className="bt h-9">
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Limpar filtros</span>
            </button>
          )}

          <button type="button" onClick={onExportCsv} className="bt bt-pri h-9">
            <Download className="w-3.5 h-3.5" />
            <span>Exportar CSV</span>
          </button>
        </div>
      </div>

      {showMore && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3 pt-3 border-t border-dashed border-white/[0.08]">
          <div>
            <span className="sl block mb-1.5">Embalagem</span>
            <MultiSelect
              label="Embalagem"
              options={options.embalagem}
              selected={filters.embalagem}
              onChange={(embalagem) => onChange({ ...filters, embalagem })}
              allText="Todas"
            />
          </div>
          <div>
            <span className="sl block mb-1.5">Disp. Marketplace</span>
            <MultiSelect
              label="Disp. Marketplace"
              options={['SIM', 'NÃO']}
              selected={filters.marketplace}
              onChange={(marketplace) => onChange({ ...filters, marketplace })}
              allText="Todos"
            />
          </div>
          <div>
            <span className="sl block mb-1.5">Marca</span>
            <MultiSelect
              label="Marca"
              options={options.marca}
              selected={filters.marca}
              onChange={(marca) => onChange({ ...filters, marca })}
              allText="Todas"
            />
          </div>
          <div>
            <span className="sl block mb-1.5">Grupo</span>
            <MultiSelect
              label="Grupo"
              options={options.grupo}
              selected={filters.grupo}
              onChange={(grupo) => onChange({ ...filters, grupo })}
              allText="Todos"
            />
          </div>
          <div>
            <span className="sl block mb-1.5">Categoria</span>
            <MultiSelect
              label="Categoria"
              options={options.categoria}
              selected={filters.categoria}
              onChange={(categoria) => onChange({ ...filters, categoria })}
              allText="Todas"
            />
          </div>
          <div>
            <span className="sl block mb-1.5">Cesta Stock Out</span>
            <MultiSelect
              label="Cesta Stock Out"
              options={['SIM', 'NÃO']}
              selected={filters.cestaStockOut}
              onChange={(cestaStockOut) => onChange({ ...filters, cestaStockOut })}
              allText="Todos"
            />
          </div>
          <div>
            <span className="sl block mb-1.5">Dias de estoque</span>
            <MultiSelect
              label="Dias de estoque"
              options={options.diasEst}
              selected={filters.diasEst}
              onChange={(diasEst) => onChange({ ...filters, diasEst })}
              allText="Todos"
              alignRight
            />
          </div>
        </div>
      )}
    </div>
  );
};
