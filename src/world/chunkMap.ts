import type { GameState, Location, WorldChunkState } from '../engine/types';
import { getAdjacentChunkCoordinates, getChunkId, parseChunkId, LEGACY_CHUNK_ID, type ChunkCoordinate } from './chunkCoordinates';
import { isScarAccessible } from '../engine/scars';

export interface ChunkMapEntry {
  id: string;
  x: number;
  y: number;
  active: boolean;
  current: boolean;
  locationId?: string;
  name: string;
  region: string;
  environment?: Location['environment'];
  biomeName?: string;
  danger: number;
  discovered: boolean;
  connections: string[];
  resources: string[];
  summary: WorldChunkState['summary'];
  lastSimulatedWorldTick: number;
  creatureCount: number;
  npcCount: number;
  scarCount: number;
  buildingCount: number;
  settlementName?: string;
}

export interface ChunkMapBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
}

function chunkCoordinates(chunkId: string, x?: number, y?: number): ChunkCoordinate {
  if (chunkId === LEGACY_CHUNK_ID) return { x: 0, y: 0 };
  const parsed = parseChunkId(chunkId);
  if (parsed) return parsed;
  return { x: x ?? 0, y: y ?? 0 };
}

function summarize(creatures: WorldChunkState['creatures'], settlements: WorldChunkState['settlements'], scars: WorldChunkState['scars']): WorldChunkState['summary'] {
  const population = creatures.reduce((total, creature) => total + Math.max(0, creature.population), 0);
  return {
    population,
    settlementCount: settlements.length,
    averageStability: settlements.length ? settlements.reduce((total, settlement) => total + settlement.stability, 0) / settlements.length : 0,
    activeScarCount: scars.filter(isScarAccessible).length,
  };
}

function toEntry(input: {
  id: string;
  x: number;
  y: number;
  active: boolean;
  current: boolean;
  locations: Location[];
  creatures: WorldChunkState['creatures'];
  npcs: WorldChunkState['npcs'];
  settlements: WorldChunkState['settlements'];
  scars: WorldChunkState['scars'];
  summary: WorldChunkState['summary'];
  lastSimulatedWorldTick: number;
}): ChunkMapEntry {
  const primary = input.locations[0];
  const settlement = input.settlements[0];
  return {
    id: input.id,
    ...chunkCoordinates(input.id, input.x, input.y),
    active: input.active,
    current: input.current,
    locationId: primary?.id,
    name: primary?.name ?? 'Chunk sin cartografiar',
    region: primary?.region ?? 'Frontera desconocida',
    environment: primary?.environment,
    biomeName: primary?.biomeName,
    danger: primary?.danger ?? 0,
    discovered: Boolean(primary?.discovered || input.settlements.length > 0 || input.locations.length > 0),
    connections: primary?.connections ?? [],
    resources: primary?.resources ?? [],
    summary: input.summary,
    lastSimulatedWorldTick: input.lastSimulatedWorldTick,
    creatureCount: input.creatures.length,
    npcCount: input.npcs.length,
    scarCount: input.scars.length,
    buildingCount: primary?.buildings.length ?? 0,
    settlementName: settlement?.name,
  };
}

/** Every known chunk (active materialized + archived), positioned by real chunk coordinates. */
export function getChunkMapEntries(state: GameState): ChunkMapEntry[] {
  const currentLocation = state.locations.find((location) => location.id === state.currentLocationId);
  const activeId = currentLocation?.chunkId ?? state.loadedChunkIds?.[0] ?? LEGACY_CHUNK_ID;
  const entries: ChunkMapEntry[] = [toEntry({
    id: activeId,
    ...chunkCoordinates(activeId),
    active: true,
    current: Boolean(currentLocation),
    locations: state.locations,
    creatures: state.creatures,
    npcs: state.npcs,
    settlements: state.settlements,
    scars: state.scars,
    summary: summarize(state.creatures, state.settlements, state.scars),
    lastSimulatedWorldTick: state.worldTick,
  })];
  for (const chunk of state.chunkStates ?? []) {
    if (chunk.id === activeId) continue;
    entries.push(toEntry({
      id: chunk.id,
      x: chunk.x,
      y: chunk.y,
      active: false,
      current: false,
      locations: chunk.locations,
      creatures: chunk.creatures,
      npcs: chunk.npcs,
      settlements: chunk.settlements,
      scars: chunk.scars,
      summary: chunk.summary,
      lastSimulatedWorldTick: chunk.lastSimulatedWorldTick,
    }));
  }
  return entries.sort((a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));
}

export function getChunkCoordinateBounds(coordinates: readonly { x: number; y: number }[], padding = 1): ChunkMapBounds {
  if (coordinates.length === 0) return { minX: -padding, maxX: padding, minY: -padding, maxY: padding, width: padding * 2 + 1, height: padding * 2 + 1 };
  const minX = Math.min(...coordinates.map((entry) => entry.x)) - padding;
  const maxX = Math.max(...coordinates.map((entry) => entry.x)) + padding;
  const minY = Math.min(...coordinates.map((entry) => entry.y)) - padding;
  const maxY = Math.max(...coordinates.map((entry) => entry.y)) + padding;
  return { minX, maxX, minY, maxY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

export function getChunkMapBounds(entries: readonly ChunkMapEntry[], padding = 1): ChunkMapBounds {
  return getChunkCoordinateBounds(entries, padding);
}

/** Percentage position within computed bounds; never caps or wraps nodes. */
export function chunkMapPosition(entry: Pick<ChunkMapEntry, 'x' | 'y'>, bounds: ChunkMapBounds): { left: number; top: number } {
  return {
    left: ((entry.x - bounds.minX + 0.5) / bounds.width) * 100,
    top: ((entry.y - bounds.minY + 0.5) / bounds.height) * 100,
  };
}

export function getKnownLocations(state: GameState): Location[] {
  return [...state.locations, ...(state.chunkStates ?? []).flatMap((chunk) => chunk.locations)];
}

export function findKnownLocation(state: GameState, locationId: string): Location | undefined {
  return getKnownLocations(state).find((location) => location.id === locationId);
}

export function getFrontierMapCoordinates(entries: readonly ChunkMapEntry[], origin?: { x: number; y: number }): ChunkCoordinate[] {
  const occupied = new Set(entries.map((entry) => getChunkId(entry.x, entry.y)));
  const frontier = new Map<string, ChunkCoordinate>();
  const sources = origin ? [origin] : entries.map((entry) => ({ x: entry.x, y: entry.y }));
  for (const source of sources) {
    for (const coordinate of getAdjacentChunkCoordinates(source)) {
      const key = getChunkId(coordinate.x, coordinate.y);
      if (!occupied.has(key)) frontier.set(key, coordinate);
    }
  }
  return [...frontier.values()];
}
