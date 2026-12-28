import type { GameState, Location, WorldChunkState } from '../engine/types';
import { createWorldChunkState, advanceInactiveWorldChunk } from './chunkState';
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

export function collectActiveChunk(state: GameState, chunkId = getActiveChunkId(state)): WorldChunkState {
  const coordinates = getChunkCoordinates(chunkId);
  return createWorldChunkState({
    id: chunkId,
    ...coordinates,
    lastSimulatedWorldTick: state.worldTick,
    locations: state.locations.filter((location) => chunkIdForLocation(location) === chunkId),
    creatures: state.creatures,
    npcs: state.npcs,
    settlements: state.settlements,
    scars: state.scars,
  });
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

export function setArchivedChunk(state: GameState, chunk: WorldChunkState): void {
  const normalized = createWorldChunkState(chunk);
  const archive = state.chunkStates ?? [];
  const existingIndex = archive.findIndex((entry) => entry.id === normalized.id);
  state.chunkStates = existingIndex >= 0
    ? archive.map((entry, index) => index === existingIndex ? normalized : entry)
    : [...archive, normalized];
}

export function removeArchivedChunk(state: GameState, chunkId: string): void {
  if (!state.chunkStates) return;
  state.chunkStates = state.chunkStates.filter((chunk) => chunk.id !== chunkId);
}

/** Moves the active top-level entities into a summarized archive chunk. */
export function archiveActiveChunk(state: GameState, chunkId = getActiveChunkId(state)): WorldChunkState {
  const archived = collectActiveChunk(state, chunkId);
  setArchivedChunk(state, archived);
  return archived;
}

/**
 * Switches the materialized chunk to the archived chunk containing `destinationLocationId`.
 * The previous active chunk is summarized and archived; bonded creatures travel with the player.
 * Inactive chunks are deterministically caught up to the current world hour when hydrated.
 */
export function activateKnownChunk(state: GameState, destinationLocationId: string): boolean {
  const activeDestination = state.locations.find((location) => location.id === destinationLocationId);
  if (activeDestination) {
    state.currentLocationId = activeDestination.id;
    return true;
  }
  const destinationChunk = findArchivedChunkByLocationId(state, destinationLocationId);
  if (!destinationChunk) return false;

  const currentChunkId = getActiveChunkId(state);
  const carriedCreatures = state.creatures
    .filter((creature) => creature.bond?.ownerId === state.player.id)
    .map((creature) => ({
      ...creature,
      locationId: destinationLocationId,
      territory: destinationLocationId,
    }));
  const carriedIds = new Set(carriedCreatures.map((creature) => creature.id));
  const archivedCurrent = createWorldChunkState({
    id: currentChunkId,
    ...getChunkCoordinates(currentChunkId),
    lastSimulatedWorldTick: state.worldTick,
    locations: state.locations,
    creatures: state.creatures.filter((creature) => !carriedIds.has(creature.id)),
    npcs: state.npcs,
    settlements: state.settlements,
    scars: state.scars,
  });
  const protectedScarIds = new Set(state.expedition ? [state.expedition.scarId] : []);
  const caughtUpDestination = advanceInactiveWorldChunk(
    destinationChunk,
    state.seed,
    Math.max(state.worldTick, destinationChunk.lastSimulatedWorldTick),
    protectedScarIds,
  );
  const remainingArchive = (state.chunkStates ?? [])
    .filter((chunk) => chunk.id !== currentChunkId && chunk.id !== destinationChunk.id);
  state.chunkStates = [archivedCurrent, ...remainingArchive].map((chunk) => createWorldChunkState(chunk));

  state.locations = caughtUpDestination.locations;
  state.npcs = caughtUpDestination.npcs;
  state.settlements = caughtUpDestination.settlements;
  state.scars = caughtUpDestination.scars;
  state.creatures = [
    ...caughtUpDestination.creatures.filter((creature) => !carriedIds.has(creature.id)),
    ...carriedCreatures,
  ];
  state.loadedChunkIds = [destinationChunk.id];
  state.currentLocationId = destinationLocationId;
  return true;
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
