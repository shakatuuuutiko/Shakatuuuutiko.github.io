import type { Character, GameState, WorldChunkState } from '../../../src/engine/types.ts';
import { createWorldChunkState } from '../../../src/world/chunkState.ts';
import { LEGACY_CHUNK_ID, parseChunkId } from '../../../src/world/chunkCoordinates.ts';

type ChunkEntityArrays = Pick<GameState, 'locations' | 'creatures' | 'npcs' | 'settlements' | 'scars'>;
type WorldOnlyFields = 'tick' | 'actionCount' | 'player' | 'currentLocationId' | 'loadedChunkIds' | 'chunkStates' | 'expedition'
  | 'journal' | 'discoveries' | 'knownCreatureIds' | 'researchProjects' | 'unlockedRecipeIds' | 'repeatCooldowns' | keyof ChunkEntityArrays;

export type WorldState = Omit<GameState, WorldOnlyFields> & {
  startLocationId: string;
  startChunkId: string;
};

export type CharacterState = Pick<GameState, 'player' | 'currentLocationId' | 'expedition' | 'journal' | 'discoveries' | 'knownCreatureIds' | 'actionCount' | 'researchProjects' | 'unlockedRecipeIds' | 'repeatCooldowns'> & {
  currentChunkId: string;
};

function chunkCoordinates(chunkId: string): { x: number; y: number } {
  return parseChunkId(chunkId) ?? { x: 0, y: 0 };
}

function legacyChunk(world: WorldState): WorldChunkState | undefined {
  const legacy = world as WorldState & Partial<ChunkEntityArrays>;
  if (!legacy.locations?.length) return undefined;
  return createWorldChunkState({
    id: LEGACY_CHUNK_ID,
    x: 0,
    y: 0,
    lastSimulatedWorldTick: Number.isFinite(world.worldTick) ? Math.max(0, Math.floor(world.worldTick)) : 0,
    locations: legacy.locations,
    creatures: legacy.creatures ?? [],
    npcs: legacy.npcs ?? [],
    settlements: legacy.settlements ?? [],
    scars: legacy.scars ?? [],
  });
}

function sortChunks(chunks: WorldChunkState[]): WorldChunkState[] {
  return chunks.sort((left, right) => left.y - right.y || left.x - right.x || left.id.localeCompare(right.id));
}

export function splitGameState(
  state: GameState,
  startLocationId: string,
  sourceChunks?: readonly WorldChunkState[],
  _activeLocationId?: string,
): { world: WorldState; character: CharacterState; chunks: WorldChunkState[] } {
  const {
    tick: _tick,
    actionCount,
    player,
    currentLocationId,
    loadedChunkIds: _loadedChunkIds,
    chunkStates: _chunkStates,
    expedition,
    journal,
    discoveries,
    knownCreatureIds,
    researchProjects,
    unlockedRecipeIds,
    repeatCooldowns,
    locations,
    creatures,
    npcs,
    settlements,
    scars,
    ...shared
  } = state;
  const locationById = new Map(locations.map((location) => [location.id, location]));
  const currentChunkId = locationById.get(currentLocationId)?.chunkId
    ?? state.loadedChunkIds?.[0]
    ?? LEGACY_CHUNK_ID;
  const sourceById = new Map((sourceChunks ?? []).map((chunk) => [chunk.id, chunk]));

  const archivedById = new Map<string, WorldChunkState>();
  // sourceChunks (cargados de la DB y ya avanzados por simulación pasiva) tienen prioridad
  // sobre state.chunkStates (la versión no avanzada del outcome local).
  for (const source of sourceChunks ?? []) {
    if (source.id === currentChunkId) continue;
    archivedById.set(source.id, createWorldChunkState(source));
  }
  for (const chunk of state.chunkStates ?? []) {
    if (chunk.id === currentChunkId || archivedById.has(chunk.id)) continue;
    archivedById.set(chunk.id, createWorldChunkState(chunk));
  }

  const activeChunk = createWorldChunkState({
    id: currentChunkId,
    ...chunkCoordinates(currentChunkId),
    lastSimulatedWorldTick: sourceById.get(currentChunkId)?.lastSimulatedWorldTick ?? state.worldTick,
    locations,
    creatures,
    npcs,
    settlements,
    scars,
  });
  const chunks = sortChunks([activeChunk, ...archivedById.values()]);
  const startChunkId = locationById.get(startLocationId)?.chunkId ?? LEGACY_CHUNK_ID;
  const world = { ...shared, startLocationId, startChunkId } as WorldState;
  const character: CharacterState = {
    actionCount,
    player,
    currentLocationId,
    currentChunkId,
    expedition,
    journal,
    discoveries,
    knownCreatureIds,
    researchProjects,
    unlockedRecipeIds,
    ...(repeatCooldowns !== undefined ? { repeatCooldowns } : {}),
  };
  return { world, character, chunks };
}

export function composeGameState(
  world: WorldState,
  character: CharacterState,
  sourceChunks?: readonly WorldChunkState[],
): GameState {
  // Legacy worlds (created before chunk storage existed) keep their entities inline
  // in world.state and have no world_chunks rows. Empty chunk lists must also fall
  // back to that snapshot so callers can always pass the loaded chunk array.
  const hasSourceChunks = Boolean(sourceChunks && sourceChunks.length > 0);
  const legacy = hasSourceChunks ? undefined : legacyChunk(world);
  const chunks: readonly WorldChunkState[] = hasSourceChunks && sourceChunks
    ? sourceChunks
    : legacy ? [legacy] : [];
  if (chunks.length === 0) {
    throw new Error('El mundo no tiene chunks ni estado legado que se pueda componer.');
  }
  const {
    startLocationId: _startLocationId,
    startChunkId: _startChunkId,
    ...shared
  } = world as WorldState & { chunkStates?: WorldChunkState[] };
  const locationChunk = chunks.find((chunk) => chunk.locations.some((location) => location.id === character.currentLocationId));
  const activeChunk = locationChunk
    ?? chunks.find((chunk) => chunk.id === character.currentChunkId)
    ?? chunks.find((chunk) => chunk.locations.some((location) => location.id === world.startLocationId))
    ?? chunks[0]!;
  const activeChunkId = activeChunk.id;
  const resolvedCharacter: CharacterState = { ...character, currentChunkId: activeChunkId };
  const archived = sortChunks(chunks
    .filter((chunk) => chunk.id !== activeChunkId)
    .map((chunk) => createWorldChunkState(chunk)));
  return {
    ...shared,
    tick: shared.worldTick + character.actionCount,
    ...resolvedCharacter,
    loadedChunkIds: [activeChunkId],
    chunkStates: archived,
    locations: activeChunk.locations,
    creatures: activeChunk.creatures,
    npcs: activeChunk.npcs,
    settlements: activeChunk.settlements,
    scars: activeChunk.scars,
  };
}

export function newCharacterState(
  player: Character,
  currentLocationId: string,
  world: WorldState,
  currentChunkId = world.startChunkId ?? LEGACY_CHUNK_ID,
): CharacterState {
  return {
    actionCount: 0,
    player,
    currentLocationId,
    currentChunkId,
    journal: [{
      id: `opening-${crypto.randomUUID()}`,
      tick: world.worldTick,
      timeLabel: `Día ${world.day} · ${String(world.hour).padStart(2, '0')}:00`,
      kind: 'narracion',
      text: `${player.name} inicia una nueva vida en este mundo compartido.`,
      tags: ['Inicio de personaje'],
    }],
    discoveries: [],
    knownCreatureIds: [],
    researchProjects: [],
    unlockedRecipeIds: [],
  };
}
