import test from 'node:test';
import assert from 'node:assert/strict';
import { getPaginationSlice, MOBILE_PAGE_SIZE } from './pagination';

test('returns empty slice and page 1 for empty array', () => {
  const res = getPaginationSlice([], 3);
  assert.equal(res.page, 1);
  assert.equal(res.totalPages, 1);
  assert.equal(res.totalItems, 0);
  assert.equal(res.startIndex, 0);
  assert.equal(res.endIndex, 0);
  assert.deepEqual(res.slice, []);
});

test('paginates exact page slices cleanly', () => {
  const items = Array.from({ length: 60 }, (_, i) => i + 1);
  const p1 = getPaginationSlice(items, 1, MOBILE_PAGE_SIZE);
  assert.equal(p1.page, 1);
  assert.equal(p1.totalPages, 3);
  assert.equal(p1.slice.length, 25);
  assert.equal(p1.slice[0], 1);
  assert.equal(p1.slice[24], 25);

  const p2 = getPaginationSlice(items, 2, MOBILE_PAGE_SIZE);
  assert.equal(p2.page, 2);
  assert.equal(p2.slice[0], 26);
  assert.equal(p2.slice[24], 50);

  const p3 = getPaginationSlice(items, 3, MOBILE_PAGE_SIZE);
  assert.equal(p3.page, 3);
  assert.equal(p3.slice.length, 10);
  assert.equal(p3.slice[0], 51);
  assert.equal(p3.slice[9], 60);
});

test('clamps page below 1 or above totalPages', () => {
  const items = [1, 2, 3, 4, 5];
  const low = getPaginationSlice(items, -2, 3);
  assert.equal(low.page, 1);
  assert.deepEqual(low.slice, [1, 2, 3]);

  const high = getPaginationSlice(items, 99, 3);
  assert.equal(high.page, 2);
  assert.equal(high.totalPages, 2);
  assert.deepEqual(high.slice, [4, 5]);
});
