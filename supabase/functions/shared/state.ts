import type { Character, GameState, WorldChunkState } from '../../../src/engine/types.ts';
import { createWorldChunkState } from '../../../src/world/chunkState.ts';
import { LEGACY_CHUNK_ID, parseChunkId } from '../../../src/world/chunkCoordinates.ts';

type ChunkEntityArrays = Pick<GameState, 'locations' | 'creatures' | 'npcs' | 'settlements' | 'scars'>;
type WorldOnlyFields = 'tick' | 'actionCount' | 'player' | 'currentLocationId' | 'loadedChunkIds' | 'expedition'
  | 'journal' | 'discoveries' | 'knownCreatureIds' | 'researchProjects' | 'unlockedRecipeIds' | keyof ChunkEntityArrays;

export type WorldState = Omit<GameState, WorldOnlyFields> & {
  startLocationId: string;
  startChunkId: string;
};

export type CharacterState = Pick<GameState, 'player' | 'currentLocationId' | 'expedition' | 'journal' | 'discoveries' | 'knownCreatureIds' | 'actionCount' | 'researchProjects' | 'unlockedRecipeIds'> & {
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
    lastSimulatedWorldTick: world.worldTick,
    locations: legacy.locations,
    creatures: legacy.creatures ?? [],
    npcs: legacy.npcs ?? [],
    settlements: legacy.settlements ?? [],
    scars: legacy.scars ?? [],
  });
}

export function splitGameState(
  state: GameState,
  startLocationId: string,
  sourceChunks?: readonly WorldChunkState[],
): { world: WorldState; character: CharacterState; chunks: WorldChunkState[] } {
  const {
    tick: _tick,
    actionCount,
    player,
    currentLocationId,
    loadedChunkIds: _loadedChunkIds,
    expedition,
    journal,
    discoveries,
    knownCreatureIds,
    researchProjects,
    unlockedRecipeIds,
    locations,
    creatures,
    npcs,
    settlements,
    scars,
    ...shared
  } = state;
  const locationById = new Map(locations.map((location) => [location.id, location]));
  const chunkForLocation = new Map(locations.map((location) => [location.id, location.chunkId ?? LEGACY_CHUNK_ID]));
  for (const scar of scars) {
    chunkForLocation.set(scar.id, scar.originLocationId ? chunkForLocation.get(scar.originLocationId) ?? LEGACY_CHUNK_ID : LEGACY_CHUNK_ID);
  }
  const currentChunkId = locationById.get(currentLocationId)?.chunkId ?? LEGACY_CHUNK_ID;
  const chunkIds = new Set([...(state.loadedChunkIds ?? []), ...locations.map((location) => location.chunkId ?? LEGACY_CHUNK_ID)]);
  const byChunk = new Map<string, WorldChunkState>();
  for (const id of chunkIds) {
    const coordinates = chunkCoordinates(id);
    byChunk.set(id, createWorldChunkState({
      id,
      ...coordinates,
      lastSimulatedWorldTick: sourceChunks?.find((chunk) => chunk.id === id)?.lastSimulatedWorldTick ?? state.worldTick,
      locations: [],
      creatures: [],
      npcs: [],
      settlements: [],
      scars: [],
    }));
  }
  const chunkForEntity = (locationId: string) => chunkForLocation.get(locationId) ?? currentChunkId;
  for (const location of locations) byChunk.get(chunkForEntity(location.id))?.locations.push(location);
  for (const creature of creatures) byChunk.get(chunkForEntity(creature.locationId))?.creatures.push(creature);
  for (const npc of npcs) byChunk.get(chunkForEntity(npc.locationId))?.npcs.push(npc);
  for (const settlement of settlements) byChunk.get(chunkForEntity(settlement.locationId))?.settlements.push(settlement);
  for (const scar of scars) byChunk.get(chunkForEntity(scar.id))?.scars.push(scar);
  const chunks = [...byChunk.values()].map((chunk) => createWorldChunkState(chunk));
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
  };
  return { world, character, chunks };
}

export function composeGameState(
  world: WorldState,
  character: CharacterState,
  sourceChunks?: readonly WorldChunkState[],
): GameState {
  const chunks = sourceChunks ?? [legacyChunk(world)].filter((chunk): chunk is WorldChunkState => Boolean(chunk));
  const { startLocationId: _startLocationId, startChunkId: _startChunkId, ...shared } = world;
  return {
    ...shared,
    tick: shared.worldTick + character.actionCount,
    ...character,
    loadedChunkIds: chunks.map((chunk) => chunk.id),
    locations: chunks.flatMap((chunk) => chunk.locations),
    creatures: chunks.flatMap((chunk) => chunk.creatures),
    npcs: chunks.flatMap((chunk) => chunk.npcs),
    settlements: chunks.flatMap((chunk) => chunk.settlements),
    scars: chunks.flatMap((chunk) => chunk.scars),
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
