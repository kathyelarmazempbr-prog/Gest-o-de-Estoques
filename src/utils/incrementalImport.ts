import {
  DailyReportKind,
  DailyReportsMetaMap,
  NoteFileMeta,
  NoteRecord,
  WorkspaceStatus,
} from '../types/dashboard';
import {
  computeWorkspaceExpiration,
  isWorkspaceExpired,
} from './workspaceTtl';

export const REQUIRED_DAILY_KINDS: DailyReportKind[] = [
  'estoque',
  'vendas',
  'saida',
  'transito',
];

export const OPTIONAL_DAILY_KINDS: DailyReportKind[] = [
  'custo',
  'malha',
  'cdd',
  'producao',
  'demanda',
];

export const ALL_DAILY_REPORT_KINDS: DailyReportKind[] = [
  ...REQUIRED_DAILY_KINDS,
  ...OPTIONAL_DAILY_KINDS,
];

export function computeNextWorkspaceExpiry(params: {
  hasOperationalData: boolean;
  isDailyMutation: boolean;
  clearDaily?: boolean;
  existingExpiresAt?: string;
  nowMs?: number;
}): { status: WorkspaceStatus; expiresAt: string } {
  const nowMs = params.nowMs ?? Date.now();
  if (params.clearDaily) {
    return { status: 'empty', expiresAt: '' };
  }
  if (params.isDailyMutation) {
    if (!params.hasOperationalData) {
      return { status: 'empty', expiresAt: '' };
    }
    const { expiresAt } = computeWorkspaceExpiration(nowMs);
    return { status: 'active', expiresAt };
  }
  const existingExp = params.existingExpiresAt || '';
  if (existingExp && isWorkspaceExpired(existingExp, nowMs)) {
    return { status: 'expired', expiresAt: existingExp };
  }
  return {
    status: params.hasOperationalData ? 'active' : 'empty',
    expiresAt: params.hasOperationalData ? existingExp : '',
  };
}

export function getDailySlotReadiness(params: {
  dailyReportsMeta: DailyReportsMetaMap;
  stagedKinds: Partial<Record<DailyReportKind, boolean>>;
  fixedSavedCount: number;
}): {
  requiredReadyCount: number;
  totalStockReadyCount: number;
  canProcessStock: boolean;
  canProcessToosOnly: boolean;
  hasAnyStagedStockFile: boolean;
  hasAllSavedDaily: boolean;
} {
  const hasKind = (k: DailyReportKind) =>
    Boolean(params.stagedKinds[k] || params.dailyReportsMeta[k]);

  const requiredReadyCount = REQUIRED_DAILY_KINDS.filter(hasKind).length;
  const totalStockReadyCount = requiredReadyCount + params.fixedSavedCount;
  const hasAnyStagedStockFile = ALL_DAILY_REPORT_KINDS.some((k) => Boolean(params.stagedKinds[k]));
  const canProcessStock = requiredReadyCount === 4 && params.fixedSavedCount === 2;
  const canProcessToosOnly =
    hasKind('estoque') && hasKind('saida') && params.fixedSavedCount === 2;
  const hasAllSavedDaily = REQUIRED_DAILY_KINDS.every((k) => Boolean(params.dailyReportsMeta[k]));

  return {
    requiredReadyCount,
    totalStockReadyCount,
    canProcessStock,
    canProcessToosOnly,
    hasAnyStagedStockFile,
    hasAllSavedDaily,
  };
}

export function removeSellInFileEntry(
  notes: NoteRecord[],
  noteFiles: NoteFileMeta[],
  indexToRemove: number
): { notes: NoteRecord[]; noteFiles: NoteFileMeta[] } {
  if (indexToRemove < 0 || indexToRemove >= noteFiles.length) {
    return { notes, noteFiles };
  }
  const target = noteFiles[indexToRemove];
  const nextFiles = noteFiles.filter((_, idx) => idx !== indexToRemove);

  if (nextFiles.length === 0) {
    return { notes: [], noteFiles: [] };
  }

  const hasTaggedNotes = notes.some((n) => typeof n.sourceFile === 'string' && n.sourceFile !== '');
  if (!hasTaggedNotes) {
    // Legacy untagged notes cannot be safely attributed per file; keep existing behavior clear only if single file,
    // otherwise remove matching if any or fallback to clearing all if user deleted all.
    return { notes, noteFiles: nextFiles };
  }

  const sameNameRemaining = nextFiles.some((f) => f.name === target.name);
  if (sameNameRemaining) {
    // Only strip up to target.count rows with matching sourceFile so duplicate names remain balanced
    let remainingToDrop = target.count;
    const nextNotes = notes.filter((n) => {
      if (remainingToDrop > 0 && n.sourceFile === target.name) {
        remainingToDrop--;
        return false;
      }
      return true;
    });
    return { notes: nextNotes, noteFiles: nextFiles };
  }

  const nextNotes = notes.filter((n) => n.sourceFile !== target.name);
  return { notes: nextNotes, noteFiles: nextFiles };
}
