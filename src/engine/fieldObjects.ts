import { MAX_FIELD_CORPSES } from './types';
import type { AnatomyNode, Creature, FieldCache, GameState, Item } from './types';

const SYSTEM_CORPSE_TAGS = new Set(['cuerpo de bestia', 'muestra de bestia']);
const ANATOMY_PREFIX = 'parte:';
const ORIGIN_PREFIX = 'origen:';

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

type AnatomyLootKind = 'garra' | 'colmillo' | 'cuerno' | 'ala' | 'caparazon' | 'placas' | 'glandula' | 'piel' | 'hueso' | 'ojo' | 'circuito' | 'organo';

interface AnatomyLootRule {
  kind: AnatomyLootKind;
  pattern: RegExp;
  noun: string;
  family: 'bio' | 'fibra' | 'ceramica' | 'circuito';
  material: string;
}

const ANATOMY_LOOT_RULES: readonly AnatomyLootRule[] = [
  { kind: 'garra', pattern: /garra|uña|unas |pinza|prensil/, noun: 'Garras', family: 'bio', material: 'queratina' },
  { kind: 'colmillo', pattern: /colmillo|diente|denticion|mandibula|mordida|rádula|radula/, noun: 'Colmillos', family: 'bio', material: 'marfil' },
  { kind: 'cuerno', pattern: /cuerno|asta/, noun: 'Cuernos', family: 'bio', material: 'queratina' },
  { kind: 'ala', pattern: /ala|alas|elitro|pluma|vuelo|planeador/, noun: 'Alas', family: 'fibra', material: 'fibra alar' },
  { kind: 'caparazon', pattern: /caparaz|coraza|cuticula|concha/, noun: 'Caparazón', family: 'ceramica', material: 'cerámica biológica' },
  { kind: 'placas', pattern: /placa|escama|escudo|blindaje|costra|espina/, noun: 'Placas', family: 'ceramica', material: 'cerámica dérmica' },
  { kind: 'glandula', pattern: /glandula|veneno|toxina|sac.o|feromona/, noun: 'Glándulas', family: 'bio', material: 'bio' },
  { kind: 'piel', pattern: /piel|tegumento|pelaje|plumaje|membrana|dermis|epidermis/, noun: 'Piel', family: 'fibra', material: 'fibra dérmica' },
  { kind: 'hueso', pattern: /hueso|esqueleto|cartilago|tendon|musculo|articulacion/, noun: 'Huesos', family: 'bio', material: 'bio' },
  { kind: 'ojo', pattern: /ojo|vista|retina|cristalino|fotorreceptor|ocelo/, noun: 'Ojos', family: 'bio', material: 'bio' },
  { kind: 'circuito', pattern: /circuito|procesador|bateria|implante|nodo|sensor cibernetico|puerto neural|nanocable/, noun: 'Módulo neural', family: 'circuito', material: 'circuito' },
  { kind: 'organo', pattern: /corazon|pulmon|branquia|higado|estomago|organo|viscera|sangre|hemolinfa/, noun: 'Órganos', family: 'bio', material: 'bio' },
];

const ANATOMY_RULE_BY_KIND: Readonly<Record<AnatomyLootKind, AnatomyLootRule>> = Object.fromEntries(
  ANATOMY_LOOT_RULES.map((rule) => [rule.kind, rule]),
) as Record<AnatomyLootKind, AnatomyLootRule>;

function normalizeText(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

interface AnatomyPartDescriptor {
  kind: AnatomyLootKind;
  label: string;
  nodeName: string;
}

function collectAnatomyParts(anatomy: readonly AnatomyNode[] | undefined): AnatomyPartDescriptor[] {
  if (!anatomy?.length) return [];
  const found = new Map<AnatomyLootKind, AnatomyPartDescriptor>();
  const visit = (node: AnatomyNode, depth: number) => {
    if (depth > 2) return;
    const text = normalizeText(`${node.name} ${node.function}`);
    for (const rule of ANATOMY_LOOT_RULES) {
      if (found.has(rule.kind) || !rule.pattern.test(text)) continue;
      found.set(rule.kind, { kind: rule.kind, label: rule.noun, nodeName: node.name });
    }
    for (const child of node.children) visit(child, depth + 1);
  };
  for (const node of anatomy) visit(node, 0);
  return [...found.values()].slice(0, 5);
}

/** Neutralized beasts remain in the sector as collectible, dismantlable objects. */
export function createBeastCorpse(creature: Creature, seed: string, sectorId: string, locationName?: string): Item {
  const resources = creature.resources.slice(0, 2);
  const anatomyParts = collectAnatomyParts(creature.anatomy);
  const partLabels = anatomyParts.map((part) => part.label.toLowerCase());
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
      `origen:${creature.species}`,
      ...anatomyParts.map((part) => `${ANATOMY_PREFIX}${part.kind}`),
      ...resources,
    ])),
    material: 'muestra de bestia',
    description: `Restos de ${creature.name} (${creature.species}) en ${locationName ?? sectorId}. Recógelos y desmóntalos para obtener tejido y partes anatómicas${partLabels.length ? `: ${partLabels.join(', ')}` : ''}.${resources.length ? ` Partes identificables: ${resources.join(', ')}.` : ''}`,
  };
}

export function addFieldCorpse(cache: FieldCache | undefined, corpse: Item): FieldCache {
  const corpses = [...(cache?.corpses ?? []), corpse];
  return {
    ...cache,
    corpses: corpses.slice(-MAX_FIELD_CORPSES),
  };
}

function bodyPartItem(
  corpse: Item,
  species: string,
  kind: AnatomyLootKind,
  units: number,
  extraSamples: number,
  index: number,
): Item {
  const rule = ANATOMY_RULE_BY_KIND[kind];
  const suffix = kind === 'ojo' ? '' : kind === 'glandula' ? '' : '';
  const name = rule.kind === 'circuito'
    ? `Circuito neural de ${species}`
    : `${rule.noun} de ${species}${suffix}`;
  const quantity = Math.max(1, units + (extraSamples > 0 && index === 0 ? extraSamples : 0));
  const originProperty = corpse.properties.find((property) => property.startsWith(ORIGIN_PREFIX));
  return {
    ...corpse,
    id: `${corpse.id}-${kind}`,
    seed: `${corpse.seed}:${kind}`,
    name,
    category: 'material',
    subtype: `parte_${kind}`,
    condition: 100,
    quantity,
    value: Math.max(2, Math.round(corpse.value * (kind === 'circuito' ? 0.9 : 0.55))),
    weight: kind === 'hueso' || kind === 'caparazon' ? 1.1 : 0.6,
    slot: undefined,
    stats: {},
    properties: Array.from(new Set([
      'parte anatomica', kind, rule.family, rule.material, 'muestra de bestia', `familia:${rule.family}`,
      ...(originProperty ? [originProperty] : []),
    ])),
    material: rule.material,
    description: `${rule.noun} recuperados de ${corpse.name}; material ${rule.family} apto para fabricación, trueque e investigación.`,
  };
}

/** Dismantling a collected corpse yields tissue plus anatomy-derived parts matching the creature's body. */
export function dismantleCorpseItem(corpse: Item, extraSamples: number, quantity = 1): Item[] {
  const units = Math.max(1, Math.floor(quantity));
  const originProperty = corpse.properties.find((property) => property.startsWith(ORIGIN_PREFIX));
  const partKinds = corpse.properties
    .filter((property) => property.startsWith(ANATOMY_PREFIX))
    .map((property) => property.slice(ANATOMY_PREFIX.length))
    .filter((kind): kind is AnatomyLootKind => kind in ANATOMY_RULE_BY_KIND);
  const species = originProperty?.slice(ORIGIN_PREFIX.length) ?? corpse.name.replace(/^Cuerpo de\s+/i, '');

  const tissueQuantity = units * Math.max(1, 1 + Math.max(0, extraSamples));
  const tissue: Item = {
    ...corpse,
    id: `${corpse.id}-tejido`,
    seed: `${corpse.seed}:tejido`,
    name: `Tejido de ${species}`,
    category: 'material',
    subtype: 'muestra_bestia',
    rarity: corpse.rarity,
    quality: corpse.quality,
    condition: 100,
    quantity: tissueQuantity,
    value: Math.max(2, Math.round(corpse.value / 2)),
    weight: 0.4,
    slot: undefined,
    stats: {},
    properties: ['muestra de bestia', 'bio', 'tejido', 'familia:bio', ...(originProperty ? [originProperty] : [])],
    material: 'bio',
    description: `Tejido y biomaterial extraído de ${corpse.name}; apto para fabricación e investigación.`,
  };

  if (partKinds.length > 0) {
    const uniqueKinds = [...new Set(partKinds)];
    return [tissue, ...uniqueKinds.map((kind, index) => bodyPartItem(corpse, species, kind, units, extraSamples, index))];
  }

  // Legacy corpses created before anatomy tags existed keep their original sample + first named part output.
  const tagFreeProperties = corpse.properties.filter((property) => !property.startsWith('sector:') && !SYSTEM_CORPSE_TAGS.has(property));
  const namedPart = tagFreeProperties[0];
  if (!namedPart) return [tissue];
  const part: Item = {
    ...tissue,
    id: `${corpse.id}-parte`,
    seed: `${corpse.seed}:parte`,
    name: `Pieza de ${namedPart}`,
    subtype: 'parte_anatomica',
    quantity: units,
    weight: 0.7,
    properties: Array.from(new Set(['parte anatomica', 'bio', namedPart])),
    description: `Pieza anatómica recuperada al desmantelar ${corpse.name}.`,
  };
  return [tissue, part];
}
