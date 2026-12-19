import type { GameState } from '../engine/types';
import { getElapsedGameHours, MAX_CATCH_UP_GAME_HOURS, REAL_MILLISECONDS_PER_GAME_HOUR } from '../world/clock';

const CLOCK_KEY_PREFIX = 'cazadores-cicatrices:reloj-local:';

function keyFor(seed: string): string {
  return `${CLOCK_KEY_PREFIX}${encodeURIComponent(seed)}`;
}

export function resetLocalWorldClock(seed: string, now = Date.now()): void {
  if (typeof localStorage === 'undefined') throw new Error('El navegador no permite guardar el ancla del reloj local.');
  localStorage.setItem(keyFor(seed), String(now));
}

export function clearLocalWorldClock(seed: string): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(keyFor(seed));
}

export async function advanceLocalWorldClock(state: GameState, now = Date.now()): Promise<((current: GameState) => GameState) | null> {
  if (typeof localStorage === 'undefined') throw new Error('El navegador no permite leer el ancla del reloj local.');
  const key = keyFor(state.seed);
  const rawAnchor = localStorage.getItem(key);
  if (rawAnchor === null) {
    resetLocalWorldClock(state.seed, now);
    return null;
  }
  const anchor = Number(rawAnchor);
  if (!Number.isFinite(anchor)) throw new Error('El ancla del reloj local está dañada; exporta tu partida antes de continuar.');
  const elapsed = Math.min(getElapsedGameHours(anchor, now), MAX_CATCH_UP_GAME_HOURS);
  if (elapsed === 0) return null;
  const { advanceProductionWorld } = await import('../application/world');
  if (Number(localStorage.getItem(key)) !== anchor) return null;
  localStorage.setItem(key, String(anchor + elapsed * REAL_MILLISECONDS_PER_GAME_HOUR));
  return (current) => {
    let next = current;
    for (let hour = 0; hour < elapsed; hour += 1) next = advanceProductionWorld(next).state;
    return next;
  };
}
