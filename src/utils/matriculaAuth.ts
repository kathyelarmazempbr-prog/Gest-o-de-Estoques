export function normalizeMatricula(raw: unknown): string {
  return String(raw ?? '').trim().toUpperCase();
}

export function validateMatricula(raw: unknown): string {
  const mat = normalizeMatricula(raw);
  if (!/^[A-Z0-9._-]{2,32}$/.test(mat)) {
    throw new Error(
      'Informe uma matrícula válida (2 a 32 caracteres: letras, números, ponto, traço ou sublinhado).'
    );
  }
  return mat;
}

export function validateUserName(raw: unknown): string {
  const name = String(raw ?? '').trim();
  if (name.length < 2 || name.length > 80) {
    throw new Error('Informe o nome completo (entre 2 e 80 caracteres).');
  }
  return name;
}

export function validateUserPassword(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length < 6 || raw.length > 128) {
    throw new Error('A senha deve ter entre 6 e 128 caracteres.');
  }
  return raw;
}

/**
 * Firebase Auth Email/Password provider expects an email address.
 * We derive a deterministic internal email from the employee matricula so users
 * log in purely with matricula + password.
 */
export function matriculaToAuthEmail(raw: unknown): string {
  const mat = validateMatricula(raw);
  return `${mat.toLowerCase()}@matricula.paubrasil.local`;
}

/**
 * Recursively strips `undefined` values and converts non-finite numbers (`NaN`, `Infinity`)
 * into `null` so Firestore never rejects payloads containing missing TOOS factors or optional keys.
 */
export function sanitizeForFirestore<T>(value: T): T {
  if (value === null || value === undefined) {
    return null as T;
  }
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : null) as T;
  }
  if (typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForFirestore(item)) as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      out[k] = sanitizeForFirestore(v);
    }
    return out as T;
  }
  return String(value) as T;
}

export function chunkArray<T>(items: T[], chunkSize: number): T[][] {
  if (chunkSize <= 0) throw new Error('chunkSize must be > 0');
  if (!items.length) return [];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}
