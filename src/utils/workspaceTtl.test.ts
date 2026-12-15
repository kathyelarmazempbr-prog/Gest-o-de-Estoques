import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeWorkspaceExpiration,
  getWorkspaceTtlRemaining,
  isWorkspaceExpired,
  WORKSPACE_TTL_MS,
} from './workspaceTtl';

test('WORKSPACE_TTL_MS is exactly 24 hours (86,400,000 ms)', () => {
  assert.equal(WORKSPACE_TTL_MS, 24 * 60 * 60 * 1000);
  assert.equal(WORKSPACE_TTL_MS, 86_400_000);
});

test('computeWorkspaceExpiration sets expiresAt exactly 24 hours after updatedAt', () => {
  const base = new Date('2026-12-14T10:00:00.000Z').getTime();
  const res = computeWorkspaceExpiration(base);
  assert.equal(res.updatedAt, '2026-12-14T10:00:00.000Z');
  assert.equal(res.expiresAt, '2026-12-15T10:00:00.000Z');
});

test('isWorkspaceExpired returns false for future expiration and true for past expiration', () => {
  const base = new Date('2026-12-14T10:00:00.000Z').getTime();
  const expiresAt = new Date('2026-12-15T10:00:00.000Z').toISOString();

  // 1 hour after import: not expired
  assert.equal(isWorkspaceExpired(expiresAt, base + 1 * 60 * 60 * 1000), false);
  // 23 hours 59 minutes after import: not expired
  assert.equal(isWorkspaceExpired(expiresAt, base + (23 * 60 + 59) * 60 * 1000), false);
  // Exactly 24 hours after import: expired
  assert.equal(isWorkspaceExpired(expiresAt, base + 24 * 60 * 60 * 1000), true);
  // 25 hours after import: expired
  assert.equal(isWorkspaceExpired(expiresAt, base + 25 * 60 * 60 * 1000), true);

  // Missing or invalid string: returns false
  assert.equal(isWorkspaceExpired(undefined, base), false);
  assert.equal(isWorkspaceExpired('', base), false);
  assert.equal(isWorkspaceExpired('invalid-date', base), false);
});

test('getWorkspaceTtlRemaining formats remaining hours and minutes accurately', () => {
  const base = new Date('2026-12-14T10:00:00.000Z').getTime();
  const expiresAt = new Date('2026-12-15T10:00:00.000Z').toISOString();

  // Right after import (24h remaining)
  const ttlFull = getWorkspaceTtlRemaining(expiresAt, base);
  assert.equal(ttlFull.isExpired, false);
  assert.equal(ttlFull.hours, 24);
  assert.equal(ttlFull.minutes, 0);
  assert.equal(ttlFull.text, '24h 00m');

  // 6 hours 15 minutes elapsed -> 17h 45m remaining
  const sixHours15Ms = (6 * 60 + 15) * 60 * 1000;
  const ttlMid = getWorkspaceTtlRemaining(expiresAt, base + sixHours15Ms);
  assert.equal(ttlMid.isExpired, false);
  assert.equal(ttlMid.hours, 17);
  assert.equal(ttlMid.minutes, 45);
  assert.equal(ttlMid.text, '17h 45m');

  // 23 hours elapsed -> 1h 00m remaining (warning threshold < 2h)
  const twentyThreeHoursMs = 23 * 60 * 60 * 1000;
  const ttlWarn = getWorkspaceTtlRemaining(expiresAt, base + twentyThreeHoursMs);
  assert.equal(ttlWarn.isExpired, false);
  assert.equal(ttlWarn.hours, 1);
  assert.equal(ttlWarn.minutes, 0);
  assert.equal(ttlWarn.text, '1h 00m');

  // 24 hours + 10s elapsed -> expired
  const ttlExp = getWorkspaceTtlRemaining(expiresAt, base + 24 * 60 * 60 * 1000 + 10_000);
  assert.equal(ttlExp.isExpired, true);
  assert.equal(ttlExp.text, 'Expirada');

  // Empty string or undefined
  assert.equal(getWorkspaceTtlRemaining(undefined, base).text, '–');
});
