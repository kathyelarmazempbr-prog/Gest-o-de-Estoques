import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SkuItem } from '../types/dashboard';
import { parseCsvToArray } from './formatters';
import { parseHectoRows } from './sellInProcessor';
import {
  buildAtlasPalletDivisorMap,
  buildSkuLookupMap,
  canonicalFactoryKey,
  cleanOrderNumber,
  convertAtlasOrderItemsToLoadItems,
  createEmptyLoad,
  createNewPuxadaDocument,
  DEFAULT_PUXADA_REGUA,
  formatShortWeekdayDateBR,
  getAssignedOrderTokens,
  getOrderDistinctRemessas,
  isAtlasOrderInAnyCarga,
  isItemMarkedInFactory,
  lookupSkuByCode,
  normalizePlate,
  parsePuxadaDateToIso,
  parsePuxadaReportRows,
  resolveCanonicalFactory,
  resolveLoadItemMetrics,
  summarizePuxadaConferencia,
} from './puxadaProcessor';

function makeMockSku(partial: Partial<SkuItem> & { sku: string; produto: string }): SkuItem {
  return {
    codS4: `90${partial.sku}`,
    embalagem: 'GARRAFA 600ML',
    marketplace: 'NÃO',
    marca: 'BRAHMA',
    grupo: 'CORE',
    categoria: 'CERVEJA',
    cestaStockOut: 'SIM',
    disponivel: 500,
    paletes: 5,
    hecto: 72,
    vendaTotal: 2000,
    vendaMedia: 200,
    vendaMediaBruta: 200,
    entregaDia: 100,
    diasEst: 2.5,
    saidaDia: 150,
    trans: 0,
    saldoFinal: 500,
    min: 5,
    max: 18,
    sugestaoPuxada: 10,
    status: 'OUT',
    abc: 'A',
    abcAcum: 50,
    cxPallet: 42,
    fatorHecto: 0.072,
    custo: 80,
    valorDisp: 40000,
    valorVendaDia: 16000,
    pctValor: 50,
    necessidadeCx: 500,
    ...partial,
  };
}

test('cleanOrderNumber, normalizePlate, and formatShortWeekdayDateBR work accurately', () => {
  assert.equal(cleanOrderNumber("'01036580261216165328"), '01036580261216165328');
  assert.equal(normalizePlate(' qft 5743 '), 'QFT5743');
  assert.equal(formatShortWeekdayDateBR('2026-12-16'), 'qua 16/12');
  assert.equal(formatShortWeekdayDateBR('2026-12-17'), 'qui 17/12');
});

test('parsePuxadaDateToIso parses BR, ISO, Date, and Excel serial dates', () => {
  assert.equal(parsePuxadaDateToIso('18/12/2026'), '2026-12-18');
  assert.equal(parsePuxadaDateToIso('2026-12-20'), '2026-12-20');
  assert.equal(parsePuxadaDateToIso(new Date('2026-12-19T00:00:00Z')), '2026-12-19');
  assert.equal(parsePuxadaDateToIso(''), '');
});

test('parsePuxadaReportRows accurately parses sample listagem_pedidos CSV and converts marked items into a PuxadaDocument', () => {
  const csvPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/listagem_pedidos_17_12_2026_6980f45e.csv'
  );
  const rawCsv = fs.readFileSync(csvPath, 'utf-8');
  const rows = parseCsvToArray(rawCsv);
  const orders = parsePuxadaReportRows(rows);

  assert.equal(orders.length, 1);
  const order = orders[0];
  assert.equal(order.pedido, '01036580261216165328');
  assert.equal(order.itensMarcadosCount, 3);
  assert.equal(isItemMarkedInFactory(order.itens[0]), true);

  const markedOnly = convertAtlasOrderItemsToLoadItems(order, true);
  assert.equal(markedOnly.length, 3);
  assert.equal(markedOnly[0].caixas, 90);
  assert.equal(markedOnly[0].pedido, '3217757236');

  const allItems = convertAtlasOrderItemsToLoadItems(order, false);
  assert.equal(allItems.length, 7);

  const doc = createNewPuxadaDocument(44, 'Guarabira', order, true);
  assert.equal(doc.numero, 44);
  assert.equal(doc.cargas.length, 1);
  assert.equal(doc.cargas[0].placa, '');
  assert.equal(doc.cargas[0].motorista, '');
  assert.equal(doc.cargas[0].dataSaida, '2026-12-18');
  assert.equal(doc.cargas[0].itens.length, 3);
  assert.equal(getOrderDistinctRemessas(order), '3217757236');
  assert.equal(isAtlasOrderInAnyCarga(order, getAssignedOrderTokens([])), false);
  assert.equal(isAtlasOrderInAnyCarga(order, getAssignedOrderTokens([doc])), true);
});

test('resolveLoadItemMetrics and summarizePuxadaConferencia compute Estoque Depois, Régua buckets, HL por cesta, and Vasilhames', () => {
  const skuMap = buildSkuLookupMap([
    makeMockSku({
      sku: '25460',
      produto: 'ORIGINAL 600ML',
      embalagem: 'GARRAFA 600ML',
      categoria: 'CERVEJA',
      disponivel: 707,
      vendaMedia: 170,
      cxPallet: 84,
      fatorHecto: 0.072,
    }),
    makeMockSku({
      sku: '132019',
      produto: 'BRAHMA CHOPP GFA VD 300ML CX C/23',
      embalagem: 'GARRAFA 300ML',
      categoria: 'CERVEJA',
      disponivel: 3,
      vendaMedia: 221,
      cxPallet: 90,
      fatorHecto: 0.069,
    }),
    makeMockSku({
      sku: '23192',
      produto: 'GUARANA CHP ANTARCTICA PET 2L CAIXA C/6',
      embalagem: 'PET 2L',
      categoria: 'NAB',
      disponivel: 1616,
      vendaMedia: 326,
      cxPallet: 100,
      fatorHecto: 0.12,
    }),
    makeMockSku({
      sku: '38345',
      produto: 'BEATS PINK LEMONADE LT 269ML',
      embalagem: 'LATA 269ML',
      categoria: 'MATCH',
      disponivel: 0,
      vendaMedia: 8.7,
      cxPallet: 520,
      fatorHecto: 0.0215,
    }),
  ]);

  // 25460: (707 + 168) / 170 = 5.147 -> na_regua (min 5, max 18)
  const m1 = resolveLoadItemMetrics(
    { id: '1', codProduto: '25460', produto: 'ORIGINAL 600ML', caixas: 168, pedido: '3216707452' },
    skuMap,
    DEFAULT_PUXADA_REGUA
  );
  assert.equal(m1.reguaStatus, 'na_regua');
  assert.ok(m1.diasDepois !== null && Math.abs(m1.diasDepois - 5.147) < 0.01);
  assert.equal(m1.paletes, 2);

  // 132019: (3 + 180) / 221 = 0.828 -> curto (< 5)
  const m2 = resolveLoadItemMetrics(
    { id: '2', codProduto: '132019', produto: 'BRAHMA 300ML', caixas: 180, pedido: '3216707452' },
    skuMap,
    DEFAULT_PUXADA_REGUA
  );
  assert.equal(m2.reguaStatus, 'curto');

  // 38345: (0 + 520) / 8.7 = 59.77 -> acima (> 18), sobraCaixas = round(520 - 18*8.7) = 363
  const m3 = resolveLoadItemMetrics(
    { id: '3', codProduto: '38345', produto: 'BEATS PINK', caixas: 520, pedido: '3216707452' },
    skuMap,
    DEFAULT_PUXADA_REGUA
  );
  assert.equal(m3.reguaStatus, 'acima');
  assert.equal(m3.sobraCaixas, 363);

  const doc = createNewPuxadaDocument(44, 'Guarabira');
  assert.equal(doc.cargas.length, 0);
  const load = createEmptyLoad(1);
  load.itens = [
    { id: '1', codProduto: '25460', produto: 'ORIGINAL 600ML', caixas: 168, pedido: '1' },
    { id: '2', codProduto: '132019', produto: 'BRAHMA 300ML', caixas: 180, pedido: '1' },
    { id: '3', codProduto: '23192', produto: 'GUARANA 2L', caixas: 600, pedido: '1' },
    { id: '4', codProduto: '38345', produto: 'BEATS PINK', caixas: 520, pedido: '1' },
  ];
  doc.cargas.push(load);

  const summary = summarizePuxadaConferencia(doc, skuMap);
  assert.equal(summary.totalCargas, 1);
  assert.equal(summary.totalProdutos, 4);
  assert.equal(summary.totalCaixas, 1468);
  assert.equal(summary.reguaCounts.naRegua, 2); // 25460 + 23192 ((1616+600)/326 = 6.79)
  assert.equal(summary.reguaCounts.curto, 1);
  assert.equal(summary.reguaCounts.acima, 1);
  assert.ok(summary.hlPorCesta.some((b) => b.label === 'Cerveja Total'));
  assert.ok(summary.hlPorCesta.some((b) => b.label === 'NAB Total'));
  assert.ok(summary.hlPorCesta.some((b) => b.label === 'Match'));
  assert.equal(summary.vasilhames.length, 2); // ORIGINAL 600ML and BRAHMA 300ML
});

test('canonicalFactoryKey and resolveCanonicalFactory unify Pernambuco variants', () => {
  assert.equal(canonicalFactoryKey('950 - F. Pernambuco'), 'PERNAMBUCO');
  assert.equal(canonicalFactoryKey('F. PERNAMBUCO'), 'PERNAMBUCO');
  assert.equal(canonicalFactoryKey('Pernambuco'), 'PERNAMBUCO');

  const fabricaStub = {
    dadosFab: [],
    fabOrigens: [
      { cod: 'BR16', nome: 'F. PERNAMBUCO' },
      { cod: 'BR32', nome: 'F. CAMACARI' },
    ],
    fabMapC: {},
    fabSkuInfo: {},
    fabRowMap: {},
    fabMsg: '',
    ignoradosList: [],
  };
  assert.equal(resolveCanonicalFactory('950 - F. Pernambuco', fabricaStub), 'F. PERNAMBUCO');
  assert.equal(resolveCanonicalFactory('Pernambuco', fabricaStub), 'F. PERNAMBUCO');
});

test('S4 code in Atlas resolves to normal COD and divides Caixas by Column V of 01.11 for exact pallet count', () => {
  const csvPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/listagem_pedidos_17_12_2026_6980f45e.csv'
  );
  const rawCsv = fs.readFileSync(csvPath, 'utf-8');
  const orders = parsePuxadaReportRows(parseCsvToArray(rawCsv));
  const order = orders[0];

  const build0111Row = (cod: string, fator: number, earlierCxPal: number, colVVal: number) => {
    const row: Record<string, unknown> = {
      Código: cod,
      Descrição: `PROD ${cod}`,
      'Tipo Marca': 'Core',
      'Fator Hecto': fator,
      'Caixas Pallet': earlierCxPal,
    };
    for (let i = 5; i < 21; i++) {
      row[`Col_${i}`] = '';
    }
    row['Unid/Pallet Coluna V'] = colVVal;
    return row;
  };

  const hecto = parseHectoRows([
    build0111Row('29580', 0.072, 84, 42), // Stella 600ml -> Coluna V = 42
    build0111Row('11022', 0.072, 84, 42), // Antarctica 600ml -> Coluna V = 42
    build0111Row('10490', 0.069, 90, 90), // Brahma 300ml -> Coluna V = 90
    build0111Row('30001', 0.072, 84, 42), // Original 600ml -> Coluna V = 42
    build0111Row('30002', 0.072, 84, 42), // Brahma Chopp 600ml -> Coluna V = 42
    build0111Row('30003', 0.12, 84, 84),  // Guarana 1L -> Coluna V = 84
    build0111Row('30004', 0.05676, 220, 220), // Skol 473ml -> Coluna V = 220
  ]);

  assert.equal(hecto['29580'].colV, 42);
  assert.equal(hecto['29580'].pl, 84); // Sell-In pl preserved

  const skuMap = buildSkuLookupMap([
    makeMockSku({ sku: '29580', codS4: '338574', produto: 'STELLA ARTOIS PURE GOLD 600ML', cxPallet: 84, fatorHecto: 0.072, disponivel: 6, vendaMedia: 38.3 }),
    makeMockSku({ sku: '11022', codS4: '0025387', produto: 'ANTARCTICA PILSEN 600ML', cxPallet: 84, fatorHecto: 0.072, disponivel: 802, vendaMedia: 442.5 }),
    makeMockSku({ sku: '10490', codS4: '132019', produto: 'BRAHMA CHOPP GFA VD 300ML CX C/23', embalagem: 'GARRAFA 300ML', cxPallet: 90, fatorHecto: 0.069, disponivel: 3, vendaMedia: 337.8 }),
    makeMockSku({ sku: '30001', codS4: '25460', produto: 'ORIGINAL 600ML', cxPallet: 84, fatorHecto: 0.072, disponivel: 706, vendaMedia: 173.1 }),
    makeMockSku({ sku: '30002', codS4: '9886', produto: 'BRAHMA CHOPP 600ML', cxPallet: 84, fatorHecto: 0.072, disponivel: 257, vendaMedia: 187.1 }),
    makeMockSku({ sku: '30003', codS4: '23192', produto: 'GUARANA CHP ANTARCTICA PET 1L CAIXA C/12', embalagem: 'PET 1L', cxPallet: 84, fatorHecto: 0.12, disponivel: 677, vendaMedia: 104.8 }),
    makeMockSku({ sku: '30004', codS4: '201640', produto: 'SKOL LT 473ML SH C/12 NPAL MULTPACK 12', embalagem: 'LATA 473ML', cxPallet: 220, fatorHecto: 0.05676, disponivel: 1760, vendaMedia: 308.8 }),
  ]);

  assert.equal(lookupSkuByCode(skuMap, '25387')?.sku, '11022');

  const items = convertAtlasOrderItemsToLoadItems(order, false, skuMap, hecto);
  assert.equal(items.length, 7);

  const byCod = new Map(items.map((i) => [i.codProduto, i]));
  assert.equal(byCod.get('10490')?.caixas, 540);
  assert.equal(resolveLoadItemMetrics(byCod.get('10490')!, skuMap, DEFAULT_PUXADA_REGUA, hecto).paletes, 6);

  const markedItems = convertAtlasOrderItemsToLoadItems(order, true, skuMap, hecto);
  assert.equal(markedItems.length, 3);
  const marked10490 = markedItems.find((i) => i.codProduto === '10490');
  assert.equal(marked10490?.caixas, 90);
  assert.equal(resolveLoadItemMetrics(marked10490!, skuMap, DEFAULT_PUXADA_REGUA, hecto).paletes, 1);

  assert.equal(byCod.get('29580')?.caixas, 42);
  assert.equal(resolveLoadItemMetrics(byCod.get('29580')!, skuMap, DEFAULT_PUXADA_REGUA, hecto).paletes, 1);

  assert.equal(byCod.get('11022')?.caixas, 42);
  assert.equal(resolveLoadItemMetrics(byCod.get('11022')!, skuMap, DEFAULT_PUXADA_REGUA, hecto).paletes, 1);

  assert.equal(byCod.get('30001')?.caixas, 336);
  assert.equal(resolveLoadItemMetrics(byCod.get('30001')!, skuMap, DEFAULT_PUXADA_REGUA, hecto).paletes, 8);

  assert.equal(byCod.get('30002')?.caixas, 168);
  assert.equal(resolveLoadItemMetrics(byCod.get('30002')!, skuMap, DEFAULT_PUXADA_REGUA, hecto).paletes, 4);

  assert.equal(byCod.get('30003')?.caixas, 336);
  assert.equal(resolveLoadItemMetrics(byCod.get('30003')!, skuMap, DEFAULT_PUXADA_REGUA, hecto).paletes, 4);

  assert.equal(byCod.get('30004')?.caixas, 880);
  assert.equal(resolveLoadItemMetrics(byCod.get('30004')!, skuMap, DEFAULT_PUXADA_REGUA, hecto).paletes, 4);
});

test('Atlas Column T (Qtde Pallets - Item) resolves exact pallets even when hecto lacks colV and fixes existing saved loads', () => {
  const csvPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/listagem_pedidos_17_12_2026_6980f45e.csv'
  );
  const rawCsv = fs.readFileSync(csvPath, 'utf-8');
  const orders = parsePuxadaReportRows(parseCsvToArray(rawCsv));
  const order = orders[0];

  const skuMap = buildSkuLookupMap([
    makeMockSku({ sku: '29580', codS4: '338574', produto: 'STELLA ARTOIS PURE GOLD 600ML', cxPallet: 84, fatorHecto: 0.072 }),
    makeMockSku({ sku: '11022', codS4: '25387', produto: 'ANTARCTICA PILSEN 600ML', cxPallet: 84, fatorHecto: 0.072 }),
    makeMockSku({ sku: '10490', codS4: '132019', produto: 'BRAHMA CHOPP GFA VD 300ML CX C/23', embalagem: 'GARRAFA 300ML', cxPallet: 90, fatorHecto: 0.069 }),
    makeMockSku({ sku: '30001', codS4: '25460', produto: 'ORIGINAL 600ML', cxPallet: 84, fatorHecto: 0.072 }),
    makeMockSku({ sku: '30002', codS4: '9886', produto: 'BRAHMA CHOPP 600ML', cxPallet: 84, fatorHecto: 0.072 }),
    makeMockSku({ sku: '30003', codS4: '23192', produto: 'GUARANA CHP ANTARCTICA PET 1L CAIXA C/12', embalagem: 'PET 1L', cxPallet: 84, fatorHecto: 0.12 }),
    makeMockSku({ sku: '30004', codS4: '201640', produto: 'SKOL LT 473ML SH C/12 NPAL MULTPACK 12', embalagem: 'LATA 473ML', cxPallet: 220, fatorHecto: 0.05676 }),
  ]);

  // Simulate Firestore hecto without colV (pl=84 for 600ml)
  const items = convertAtlasOrderItemsToLoadItems(order, false, skuMap, undefined);
  const byCod = new Map(items.map((i) => [i.codProduto, i]));

  assert.equal(resolveLoadItemMetrics(byCod.get('10490')!, skuMap, DEFAULT_PUXADA_REGUA).paletes, 6);
  assert.equal(resolveLoadItemMetrics(byCod.get('29580')!, skuMap, DEFAULT_PUXADA_REGUA).paletes, 1);
  assert.equal(resolveLoadItemMetrics(byCod.get('11022')!, skuMap, DEFAULT_PUXADA_REGUA).paletes, 1);
  assert.equal(resolveLoadItemMetrics(byCod.get('30002')!, skuMap, DEFAULT_PUXADA_REGUA).paletes, 4);
  assert.equal(resolveLoadItemMetrics(byCod.get('30003')!, skuMap, DEFAULT_PUXADA_REGUA).paletes, 4);
  assert.equal(resolveLoadItemMetrics(byCod.get('30004')!, skuMap, DEFAULT_PUXADA_REGUA).paletes, 4);
  assert.equal(resolveLoadItemMetrics(byCod.get('30001')!, skuMap, DEFAULT_PUXADA_REGUA).paletes, 8);

  // Retroactively fix legacy saved load items (no cxPalletAtlas persisted) via buildAtlasPalletDivisorMap
  const atlasDivisors = buildAtlasPalletDivisorMap(orders, skuMap);
  const legacyItems = [
    { id: '1', codProduto: '10490', produto: 'BRAHMA 300', caixas: 90, pedido: '3217757236' },
    { id: '2', codProduto: '29580', produto: 'STELLA 600', caixas: 42, pedido: '3217757236' },
    { id: '3', codProduto: '11022', produto: 'ANTARCTICA 600', caixas: 42, pedido: '3217757236' },
    { id: '4', codProduto: '30001', produto: 'ORIGINAL 600', caixas: 336, pedido: '3217757236' },
    { id: '5', codProduto: '30002', produto: 'BRAHMA 600', caixas: 168, pedido: '3217757236' },
    { id: '6', codProduto: '30003', produto: 'GUARANA 1L', caixas: 336, pedido: '3217757236' },
    { id: '7', codProduto: '30004', produto: 'SKOL 473', caixas: 880, pedido: '3217757236' },
  ];
  assert.deepEqual(
    legacyItems.map(
      (it) => resolveLoadItemMetrics(it, skuMap, DEFAULT_PUXADA_REGUA, undefined, atlasDivisors).paletes
    ),
    [1, 1, 1, 8, 4, 4, 4]
  );
});



