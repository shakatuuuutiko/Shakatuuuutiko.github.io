import type { Environment, FactionKind, ItemCategory, WorldEvent } from '../engine/types';
import { createRng, pick } from '../engine/random';
import {
  CREATURE_ARCHETYPES as LEGACY_CREATURE_ARCHETYPES,
  ENVIRONMENT_DETAILS,
  ITEM_COMPONENTS as LEGACY_ITEM_COMPONENTS,
  LOCATION_ARCHETYPES as LEGACY_LOCATION_ARCHETYPES,
  NPC_BEHAVIORS,
  NPC_ROLES,
  NPC_TRAITS,
  SCAR_TEMPLATES as LEGACY_SCAR_TEMPLATES,
} from './datasets';
import { BIOME_CATALOG, type BiomeProfile } from './catalog-fragments/biomes';
import { LIFEFORM_CATALOG, type ExpandedCreatureArchetype } from './catalog-fragments/lifeforms';
import { ANATOMY_PART_CATALOG, ANATOMY_SUBPART_CATALOG } from './catalog-fragments/anatomy';
import { ITEM_COMPONENT_CATALOG, MATERIAL_CATALOG, type ItemComponentRecord } from './catalog-fragments/items';
import {
  BUILDING_CATALOG,
  LOCATION_VARIANTS,
  MISSION_CONTRACTS,
  NPC_BEHAVIOR_CATALOG,
  NPC_ROLE_CATALOG,
  NPC_TRAIT_CATALOG,
  WORLD_EVENT_CATALOG,
} from './catalog-fragments/worldContent';
import {
  ANOMALY_CATALOG,
  DIMENSIONAL_SCAR_TEMPLATES,
  FACTION_PROFILE_CATALOG,
} from './catalog-fragments/scarsAndFactions';

export type { BiomeProfile };
export { BIOME_CATALOG };
type LegacyCreatureArchetype = (typeof LEGACY_CREATURE_ARCHETYPES)[number] & {
  id?: string;
  origin?: string;
  bodyPlan?: string;
  habitatTags?: readonly string[];
  variant?: string;
};
export type CatalogCreatureArchetype = ExpandedCreatureArchetype | LegacyCreatureArchetype;

export const ALL_CREATURE_ARCHETYPES: readonly CatalogCreatureArchetype[] = [
  ...LEGACY_CREATURE_ARCHETYPES,
  ...LIFEFORM_CATALOG,
];

export const ALL_LOCATION_ARCHETYPES = [...LEGACY_LOCATION_ARCHETYPES, ...LOCATION_VARIANTS] as const;
export const ALL_SCAR_TEMPLATES = [
  ...LEGACY_SCAR_TEMPLATES,
  ...DIMENSIONAL_SCAR_TEMPLATES.map((profile) => ({
    dimension: profile.dimension,
    environment: profile.parentEnvironment,
    anomaly: profile.anomaly,
    ecosystem: profile.ecosystem,
    hazards: profile.hazards,
    events: profile.events,
  })),
] as const;

export function getBiomeById(id: string | undefined): BiomeProfile | undefined {
  return id ? BIOME_CATALOG.find((biome) => biome.id === id) : undefined;
}

export function selectBiome(seed: string | number, options: {
  environment?: Environment;
  dimensional?: boolean;
  parentEnvironment?: Environment;
} = {}): BiomeProfile {
  let candidates = BIOME_CATALOG.filter((biome) =>
    (options.environment === undefined || biome.environment === options.environment)
    && (options.dimensional === undefined || biome.dimensional === options.dimensional)
    && (options.parentEnvironment === undefined || biome.parentEnvironment === options.parentEnvironment));
  if (!candidates.length && options.dimensional) candidates = BIOME_CATALOG.filter((biome) => biome.dimensional);
  if (!candidates.length && options.environment) candidates = BIOME_CATALOG.filter((biome) => biome.environment === options.environment);
  return pick(createRng(seed), candidates.length ? candidates : BIOME_CATALOG);
}

export function getCreatureArchetypes(environment: Environment, biomeId?: string): CatalogCreatureArchetype[] {
  const broad = ALL_CREATURE_ARCHETYPES.filter((entry) => entry.environments.includes(environment));
  const biome = getBiomeById(biomeId);
  if (!biome) return broad.length ? broad : [...ALL_CREATURE_ARCHETYPES];
  const filtered = broad.filter((entry) => {
    const tagged = 'habitatTags' in entry ? entry.habitatTags : undefined;
    if (biome.dimensional && (entry.origin === 'dimensional' || entry.environments.includes('cicatriz'))) {
      return !tagged?.length || tagged.some((tag) => biome.tags.includes(tag) || tag === 'dimensional');
    }
    return !tagged?.length || tagged.some((tag) => biome.tags.includes(tag) || tag === biome.parentEnvironment);
  });
  return filtered.length ? filtered : broad.length ? broad : [...ALL_CREATURE_ARCHETYPES];
}

export function getItemComponents(category: ItemCategory, environment: Environment): string[] {
  return getItemComponentRecords(category, environment).map((component) => component.name);
}

export function getItemComponentRecords(category: ItemCategory, environment: Environment): ItemComponentRecord[] {
  const base = LEGACY_ITEM_COMPONENTS[category].map((name, index) => ({ id: `legacy-${category}-${index}`, name, properties: [] as readonly string[] }));
  const additions = ITEM_COMPONENT_CATALOG[category]
    .filter((component) => !component.environments?.length || component.environments.includes(environment))
  const combined = [...base, ...additions];
  return combined.filter((component, index) => combined.findIndex((candidate) => candidate.name === component.name) === index);
}

export function getMaterials(environment: Environment): typeof MATERIAL_CATALOG[number][] {
  const valid = MATERIAL_CATALOG.filter((material) => Array.isArray(material.environments));
  const matches = valid.filter((material) => material.environments.includes(environment));
  return matches.length ? matches : [...valid];
}

export function getNpcRoles(kind: FactionKind | 'independent'): readonly string[] {
  return NPC_ROLE_CATALOG[kind] ?? [...NPC_ROLES];
}

export function getNpcTraits(): readonly string[] {
  return [...NPC_TRAITS, ...NPC_TRAIT_CATALOG];
}

export function getNpcBehaviors(): readonly string[] {
  return [...NPC_BEHAVIORS, ...NPC_BEHAVIOR_CATALOG];
}

export function getFactionProfiles(kind: FactionKind) {
  return FACTION_PROFILE_CATALOG[kind];
}

export function getWorldEventTemplates(kind: WorldEvent['kind']) {
  return WORLD_EVENT_CATALOG.filter((event) => event.kind === kind);
}

export function getScarBiome(seed: string | number, parentEnvironment: Environment): BiomeProfile {
  return selectBiome(seed, { environment: 'cicatriz', dimensional: true, parentEnvironment });
}

export const CATALOG_COUNTS = {
  biomes: BIOME_CATALOG.length,
  creatureArchetypes: ALL_CREATURE_ARCHETYPES.length,
  anatomyParts: ANATOMY_PART_CATALOG.length,
  anatomySubparts: ANATOMY_SUBPART_CATALOG.length,
  itemComponents: Object.values(ITEM_COMPONENT_CATALOG).reduce((sum, items) => sum + items.length, 0),
  materials: MATERIAL_CATALOG.length,
  locations: ALL_LOCATION_ARCHETYPES.length,
  buildings: Object.values(BUILDING_CATALOG).reduce((sum, entries) => sum + entries.length, 0),
  npcRoles: Object.values(NPC_ROLE_CATALOG).reduce((sum, entries) => sum + entries.length, 0),
  npcTraits: NPC_TRAIT_CATALOG.length,
  npcBehaviors: NPC_BEHAVIOR_CATALOG.length,
  missions: MISSION_CONTRACTS.length,
  events: WORLD_EVENT_CATALOG.length,
  scarProfiles: DIMENSIONAL_SCAR_TEMPLATES.length,
  anomalies: ANOMALY_CATALOG.length,
  factionProfiles: Object.values(FACTION_PROFILE_CATALOG).reduce((sum, entries) => sum + entries.length, 0),
  contextualDetails: Object.values(ENVIRONMENT_DETAILS).reduce((sum, details) => sum + details.terrains.length + details.materials.length + details.resources.length + details.hazards.length + details.niches.length, 0),
};

export const TOTAL_CATALOG_RECORDS = Object.values(CATALOG_COUNTS).reduce((sum, count) => sum + count, 0);
