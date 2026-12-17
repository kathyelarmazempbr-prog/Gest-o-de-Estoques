import test from 'node:test';
import assert from 'node:assert/strict';
import { chave, numeroBR, diasUteisAteHoje } from './formatters';
import { processStockData, processFabricaData, processProducaoData } from './stockProcessor';
import {
  aggregateMonthly,
  aggregateSellIn,
  calcMetaReal,
  detectSellInFileKind,
  emptyRestrictions,
  enrichNote,
  getMetaChipOptions,
  getMetaPeriodInfo,
  parseHectoRows,
} from './sellInProcessor';

test('numeroBR parses Brazilian and international numbers accurately', () => {
  assert.equal(numeroBR('1.234,56'), 1234.56);
  assert.equal(numeroBR('1,234.56'), 1234.56);
  assert.equal(numeroBR('1.500'), 1500);
  assert.equal(numeroBR('150,5-'), -150.5);
  assert.equal(numeroBR('100 / 20'), 100);
  assert.equal(numeroBR(''), 0);
});

test('chave strips trailing .0 from numeric Excel codes', () => {
  assert.equal(chave('982.0'), '982');
  assert.equal(chave(' 1045.00 '), '1045');
  assert.equal(chave('BR16'), 'BR16');
});

test('diasUteisAteHoje counts weekdays only', () => {
  // Dec 14, 2026 is a Monday. Dec 1 (Tue) .. Dec 14 (Mon) -> 10 weekdays
  const d = new Date(2026, 11, 14);
  assert.equal(diasUteisAteHoje(d), 10);
});

test('processStockData calculates saldo, diasEst, status, sugestaoPuxada, and ABC curve', () => {
  const produtos = [
    {
      COD: '982',
      PRODUTO: 'SKOL 600ML',
      'COD S4': '900982',
      CATEGORIA: 'CERVEJA',
      'DIAS MIN': 6,
      'DIAS MAX': 18,
      ATIVO: 'SIM',
    },
    {
      COD: '1045',
      PRODUTO: 'BRAHMA 350ML',
      'COD S4': '901045',
      CATEGORIA: 'CERVEJA',
      'DIAS MIN': 5,
      'DIAS MAX': 15,
      ATIVO: 'SIM',
    },
    {
      COD: '9999',
      PRODUTO: 'INATIVO',
      ATIVO: 'NÃO',
    },
  ];
  const estoque = [
    { Produto: '982', Disponivel: 400 },
    { Produto: '1045', Disponivel: 0 },
  ];
  const vendas = [
    { 'Cod.Produto': '982', Quantidade: 1000 },
    { 'Cod.Produto': '1045', Quantidade: 100 },
  ];
  const saida = [
    { CodigoProduto: '982', Saida: 100 },
    { CodigoProduto: '1045', Saida: 50 },
  ];
  const transito = [
    { COD: '982', QTDE: 200, CONSIDERAR: 'SIM' },
    { COD: '982', QTDE: 999, CONSIDERAR: 'NÃO' },
  ];
  const cadProdutos = [
    { Código: '982', Descrição: 'SKOL 600ML', 'Caixas Pallet': 100, 'Fator Hecto': 0.144 },
    { Código: '1045', Descrição: 'BRAHMA 350ML', 'Caixas Pallet': 140, 'Fator Hecto': 0.042 },
  ];
  const entregaDiaMap = new Map([['982', 80]]);

  const result = processStockData({
    produtos,
    estoque,
    vendas,
    saida,
    transito,
    cadProdutos,
    entregaDiaMap,
    diasUteis: 10,
  });

  assert.equal(result.length, 2);
  const skol = result.find((x) => x.sku === '982')!;
  assert.equal(skol.saldoFinal, 500); // 400 - 100 + 200
  assert.equal(skol.vendaMedia, 100); // 1000 / 10
  assert.equal(skol.diasEst, 5); // 500 / 100
  assert.equal(skol.status, 'OUT'); // 5 < 6
  assert.equal(skol.sugestaoPuxada, 1); // (100*6 - 500) / 100 = 1
  assert.equal(skol.abc, 'A');
  assert.equal(skol.entregaDia, 80);

  const brahma = result.find((x) => x.sku === '1045')!;
  assert.equal(brahma.saldoFinal, -50);
  assert.equal(brahma.status, 'ZERADO');
});

test('processStockData rounds custo to 2 decimals and computes exact valorDisp matching calculator', () => {
  // Raw Promax table with unrounded floating point or 4-decimal currency (108.9172)
  const custoRaw: unknown[][] = [
    ['Código', 'Desc', 'Col2', 'Col3', 'Col4', 'Col5', 'Col6', 'Col7', 'Valor Mercadoria'],
    ['25151', 'OLD PARR 1L', '', '', '', '', '', '', '108,9172'],
  ];

  const result = processStockData({
    produtos: [
      {
        COD: '25151',
        PRODUTO: 'OLD PARR 1L',
        ATIVO: 'SIM',
        'DIAS MIN': 5,
        'DIAS MAX': 15,
      },
    ],
    estoque: [{ Produto: '25151', Disponivel: 4019 }],
    vendas: [{ 'Cod.Produto': '25151', Quantidade: 80 }],
    saida: [],
    transito: [],
    cadProdutos: [{ Código: '25151', 'Caixas Pallet': 40, 'Fator Hecto': 0.12 }],
    entregaDiaMap: new Map(),
    custoRaw,
    diasUteis: 10,
  });

  assert.equal(result.length, 1);
  const oldParr = result[0];
  assert.equal(oldParr.custo, 108.92);
  // 4019 * 108.92 = 437749.48
  assert.equal(oldParr.valorDisp, 437749.48);
  // 8 * 108.92 = 871.36
  assert.equal(oldParr.valorVendaDia, 871.36);
});

test('processFabricaData crosses malha guarabira with Painel CDD', () => {
  const skus = processStockData({
    produtos: [{ COD: '982', PRODUTO: 'SKOL 600ML', 'COD S4': '900982', ATIVO: 'SIM', 'DIAS MIN': 5 }],
    estoque: [{ Produto: '982', Disponivel: 100 }],
    vendas: [{ 'Cod.Produto': '982', Quantidade: 100 }],
    saida: [],
    transito: [],
    cadProdutos: [{ Código: '982', 'Caixas Pallet': 100, 'Fator Hecto': 0.144 }],
    entregaDiaMap: new Map(),
    diasUteis: 10,
  });

  const mal = [
    {
      'Cód Origem': 'BR16',
      'Desc Origem': 'ITAPISSUMA',
      'Desc Destino': 'CDD GUARABIRA',
      'Cod Produto': '900982',
      Fornecimento: 450,
      'Tipo Puxada': 'DENTRO',
    },
    {
      'Cód Origem': 'BR16',
      'Desc Origem': 'ITAPISSUMA',
      'Desc Destino': 'OUTRO DESTINO',
      'Cod Produto': '900982',
      Fornecimento: 100,
      'Tipo Puxada': 'DENTRO',
    },
  ];
  const cdd = [
    {
      'Cod SAP': 'BR16',
      'Prod SAP': '900982',
      'Prod PCA': '900982',
      'Est. Inicial': 2000,
      'Est. Retido': 100,
      'Fornec TT': 560,
      Transito: 50,
    },
  ];

  const fab = processFabricaData(skus, mal, cdd);
  assert.equal(fab.dadosFab.length, 1);
  assert.equal(fab.dadosFab[0].dispHl, 1440);
  assert.ok(Math.abs(fab.dadosFab[0].hlPorPal - 14.4) < 1e-6);
  assert.ok(Math.abs((fab.dadosFab[0].dispPal ?? 0) - 100) < 1e-6);
});

test('processFabricaData captures detailed ignoradosList with names from catalog/malha/cdd', () => {
  const produtosAll = [
    { COD: '982', PRODUTO: 'SKOL 600ML', 'COD S4': '900982', ATIVO: 'SIM', 'DIAS MIN': 5 },
    { COD: '19450', PRODUTO: 'CORONA CERO LATA 350ML', 'COD S4': '919450', ATIVO: 'NÃO', 'DIAS MIN': 5 },
  ];
  const skus = processStockData({
    produtos: produtosAll,
    estoque: [{ Produto: '982', Disponivel: 100 }],
    vendas: [{ 'Cod.Produto': '982', Quantidade: 100 }],
    saida: [],
    transito: [],
    cadProdutos: [{ Código: '982', 'Caixas Pallet': 100, 'Fator Hecto': 0.144 }],
    entregaDiaMap: new Map(),
    diasUteis: 10,
  });

  const mal = [
    {
      'Cód Origem': 'BR16',
      'Desc Origem': 'ITAPISSUMA',
      'Desc Destino': 'CDD GUARABIRA',
      'Cod Produto': '900982',
      Fornecimento: 450,
    },
    {
      'Cód Origem': 'BR16',
      'Desc Origem': 'ITAPISSUMA',
      'Desc Destino': 'CDD GUARABIRA',
      'Cod Produto': '19450',
      Fornecimento: 180,
    },
    {
      'Cód Origem': 'BR24',
      'Desc Origem': 'MACEIO',
      'Desc Destino': 'CDD GUARABIRA',
      'Cod Produto': '28310',
      'Desc Produto': 'STELLA ARTOIS PURE GOLD',
      Fornecimento: 120,
    },
  ];
  const cdd = [
    {
      'Cod SAP': 'BR16',
      'Prod SAP': '900982',
      'Prod PCA': '900982',
      'Est. Inicial': 2000,
      'Fornec TT': 560,
    },
    {
      'Cod SAP': 'BR16',
      'Prod SAP': '19450',
      'Prod PCA': '919450',
      'Est. Inicial': 300,
      'Fornec TT': 100,
    },
  ];

  const fab = processFabricaData(skus, mal, cdd, { produtosAll });
  assert.equal(fab.dadosFab.length, 1);
  assert.equal(fab.ignoradosList?.length, 2);
  assert.equal(fab.ignoradosList?.[0].codProd, '19450');
  assert.equal(fab.ignoradosList?.[0].desc, 'CORONA CERO LATA 350ML');
  assert.equal(fab.ignoradosList?.[0].motivo, 'SKU inativo no cadastro (ATIVO = NÃO)');
  assert.equal(fab.ignoradosList?.[1].codProd, '28310');
  assert.equal(fab.ignoradosList?.[1].desc, 'STELLA ARTOIS PURE GOLD');
  assert.equal(fab.ignoradosList?.[1].fabrica, 'MACEIO');
  assert.equal(
    fab.fabMsg,
    '2 combinações da Malha foram ignoradas por não estarem na lista de SKUs ativos.'
  );
  assert.ok(!fab.fabMsg.includes('CORONA CERO LATA 350ML'));
  assert.ok(!fab.fabMsg.includes('STELLA ARTOIS PURE GOLD'));
});

test('processProducaoData parses production rows and sorts chronologically', () => {
  const rows = [
    { A: 'BR16', B: '', C: 'ITAPISSUMA', D: '18/12/2026', E: '982', F: '', G: '', H: '', I: '1500' },
    { A: 'BR16', B: '', C: 'ITAPISSUMA', D: '15/12/2026', E: '982', F: '', G: '', H: '', I: '1200' },
  ];
  const { prodMap } = processProducaoData(rows);
  assert.equal(prodMap['982|N:ITAPISSUMA'].length, 2);
  assert.equal(prodMap['982|N:ITAPISSUMA'][0].data, '15/12/2026');
  assert.equal(prodMap['982|B:BR16'][1].qtd, 1500);
});

test('Sell-In enrichment, aggregation, monthly grouping, and goal progress', () => {
  assert.equal(detectSellInFileKind([{ 'Fator Hecto': 0.144 }]), 'h');
  assert.equal(detectSellInFileKind([{ CATEGORIA: 'CERVEJA', COD: 982 }]), 'l');
  assert.equal(detectSellInFileKind([{ Qtde: 10, Nota: 123 }]), 'n');

  const hecto = { '982': { f: 0.144, pl: 100, d: 'SKOL 600ML', t: 'Core' } };
  const lista = {
    '982': {
      c: 'CERVEJA',
      m: 'Skol',
      s: 'PILSNER',
      gr: 'CORE',
      rt: 'RETORNÁVEL',
      e: '600ML',
      pl: 100,
    },
  };

  const notes = [
    enrichNote(
      { op: 251, dt: '2026-11-10', nf: 1, orig: 'ITAPISSUMA', cod: '982', desc: 'SKOL', un: 'CX', q: 100, v: 9000 },
      hecto,
      lista
    ),
    enrichNote(
      { op: 251, dt: '2026-12-05', nf: 2, orig: 'ITAPISSUMA', cod: '982', desc: 'SKOL', un: 'CX', q: 200, v: 18000 },
      hecto,
      lista
    ),
    enrichNote(
      { op: 251, dt: '2026-12-06', nf: 3, orig: 'ITAPISSUMA', cod: '999', desc: 'MESA', un: 'UN', q: 10, v: 500 },
      hecto,
      lista
    ),
  ];

  const agg = aggregateSellIn(notes);
  assert.ok(Math.abs(agg.totHl - 43.2) < 1e-6);
  assert.equal(agg.nfCount, 3);
  assert.equal(agg.noFactorItems.length, 1);
  assert.equal(agg.products[0].pt, 3); // 300 / 100

  const monthly = aggregateMonthly(notes);
  assert.equal(monthly.length, 2);
  assert.equal(monthly[0][0], '2026-11');
  assert.ok(Math.abs(monthly[1][1] - 28.8) < 1e-6);

  const metaReal = calcMetaReal(
    notes,
    { ...emptyRestrictions(), g: ['CERVEJA'] },
    { ini: '2026-12-01', fim: '2026-12-31' }
  );
  assert.ok(Math.abs(metaReal - 28.8) < 1e-6);

  const pInfo = getMetaPeriodInfo({ ini: '2026-12-01', fim: '2026-12-31' }, '2026-12-14');
  assert.equal(pInfo?.st, 'run');
  assert.equal(pInfo?.dec, 14);
  assert.equal(pInfo?.rem, 18);
});

test('getMetaChipOptions populates all 5 restriction dimensions from Lista de produto even without 03.02.37 notes', () => {
  const lista = {
    '982': {
      c: 'CERVEJA',
      m: 'Skol',
      s: 'PILSNER',
      gr: 'CORE',
      rt: 'RETORNÁVEL',
      e: '600ML',
      pl: 100,
    },
    '2010': {
      c: 'NAB',
      m: 'Guaraná',
      s: 'REFRIGERANTE',
      gr: 'SABORES',
      rt: 'DESCARTÁVEL',
      e: 'LATA 350ML',
      pl: 150,
    },
  };

  // Empty 03.02.37 notes: still populates all dimensions from Lista
  const allOpts = getMetaChipOptions({
    enrichedNotes: [],
    lista,
    restrictions: emptyRestrictions(),
  });
  assert.deepEqual(allOpts.g, ['CERVEJA', 'NAB']);
  assert.deepEqual(allOpts.s, ['PILSNER', 'REFRIGERANTE']);
  assert.deepEqual(allOpts.gr, ['CORE', 'SABORES']);
  assert.deepEqual(allOpts.rt, ['DESCARTÁVEL', 'RETORNÁVEL']);
  assert.deepEqual(allOpts.e, ['600ML', 'LATA 350ML']);

  // Cascading filter: selecting CERVEJA narrows dependent dimensions while preserving g choices
  const filteredOpts = getMetaChipOptions({
    enrichedNotes: [],
    lista,
    restrictions: { ...emptyRestrictions(), g: ['CERVEJA'] },
  });
  assert.deepEqual(filteredOpts.g, ['CERVEJA', 'NAB']);
  assert.deepEqual(filteredOpts.s, ['PILSNER']);
  assert.deepEqual(filteredOpts.gr, ['CORE']);
  assert.deepEqual(filteredOpts.rt, ['RETORNÁVEL']);
  assert.deepEqual(filteredOpts.e, ['600ML']);

  // Notes without 01.11 factor (f: null) also contribute dimensions when merged with Lista
  const unfactoredNote = enrichNote(
    { op: 251, dt: '2026-12-10', nf: 9, orig: 'BR16', cod: '3001', desc: 'BEATS', un: 'CX', q: 10, v: 500 },
    {},
    {
      '3001': {
        c: 'MATCH',
        m: 'Beats',
        s: 'RTD',
        gr: 'INOVAÇÃO',
        rt: 'DESCARTÁVEL',
        e: 'LONG NECK',
        pl: 120,
      },
    }
  );
  const mergedOpts = getMetaChipOptions({
    enrichedNotes: [unfactoredNote],
    lista,
    restrictions: emptyRestrictions(),
  });
  assert.deepEqual(mergedOpts.g, ['CERVEJA', 'MATCH', 'NAB']);
});

import {
  deleteReferenceReport,
  extractCad0111Rows,
  extractListaProdutosRows,
  loadReferenceReports,
  ReferenceStorageAdapter,
  saveReferenceReport,
} from './referenceStorage';
import { SavedReferenceKind, SavedReferenceReport } from '../types/dashboard';

test('extractCad0111Rows and extractListaProdutosRows validate workbooks and reject mismatched files', () => {
  const wbCad = {
    Outras: [{ foo: 'bar' }],
    '01.11': [
      { ' Código ': '982', ' Descrição ': 'SKOL 600ML', 'Fator Hecto': 0.144, 'Caixas Pallet': 100 },
      { ' Código ': '', ' Descrição ': '', 'Fator Hecto': '', 'Caixas Pallet': '' },
    ],
  };
  const cadRows = extractCad0111Rows(wbCad);
  assert.equal(cadRows.length, 1);
  assert.equal(cadRows[0]['Código'], '982');
  assert.equal(cadRows[0]['Fator Hecto'], 0.144);

  const wbLista = {
    Planilha1: [
      { ' COD ': '982', PRODUTO: 'SKOL 600ML', CATEGORIA: 'CERVEJA', 'DIAS MIN': 6, ATIVO: 'SIM' },
    ],
  };
  const listaRows = extractListaProdutosRows(wbLista);
  assert.equal(listaRows.length, 1);
  assert.equal(listaRows[0]['COD'], '982');

  assert.throws(() => extractCad0111Rows(wbLista), /01\.11/);
  assert.throws(() => extractListaProdutosRows(wbCad), /Lista de produto/);
});

test('saveReferenceReport, loadReferenceReports, and deleteReferenceReport persist across sessions', async () => {
  const store = new Map<SavedReferenceKind, SavedReferenceReport>();
  const mockAdapter: ReferenceStorageAdapter = {
    async getItem(kind) {
      return store.get(kind) ?? null;
    },
    async setItem(report) {
      store.set(report.kind, report);
    },
    async removeItem(kind) {
      store.delete(kind);
    },
  };

  await saveReferenceReport(
    {
      kind: 'lista',
      fileName: 'lista_skus.xlsx',
      updatedAt: '2026-12-14T09:00:00.000Z',
      rowCount: 1,
      rows: [{ COD: '982', PRODUTO: 'SKOL 600ML', CATEGORIA: 'CERVEJA', ATIVO: 'SIM' }],
    },
    mockAdapter
  );
  await saveReferenceReport(
    {
      kind: 'cad0111',
      fileName: '01_11.xlsx',
      updatedAt: '2026-12-14T09:01:00.000Z',
      rowCount: 1,
      rows: [{ Código: '982', 'Fator Hecto': 0.144, 'Caixas Pallet': 100 }],
    },
    mockAdapter
  );

  const loaded = await loadReferenceReports(mockAdapter);
  assert.equal(loaded.lista?.fileName, 'lista_skus.xlsx');
  assert.equal(loaded.cad0111?.fileName, '01_11.xlsx');

  await deleteReferenceReport('lista', mockAdapter);
  const afterDelete = await loadReferenceReports(mockAdapter);
  assert.equal(afterDelete.lista, null);
  assert.equal(afterDelete.cad0111?.rowCount, 1);
});

import {
  buildToosCsv,
  calcToosRow,
  processToosData,
  toosParseDisp,
} from './toosProcessor';

test('toosParseDisp extracts boxes before slash and clamps negatives to zero', () => {
  assert.equal(toosParseDisp('1.167/04'), 1167);
  assert.equal(toosParseDisp('95/01-'), 0);
  assert.equal(toosParseDisp('-25'), 0);
  assert.equal(toosParseDisp(''), 0);
});

test('processToosData and calcToosRow preserve exact TOOS formulas and filters', () => {
  const lista = [
    { COD: '982', PRODUTO: 'SKOL 600ML', ATIVO: 'SIM', 'DISP MKTPLACE': 'NÃO', 'CESTA STOCK OUT 2026': 'SIM' },
    { COD: '1045', PRODUTO: 'BRAHMA 350ML', ATIVO: 'SIM', 'DISP MKTPLACE': 'NÃO', 'CESTA STOCK OUT 2026': 'NÃO' },
    { COD: '3018', PRODUTO: 'MKT ITEM', ATIVO: 'SIM', 'DISP MKTPLACE': 'SIM', 'CESTA STOCK OUT 2026': 'NÃO' },
    { COD: '9999', PRODUTO: 'INATIVO', ATIVO: 'NÃO', 'DISP MKTPLACE': 'NÃO', 'CESTA STOCK OUT 2026': 'NÃO' },
  ];
  const cad0111 = [
    { Código: '982', 'Código Produto SAP': '900982', 'Caixas Pallet': 100, 'Fator Hecto': 0.144 },
    { Código: '1045', 'Código Produto SAP': '901045', 'Caixas Pallet': 140, 'Fator Hecto': 0.042 },
  ];
  const estoque = [
    { Produto: '982', Disponivel: '120/03', Unidade: 'CX' },
    { Produto: '1045', Disponivel: '200/00', Unidade: 'CX' },
  ];
  const saida = [
    { CodigoProduto: '982', Saida: 20 },
    { CodigoProduto: '1045', Saida: 50 },
  ];
  const demanda = [
    { SKU: '900982/01', 'PE Min (Hl)': 20, Demanda: 10 },
    { SKU: '901045/01', 'PE Min (Hl)': 12, Demanda: 4 },
  ];

  const base = processToosData({ lista, cad0111, estoque, saida, demanda });
  assert.equal(base.length, 2); // excludes MKT ITEM and INATIVO

  const r982 = calcToosRow(base[0], {});
  // saldo = 120 - 20 = 100 cx; saldoHl = 100 * 0.144 = 14.4; cesta -> dem = PE Min = 20
  // falta = 20 - 14.4 = 5.6; toos = 5.6 + 2 = 7.6 HL; toosCx = ceil(7.6 / 0.144) = 53
  assert.equal(r982.cesta, true);
  assert.equal(r982.saldo, 100);
  assert.ok(Math.abs(r982.saldoHl - 14.4) < 1e-6);
  assert.equal(r982.dem, 20);
  assert.ok(Math.abs(r982.falta - 5.6) < 1e-6);
  assert.ok(Math.abs(r982.toos - 7.6) < 1e-6);
  assert.equal(r982.toosCx, 53);
  assert.equal(r982.st, 'ressuprimento');

  const r1045 = calcToosRow(base[1], {});
  // saldo = 200 - 50 = 150 cx; saldoHl = 150 * 0.042 = 6.3; fora da cesta -> dem = 4 * 1.5 = 6.0
  // falta = 0; toos = 0; st = ok
  assert.equal(r1045.cesta, false);
  assert.equal(r1045.dem, 6);
  assert.equal(r1045.falta, 0);
  assert.equal(r1045.toos, 0);
  assert.equal(r1045.st, 'ok');

  const r1045Override = calcToosRow(base[1], { 1045: '10' });
  assert.equal(r1045Override.st, 'ressuprimento');
  assert.ok(Math.abs(r1045Override.toos - (10 - 6.3 + 2)) < 1e-6);

  const csv = buildToosCsv([r982, r1045]);
  assert.ok(csv.startsWith('\uFEFFCódigo;Descrição;'));
  assert.ok(csv.includes('"SKOL 600ML"'));
});

test('calcToosRow and buildToosCsv recover cleanly after JSON roundtrip of NaN fields', () => {
  const baseNoDem = processToosData({
    lista: [{ COD: '777', PRODUTO: 'ITEM SEM DEMANDA', ATIVO: 'SIM', 'DISP MKTPLACE': 'NAO' }],
    cad0111: [{ Código: '777', 'Fator Hecto': 0.12, 'Caixas Pallet': 80 }],
    estoque: [{ Produto: '777', Disponivel: '50/0', Unidade: 'CX' }],
    saida: [{ CodigoProduto: '777', Saida: 10 }],
  });
  // Simulate Express JSON roundtrip (NaN becomes null)
  const serialized = JSON.parse(JSON.stringify(baseNoDem));
  assert.equal(serialized[0].auto, null);

  const computed = calcToosRow(serialized[0], {});
  assert.equal(computed.st, 'sem demanda');
  assert.ok(Number.isNaN(computed.auto));
  assert.ok(Number.isNaN(computed.dem));
  assert.ok(Number.isNaN(computed.toos));

  const csv = buildToosCsv([computed]);
  assert.ok(csv.includes('"ITEM SEM DEMANDA"'));
  assert.ok(csv.includes('"sem demanda"'));
});

test('parseHectoRows reads Caixas Pallet from Column V in 01.11 and calculates PL = 22880 / 286 = 80', () => {
  // Construct a row with 22 columns (A to V), where Column V has 286
  const row0111: Record<string, unknown> = {
    Código: '34608',
    Descrição: 'SKOL LATA 350ML SH C/12 NPAL MULTIPACK',
    'Tipo Marca': 'Core',
    'Fator Hecto': 0.042,
  };
  // Add columns up to index 21 (Coluna V)
  for (let i = 4; i < 21; i++) {
    row0111[`Col_${i}`] = `val_${i}`;
  }
  // Coluna V (index 21) with Caixas Pallet = 286
  row0111['Caixas Pallet'] = '286';

  const hecto = parseHectoRows([row0111]);
  assert.equal(hecto['34608'].pl, 286);
  assert.equal(hecto['34608'].f, 0.042);

  const note = enrichNote(
    {
      op: 251,
      dt: '2026-12-01',
      nf: 1001,
      orig: 'ITAPISSUMA',
      cod: '34608',
      desc: 'SKOL LATA 350ML SH C/12 NPAL MULTIPACK',
      un: 'CX',
      q: 22880,
      v: 200000,
    },
    hecto,
    {}
  );
  assert.equal(note.pl, 286);

  const agg = aggregateSellIn([note]);
  assert.equal(agg.products.length, 1);
  const p = agg.products[0];
  assert.equal(p.q, 22880);
  assert.equal(p.pl, 286);
  // 22880 / 286 = 80 paletes!
  assert.equal(p.pt, 80);
});

