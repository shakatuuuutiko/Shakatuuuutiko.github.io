import { MAX_FIELD_CORPSES } from './types';
import type { Creature, FieldCache, GameState, Item } from './types';

const SYSTEM_CORPSE_TAGS = new Set(['cuerpo de bestia', 'muestra de bestia']);

export function corpseSectorProperty(sectorId: string): string {
  return `sector:${sectorId}`;
}

export function isCorpseInSector(corpse: Item, sectorId: string): boolean {
  return corpse.properties.includes(corpseSectorProperty(sectorId));
}

export function fieldCorpses(state: GameState): Item[] {
  return state.fieldCache?.corpses ?? [];
}

export function corpsesInSector(state: GameState, sectorId: string): Item[] {
  return fieldCorpses(state).filter((corpse) => isCorpseInSector(corpse, sectorId));
}

/** Neutralized beasts remain in the sector as collectible, dismantlable objects. */
export function createBeastCorpse(creature: Creature, seed: string, sectorId: string, locationName?: string): Item {
  const resources = creature.resources.slice(0, 2);
  return {
    id: `corpse-${seed}`,
    seed,
    ...(creature.biomeId ? { contextBiomeId: creature.biomeId } : {}),
    ...(creature.biomeName ? { contextBiomeName: creature.biomeName } : {}),
    name: `Cuerpo de ${creature.name}`,
    category: 'carcasa',
    subtype: 'cuerpo_bestia',
    rarity: creature.rarity,
    quality: 'estandar',
    condition: 100,
    quantity: 1,
    value: Math.max(4, creature.threat * 3 + (creature.foodChain === 'apex' ? 25 : 0)),
    weight: Math.max(2, creature.threat * 1.5),
    stats: {},
    properties: Array.from(new Set([
      corpseSectorProperty(sectorId),
      'cuerpo de bestia',
      'muestra de bestia',
      ...resources,
    ])),
    material: 'muestra de bestia',
    description: `Restos de ${creature.name} (${creature.species}) en ${locationName ?? sectorId}. Recógelos y desmóntalos para obtener muestras y piezas anatómicas.${resources.length ? ` Partes identificables: ${resources.join(', ')}.` : ''}`,
  };
}

export function addFieldCorpse(cache: FieldCache | undefined, corpse: Item): FieldCache {
  const corpses = [...(cache?.corpses ?? []), corpse];
  return {
    ...cache,
    corpses: corpses.slice(-MAX_FIELD_CORPSES),
  };
}

/** Dismantling a collected corpse yields a sample usable by corpse recipes and an anatomy part. */
export function dismantleCorpseItem(corpse: Item, extraSamples: number): Item[] {
  const tagFreeProperties = corpse.properties.filter((property) => !property.startsWith('sector:') && !SYSTEM_CORPSE_TAGS.has(property));
  const sampleQuantity = Math.max(1, 1 + Math.max(0, extraSamples));
  const sample: Item = {
    ...corpse,
    id: `${corpse.id}-muestra`,
    seed: `${corpse.seed}:muestra`,
    name: 'Muestra de bestia',
    category: 'material',
    subtype: 'muestra_bestia',
    rarity: corpse.rarity,
    quality: corpse.quality,
    condition: 100,
    quantity: sampleQuantity,
    value: Math.max(2, Math.round(corpse.value / 2)),
    weight: 0.4,
    slot: undefined,
    stats: {},
    properties: Array.from(new Set(['muestra de bestia', 'bio', ...tagFreeProperties])),
    material: 'muestra de bestia',
    description: 'Tejido y biomaterial extraído de un cuerpo de bestia; apto para fabricación e investigación.',
  };
  const namedPart = tagFreeProperties[0];
  if (!namedPart) return [sample];
  const part: Item = {
    ...sample,
    id: `${corpse.id}-parte`,
    seed: `${corpse.seed}:parte`,
    name: `Pieza de ${namedPart}`,
    subtype: 'parte_anatomica',
    quantity: 1,
    weight: 0.7,
    properties: Array.from(new Set(['parte anatomica', 'bio', namedPart])),
    description: `Pieza anatómica recuperada al desmantelar ${corpse.name}.`,
  };
  return [sample, part];
}
