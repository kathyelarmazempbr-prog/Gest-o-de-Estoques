import { StockFilters } from '../types/dashboard';
import { SellInProductDimKey, SellInProductFilters } from '../components/SellInSharedFilters';

export type StockFilterTabId = 'estoque-central' | 'estoque-custo' | 'estoque-fabrica';
export type SellInFilterTabId = 'sellin-painel' | 'sellin-mensal';

export interface SellInTabFilters {
  fab: string[];
  pf: SellInProductFilters;
}

export const EMPTY_STOCK_FILTERS: StockFilters = {
  busca: '',
  status: [],
  abc: [],
  fabrica: [],
  embalagem: [],
  marketplace: [],
  marca: [],
  grupo: [],
  categoria: [],
  cestaStockOut: [],
  diasEst: [],
};

export const EMPTY_SELLIN_PF: SellInProductFilters = {
  g: [],
  s: [],
  gr: [],
  rt: [],
  e: [],
};

export const EMPTY_SELLIN_TAB_FILTERS: SellInTabFilters = {
  fab: [],
  pf: EMPTY_SELLIN_PF,
};

export function createInitialStockFiltersByTab(): Record<StockFilterTabId, StockFilters> {
  return {
    'estoque-central': { ...EMPTY_STOCK_FILTERS },
    'estoque-custo': { ...EMPTY_STOCK_FILTERS },
    'estoque-fabrica': { ...EMPTY_STOCK_FILTERS },
  };
}

export function updateStockFilterForTab(
  state: Record<StockFilterTabId, StockFilters>,
  tab: StockFilterTabId,
  next: StockFilters
): Record<StockFilterTabId, StockFilters> {
  return {
    ...state,
    [tab]: next,
  };
}

export function clearStockFilterForTab(
  state: Record<StockFilterTabId, StockFilters>,
  tab: StockFilterTabId
): Record<StockFilterTabId, StockFilters> {
  return {
    ...state,
    [tab]: { ...EMPTY_STOCK_FILTERS },
  };
}

export function createInitialSellInFiltersByTab(): Record<SellInFilterTabId, SellInTabFilters> {
  return {
    'sellin-painel': { fab: [], pf: { ...EMPTY_SELLIN_PF } },
    'sellin-mensal': { fab: [], pf: { ...EMPTY_SELLIN_PF } },
  };
}

export function updateSellInFabForTab(
  state: Record<SellInFilterTabId, SellInTabFilters>,
  tab: SellInFilterTabId,
  nextFab: string[]
): Record<SellInFilterTabId, SellInTabFilters> {
  return {
    ...state,
    [tab]: {
      ...state[tab],
      fab: nextFab,
    },
  };
}

export function updateSellInProductFilterForTab(
  state: Record<SellInFilterTabId, SellInTabFilters>,
  tab: SellInFilterTabId,
  dim: SellInProductDimKey,
  nextValues: string[]
): Record<SellInFilterTabId, SellInTabFilters> {
  return {
    ...state,
    [tab]: {
      ...state[tab],
      pf: {
        ...state[tab].pf,
        [dim]: nextValues,
      },
    },
  };
}

export function clearSellInProductFiltersForTab(
  state: Record<SellInFilterTabId, SellInTabFilters>,
  tab: SellInFilterTabId
): Record<SellInFilterTabId, SellInTabFilters> {
  return {
    ...state,
    [tab]: {
      ...state[tab],
      pf: { ...EMPTY_SELLIN_PF },
    },
  };
}

export function clearSellInAllFiltersForTab(
  state: Record<SellInFilterTabId, SellInTabFilters>,
  tab: SellInFilterTabId
): Record<SellInFilterTabId, SellInTabFilters> {
  return {
    ...state,
    [tab]: {
      fab: [],
      pf: { ...EMPTY_SELLIN_PF },
    },
  };
}
