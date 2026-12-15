export const NI = 'Não informado';

export function limparNome(v: unknown): string {
  return String(v ?? '').trim();
}

export function chave(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!s) return '';
  return s.replace(/\.0+$/, '');
}

export function numeroBR(v: unknown): number {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  let s = String(v).trim();
  if (!s) return 0;
  const neg = /-\s*$/.test(s) || /^-/.test(s);
  if (s.includes('/')) s = s.split('/')[0].trim();
  if (s.endsWith('-')) s = '-' + s.slice(0, -1);
  s = s.replace(/\s/g, '');
  if (s.includes(',') && s.includes('.')) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  } else if (s.includes('.')) {
    const partes = s.split('.');
    if (partes.length > 1 && partes.slice(1).every((p) => /^\d{3}$/.test(p))) {
      s = partes.join('');
    }
  }
  s = s.replace(/[^0-9.+-]/g, '');
  const n = Number(s);
  if (!Number.isFinite(n)) return 0;
  return neg && n > 0 ? -n : n;
}

export function diasUteisAteHoje(refDate: Date = new Date()): number {
  const ano = refDate.getFullYear();
  const mes = refDate.getMonth();
  const hoje = refDate.getDate();
  let n = 0;
  for (let dia = 1; dia <= hoje; dia++) {
    const x = new Date(ano, mes, dia);
    const dow = x.getDay();
    if (dow !== 0 && dow !== 6) n++;
  }
  return n;
}

export function dataBR(d: Date = new Date()): string {
  return (
    String(d.getDate()).padStart(2, '0') +
    '/' +
    String(d.getMonth() + 1).padStart(2, '0') +
    '/' +
    d.getFullYear()
  );
}

export function fmt(n: number | null | undefined, dec = 0): string {
  return Number(n || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  });
}

export function brl(v: number | null | undefined): string {
  return Number(v || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  });
}

export function brl2(v: number | null | undefined): string {
  return Number(v || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function isoDate(v: unknown): string {
  if (!(v instanceof Date)) return String(v ?? '').slice(0, 10);
  const d = new Date(v.getTime() + 12 * 36e5);
  return (
    d.getUTCFullYear() +
    '-' +
    String(d.getUTCMonth() + 1).padStart(2, '0') +
    '-' +
    String(d.getUTCDate()).padStart(2, '0')
  );
}

export function ttl(s: unknown): string {
  return String(s ?? '')
    .toLowerCase()
    .replace(/(^|\s)\S/g, (c) => c.toUpperCase());
}

export function normText(s: unknown): string {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function normFab(t: unknown): string {
  return String(t ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\bDE\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function acharColunaExata(obj: Record<string, unknown> | undefined, nomeExato: string): string | null {
  const keys = Object.keys(obj || {});
  const busca = normText(nomeExato);
  const ex = keys.find((k) => normText(k) === busca);
  if (ex) return ex;
  return (
    keys.find((k) => {
      const nk = normText(k);
      return nk.includes(busca) && !nk.includes('comercial');
    }) || null
  );
}

export function acharColuna(obj: Record<string, unknown> | undefined, noms: string[]): string | null {
  const keys = Object.keys(obj || {});
  for (const n of noms) {
    const nn = normText(n);
    const ex = keys.find((k) => normText(k) === nn);
    if (ex) return ex;
  }
  for (const n of noms) {
    const nn = normText(n);
    const ex = keys.find((k) => normText(k).includes(nn));
    if (ex) return ex;
  }
  return null;
}

export function parseCsvToArray(texto: string): Record<string, string>[] {
  const linhas = texto
    .replace(/^\uFEFF/, '')
    .replace(/\r/g, '')
    .split('\n')
    .filter((l) => l.trim() !== '');
  if (!linhas.length) return [];
  const delim =
    (linhas[0].match(/;/g) || []).length >= (linhas[0].match(/,/g) || []).length ? ';' : ',';
  const parseLine = (line: string) => {
    const r: string[] = [];
    let cur = '';
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') {
        if (q && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          q = !q;
        }
      } else if (c === delim && !q) {
        r.push(cur);
        cur = '';
      } else {
        cur += c;
      }
    }
    r.push(cur);
    return r;
  };
  const headers = parseLine(linhas[0]).map((h) => h.trim());
  return linhas.slice(1).map((line) => {
    const vals = parseLine(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h] = vals[i] ?? '';
    });
    return obj;
  });
}

export function cnCategory(s: string): string {
  const map: Record<string, string> = {
    'HIGD END': 'High End',
    CERVEJA: 'Cerveja',
    NAB: 'NAB',
    MATCH: 'Match',
    HUB: 'Hub',
    CHOPP: 'Chopp',
  };
  return map[s] || s;
}

export function palOf(r: Record<string, unknown>): number | null {
  const k = Object.keys(r).find((x) => /palet|pallet|cx.?pal/i.test(x));
  if (!k) return null;
  const raw = r[k];
  const v =
    typeof raw === 'number'
      ? raw
      : parseFloat(String(raw ?? '').replace(/\./g, '').replace(',', '.'));
  return v > 0 ? v : null;
}

export function pkField(r: Record<string, unknown>, name: string): string {
  const nrm = (k: string) =>
    String(k)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toUpperCase();
  const k = Object.keys(r).find((x) => {
    const n = nrm(x);
    return n === name || n.startsWith(name);
  });
  const v = k ? r[k] : null;
  return v == null || String(v).trim() === '' ? NI : String(v).trim();
}

export function formatIsoDateBR(s: string): string {
  return s ? s.split('-').reverse().join('/') : '';
}

export function formatDateTimePartsBR(
  iso: string | undefined,
  timeZone?: string
): { date: string; time: string } | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const tzOpt: Intl.DateTimeFormatOptions = timeZone ? { timeZone } : {};
  const date = d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...tzOpt,
  });
  const time = d.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    ...tzOpt,
  });
  return { date, time };
}

