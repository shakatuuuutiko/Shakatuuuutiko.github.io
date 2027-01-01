import type { WorldThemeId } from './multiverse';

export type Rarity = 'comun' | 'poco_comun' | 'raro' | 'epico' | 'anomalo' | 'reliquia';
export type Quality = 'improvisada' | 'estandar' | 'refinada' | 'experimental';
export type Environment = 'neon' | 'paramo' | 'ruinas' | 'cicatriz' | 'marisma' | 'orbital' | 'subterraneo';
export type FactionKind = 'corporacion' | 'militar' | 'sindicato' | 'cazadores' | 'comunidad' | 'ciencia' | 'portal';
export type ItemCategory = 'arma' | 'armadura' | 'ciberware' | 'herramienta' | 'material' | 'dispositivo' | 'reliquia' | 'consumible' | 'carcasa' | 'caja';
export type SkillBranch = 'combate' | 'infiltracion' | 'cibermejoras' | 'saber_portales' | 'mente';
export type ScarState = 'latente' | 'estable' | 'volatil' | 'colapsando' | 'sellada' | 'disipada';
export type RiskBand = 'bajo' | 'moderado' | 'alto' | 'extremo';
export type MissionObjectiveType = 'visit' | 'scan' | 'survey' | 'recover' | 'hunt';
export type BloodlineTier = 'inferior' | 'intermedio' | 'superior';
export type ResearchMethod = 'procedural' | 'reverse_engineering' | 'information_theft';
export type ResearchDomain = 'armamento' | 'proteccion' | 'herramientas' | 'ciberware' | 'arquitectura' | 'medicina';
export const MAX_BONDED_CREATURES = 2;
export const MAX_BONDED_CREATURES_CAP = 100;
export const MAX_BEAST_POWERS = 3;
export const MIN_LIVE_CREATURES_PER_ZONE = 2;
export const MAX_LIVE_CREATURES_PER_ZONE = 4;
export const MAX_FIELD_CORPSES = 40;
export const GAME_SCHEMA_VERSION = 16;

export interface FieldCache {
  /** Neutralized beast corpses left in the sector, tagged with `sector:<locationId>`. */
  corpses: Item[];
  /** Deterministic seed salt for periodic local fauna respawns. */
  respawnSalt?: string;
}

export type AttributeKey = 'fuerza' | 'reflejos' | 'temple' | 'ingenio' | 'sintonia' | 'nexo';

export interface Attributes {
  fuerza: number;
  reflejos: number;
  temple: number;
  ingenio: number;
  sintonia: number;
  /** Estadística mental neutral, igual en todos los mundos y ligada al Nexo. */
  nexo: number;
}

export type AttributeProgress = Record<AttributeKey, number>;

export type AttributeTrainingMethod = 'academia' | 'campo' | 'nexo';

export interface Skill {
  id: string;
  name: string;
  branch: SkillBranch;
  rank: number;
  xp: number;
  description: string;
}

export interface Item {
  id: string;
  seed: string;
  contextBiomeId?: string;
  contextBiomeName?: string;
  name: string;
  category: ItemCategory;
  subtype: string;
  rarity: Rarity;
  quality: Quality;
  condition: number;
  quantity: number;
  value: number;
  weight: number;
  slot?: 'arma' | 'torso' | 'cabeza' | 'implante' | 'herramienta';
  stats: Record<string, number>;
  properties: string[];
  material: string;
  description: string;
}

export interface Character {
  id: string;
  name: string;
  profession: string;
  background: string;
  level: number;
  xp: number;
  attributes: Attributes;
  /** Experiencia de práctica acumulada para cada atributo. */
  attributeXp: AttributeProgress;
  skills: Skill[];
  health: number;
  maxHealth: number;
  stamina: number;
  maxStamina: number;
  radiation: number;
  credits: number;
  inventory: Item[];
  installedCyberware: Item[];
  beastPowers: BeastPower[];
  equipped: Partial<Record<'arma' | 'torso' | 'cabeza' | 'implante' | 'herramienta', string>>;
  cyberwareLoad: number;
  cyberwareLimit: number;
  factionStanding: Record<string, number>;
  memberFactionIds: string[];
  injuries: string[];
}

export interface AnatomyNode {
  id: string;
  name: string;
  quantity: number;
  function: string;
  children: AnatomyNode[];
  exotic?: boolean;
}

export interface Creature {
  id: string;
  seed: string;
  archetypeId?: string;
  biomeId?: string;
  biomeName?: string;
  bodyPlan?: string;
  origin?: 'real' | 'mitologica' | 'fantastica' | 'original' | 'biomecanica' | 'sintetica' | 'dimensional';
  anatomy?: AnatomyNode[];
  name: string;
  species: string;
  category: string;
  variant: string;
  subvariant?: string;
  tertiaryVariant?: string;
  lineage: string;
  lineageTier: BloodlineTier;
  lineageEvolvable: boolean;
  lineageXp: number;
  lineageBondRewarded: boolean;
  bond?: CreatureBond;
  powerExtracted: boolean;
  traits: string[];
  environment: Environment;
  size: string;
  rarity: Rarity;
  threat: number;
  intelligence: number;
  aggression: number;
  population: number;
  health: number;
  maxHealth: number;
  behavior: string;
  ecology: string;
  foodChain: 'depredador' | 'presa' | 'carroñero' | 'simbionte' | 'apex';
  preySpecies: string[];
  territory: string;
  reproduction: 'sexual' | 'asexual' | 'none';
  migrationTendency: number;
  abilities: string[];
  resistances: string[];
  weaknesses: string[];
  resources: string[];
  discovered: boolean;
  locationId: string;
}

export interface CreatureBond {
  kind: 'domada' | 'esclavizada';
  ownerId: string;
  loyalty: number;
  bondedAtTick: number;
}

export interface BeastPower {
  id: string;
  name: string;
  sourceCreatureId: string;
  sourceSpecies: string;
  lineage: string;
  lineageTier: BloodlineTier;
  attribute: keyof Attributes;
  bonus: number;
  acquiredTick: number;
}

export interface Npc {
  id: string;
  seed: string;
  name: string;
  role: string;
  basicInfo?: string;
  hiddenInfo?: string;
  visualDescription?: string;
  factionId?: string;
  locationId: string;
  disposition: number;
  credits: number;
  trait: string;
  behavior: string;
  inventory: Item[];
  alive: boolean;
  special?: boolean;
}

export interface Faction {
  id: string;
  name: string;
  kind: FactionKind;
  objective: string;
  resources: number;
  territoryIds: string[];
  members: number;
  relations: Record<string, number>;
  influence: number;
  activity: string;
  hiddenInfo: string;
}

export interface Location {
  id: string;
  seed: string;
  chunkId?: string;
  chunkX?: number;
  chunkY?: number;
  biomeId?: string;
  biomeName?: string;
  name: string;
  region: string;
  environment: Environment;
  description: string;
  danger: number;
  population: number;
  factionControl?: string;
  tags: string[];
  connections: string[];
  resources: string[];
  buildings: Building[];
  discovered: boolean;
  settlementId?: string;
}

export interface Building {
  id: string;
  seed: string;
  name: string;
  type: string;
  description: string;
  condition: number;
  era: 'precolapso' | 'hibrido' | 'reconstruccion';
  services: string[];
  factionControl?: string;
  /** Identificador del personaje que se apropió del edificio/vehículo, si corresponde. */
  ownerId?: string;
}

export interface Settlement {
  id: string;
  name: string;
  locationId: string;
  biomeId?: string;
  biomeName?: string;
  population: number;
  demographics: Record<string, number>;
  stability: number;
  resources: Record<string, number>;
  production: string[];
  consumption: string[];
  market: MarketListing[];
  factionIds: string[];
}

export interface MarketListing {
  itemKey: string;
  label: string;
  basePrice: number;
  supply: number;
  demand: number;
  stock: number;
  category: ItemCategory | 'recurso';
  eventModifier?: number;
}

export interface Scar {
  id: string;
  seed: string;
  createdAtTick: number;
  dissipatedAtTick?: number;
  originLocationId?: string;
  originEnvironment?: Environment;
  originBiomeId?: string;
  originBiomeName?: string;
  biomeId?: string;
  biomeName?: string;
  name: string;
  dimension: string;
  environment: Environment;
  instability: number;
  state: ScarState;
  anomaly: string;
  ecosystem: string;
  creatures: string[];
  residentCreatureIds?: string[];
  resources: string[];
  technology: string[];
  hazards: string[];
  events: string[];
  apexId?: string;
  apexDefeated?: boolean;
  extraction: string;
  discovered: boolean;
  collapsed: boolean;
}

export interface Mission {
  id: string;
  seed: string;
  title: string;
  source: string;
  description: string;
  objective: string;
  rewardCredits: number;
  rewardRep: number;
  targetLocationId: string;
  objectiveType?: MissionObjectiveType;
  targetKey?: string;
  progress?: number;
  required?: number;
  status: 'disponible' | 'activa' | 'completada' | 'fallida';
  risk: RiskBand;
}

export interface ResearchProject {
  id: string;
  seed: string;
  method: ResearchMethod;
  domain: ResearchDomain;
  blueprintId: string;
  title: string;
  description: string;
  targetId?: string;
  /** Elapsed world hours since the project started. */
  elapsedHours: number;
  /** World hours required to complete the project automatically. */
  requiredHours: number;
  status: 'active' | 'completed';
  createdAtTick: number;
  completedAtTick?: number;
  /** Covert extraction left a trace; completing the theft costs faction standing. */
  compromised?: boolean;
}

export interface WorldEvent {
  id: string;
  tick: number;
  title: string;
  description: string;
  kind: 'faccion' | 'mercado' | 'ecologia' | 'cicatriz' | 'asentamiento' | 'jugador';
  locationId?: string;
  authorSeedId?: string;
}

export interface JournalEntry {
  id: string;
  tick: number;
  timeLabel: string;
  kind: 'narracion' | 'accion' | 'combate' | 'mundo' | 'sistema' | 'descubrimiento';
  text: string;
  tags?: string[];
}

export interface Expedition {
  scarId: string;
  turns: number;
  collected: Item[];
  discovered: string[];
  extractionWindow: number;
  apexAwakened: boolean;
}

export interface GameState {
  schemaVersion: number;
  seed: string;
  /** Multiverse theme governing the world's setting and presentation. */
  themeId?: WorldThemeId;
  /** Player-chosen name for this world in the Nexo library. */
  worldName?: string;
  /** Total state-changing operations; not a measure of elapsed world time. */
  tick: number;
  /** Hours advanced by the world simulation. */
  worldTick: number;
  /** Per-character action sequence used for deterministic action rolls and IDs. */
  actionCount: number;
  day: number;
  hour: number;
  player: Character;
  currentLocationId: string;
  /** Chunks whose entities are materialized in the top-level entity arrays. */
  loadedChunkIds?: string[];
  /** Inactive/discovered chunks summarized and preserved for deterministic restoration on return. */
  chunkStates?: WorldChunkState[];
  locations: Location[];
  creatures: Creature[];
  npcs: Npc[];
  factions: Faction[];
  settlements: Settlement[];
  scars: Scar[];
  missions: Mission[];
  researchProjects: ResearchProject[];
  unlockedRecipeIds: string[];
  events: WorldEvent[];
  journal: JournalEntry[];
  discoveries: string[];
  knownCreatureIds: string[];
  /** Field-held objects such as beast corpses that must be collected before use. */
  fieldCache?: FieldCache;
  expedition?: Expedition;
  /** Location set as the player's home base for fast travel. */
  homeBaseId?: string;
  /** Locations claimed as secondary outposts/bases. */
  outposts?: string[];
  /** Wall-clock epoch (ms) until which each exact ×N command or repeated action stays blocked. */
  repeatCooldowns?: Record<string, number>;
}

export interface WorldChunkState {
  id: string;
  x: number;
  y: number;
  lastSimulatedWorldTick: number;
  summary: {
    population: number;
    settlementCount: number;
    averageStability: number;
    activeScarCount: number;
  };
  locations: Location[];
  creatures: Creature[];
  npcs: Npc[];
  settlements: Settlement[];
  scars: Scar[];
}

export interface ActionOutcome {
  state: GameState;
  heading: string;
  narrative: string;
  roll?: { label: string; total: number; target: number; success: boolean };
  events: WorldEvent[];
  consequence?: string;
}
