import {
  AbcClass,
  CddStockCell,
  FabricaIgnoradoItem,
  FabricaItem,
  FabricaOrigem,
  FabricaProcessed,
  FabricaSkuInfo,
  ProductionEntry,
  SkuItem,
  StockStatus,
} from '../types/dashboard';
import {
  acharColuna,
  acharColunaExata,
  chave,
  diasUteisAteHoje,
  limparNome,
  normFab,
  normText,
  numeroBR,
} from './formatters';

export const DESTINO_MALHA = 'guarabira';

export interface StockInputPayload {
  produtos: Record<string, unknown>[];
  estoque: Record<string, unknown>[];
  vendas: Record<string, unknown>[];
  saida: Record<string, unknown>[];
  transito: Record<string, unknown>[];
  cadProdutos: Record<string, unknown>[];
  entregaDiaMap: Map<string, number>;
  custoRaw?: unknown[][];
  diasUteis?: number;
}

export function calculateAbcCurve(items: SkuItem[]): SkuItem[] {
  const totalVM = items.reduce((s, x) => s + x.vendaMediaBruta, 0);
  let acum = 0;
  const sorted = [...items].sort((a, b) => b.vendaMediaBruta - a.vendaMediaBruta);
  sorted.forEach((x) => {
    if (x.vendaMediaBruta <= 0 || totalVM <= 0) {
      x.abc = 'C';
      x.abcAcum = 100;
      return;
    }
    const antes = acum / totalVM;
    acum += x.vendaMediaBruta;
    x.abcAcum = (acum / totalVM) * 100;
    x.abc = (antes < 0.8 ? 'A' : antes < 0.95 ? 'B' : 'C') as AbcClass;
  });
  return items;
}

export function processStockData(payload: StockInputPayload): SkuItem[] {
  const {
    produtos,
    estoque,
    vendas,
    saida,
    transito,
    cadProdutos,
    entregaDiaMap,
    custoRaw,
  } = payload;

  if (!produtos.length || !cadProdutos.length) return [];

  const cad0 = cadProdutos[0];
  const cadCod = acharColuna(cad0, ['Código', 'Codigo', 'COD']);
  const cadDesc = acharColuna(cad0, ['Descrição', 'Descricao']);
  const cadCxPallet = acharColuna(cad0, ['Caixas Pallet', 'Caixa Pallet', 'Cx Pallet']);
  const cadFatorHecto = acharColunaExata(cad0, 'Fator Hecto');
  const cadEmbalagem = acharColuna(cad0, ['Embalagem', 'EMBALAGEM']);
  const cadMktplace = acharColuna(cad0, [
    'DISP MKTPLACE',
    'Disp Mktplace',
    'DISPONIVEL MARKTPLACE',
    'Marketplace',
    'Disp Marketplace',
    'Disp. Marketplace',
    'DISP MARKTPLACE',
    'DISP MARKT',
  ]);
  const cadMarca = acharColuna(cad0, ['Marca', 'MARCA']);
  const cadGrupo = acharColuna(cad0, ['Grupo', 'GRUPO']);
  const cadCategoria = acharColuna(cad0, ['Categoria', 'CATEGORIA']);
  const cadAtivo = acharColuna(cad0, ['Ativo', 'ATIVO', 'Status Ativo', 'Status']);

  const mapCad = new Map<
    string,
    {
      desc: unknown;
      cxPallet: number;
      fatorHecto: number;
      embalagem: string;
      marketplace: string;
      marca: string;
      grupo: string;
      categoria: string;
      ativo: string;
    }
  >();

  cadProdutos.forEach((r) => {
    const k = cadCod ? chave(r[cadCod]) : '';
    if (k) {
      mapCad.set(k, {
        desc: cadDesc ? r[cadDesc] : '',
        cxPallet: cadCxPallet ? numeroBR(r[cadCxPallet]) : 0,
        fatorHecto: cadFatorHecto ? numeroBR(r[cadFatorHecto]) : 0,
        embalagem: cadEmbalagem ? limparNome(r[cadEmbalagem]) : '',
        marketplace: cadMktplace ? limparNome(r[cadMktplace]) : '',
        marca: cadMarca ? limparNome(r[cadMarca]) : '',
        grupo: cadGrupo ? limparNome(r[cadGrupo]) : '',
        categoria: cadCategoria ? limparNome(r[cadCategoria]) : '',
        ativo: cadAtivo ? limparNome(r[cadAtivo]) : '',
      });
    }
  });

  const p0 = produtos[0];
  const pcod = acharColuna(p0, ['COD', 'Código', 'Cod']);
  const pnome = acharColuna(p0, ['PRODUTO', 'Descrição']);
  const pCodS4 = acharColuna(p0, ['COD S4', 'Cod S4', 'Código S4', 'Codigo S4']);
  const pcat = acharColuna(p0, ['CATEGORIA', 'Categoria']);
  const pmin = acharColuna(p0, ['DIAS MIN', 'Dias Min']);
  const pmax = acharColuna(p0, ['DIAS MAX', 'Dias Max']);
  const pativo = acharColuna(p0, ['ATIVO', 'Ativo', 'Status Ativo']);
  const pEmb = acharColuna(p0, ['Embalagem', 'EMBALAGEM']);
  const pMkt = acharColuna(p0, [
    'DISP MKTPLACE',
    'Disp Mktplace',
    'DISPONIVEL MARKTPLACE',
    'Marketplace',
    'Disp Marketplace',
    'Disp. Marketplace',
    'DISP MARKTPLACE',
    'DISP MARKT',
  ]);
  const pMarca = acharColuna(p0, ['Marca', 'MARCA']);
  const pGrupo = acharColuna(p0, ['Grupo', 'GRUPO']);
  const pCestaStockOut = acharColuna(p0, [
    'CESTA STOCK OUT',
    'Cesta Stock Out',
    'STOCK OUT',
    'CESTA',
  ]);

  const e0 = estoque[0];
  const v0 = vendas[0];
  const s0 = saida[0];
  const t0 = transito[0];

  const ecod = e0 ? acharColuna(e0, ['Produto', 'Cod', 'COD']) : null;
  const edisp = e0 ? acharColuna(e0, ['Disponivel', 'Disponível']) : null;
  const vcod = v0 ? acharColuna(v0, ['Cod.Produto', 'COD', 'Código']) : null;
  const vqtd = v0 ? acharColuna(v0, ['Quantidade', 'Qtd']) : null;
  const scod = s0 ? acharColuna(s0, ['CodigoProduto', 'Cod', 'COD']) : null;
  const sqtd = s0 ? acharColuna(s0, ['Saida', 'Saidas', 'Saídas']) : null;
  const tcod = t0 ? acharColuna(t0, ['COD', 'Cod', 'Código']) : null;
  const tqty = t0 ? acharColuna(t0, ['QTDE', 'Quantidade', 'Qtd']) : null;
  const tcons = t0 ? acharColuna(t0, ['CONSIDERAR', 'Considerar']) : null;

  const diasUteis = payload.diasUteis ?? diasUteisAteHoje();
  const mapEst = new Map<string, number>();
  const mapVen = new Map<string, number>();
  const mapSai = new Map<string, number>();
  const mapTra = new Map<string, number>();
  const mapCus = new Map<string, number>();

  if (ecod && edisp) {
    estoque.forEach((r) => {
      const k = chave(r[ecod]);
      if (k) mapEst.set(k, numeroBR(r[edisp]));
    });
  }

  if (vcod && vqtd) {
    vendas.forEach((r) => {
      const k = chave(r[vcod]);
      if (k) mapVen.set(k, (mapVen.get(k) || 0) + numeroBR(r[vqtd]));
    });
  }

  if (scod && sqtd) {
    saida.forEach((r) => {
      const k = chave(r[scod]);
      if (k) mapSai.set(k, (mapSai.get(k) || 0) + numeroBR(r[sqtd]));
    });
  }

  if (tcod && tqty) {
    transito.forEach((r) => {
      const cons = tcons ? String(r[tcons] ?? '').trim().toUpperCase() : '';
      const k = chave(r[tcod]);
      if (k && (!tcons || cons === 'SIM')) {
        mapTra.set(k, (mapTra.get(k) || 0) + numeroBR(r[tqty]));
      }
    });
  }

  if (custoRaw && custoRaw.length > 0) {
    const ci = 8; // Coluna I (Mercadoria)
    let hi = custoRaw.slice(0, 40).findIndex((l) => normText(l[ci]).includes('mercadoria'));
    if (hi < 0) hi = 0;
    let best = -1;
    let bestN = 0;
    const ncols = Math.max(0, ...custoRaw.slice(hi, hi + 200).map((l) => l.length));
    for (let c = 0; c < ncols; c++) {
      if (c === ci) continue;
      let n = 0;
      custoRaw.slice(hi + 1).forEach((l) => {
        if (mapEst.has(chave(l[c]))) n++;
      });
      if (n > bestN) {
        bestN = n;
        best = c;
      }
    }
    if (best >= 0) {
      custoRaw.slice(hi + 1).forEach((l) => {
        const k = chave(l[best]);
        const v = numeroBR(l[ci]);
        if (k && v > 0 && !mapCus.has(k)) mapCus.set(k, Math.round(v * 100) / 100);
      });
    }
  }

  const temp: SkuItem[] = [];

  produtos.forEach((r) => {
    const k = pcod ? chave(r[pcod]) : '';
    if (!k) return;
    const regCad = mapCad.get(k);
    const valorAtivo = (pativo ? limparNome(r[pativo]) : '') || (regCad ? regCad.ativo : 'SIM');
    if (valorAtivo.toUpperCase() !== 'SIM' && valorAtivo.toUpperCase() !== 'S') {
      return;
    }

    const nomeProduto = (pnome ? limparNome(r[pnome]) : '') || (regCad ? limparNome(regCad.desc) : '');
    const embalagem = (pEmb ? limparNome(r[pEmb]) : '') || (regCad ? regCad.embalagem : 'N/A') || 'N/A';

    const marketplaceRaw =
      (pMkt ? limparNome(r[pMkt]) : '') || (regCad ? regCad.marketplace : 'NÃO');
    const mktUpper = marketplaceRaw.toUpperCase().trim();
    const marketplace: 'SIM' | 'NÃO' = ['SIM', 'S', 'TRUE', '1'].includes(mktUpper) ? 'SIM' : 'NÃO';

    const cestaStockOutRaw = pCestaStockOut ? limparNome(r[pCestaStockOut]) : '';
    const cestaUpper = cestaStockOutRaw.toUpperCase().trim();
    const cestaStockOut: 'SIM' | 'NÃO' = ['SIM', 'S', 'TRUE', '1'].includes(cestaUpper)
      ? 'SIM'
      : 'NÃO';

    const marca = (pMarca ? limparNome(r[pMarca]) : '') || (regCad ? regCad.marca : 'N/A') || 'N/A';
    const grupo = (pGrupo ? limparNome(r[pGrupo]) : '') || (regCad ? regCad.grupo : 'N/A') || 'N/A';
    const categoria = (pcat ? limparNome(r[pcat]) : '') || (regCad ? regCad.categoria : 'N/A') || 'N/A';

    const disponivel = Math.max(0, mapEst.get(k) ?? 0);
    const cxPallet = regCad ? regCad.cxPallet : 0;
    const fatorHecto = regCad ? regCad.fatorHecto : 0;

    const paletes = cxPallet > 0 ? disponivel / cxPallet : 0;
    const hecto = disponivel * fatorHecto;
    const vendaTotal = mapVen.get(k) ?? 0;
    const vendaMediaBruta = diasUteis > 0 ? vendaTotal / diasUteis : 0;
    const vendaMedia = Math.round(vendaMediaBruta) < 1 ? 1 : vendaMediaBruta;
    const entregaDia = entregaDiaMap.get(k) ?? 0;
    const saidaDia = mapSai.get(k) ?? 0;
    const trans = mapTra.get(k) ?? 0;
    const custo = mapCus.get(k) ?? 0;
    const min = pmin ? numeroBR(r[pmin]) : 0;
    const max = (pmax ? numeroBR(r[pmax]) : 0) || 45;
    const saldoFinal = disponivel - saidaDia + trans;
    const diasEst = vendaMedia > 0 ? saldoFinal / vendaMedia : saldoFinal > 0 ? 999 : 0;

    let sugestaoPuxada = 0;
    if (cxPallet > 0) {
      const necessidadeCaixas = vendaMedia * min - saldoFinal;
      if (necessidadeCaixas > 0) {
        const paletesCalculados = necessidadeCaixas / cxPallet;
        sugestaoPuxada =
          paletesCalculados > 0 && paletesCalculados < 1 ? 1 : Math.round(paletesCalculados);
      }
    }

    let status: StockStatus;
    if (saldoFinal <= 0) {
      status = 'ZERADO';
    } else if (diasEst < min) {
      status = 'OUT';
    } else if (diasEst < 10) {
      status = 'ATENÇÃO';
    } else if (diasEst <= max) {
      status = 'OK';
    } else {
      status = 'OVER';
    }

    temp.push({
      sku: k,
      codS4: pCodS4 ? limparNome(r[pCodS4]) : '',
      produto: nomeProduto,
      embalagem,
      marketplace,
      marca,
      grupo,
      categoria,
      cestaStockOut,
      disponivel,
      paletes,
      hecto,
      vendaTotal,
      vendaMedia,
      vendaMediaBruta,
      entregaDia,
      diasEst,
      saidaDia,
      trans,
      saldoFinal,
      min,
      max,
      sugestaoPuxada,
      status,
      abc: 'C',
      abcAcum: 100,
      cxPallet,
      fatorHecto,
      custo: Math.round((custo || 0) * 100) / 100,
      valorDisp: Math.round(disponivel * (Math.round((custo || 0) * 100) / 100) * 100) / 100,
      valorVendaDia: Math.round(vendaMedia * (Math.round((custo || 0) * 100) / 100) * 100) / 100,
      pctValor: 0,
      necessidadeCx: Math.max(0, vendaMedia * min - saldoFinal),
    });
  });

  return calculateAbcCurve(temp);
}

export function processFabricaData(
  dados: SkuItem[],
  mal: Record<string, unknown>[],
  cdd: Record<string, unknown>[],
  options?: {
    produtosAll?: Record<string, unknown>[];
    cadProdutos?: Record<string, unknown>[];
  }
): FabricaProcessed {
  const empty: FabricaProcessed = {
    dadosFab: [],
    fabOrigens: [],
    fabMapC: {},
    fabSkuInfo: {},
    fabRowMap: {},
    fabMsg: '',
  };

  if (!mal.length || !cdd.length) {
    return {
      ...empty,
      fabMsg: 'Selecione os arquivos Malha da semana e Painel CDD e processe novamente.',
    };
  }

  try {
    const m0 = mal[0];
    const c0 = cdd[0];

    const mOri = acharColunaExata(m0, 'Cód Origem');
    const mProd = acharColunaExata(m0, 'Cod Produto');
    const mForn = acharColunaExata(m0, 'Fornecimento');
    const mDOri = acharColunaExata(m0, 'Desc Origem');
    const mDDes = acharColunaExata(m0, 'Desc Destino');
    const mPux = acharColunaExata(m0, 'Tipo Puxada');

    const cSap = acharColunaExata(c0, 'Cod SAP');
    const cS4 = acharColunaExata(c0, 'Cod S4');
    const pSap = acharColunaExata(c0, 'Prod SAP');
    const pS4 = acharColunaExata(c0, 'Prod S4');
    const cEst = acharColunaExata(c0, 'Est. Inicial');
    const cRet = acharColunaExata(c0, 'Est. Retido');
    const cFor = acharColunaExata(c0, 'Fornec TT');
    const cTra = acharColunaExata(c0, 'Transito');
    const pPca = acharColunaExata(c0, 'Prod PCA');

    if (!mOri || !mProd || !mDDes) {
      throw new Error('Colunas da Malha não encontradas (Cód Origem, Cod Produto, Desc Destino)');
    }
    if (!cSap || !pSap || !cEst || !cFor) {
      throw new Error(
        'Colunas do Painel CDD não encontradas (Cod SAP, Prod SAP, Est. Inicial, Fornec TT)'
      );
    }

    const mapC = new Map<string, CddStockCell>();
    cdd.forEach((r) => {
      const e: CddStockCell = {
        est: numeroBR(r[cEst]),
        ret: cRet ? numeroBR(r[cRet]) : 0,
        forn: numeroBR(r[cFor]),
        tra: cTra ? numeroBR(r[cTra]) : 0,
      };
      const ks = new Set([chave(r[pSap]) + '|' + limparNome(r[cSap]).toUpperCase()]);
      if (pS4 && cS4) {
        ks.add(chave(r[pS4]) + '|' + limparNome(r[cS4]).toUpperCase());
      }
      ks.forEach((k) => {
        const o = mapC.get(k);
        if (o) {
          o.est += e.est;
          o.ret += e.ret;
          o.forn += e.forn;
          o.tra += e.tra;
        } else {
          mapC.set(k, { ...e });
        }
      });
    });

    const prodLookup = new Map<string, { s4: string; pca: string }>();
    cdd.forEach((r) => {
      const k = chave(r[pSap]);
      if (k && !prodLookup.has(k)) {
        prodLookup.set(k, {
          s4: pS4 ? chave(r[pS4]) : '',
          pca: pPca ? chave(r[pPca]) : '',
        });
      }
    });

    const skuMap = new Map(dados.map((d) => [d.sku, d]));
    const s4Map = new Map(dados.filter((d) => d.codS4).map((d) => [chave(d.codS4), d]));

    const acharColunaDesc = (
      rows: Record<string, unknown>[],
      noms: string[],
      exclude: (string | null)[]
    ): string | null => {
      const excl = new Set(exclude.filter(Boolean) as string[]);
      const allKeys = new Set<string>();
      for (let i = 0; i < Math.min(rows.length, 50); i++) {
        Object.keys(rows[i] || {}).forEach((k) => allKeys.add(k));
      }
      const keys = [...allKeys].filter((key) => {
        if (excl.has(key)) return false;
        const nk = normText(key);
        if (/^cod(\b|\.)|^codigo\b|origem|destino/.test(nk)) return false;
        return true;
      });
      for (const n of noms) {
        const nn = normText(n);
        const ex = keys.find((key) => normText(key) === nn);
        if (ex) return ex;
      }
      for (const n of noms) {
        const nn = normText(n);
        const ex = keys.find((key) => normText(key).includes(nn));
        if (ex) return ex;
      }
      return null;
    };

    const mDProd = acharColunaDesc(
      mal,
      [
        'Desc Produto',
        'Desc. Produto',
        'Descricao Produto',
        'Descrição Produto',
        'Nome Produto',
        'Produto',
        'Descricao',
        'Descrição',
        'Texto breve material',
      ],
      [mProd, mOri, mDOri, mDDes, mPux, mForn]
    );
    const cDProd = acharColunaDesc(
      cdd,
      [
        'Desc Prod',
        'Desc. Prod',
        'Descricao Produto',
        'Descrição Produto',
        'Descricao',
        'Descrição',
        'Produto',
        'Texto breve material',
      ],
      [cSap, cS4, pSap, pS4, pPca, cEst, cRet, cFor, cTra]
    );

    const cddDescMap = new Map<string, string>();
    if (cDProd && pSap) {
      cdd.forEach((r) => {
        const kSap = chave(r[pSap]);
        const d = String(r[cDProd] ?? '').trim();
        if (kSap && d && chave(d) !== kSap && !cddDescMap.has(kSap)) {
          cddDescMap.set(kSap, d);
        }
      });
    }

    // Secondary catalog lookup to extract product names and active status even if inactive
    const catalogLookup = new Map<string, { desc: string; ativo: string }>();
    if (options?.produtosAll && options.produtosAll.length > 0) {
      const p0 = options.produtosAll[0];
      const pcod = acharColuna(p0, ['COD', 'Código', 'Cod']);
      const pcodS4 = acharColuna(p0, ['COD S4', 'Cod S4', 'Código S4', 'Codigo S4']);
      const pnome = acharColunaDesc(
        options.produtosAll,
        ['PRODUTO', 'Descrição', 'Produto', 'Nome Produto'],
        [pcod, pcodS4]
      );
      const pativo = acharColuna(p0, ['ATIVO', 'Ativo', 'Status Ativo']);
      options.produtosAll.forEach((row) => {
        const kCod = pcod ? chave(row[pcod]) : '';
        const kS4 = pcodS4 ? chave(row[pcodS4]) : '';
        const d = pnome ? limparNome(row[pnome]) : '';
        const at = pativo ? limparNome(row[pativo]).toUpperCase() : '';
        if (kCod) catalogLookup.set(kCod, { desc: d, ativo: at });
        if (kS4) catalogLookup.set(kS4, { desc: d, ativo: at });
      });
    }
    if (options?.cadProdutos && options.cadProdutos.length > 0) {
      const cad0 = options.cadProdutos[0];
      const cadCod = acharColuna(cad0, ['COD', 'Código', 'Cod', 'Material']);
      const cadDesc = acharColunaDesc(
        options.cadProdutos,
        ['PRODUTO', 'Descrição', 'Texto breve material', 'Produto'],
        [cadCod]
      );
      options.cadProdutos.forEach((row) => {
        const kCod = cadCod ? chave(row[cadCod]) : '';
        const d = cadDesc ? limparNome(row[cadDesc]) : '';
        if (kCod && d && !catalogLookup.has(kCod)) {
          catalogLookup.set(kCod, { desc: d, ativo: '' });
        }
      });
    }

    let ignorados = 0;
    const ignoradosList: FabricaIgnoradoItem[] = [];
    const fabSkuInfo: Record<string, FabricaSkuInfo> = {};
    const fabRowMap: Record<string, FabricaItem> = {};
    const origMap = new Map<string, string>();
    const dadosFab: FabricaItem[] = [];

    const alvo = DESTINO_MALHA.toLowerCase();
    const sel = mal.filter((r) => String(r[mDDes] || '').toLowerCase().includes(alvo));
    if (!sel.length) {
      throw new Error(`Nenhuma linha da Malha com destino "${DESTINO_MALHA}"`);
    }

    sel.forEach((r) => {
      const k = chave(r[mProd]);
      const ori = limparNome(r[mOri]).toUpperCase();
      const nomeFab = (mDOri ? limparNome(r[mDOri]) : '') || ori;
      const pr = prodLookup.get(k) || { s4: '', pca: '' };
      const d = s4Map.size
        ? s4Map.get(pr.pca) || s4Map.get(pr.s4)
        : skuMap.get(pr.s4) || skuMap.get(k) || skuMap.get(pr.pca);
      const c = mapC.get(k + '|' + ori);

      if (!d) {
        ignorados++;
        const catalogHit =
          catalogLookup.get(k) ||
          (pr.pca ? catalogLookup.get(pr.pca) : undefined) ||
          (pr.s4 ? catalogLookup.get(pr.s4) : undefined);

        const descMalha =
          (mDProd ? String(r[mDProd] ?? '').trim() : '') ||
          cddDescMap.get(k) ||
          catalogHit?.desc ||
          '';

        let motivo = 'Código SAP/S4 não cadastrado na Lista de SKUs';
        if (catalogHit && catalogHit.ativo && !['SIM', 'S', 'TRUE', '1'].includes(catalogHit.ativo)) {
          motivo = `SKU inativo no cadastro (ATIVO = ${catalogHit.ativo || 'NÃO'})`;
        } else if (catalogHit) {
          motivo = 'Presente no catálogo, mas sem mapeamento ativo para Guarabira';
        }

        ignoradosList.push({
          codProd: k,
          fabrica: nomeFab,
          codOrigem: ori,
          codS4: pr.s4 || '',
          codPca: pr.pca || '',
          desc: descMalha,
          fornHl: mForn ? numeroBR(r[mForn]) : 0,
          motivo,
        });
        return;
      }

      origMap.set(ori, nomeFab);
      fabSkuInfo[d.sku] = { sap: k, s4: pr.s4, pca: pr.pca };
      const hlPorPal = d.cxPallet > 0 && d.fatorHecto > 0 ? d.cxPallet * d.fatorHecto : 0;
      const est = c ? c.est : 0;
      const forn = c ? c.forn : 0;
      const disp = est - forn;

      const item: FabricaItem = {
        ...d,
        codS4: d.codS4 || pr.pca,
        fabrica: nomeFab,
        codOrigem: ori,
        puxada: mPux ? limparNome(r[mPux]) : '',
        fornMalha: mForn ? numeroBR(r[mForn]) : 0,
        estLibHl: est,
        estRetHl: c ? c.ret : 0,
        fornHl: forn,
        dispHl: disp,
        hlPorPal,
        dispPal: hlPorPal > 0 ? Math.max(0, disp) / hlPorPal : null,
        semPainel: !c,
      };
      dadosFab.push(item);
      fabRowMap[d.sku + '|' + ori] = item;
    });

    const fabOrigens: FabricaOrigem[] = [...origMap]
      .map(([cod, nome]) => ({ cod, nome }))
      .sort((a, b) => a.nome.localeCompare(b.nome));

    const fabMapC: Record<string, CddStockCell> = {};
    mapC.forEach((val, key) => {
      fabMapC[key] = val;
    });

    let fabMsg = '';
    if (!dadosFab.length) {
      fabMsg =
        'Nenhum produto da Malha foi encontrado na lista de SKUs (cruzamento pelo COD S4 da lista de SKUs).';
    } else if (ignorados) {
      fabMsg =
        ignorados === 1
          ? '1 combinação da Malha foi ignorada por não estar na lista de SKUs ativos.'
          : `${ignorados} combinações da Malha foram ignoradas por não estarem na lista de SKUs ativos.`;
    }

    return {
      dadosFab,
      fabOrigens,
      fabMapC,
      fabSkuInfo,
      fabRowMap,
      fabMsg,
      ignoradosList,
    };
  } catch (e) {
    return {
      ...empty,
      fabMsg: `Estoque fábrica: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
}

export function processProducaoData(rows: Record<string, unknown>[]): {
  prodMap: Record<string, ProductionEntry[]>;
  prodMsg: string;
} {
  if (!rows.length) {
    return { prodMap: {}, prodMsg: 'Produção: arquivo vazio.' };
  }
  const ks = Object.keys(rows[0]);
  if (ks.length < 9) {
    return {
      prodMap: {},
      prodMsg: 'Produção: a planilha precisa ter ao menos 9 colunas (fábrica na C, data na D e quantidade na I).',
    };
  }
  const kBR = ks[0];
  const kF = ks[2];
  const kD = ks[3];
  const kP = ks[4];
  const kQ = ks[8];

  const parseData = (v: unknown): number | null => {
    if (typeof v === 'number') return Math.round((v - 25569) * 86400000);
    const t = String(v ?? '').trim();
    const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1]);
    const p = Date.parse(t);
    return Number.isFinite(p) ? p : null;
  };
  const p2 = (n: number) => String(n).padStart(2, '0');

  const prodMap: Record<string, ProductionEntry[]> = {};
  let validas = 0;

  rows.forEach((r) => {
    const fab = limparNome(r[kF]);
    const ts = parseData(r[kD]);
    const q = numeroBR(r[kQ]);
    const cod = chave(r[kP]);
    if (!fab || !cod || ts === null || !(q > 0)) return;
    validas++;
    const d = new Date(ts);
    const it: ProductionEntry = {
      ts,
      data: `${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`,
      qtd: q,
    };
    const br = String(r[kBR] ?? '').trim().toUpperCase();
    const keys = [`${cod}|N:${normFab(fab)}`, ...(/^BR\d+$/.test(br) ? [`${cod}|B:${br}`] : [])];
    keys.forEach((k) => {
      if (!prodMap[k]) prodMap[k] = [];
      prodMap[k].push(it);
    });
  });

  Object.values(prodMap).forEach((arr) => arr.sort((x, y) => x.ts - y.ts));

  return {
    prodMap,
    prodMsg: validas
      ? ''
      : 'Produção: nenhuma linha válida (fábrica na coluna C, data na D e quantidade na I).',
  };
}

export function buildStockCsv(
  rows: Record<string, unknown>[],
  cols: { key: string; label: string }[]
): string {
  const linhas: unknown[][] = [['Embalagem', 'Marca', 'Grupo', 'Categoria', ...cols.map((c) => c.label)]];
  rows.forEach((x) => {
    linhas.push([
      x.embalagem,
      x.marca,
      x.grupo,
      x.categoria,
      ...cols.map((c) => {
        const v = x[c.key];
        return typeof v === 'number' ? Number(v.toFixed(2)) : v;
      }),
    ]);
  });
  return (
    '\uFEFF' +
    linhas
      .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';'))
      .join('\r\n')
  );
}
