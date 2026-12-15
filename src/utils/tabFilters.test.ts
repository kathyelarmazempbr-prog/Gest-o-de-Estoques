import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearSellInAllFiltersForTab,
  clearSellInProductFiltersForTab,
  clearStockFilterForTab,
  createInitialSellInFiltersByTab,
  createInitialStockFiltersByTab,
  EMPTY_STOCK_FILTERS,
  updateSellInFabForTab,
  updateSellInProductFilterForTab,
  updateStockFilterForTab,
} from './tabFilters';

test('stock tab filters stay strictly isolated per tab', () => {
  let state = createInitialStockFiltersByTab();

  state = updateStockFilterForTab(state, 'estoque-central', {
    ...EMPTY_STOCK_FILTERS,
    busca: 'SKOL',
    categoria: ['CERVEJA'],
  });

  assert.equal(state['estoque-central'].busca, 'SKOL');
  assert.deepEqual(state['estoque-central'].categoria, ['CERVEJA']);
  assert.equal(state['estoque-custo'].busca, '');
  assert.deepEqual(state['estoque-custo'].categoria, []);
  assert.equal(state['estoque-fabrica'].busca, '');
  assert.deepEqual(state['estoque-fabrica'].categoria, []);

  state = updateStockFilterForTab(state, 'estoque-custo', {
    ...EMPTY_STOCK_FILTERS,
    abc: ['A'],
  });
  state = clearStockFilterForTab(state, 'estoque-central');

  assert.equal(state['estoque-central'].busca, '');
  assert.deepEqual(state['estoque-custo'].abc, ['A']);
  assert.deepEqual(state['estoque-fabrica'].abc, []);
});

test('sell-in tab filters stay strictly isolated between Painel Sell-In and Hectolitragem mensal', () => {
  let state = createInitialSellInFiltersByTab();

  state = updateSellInFabForTab(state, 'sellin-painel', ['ITAPISSUMA']);
  state = updateSellInProductFilterForTab(state, 'sellin-painel', 'g', ['CERVEJA']);

  assert.deepEqual(state['sellin-painel'].fab, ['ITAPISSUMA']);
  assert.deepEqual(state['sellin-painel'].pf.g, ['CERVEJA']);
  assert.deepEqual(state['sellin-mensal'].fab, []);
  assert.deepEqual(state['sellin-mensal'].pf.g, []);

  state = updateSellInProductFilterForTab(state, 'sellin-mensal', 'e', ['600ML']);
  state = clearSellInProductFiltersForTab(state, 'sellin-painel');

  assert.deepEqual(state['sellin-painel'].fab, ['ITAPISSUMA']);
  assert.deepEqual(state['sellin-painel'].pf.g, []);
  assert.deepEqual(state['sellin-mensal'].pf.e, ['600ML']);

  state = clearSellInAllFiltersForTab(state, 'sellin-painel');
  assert.deepEqual(state['sellin-painel'].fab, []);
  assert.deepEqual(state['sellin-mensal'].pf.e, ['600ML']);
});
