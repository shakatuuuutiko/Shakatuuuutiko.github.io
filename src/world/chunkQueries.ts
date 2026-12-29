import type { GameState, Location, WorldChunkState } from '../engine/types';
import { getAdjacentChunkCoordinates, getChunkId, parseChunkId, LEGACY_CHUNK_ID, type ChunkCoordinate } from './chunkCoordinates';

/** Coordinates encoded by a chunk ID. Legacy chunks occupy the origin. */
export function getChunkCoordinates(chunkId: string): ChunkCoordinate {
  if (chunkId === LEGACY_CHUNK_ID) return { x: 0, y: 0 };
  return parseChunkId(chunkId) ?? { x: 0, y: 0 };
}

export function chunkIdForLocation(location: Pick<Location, 'chunkId' | 'chunkX' | 'chunkY'>): string {
  if (location.chunkId) return location.chunkId;
  if (Number.isSafeInteger(location.chunkX) && Number.isSafeInteger(location.chunkY)) {
    return getChunkId(location.chunkX ?? 0, location.chunkY ?? 0);
  }
  return LEGACY_CHUNK_ID;
}

export function getCurrentLocation(state: GameState): Location | undefined {
  return state.locations.find((location) => location.id === state.currentLocationId);
}

export function getActiveChunkId(state: GameState): string {
  const current = getCurrentLocation(state);
  if (current) return chunkIdForLocation(current);
  return state.loadedChunkIds?.[0] ?? LEGACY_CHUNK_ID;
}

/** Locations known to the player across the materialized chunk and every archived chunk. */
export function getKnownLocations(state: GameState): Location[] {
  return [...state.locations, ...(state.chunkStates ?? []).flatMap((chunk) => chunk.locations)];
}

export function findKnownLocation(state: GameState, locationId: string): Location | undefined {
  const active = state.locations.find((location) => location.id === locationId);
  if (active) return active;
  for (const chunk of state.chunkStates ?? []) {
    const archived = chunk.locations.find((location) => location.id === locationId);
    if (archived) return archived;
  }
  return undefined;
}

export function findArchivedChunkByLocationId(state: GameState, locationId: string): WorldChunkState | undefined {
  return (state.chunkStates ?? []).find((chunk) => chunk.locations.some((location) => location.id === locationId));
}

export function getOccupiedChunkIds(state: GameState): Set<string> {
  return new Set([
    ...(state.loadedChunkIds ?? []).filter((id): id is string => typeof id === 'string'),
    ...state.locations.map((location) => chunkIdForLocation(location)),
    ...(state.chunkStates ?? []).map((chunk) => chunk.id),
  ]);
}

/** Exact Chebyshev ring of chunks at `radius` around the origin. */
export function getChunkRing(origin: ChunkCoordinate, radius: number): ChunkCoordinate[] {
  if (radius <= 0) return [{ ...origin }];
  const coordinates: ChunkCoordinate[] = [];
  for (let x = origin.x - radius; x <= origin.x + radius; x += 1) {
    coordinates.push({ x, y: origin.y - radius });
    coordinates.push({ x, y: origin.y + radius });
  }
  for (let y = origin.y - radius + 1; y <= origin.y + radius - 1; y += 1) {
    coordinates.push({ x: origin.x - radius, y });
    coordinates.push({ x: origin.x + radius, y });
  }
  return coordinates.filter(({ x, y }) => Number.isSafeInteger(x) && Number.isSafeInteger(y));
}

/**
 * Finds an unoccupied coordinate on the nearest frontier ring around `origin`.
 * Rings widen without a fixed gameplay limit when nearby chunks are occupied.
 */
export function findFrontierCoordinate(origin: ChunkCoordinate, occupied: ReadonlySet<string>, rng: () => number): ChunkCoordinate | undefined {
  for (let radius = 1; radius < 1_000_000; radius += 1) {
    const candidates = getChunkRing(origin, radius).filter(({ x, y }) => !occupied.has(getChunkId(x, y)));
    if (candidates.length > 0) {
      const index = Math.min(candidates.length - 1, Math.max(0, Math.floor(rng() * candidates.length)));
      return candidates[index];
    }
  }
  return undefined;
}

/** Neighboring chunk coordinates that are still unexplored, useful for map frontier hints. */
export function getUnknownFrontierCoordinates(state: GameState): ChunkCoordinate[] {
  const occupied = getOccupiedChunkIds(state);
  const frontier = new Map<string, ChunkCoordinate>();
  for (const chunkId of occupied) {
    for (const coordinate of getAdjacentChunkCoordinates(getChunkCoordinates(chunkId))) {
      const key = getChunkId(coordinate.x, coordinate.y);
      if (!occupied.has(key)) frontier.set(key, coordinate);
    }
  }
  return [...frontier.values()].sort((a, b) => a.y - b.y || a.x - b.x);
}
