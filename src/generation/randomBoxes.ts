import type { Environment, Item, ItemCategory } from '../engine/types';
import { createRng, forkSeed, intBetween, pick, weighted } from '../engine/random';
import { generateItem } from './generators';
import { ITEM_COMPONENT_CATALOG, MATERIAL_CATALOG } from './catalog-fragments/items';
import { ITEM_CATEGORY_BASE_PRICE, ITEM_PROPERTIES, RARITY_MULTIPLIERS, QUALITY_MULTIPLIERS } from './datasets';
import {
  AFFINITY_LEXICON,
  BOX_PROPERTY_KEYS,
  BOX_INVENTORY_CAPS,
  QUALITY_WEIGHTS_BY_SOURCE,
  RARITY_WEIGHTS_BY_SOURCE,
  type AffinityEntry,
  type BoxSourceRule,
  isBoxSource,
  type BoxSource,
  getBoxRule,
  shouldDropBox,
  shouldMarketOfferBox,
} from './randomBoxConfig';

const normalize = (value: string): string =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const tokenize = (value: string): string[] =>
  normalize(value).split(/[^a-z0-9]+/).filter((token) => token.length > 0);

const ALL_REWARD_CATEGORIES: readonly ItemCategory[] = [
  'arma', 'armadura', 'ciberware', 'herramienta', 'material', 'dispositivo', 'reliquia', 'consumible', 'carcasa',
];

const ORIGIN_LABELS: Readonly<Record<BoxSource, string>> = {
  mercado: 'Mercado',
  tarea: 'Tarea',
  exploracion: 'Exploración',
  desmantelamiento_objeto: 'Desmantelamiento de objeto',
  desmantelamiento_criatura: 'Cuerpo de criatura',
};

const ORIGIN_SUBTYPES: Readonly<Record<BoxSource, string>> = {
  mercado: 'caja_mercado',
  tarea: 'caja_tarea',
  exploracion: 'caja_exploracion',
  desmantelamiento_objeto: 'caja_objeto',
  desmantelamiento_criatura: 'caja_criatura',
};

/** Señales extraídas de un origen para calcular afinidades. */
interface OriginSignals {
  tokens: string[];
  categories: string[];
  materials: string[];
  families: string[];
  traits: string[];
  environment?: Environment;
  sourceLabel: string;
}

const unique = <T,>(arr: T[]): T[] => [...new Set(arr)];

/**
 * Extrae señales de afinidad de cualquier origen: criatura, objeto desmantelado,
 * región/locación, facción, tarea o datos genéricos. No requiere tablas específicas
 * por criatura o región nueva: interpreta automáticamente atributos, etiquetas,
 * propiedades, materiales y categorías.
 */
function extractSignals(origin: unknown, source: BoxSource, environment?: Environment): OriginSignals {
  const tokens: string[] = [];
  const categories: string[] = [];
  const materials: string[] = [];
  const families: string[] = [];
  const traits: string[] = [];

  const addText = (text: string | undefined) => {
    if (text) tokens.push(...tokenize(text));
  };
  const addCategory = (cat: string | undefined) => {
    if (cat) categories.push(normalize(cat));
  };
  const addMaterial = (mat: string | undefined) => {
    if (mat) materials.push(normalize(mat));
  };

  if (origin && typeof origin === 'object') {
    const obj = origin as Record<string, unknown>;

    // Criatura
    if ('species' in obj || 'abilities' in obj || 'foodChain' in obj || 'resources' in obj) {
      addText(obj.species as string);
      addText(obj.name as string);
      addText(obj.category as string);
      addText(obj.origin as string);
      addText(obj.environment as string);
      addText(obj.foodChain as string);
      addText(obj.behavior as string);
      addText(obj.ecology as string);
      addText(obj.territory as string);
      if (Array.isArray(obj.abilities)) obj.abilities.forEach((t) => addText(String(t)));
      if (Array.isArray(obj.resistances)) obj.resistances.forEach((t) => addText(String(t)));
      if (Array.isArray(obj.weaknesses)) obj.weaknesses.forEach((t) => addText(String(t)));
      if (Array.isArray(obj.resources)) obj.resources.forEach((t) => addText(String(t)));
      if (Array.isArray(obj.traits)) obj.traits.forEach((t) => addText(String(t)));
      addCategory(obj.category as string);
      addMaterial(obj.material as string);
      materials.push(...(Array.isArray(obj.resources) ? obj.resources.map(String) : []));
      traits.push(...(Array.isArray(obj.traits) ? obj.traits.map(String) : []));
    }

    // Ítem desmantelado (cualquier categoría excepto caja)
    if ('category' in obj && typeof obj.category === 'string' && obj.category !== 'caja') {
      addCategory(obj.category as string);
      addText(obj.subtype as string);
      addText(obj.name as string);
      addMaterial(obj.material as string);
      if (Array.isArray(obj.properties)) obj.properties.forEach((t) => addText(String(t)));
      materials.push(obj.material as string);
    }

    // Locación / región
    if ('danger' in obj || 'tags' in obj || 'region' in obj) {
      addText(obj.name as string);
      addText(obj.region as string);
      addText(obj.description as string);
      addText(obj.environment as string);
      if (Array.isArray(obj.tags)) obj.tags.forEach((t) => addText(String(t)));
      if (Array.isArray(obj.resources)) obj.resources.forEach((t) => addText(String(t)));
      if (Array.isArray(obj.dangers)) obj.dangers.forEach((t) => addText(String(t)));
      addMaterial(obj.environment as string);
      families.push(...(Array.isArray(obj.resources) ? obj.resources.map(String) : []));
    }

    // Facción
    if ('kind' in obj && typeof obj.kind === 'string' && !('danger' in obj)) {
      addText(obj.name as string);
      addText(obj.kind as string);
      addText(obj.objective as string);
      addText(obj.activity as string);
      addText(obj.hiddenInfo as string);
      addCategory(obj.kind as string);
    }

    // Tarea
    if ('objectiveType' in obj || 'targetKey' in obj || 'risk' in obj) {
      addText(obj.title as string);
      addText(obj.description as string);
      addText(obj.objective as string);
      addText(obj.source as string);
      addText(obj.targetKey as string);
      addText(obj.risk as string);
    }
  }

  // Señales de entorno
  if (environment) {
    tokens.push(...tokenize(environment));
    materials.push(environment);
    traits.push(environment);
  }

  // Señales genéricas del source
  tokens.push(source);
  const sourceLabel = ORIGIN_LABELS[source];
  tokens.push(...tokenize(sourceLabel));

  return {
    tokens: unique(tokens),
    categories: unique(categories),
    materials: unique(materials),
    families: unique(families),
    traits: unique(traits),
    environment,
    sourceLabel,
  };
}

/**
 * Puntuación de afinidad para cada categoría de recompensa (excluyendo 'caja').
 * Combina el lexicón genérico, solapamiento de tokens con catálogos y menciones
 * directas de categoría.
 */
function scoreCategories(signals: OriginSignals): Record<ItemCategory, { score: number; level: 'fuerte' | 'moderada' | 'debil' | 'ninguna' }> {
  const scores: Record<ItemCategory, number> = {} as Record<ItemCategory, number>;
  for (const cat of ALL_REWARD_CATEGORIES) scores[cat] = 0;

  const allTokens = new Set([...signals.tokens, ...signals.categories, ...signals.materials, ...signals.families, ...signals.traits]);

  // 1. Lexicón genérico: palabra clave → pesos de categoría
  for (const token of allTokens) {
    const entry = AFFINITY_LEXICON[token];
    if (entry) {
      for (const [cat, weight] of Object.entries(entry.categories)) {
        scores[cat as ItemCategory] += weight;
      }
    }
  }

  // 2. Solapamiento de tokens con nombres de componentes de catálogo
  for (const cat of ALL_REWARD_CATEGORIES) {
    const components = ITEM_COMPONENT_CATALOG[cat];
    if (components) {
      for (const comp of components) {
        const compTokens = new Set(tokenize(comp.name));
        const overlap = [...allTokens].filter((t) => compTokens.has(t)).length;
        if (overlap > 0) scores[cat] += overlap * 0.5;
      }
    }
  }

  // 3. Solapamiento con nombres de materiales
  for (const mat of MATERIAL_CATALOG) {
    const matTokens = new Set(tokenize(mat.name));
    const overlap = [...allTokens].filter((t) => matTokens.has(t)).length;
    if (overlap > 0) scores['material'] += overlap * 0.5;
    if (signals.families.some((f) => mat.properties.includes(f))) {
      scores['material'] += 0.5;
    }
  }

  // 4. Mención directa de categoría
  for (const cat of signals.categories) {
    if (ALL_REWARD_CATEGORIES.includes(cat as ItemCategory)) {
      scores[cat as ItemCategory] += 2;
    }
  }

  // 5. Propiedades genéricas de ítem
  for (const prop of ITEM_PROPERTIES) {
    const propTokens = new Set(tokenize(prop));
    const overlap = [...allTokens].filter((t) => propTokens.has(t)).length;
    if (overlap > 0) {
      for (const cat of ALL_REWARD_CATEGORIES) {
        scores[cat] += overlap * 0.25;
      }
    }
  }

  // Normalizar a niveles
  const result: Record<ItemCategory, { score: number; level: 'fuerte' | 'moderada' | 'debil' | 'ninguna' }> = {} as Record<ItemCategory, { score: number; level: 'fuerte' | 'moderada' | 'debil' | 'ninguna' }>;
  const maxScore = Math.max(...Object.values(scores));
  for (const cat of ALL_REWARD_CATEGORIES) {
    const score = scores[cat];
    let level: 'fuerte' | 'moderada' | 'debil' | 'ninguna' = 'ninguna';
    if (maxScore > 0) {
      const ratio = score / maxScore;
      if (score >= 2 && ratio >= 0.6) level = 'fuerte';
      else if (score >= 1 && ratio >= 0.3) level = 'moderada';
      else if (score > 0) level = 'debil';
    }
    result[cat] = { score, level };
  }
  return result;
}

/**
 * Selecciona categorías de recompensa ponderadas por afinidad. Garantiza al menos
 * una categoría candidata incluso sin afinidades detectadas (fallback general).
 */
function selectRewardCategories(
  affinity: Record<ItemCategory, { score: number; level: 'fuerte' | 'moderada' | 'debil' | 'ninguna' }>,
  rng: () => number,
  count: number,
  materialBias = 0,
): ItemCategory[] {
  const weighted: Array<{ category: ItemCategory; weight: number }> = [];
  const hasAnyAffinity = Object.values(affinity).some((a) => a.level !== 'ninguna');

  for (const cat of ALL_REWARD_CATEGORIES) {
    const a = affinity[cat];
    // Incluso con afinidades fuertes se conserva una base para el resto de categorías:
    // así una caja nunca se queda con una sola recompensa por falta de candidatos.
    let weight = 1;
    if (a.level === 'fuerte') weight = 5;
    else if (a.level === 'moderada') weight = 3;
    else if (a.level === 'debil') weight = 1.2;
    else if (hasAnyAffinity) weight = 0.35;
    if (cat === 'material') weight *= 1 + materialBias;
    if (weight > 0) weighted.push({ category: cat, weight });
  }

  if (weighted.length === 0) {
    return ALL_REWARD_CATEGORIES.slice(0, count);
  }

  const selected: ItemCategory[] = [];
  const remaining = [...weighted];
  while (selected.length < count && remaining.length > 0) {
    const totalWeight = remaining.reduce((sum, entry) => sum + entry.weight, 0);
    const roll = rng() * totalWeight;
    let acc = 0;
    let chosenIndex = remaining.length - 1;
    for (let i = 0; i < remaining.length; i++) {
      acc += remaining[i]!.weight;
      if (roll <= acc) {
        chosenIndex = i;
        break;
      }
    }
    selected.push(remaining[chosenIndex]!.category);
    remaining.splice(chosenIndex, 1);
  }
  return selected;
}

/**
 * Ajusta el nivel de generación según la caja (rareza, calidad, fuente).
 */
function adjustedLevelForBox(box: Item, baseLevel: number, rng: () => number): number {
  const rarityMultiplier = { comun: 0, poco_comun: 1, raro: 2, epico: 3, anomalo: 4, reliquia: 5 }[box.rarity] ?? 0;
  const qualityMultiplier = { improvisada: -1, estandar: 0, refinada: 1, experimental: 2 }[box.quality] ?? 0;
  return Math.max(1, baseLevel + rarityMultiplier + qualityMultiplier + intBetween(rng, -1, 1));
}

/**
 * Crea una caja de recompensa procedural con metadatos de origen y procedencia.
 * La caja nunca se genera como recompensa dentro de otra caja.
 */
export function createRandomBox(
  seed: string | number,
  source: BoxSource,
  origin: unknown,
  environment: Environment = 'neon',
  level = 1,
  biomeId?: string,
): Item {
  const rng = createRng(forkSeed(seed, 'random-box:create'));
  const rule = getBoxRule(source);
  const signals = extractSignals(origin, source, environment);

  const rarity = pickRarityForBox(source, signals, rng, rule);
  const quality = pickQualityForBox(source, rng, rule);
  const baseLevel = Math.max(1, Math.floor(Number.isFinite(level) ? level : 1));
  const boxLevel = Math.max(1, baseLevel + rule.levelBonus + intBetween(rng, 0, 2));

  const subtype = ORIGIN_SUBTYPES[source];
  const boxSeed = forkSeed(seed, `box:${source}:${boxLevel}`);

  const originProperties: string[] = [
    BOX_PROPERTY_KEYS.origin,
    `${BOX_PROPERTY_KEYS.source}:${source}`,
    `${BOX_PROPERTY_KEYS.level}:${boxLevel}`,
    `${BOX_PROPERTY_KEYS.environment}:${environment}`,
  ];
  if (biomeId) originProperties.push(`${BOX_PROPERTY_KEYS.biome}:${biomeId}`);

  for (const cat of signals.categories) originProperties.push(`categoria_origen:${cat}`);
  for (const mat of signals.materials) originProperties.push(`material_origen:${mat}`);
  for (const trait of signals.traits.slice(0, 3)) originProperties.push(`rasgo_origen:${trait}`);

  const material = signals.materials[0] ?? pick(rng, ['tejido de bestia', 'acero recuperado', 'polímero sellado', 'cerámica de fase']);

  const name = `${pick(rng, ['Precintada', 'Sellada', 'de Campo', 'de Rescate', 'de Origen', 'de Frontera'])} ${ORIGIN_LABELS[source]}`;
  const description = `${name}: caja sellada de ${ORIGIN_LABELS[source].toLowerCase()} procedente de ${signals.sourceLabel}. Entorno ${environment}${biomeId ? ` · bioma ${biomeId}` : ''}. Nivel ${boxLevel}. El contenido es desconocido hasta abrirla.`;

  const rarityMultiplier = { comun: 1, poco_comun: 1.6, raro: 2.8, epico: 5, anomalo: 8, reliquia: 14 }[rarity];
  const qualityMultiplier = { improvisada: 0.65, estandar: 1, refinada: 1.45, experimental: 1.9 }[quality];

  const boxItem: Item = {
    id: `caja-${hashSeed(boxSeed).toString(16).padStart(8, '0')}`,
    seed: String(boxSeed),
    name,
    category: 'caja',
    subtype,
    rarity,
    quality,
    condition: 100,
    quantity: 1,
    value: Math.max(10, Math.round(45 * rarityMultiplier * qualityMultiplier * (0.7 + boxLevel * 0.12))),
    weight: 1.2,
    stats: {},
    properties: unique([...originProperties, 'caja', 'sellada']),
    material,
    description,
    ...(biomeId ? { contextBiomeId: biomeId } : {}),
  };
  return boxItem;
}

function hashSeed(seed: string | number): number {
  let hash = 0;
  const str = String(seed);
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return Math.abs(hash);
}

/**
 * Selecciona rareza para la caja según la fuente y las afinidades del origen.
 */
function lexiconRarityBoost(signals: OriginSignals): number {
  const allTokens = new Set([...signals.tokens, ...signals.categories, ...signals.materials, ...signals.families, ...signals.traits]);
  let boost = 0;
  for (const token of allTokens) {
    boost += AFFINITY_LEXICON[token]?.rarityBoost ?? 0;
  }
  return Math.min(0.75, boost);
}

function pickRarityForBox(
  source: BoxSource,
  signals: OriginSignals,
  rng: () => number,
  rule?: BoxSourceRule,
): 'comun' | 'poco_comun' | 'raro' | 'epico' | 'anomalo' | 'reliquia' {
  const base = { ...RARITY_WEIGHTS_BY_SOURCE[source] };
  const affinity = scoreCategories(signals);
  const hasStrong = Object.values(affinity).some((a) => a.level === 'fuerte');
  const bias = (rule?.rarityBias ?? 0) + lexiconRarityBoost(signals);
  const highFactor = 1 + Math.min(1, bias);
  if (hasStrong) {
    base.epico = (base.epico ?? 0) * 1.35;
    base.anomalo = (base.anomalo ?? 0) * 1.25;
    base.reliquia = (base.reliquia ?? 0) * 1.15;
    base.comun = Math.max(1, (base.comun ?? 1) * 0.7);
  }
  base.raro = (base.raro ?? 0) * (1 + (highFactor - 1) * 0.4);
  base.epico = (base.epico ?? 0) * highFactor;
  base.anomalo = (base.anomalo ?? 0) * (1 + (highFactor - 1) * 1.2);
  base.reliquia = (base.reliquia ?? 0) * (1 + (highFactor - 1) * 1.35);
  return weighted(rng, Object.entries(base).map(([value, weight]) => ({ value: value as 'comun' | 'poco_comun' | 'raro' | 'epico' | 'anomalo' | 'reliquia', weight })));
}

/**
 * Selecciona calidad para la caja según la fuente y su sesgo configurable.
 */
function pickQualityForBox(
  source: BoxSource,
  rng: () => number,
  rule?: BoxSourceRule,
): 'improvisada' | 'estandar' | 'refinada' | 'experimental' {
  const bias = rule?.qualityBias ?? 0;
  const base = { ...QUALITY_WEIGHTS_BY_SOURCE[source] };
  base.improvisada = (base.improvisada ?? 0) * Math.max(0.5, 1 - bias * 0.5);
  base.refinada = (base.refinada ?? 0) * (1 + bias * 0.6);
  base.experimental = (base.experimental ?? 0) * (1 + bias * 1.2);
  return weighted(rng, Object.entries(base).map(([value, weight]) => ({ value: value as 'improvisada' | 'estandar' | 'refinada' | 'experimental', weight })));
}

const RARITY_RANK: Record<Item['rarity'], number> = {
  comun: 0,
  poco_comun: 1,
  raro: 2,
  epico: 3,
  anomalo: 4,
  reliquia: 5,
};

/**
 * Dificultad = recompensa: la caja guía un techo razonable según su procedencia,
 * sin garantizar rarezas altas. Exploración/desmantelamiento pueden llegar más lejos,
 * pero mercados/tareas mantienen tetos inferiores.
 */
function rewardRarityWeights(source: BoxSource, boxRank: number): Partial<Record<Item['rarity'], number>> {
  if (source === 'mercado') {
    const maxRank = Math.min(3, Math.max(1, boxRank));
    return {
      comun: 42,
      poco_comun: 35,
      raro: maxRank >= 2 ? 18 : 10,
      epico: maxRank >= 3 ? 5 : 1,
    };
  }
  if (source === 'tarea') {
    const maxRank = Math.min(4, Math.max(1, boxRank));
    return {
      comun: 32,
      poco_comun: 38,
      raro: 20,
      epico: maxRank >= 3 ? 9 : 4,
      anomalo: maxRank >= 4 ? 1 : 0,
    };
  }
  if (source === 'exploracion') {
    return {
      comun: 20,
      poco_comun: 28,
      raro: 27,
      epico: 17,
      anomalo: boxRank >= 3 ? 6 : 2,
      reliquia: boxRank >= 5 ? 2 : 0.5,
    };
  }
  if (source === 'desmantelamiento_criatura') {
    return {
      comun: 24,
      poco_comun: 32,
      raro: 25,
      epico: 12,
      anomalo: boxRank >= 3 ? 5 : 1,
      reliquia: boxRank >= 5 ? 1.5 : 0.3,
    };
  }
  return {
    comun: 30,
    poco_comun: 34,
    raro: 24,
    epico: 9,
    anomalo: boxRank >= 3 ? 2 : 0.5,
    reliquia: boxRank >= 5 ? 0.5 : 0,
  };
}

function rewardQualityWeights(source: BoxSource, boxQuality: Item['quality']): Partial<Record<Item['quality'], number>> {
  const bias = boxQuality === 'experimental' ? 2 : boxQuality === 'refinada' ? 1 : boxQuality === 'estandar' ? 0 : -1;
  if (source === 'mercado') {
    return bias >= 1
      ? { estandar: 42, refinada: 42, experimental: 16 }
      : { improvisada: 18, estandar: 55, refinada: 27 };
  }
  if (source === 'tarea') {
    return bias >= 1
      ? { estandar: 38, refinada: 43, experimental: 19 }
      : { improvisada: 12, estandar: 48, refinada: 36, experimental: 4 };
  }
  return {
    improvisada: bias < 0 ? 12 : 5,
    estandar: 38,
    refinada: 38,
    experimental: bias >= 1 ? 19 : 8,
  };
}

function rewardSourcePremium(source: BoxSource, rarity: Item['rarity'], quality: Item['quality']): number {
  const difficulty = source === 'mercado' ? 0 : source === 'tarea' ? 4 : source === 'exploracion' ? 10 : 7;
  const rarityPremium = RARITY_RANK[rarity] * 18;
  const qualityPremium = quality === 'experimental' ? 36 : quality === 'refinada' ? 18 : quality === 'estandar' ? 6 : 0;
  return difficulty + rarityPremium + qualityPremium;
}

function rewardCoreStat(category: ItemCategory): string {
  return category === 'arma' ? 'daño'
    : category === 'armadura' ? 'proteccion'
      : category === 'ciberware' ? 'carga'
        : category === 'herramienta' ? 'utilidad'
          : category === 'consumible' ? 'recuperacion' : 'integridad';
}

/**
 * Mantiene coherentes las estadísticas del objeto cuando la rareza/calidad se
 * ajusta a la banda de la caja: escala el atributo principal con los mismos
 * multiplicadores que usa `generateItem`.
 */
function rescaleRewardStats(item: Item, oldRarity: Item['rarity'], oldQuality: Item['quality']): void {
  const oldScale = RARITY_MULTIPLIERS[oldRarity] * QUALITY_MULTIPLIERS[oldQuality];
  const newScale = RARITY_MULTIPLIERS[item.rarity] * QUALITY_MULTIPLIERS[item.quality];
  const statKey = rewardCoreStat(item.category);
  const current = item.stats[statKey];
  if (current === undefined || oldScale <= 0 || newScale === oldScale) return;
  item.stats = { ...item.stats, [statKey]: Math.max(1, Math.round(current * (newScale / oldScale))) };
}

/** Solapamiento real entre las propiedades del candidato y las señales del origen. */
function candidateAffinityScore(item: Item, signalTokens: ReadonlySet<string>): number {
  const itemTokens = new Set(tokenize(`${item.name} ${item.subtype} ${item.material} ${item.properties.join(' ')}`));
  let overlap = 0;
  for (const token of itemTokens) if (signalTokens.has(token)) overlap += 1;
  return overlap;
}

/**
 * Genera recompensas al abrir una caja. Reutiliza `generateItem` para todas las
 * categorías compatibles (excluyendo 'caja'), seleccionando candidatos por afinidad
 * y aplicando sesgos de rareza/calidad de la fuente de la caja.
 *
 * `unitIndex` permite que las unidades apiladas de una misma caja produzcan
 * aperturas distintas y deterministas.
 *
 * Devuelve los ítems generados y un resumen narrativo en español.
 */
export function openRandomBox(
  box: Item,
  environment: Environment,
  level: number,
  biomeId?: string,
  unitIndex = 0,
): { items: Item[]; summary: string } {
  if (box.category !== 'caja') {
    return { items: [], summary: 'Ese objeto no es una caja aleatoria.' };
  }

  const rng = createRng(forkSeed(box.seed, unitIndex > 0 ? `random-box:open:${unitIndex}` : 'random-box:open'));
  const sourceProp = box.properties.find((p) => p.startsWith(`${BOX_PROPERTY_KEYS.source}:`));
  const rawSource = sourceProp?.split(':')[1] ?? 'mercado';
  const source: BoxSource = isBoxSource(rawSource) ? rawSource : 'mercado';
  const rule = getBoxRule(source);

  // Extraer señales de la caja para mantener afinidad con el origen
  const origin = {
    name: box.name,
    category: box.subtype,
    material: box.material,
    properties: box.properties,
    environment,
  };
  const signals = extractSignals(origin, source, environment);
  const affinity = scoreCategories(signals);
  const signalTokens = new Set([...signals.tokens, ...signals.categories, ...signals.materials, ...signals.families, ...signals.traits]);

  const rewardCount = intBetween(rng, rule.rewardCount[0], rule.rewardCount[1]);
  const selectedCategories = selectRewardCategories(affinity, rng, rewardCount, rule.materialBias);

  const items: Item[] = [];
  const categoryNames: Record<ItemCategory, string> = {
    arma: 'arma', armadura: 'armadura', ciberware: 'ciberware', herramienta: 'herramienta',
    material: 'material', dispositivo: 'dispositivo', reliquia: 'reliquia', consumible: 'consumible', carcasa: 'carcasa', caja: 'caja',
  };
  const boxRank = RARITY_RANK[box.rarity];

  for (const cat of selectedCategories) {
    const rarityPool = rewardRarityWeights(source, boxRank);
    const qualityPool = rewardQualityWeights(source, box.quality);
    const targetRarity = weighted(rng, Object.entries(rarityPool).map(([rarity, weight]) => ({ value: rarity as Item['rarity'], weight })));
    const targetQuality = weighted(rng, Object.entries(qualityPool).map(([quality, weight]) => ({ value: quality as Item['quality'], weight })));

    // Generar varios candidatos y seleccionar el de mayor afinidad real con el origen.
    const candidates: Array<{ item: Item; score: number }> = [];
    const candidateCount = Math.min(5, Math.max(3, selectedCategories.length * 2));
    for (let i = 0; i < candidateCount; i++) {
      const candidateSeed = forkSeed(box.seed, `reward:${cat}:${i}`);
      const candidateLevel = adjustedLevelForBox(box, level, rng);
      const item = generateItem(candidateSeed, cat, environment, candidateLevel, biomeId);

      const previousRarity = item.rarity;
      const previousQuality = item.quality;
      item.rarity = targetRarity;
      item.quality = targetQuality;
      rescaleRewardStats(item, previousRarity, previousQuality);

      item.value = Math.max(1, Math.round(
        ITEM_CATEGORY_BASE_PRICE[cat]
        * RARITY_MULTIPLIERS[item.rarity]
        * QUALITY_MULTIPLIERS[item.quality]
        * (0.8 + candidateLevel * 0.14)
        + rewardSourcePremium(source, item.rarity, item.quality)
      ));
      const score = candidateAffinityScore(item, signalTokens) + item.value * 0.0005;
      candidates.push({ item, score });
    }

    let best = candidates[0]!.item;
    let bestScore = candidates[0]!.score;
    for (const candidate of candidates.slice(1)) {
      if (candidate.score > bestScore) {
        best = candidate.item;
        bestScore = candidate.score;
      }
    }

    // Añadir metadatos de procedencia de la caja
    const sourceValue = sourceProp ? sourceProp.split(':')[1] : 'desconocida';
    best.properties = unique([...best.properties, `origen_caja:${box.name}`, `fuente_caja:${sourceValue}`]);
    best.description = `${best.description} Procedencia: caja ${box.name} (${box.subtype}).`;

    items.push(best);
  }

  // Construir resumen narrativo
  const listed = items.map((item, index) => `${index + 1}. ${item.name} (${item.rarity.replace('_', ' ')}, ${item.quality})`).join('; ');
  const categoryVariety = items.length > 1
    ? ` Variedad de categorías: ${items.map((i) => categoryNames[i.category]).join(', ')}.`
    : '';
  const rarityNote = items.some((i) => i.rarity === 'raro' || i.rarity === 'epico' || i.rarity === 'anomalo' || i.rarity === 'reliquia')
    ? ' Incluye hallazgos de rareza notable.'
    : '';
  const summary = `Abres la caja ${box.name}. Obtienes ${items.length} objeto(s): ${listed}.${categoryVariety}${rarityNote}`;

  return { items, summary };
}

/**
 * Determina si una fuente de obtención debe generar una caja, según las reglas
 * configurables. Nunca garantizada. Si se proporciona inventario, aplica un
 * límite por fuente para evitar acumulación masiva en acciones repetidas ×N.
 */
export function shouldBoxDropFrom(source: BoxSource, rng: () => number, inventory?: readonly Item[]): boolean;
export function shouldBoxDropFrom(source: BoxSource, rng: () => number, inventory?: readonly Item[]): boolean {
  if (inventory) {
    const sourceKey = `fuente_caja:${source}`;
    const held = inventory
      .filter((item) => item.category === 'caja' && item.properties.includes(sourceKey))
      .reduce((sum, item) => sum + Math.max(1, Math.floor(item.quantity)), 0);
    if (held >= BOX_INVENTORY_CAPS[source]) return false;
  }
  return shouldDropBox(source, rng);
}

export { BOX_PROPERTY_KEYS, shouldMarketOfferBox };
export type { OriginSignals, BoxSource, AffinityEntry };
