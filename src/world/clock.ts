export const REAL_MILLISECONDS_PER_GAME_HOUR = 5 * 60 * 1000;
export const MAX_CATCH_UP_GAME_HOURS = 24;

export function getElapsedGameHours(lastSimulatedAt: number, now: number): number {
  if (!Number.isFinite(lastSimulatedAt) || !Number.isFinite(now) || now <= lastSimulatedAt) return 0;
  return Math.floor((now - lastSimulatedAt) / REAL_MILLISECONDS_PER_GAME_HOUR);
}
