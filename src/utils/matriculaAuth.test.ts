import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chunkArray,
  chunkJsonArrayByBytes,
  matriculaToAuthEmail,
  normalizeMatricula,
  sanitizeForFirestore,
  utf8ByteLength,
  validateMatricula,
  validateUserName,
  validateUserPassword,
} from './matriculaAuth';

test('normalizeMatricula and validateMatricula enforce clean employee IDs and derive synthetic email', () => {
  assert.equal(normalizeMatricula('  pb-1045  '), 'PB-1045');
  assert.equal(validateMatricula(' 10452 '), '10452');
  assert.equal(matriculaToAuthEmail('PB-1045'), 'pb-1045@matricula.paubrasil.local');

  assert.throws(() => validateMatricula('a'), /matrícula válida/i);
  assert.throws(() => validateMatricula('pb 1045'), /matrícula válida/i);
  assert.throws(() => validateMatricula('user@email.com'), /matrícula válida/i);
});

test('validateUserName and validateUserPassword validate required lengths', () => {
  assert.equal(validateUserName('  Maria Souza  '), 'Maria Souza');
  assert.throws(() => validateUserName('M'), /2 e 80/);
  assert.equal(validateUserPassword('segredo123'), 'segredo123');
  assert.throws(() => validateUserPassword('12345'), /6 e 128/);
});

test('sanitizeForFirestore strips undefined and converts NaN/Infinity to null', () => {
  const cleaned = sanitizeForFirestore({
    cod: 777,
    auto: Number.NaN,
    inf: Number.POSITIVE_INFINITY,
    optional: undefined,
    nested: [{ ok: 1, bad: Number.NaN, missing: undefined }],
  });

  assert.equal('optional' in cleaned, false);
  assert.equal(cleaned.auto, null);
  assert.equal(cleaned.inf, null);
  assert.equal(cleaned.nested[0].bad, null);
  assert.equal('missing' in cleaned.nested[0], false);
});

test('chunkArray splits large arrays safely into bounded Firestore chunks', () => {
  assert.deepEqual(chunkArray([], 3), []);
  assert.deepEqual(chunkArray([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
});

test('chunkJsonArrayByBytes keeps each JSON string chunk within UTF-8 byte limits and roundtrips cleanly', () => {
  assert.deepEqual(chunkJsonArrayByBytes([], 10, 200), []);
  const rows = Array.from({ length: 12 }, (_, idx) => ({
    key: `SKU_${idx}|FAB_${idx}`,
    est: idx * 10,
    bad: Number.NaN,
    skip: undefined,
  }));
  const chunks = chunkJsonArrayByBytes(rows, 100, 140);
  assert.ok(chunks.length >= 3);
  for (const ch of chunks) {
    assert.ok(utf8ByteLength(ch) <= 140);
  }
  const reassembled = chunks.flatMap((c) => JSON.parse(c) as typeof rows);
  assert.equal(reassembled.length, 12);
  assert.equal(reassembled[5].key, 'SKU_5|FAB_5');
  assert.equal(reassembled[5].bad, null);
  assert.equal('skip' in reassembled[5], false);
});
