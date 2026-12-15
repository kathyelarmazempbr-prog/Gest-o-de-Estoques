import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeNextWorkspaceExpiry,
  getDailySlotReadiness,
  removeSellInFileEntry,
} from './incrementalImport';
import { NoteRecord, SavedDailyReportSummary } from '../types/dashboard';

const sampleMeta = (
  kind: SavedDailyReportSummary['kind'],
  fileName = `${kind}.xlsx`
): SavedDailyReportSummary => ({
  kind,
  fileName,
  updatedAt: '2026-12-15T10:00:00.000Z',
  rowCount: 100,
});

test('computeNextWorkspaceExpiry issues 24h TTL on daily edits and preserves expiry on permanent-only edits', () => {
  const now = new Date('2026-12-15T12:00:00.000Z').getTime();

  const dailyRes = computeNextWorkspaceExpiry({
    hasOperationalData: true,
    isDailyMutation: true,
    nowMs: now,
  });
  assert.equal(dailyRes.status, 'active');
  assert.equal(dailyRes.expiresAt, '2026-12-16T12:00:00.000Z');

  // Updating Metas / Base Fixa keeps the active daily expiration unchanged
  const permanentEditRes = computeNextWorkspaceExpiry({
    hasOperationalData: true,
    isDailyMutation: false,
    existingExpiresAt: '2026-12-16T12:00:00.000Z',
    nowMs: now + 3_600_000,
  });
  assert.equal(permanentEditRes.status, 'active');
  assert.equal(permanentEditRes.expiresAt, '2026-12-16T12:00:00.000Z');

  // Expired daily state remains marked expired during permanent edits
  const expiredEditRes = computeNextWorkspaceExpiry({
    hasOperationalData: false,
    isDailyMutation: false,
    existingExpiresAt: '2026-12-15T11:00:00.000Z',
    nowMs: now,
  });
  assert.equal(expiredEditRes.status, 'expired');

  // Clear daily resets to empty with no expiration
  const clearRes = computeNextWorkspaceExpiry({
    hasOperationalData: false,
    isDailyMutation: true,
    clearDaily: true,
    existingExpiresAt: '2026-12-16T12:00:00.000Z',
    nowMs: now,
  });
  assert.equal(clearRes.status, 'empty');
  assert.equal(clearRes.expiresAt, '');
});

test('getDailySlotReadiness allows updating a single file when remaining daily reports are saved', () => {
  // 3 required files already saved in Firestore, only Trânsito selected locally
  const singleReplace = getDailySlotReadiness({
    dailyReportsMeta: {
      estoque: sampleMeta('estoque'),
      vendas: sampleMeta('vendas'),
      saida: sampleMeta('saida'),
    },
    stagedKinds: { transito: true },
    fixedSavedCount: 2,
  });
  assert.equal(singleReplace.requiredReadyCount, 4);
  assert.equal(singleReplace.totalStockReadyCount, 6);
  assert.equal(singleReplace.canProcessStock, true);
  assert.equal(singleReplace.hasAnyStagedStockFile, true);
  assert.equal(singleReplace.hasAllSavedDaily, false);

  // All 4 required already saved, user only picks optional Custo report
  const optionalOnly = getDailySlotReadiness({
    dailyReportsMeta: {
      estoque: sampleMeta('estoque'),
      vendas: sampleMeta('vendas'),
      saida: sampleMeta('saida'),
      transito: sampleMeta('transito'),
    },
    stagedKinds: { custo: true },
    fixedSavedCount: 2,
  });
  assert.equal(optionalOnly.canProcessStock, true);
  assert.equal(optionalOnly.hasAnyStagedStockFile, true);
  assert.equal(optionalOnly.hasAllSavedDaily, true);

  // Only estoque + saida available -> TOOS only is enabled without requiring vendas/transito
  const toosOnly = getDailySlotReadiness({
    dailyReportsMeta: {
      estoque: sampleMeta('estoque'),
    },
    stagedKinds: { saida: true },
    fixedSavedCount: 2,
  });
  assert.equal(toosOnly.canProcessStock, false);
  assert.equal(toosOnly.canProcessToosOnly, true);
});

test('removeSellInFileEntry deletes only the selected 03.02.37 file notes', () => {
  const mkNote = (cod: string, sourceFile: string): NoteRecord => ({
    op: 1,
    dt: '2026-12-15',
    nf: 100,
    orig: 'FAB',
    cod,
    desc: 'Prod',
    un: 'CX',
    q: 10,
    v: 100,
    sourceFile,
  });
  const notes = [mkNote('1', 'Dezembro A'), mkNote('2', 'Dezembro A'), mkNote('3', 'Dezembro B')];
  const noteFiles = [
    { name: 'Dezembro A', count: 2 },
    { name: 'Dezembro B', count: 1 },
  ];

  const afterFirstDelete = removeSellInFileEntry(notes, noteFiles, 0);
  assert.equal(afterFirstDelete.noteFiles.length, 1);
  assert.equal(afterFirstDelete.noteFiles[0].name, 'Dezembro B');
  assert.equal(afterFirstDelete.notes.length, 1);
  assert.equal(afterFirstDelete.notes[0].cod, '3');

  const afterLastDelete = removeSellInFileEntry(
    afterFirstDelete.notes,
    afterFirstDelete.noteFiles,
    0
  );
  assert.equal(afterLastDelete.noteFiles.length, 0);
  assert.equal(afterLastDelete.notes.length, 0);
});
