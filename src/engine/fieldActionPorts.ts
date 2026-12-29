import type {
  Creature,
  Environment,
  Faction,
  FactionKind,
  GameState,
  Location,
  Mission,
  Npc,
  Scar,
  Settlement,
  WorldChunkState,
  WorldEvent,
} from './types';
import type { ChunkCoordinate } from '../world/chunkCoordinates';

export interface WorldAdvanceResult {
  state: GameState;
  events: WorldEvent[];
}

/** Runtime capabilities used by frontier scouting and Scar scans. Implementations live in the application layer. */
export interface FieldActionPorts {
  generateLocation(seed: string | number, regionIndex?: number, environment?: Environment): Location;
  generateWorldChunk(
    seed: string | number,
    coordinate: ChunkCoordinate,
    options?: { themeId?: string; factions?: readonly Faction[]; tick?: number },
  ): WorldChunkState;
  generateFaction(seed: string | number, kind?: FactionKind, territoryIds?: readonly string[]): Faction;
  generateSettlement(seed: string | number, locationId: string, factions: readonly Faction[], biomeId?: string): Settlement;
  generateCreature(seed: string | number, environment: Environment, locationId: string, biomeId?: string): Creature;
  generateNpc(seed: string | number, locationId: string, factions: readonly Faction[], environment?: Environment, biomeId?: string): Npc;
  generateMission(seed: string | number, locations: readonly Location[], factions: readonly Faction[]): Mission;
  generateScar(seed: string | number, environment?: Environment, originBiomeId?: string, createdAtTick?: number): Scar;
  generateEncounter(seed: string | number, environment: Environment, locationId: string, pressure?: number, biomeId?: string): Creature[];
  generateLocalFauna(seed: string | number, environment: Environment, locationId: string, pressure?: number, biomeId?: string): Creature[];
  advanceWorld(state: GameState): WorldAdvanceResult;
  /** Optional wall clock used by real-time usage timers (e.g. ×N repeat cooldown). */
  now?: () => number;
}
