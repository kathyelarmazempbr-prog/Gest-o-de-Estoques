export const WORKSPACE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export function isWorkspaceExpired(
  expiresAt: string | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!expiresAt) return false;
  const exp = new Date(expiresAt).getTime();
  if (Number.isNaN(exp)) return false;
  return nowMs >= exp;
}

export function getWorkspaceTtlRemaining(
  expiresAt: string | undefined,
  nowMs: number = Date.now()
): {
  isExpired: boolean;
  hours: number;
  minutes: number;
  totalSeconds: number;
  text: string;
} {
  if (!expiresAt) {
    return { isExpired: false, hours: 0, minutes: 0, totalSeconds: 0, text: '–' };
  }
  const exp = new Date(expiresAt).getTime();
  if (Number.isNaN(exp)) {
    return { isExpired: false, hours: 0, minutes: 0, totalSeconds: 0, text: '–' };
  }
  const diff = exp - nowMs;
  if (diff <= 0) {
    return { isExpired: true, hours: 0, minutes: 0, totalSeconds: 0, text: 'Expirada' };
  }
  const totalSeconds = Math.floor(diff / 1000);
  const hours = Math.floor(diff / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  return {
    isExpired: false,
    hours,
    minutes,
    totalSeconds,
    text: `${hours}h ${minutes.toString().padStart(2, '0')}m`,
  };
}

export function computeWorkspaceExpiration(nowMs: number = Date.now()): {
  updatedAt: string;
  expiresAt: string;
} {
  return {
    updatedAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + WORKSPACE_TTL_MS).toISOString(),
  };
}
