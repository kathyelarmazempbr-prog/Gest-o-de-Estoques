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

const utf8Encoder = new TextEncoder();

export function utf8ByteLength(text: string): number {
  return utf8Encoder.encode(text).length;
}

/**
 * Serializes an array of items into JSON array string chunks bounded by both
 * item count and UTF-8 byte length so each Firestore document stays well below
 * the 1 MiB document size limit and triggers only 2 string index entries total.
 */
export function chunkJsonArrayByBytes<T>(
  items: T[],
  maxItemsPerChunk: number,
  maxBytesPerChunk = 420_000
): string[] {
  if (maxItemsPerChunk <= 0) throw new Error('maxItemsPerChunk must be > 0');
  if (maxBytesPerChunk <= 64) throw new Error('maxBytesPerChunk must be > 64');
  if (!items.length) return [];

  const chunks: string[] = [];
  let currentSerialized: string[] = [];
  let currentBytes = 2; // '[' + ']'

  for (const rawItem of items) {
    const serialized = JSON.stringify(sanitizeForFirestore(rawItem));
    const itemBytes = utf8ByteLength(serialized);
    const commaBytes = currentSerialized.length > 0 ? 1 : 0;

    if (
      currentSerialized.length > 0 &&
      (currentSerialized.length >= maxItemsPerChunk ||
        currentBytes + commaBytes + itemBytes > maxBytesPerChunk)
    ) {
      chunks.push(`[${currentSerialized.join(',')}]`);
      currentSerialized = [];
      currentBytes = 2;
    }

    currentSerialized.push(serialized);
    currentBytes += (currentSerialized.length > 1 ? 1 : 0) + itemBytes;
  }

  if (currentSerialized.length > 0) {
    chunks.push(`[${currentSerialized.join(',')}]`);
  }

  return chunks;
}

