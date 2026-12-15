import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDateTimePartsBR } from './formatters';

test('formatDateTimePartsBR converts UTC ISO timestamp to target local timezone date and HH:mm', () => {
  const parts = formatDateTimePartsBR('2026-12-15T18:11:00.000Z', 'America/Sao_Paulo');
  assert.deepEqual(parts, { date: '15/12/2026', time: '15:11' });
});

test('formatDateTimePartsBR rolls back calendar date across midnight in local timezone', () => {
  const parts = formatDateTimePartsBR('2026-12-16T01:30:00.000Z', 'America/Sao_Paulo');
  assert.deepEqual(parts, { date: '15/12/2026', time: '22:30' });
});

test('formatDateTimePartsBR returns null for empty or invalid timestamps', () => {
  assert.equal(formatDateTimePartsBR(''), null);
  assert.equal(formatDateTimePartsBR('not-a-date'), null);
});
