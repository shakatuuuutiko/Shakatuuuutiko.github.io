import type { GameState, WorldChunkState } from '../engine/types';
import { createWorldChunkState, advanceInactiveWorldChunk } from './chunkState';
import {
  getChunkCoordinates,
  getActiveChunkId,
  getCurrentLocation,
  chunkIdForLocation,
  findArchivedChunkByLocationId,
} from './chunkQueries';

export * from './chunkQueries';

/** Moves the active top-level entities into a summarized archive chunk. */
export function archiveActiveChunk(state: GameState, chunkId = getActiveChunkId(state)): WorldChunkState {
  const archived = collectActiveChunk(state, chunkId);
  setArchivedChunk(state, archived);
  return archived;
}

export function collectActiveChunk(state: GameState, chunkId = getActiveChunkId(state)): WorldChunkState {
  const coordinates = getChunkCoordinates(chunkId);
  const locationIds = new Set(state.locations
    .filter((location) => chunkIdForLocation(location) === chunkId)
    .map((location) => location.id));
  return createWorldChunkState({
    id: chunkId,
    ...coordinates,
    lastSimulatedWorldTick: state.worldTick,
    locations: state.locations.filter((location) => chunkIdForLocation(location) === chunkId),
    creatures: state.creatures.filter((creature) => locationIds.has(creature.locationId) || creature.locationId === chunkId),
    npcs: state.npcs.filter((npc) => locationIds.has(npc.locationId)),
    settlements: state.settlements.filter((settlement) => locationIds.has(settlement.locationId)),
    scars: state.scars.filter((scar) => locationIds.has(scar.originLocationId ?? scar.id) || scar.originLocationId === undefined),
  });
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

/**
 * Switches the materialized chunk to the archived chunk containing `destinationLocationId`.
 * The previous active chunk is summarized and archived; bonded creatures travel with the player.
 * Inactive chunks are deterministically caught up to the current world hour when hydrated.
 */
export function activateKnownChunk(state: GameState, destinationLocationId: string): boolean {
  const activeDestination = getCurrentLocation(state);
  if (activeDestination?.id === destinationLocationId) {
    state.currentLocationId = activeDestination.id;
    return true;
  }
  const destinationChunk = findArchivedChunkByLocationId(state, destinationLocationId);
  if (!destinationChunk) return false;

  const currentChunkId = getActiveChunkId(state);
  const activeLocationIds = new Set(state.locations.map((location) => location.id));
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
    creatures: state.creatures.filter((creature) => !carriedIds.has(creature.id) && activeLocationIds.has(creature.locationId)),
    npcs: state.npcs.filter((npc) => activeLocationIds.has(npc.locationId)),
    settlements: state.settlements.filter((settlement) => activeLocationIds.has(settlement.locationId)),
    scars: state.scars.filter((scar) => activeLocationIds.has(scar.originLocationId ?? scar.id)),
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
