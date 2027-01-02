import { GAME_SCHEMA_VERSION, MAX_LIVE_CREATURES_PER_ZONE, MIN_LIVE_CREATURES_PER_ZONE } from '../engine/types';
import { DEFAULT_WORLD_THEME_ID, getWorldTheme, localizeWorldText, type WorldTheme, type WorldThemeId } from '../engine/multiverse';
import type { Building, Character, Creature, Environment, Faction, FactionKind, GameState, Item, ItemCategory, Location, MarketListing, Mission, MissionObjectiveType, Npc, Rarity, RiskBand, Scar, ScarState, Settlement, WorldChunkState, WorldEvent } from '../engine/types';
import { createRng, forkSeed, hashSeed, intBetween, pick, weighted, shuffle } from '../engine/random';
import { isScarAccessible } from '../engine/scars';
import { CANON_FACTIONS, ENVIRONMENT_DETAILS, EXTRA_FACTION_SEEDS, ITEM_CATEGORY_BASE_PRICE, ITEM_MODIFIERS, ITEM_PREFIXES, ITEM_PROPERTIES, NAME_FAMILY, NAME_GIVEN, QUALITY_MULTIPLIERS, RARITY_MULTIPLIERS, REGION_SEEDS } from './datasets';
import { CANON_AUTHOR_SEEDS } from './canon';
import { ALL_CREATURE_ARCHETYPES, ALL_LOCATION_ARCHETYPES, ALL_SCAR_TEMPLATES, getBiomeById, getCreatureArchetypes, getFactionProfiles, getItemComponentRecords, getItemComponents, getMaterials, getNpcBehaviors, getNpcRoles, getNpcTraits, getScarBiome, getWorldEventTemplates, selectBiome } from './catalogs';
import { generateAnatomy } from './catalog-fragments/anatomy';
import { ANOMALY_CATALOG } from './catalog-fragments/scarsAndFactions';
import { BUILDING_CATALOG, MISSION_CONTRACTS } from './catalog-fragments/worldContent';
import { getChunkId, type ChunkCoordinate } from '../world/chunkCoordinates';
import { RESOURCE_KINDS, resourceSubcategoryOf, type ResourceKind } from '../engine/resourceCategories';
import { shouldMarketOfferBox } from './randomBoxConfig';

const idFor = (kind: string, seed: string | number): string => `${kind}-${hashSeed(seed).toString(16).padStart(8, '0')}`;
const asSeed = (seed: string | number): string => String(seed);
const unique = <T,>(values: readonly T[]): T[] => [...new Set(values)];
const sample = <T,>(rng: () => number, values: readonly T[], min: number, max: number): T[] => shuffle(rng, values).slice(0, Math.min(values.length, intBetween(rng, min, max)));
const rangedSeedIndex = (seed: number, length: number): number => ((Math.trunc(seed) % length) + length) % length;
const NAME_OPENINGS = ['Ael', 'Bran', 'Cyr', 'Dara', 'Esh', 'Fera', 'Gor', 'Ira', 'Kelm', 'Luth', 'Mora', 'Ner', 'Oru', 'Pha', 'Ryn', 'Sola', 'Tav', 'Ura', 'Vey', 'Zan'];
const NAME_ENDINGS = ['a', 'en', 'ir', 'os', 'um', 'eth', 'ara', 'or', 'is', 'uun', 'el', 'ai'];
const THEME_TEXT_KEYS = new Set(['name', 'description', 'title', 'objective', 'activity', 'hiddenInfo', 'text', 'region', 'anomaly', 'ecosystem', 'extraction', 'dimension', 'source', 'label', 'biomeName', 'originBiomeName']);

export interface CreateWorldOptions {
  themeId?: WorldThemeId | string;
  worldName?: string;
}

export interface GenerateWorldChunkOptions {
  themeId?: WorldThemeId | string;
  factions?: readonly Faction[];
  tick?: number;
}

export function localizeThemeText(value: unknown, theme: WorldTheme): unknown {
  if (theme.id === DEFAULT_WORLD_THEME_ID) return value;
  if (typeof value === 'string') {
    return localizeWorldText(value, theme);
  }
  if (Array.isArray(value)) return value.map((entry) => localizeThemeText(entry, theme));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
      key, THEME_TEXT_KEYS.has(key) ? localizeThemeText(entry, theme) : entry,
    ]));
  }
  return value;
}
const MAIN_VARIANT_CHANCE = 0.7;
const SUBVARIANT_CHANCE = 0.16;
const TERTIARY_VARIANT_CHANCE = 0.18;
const BASE_CREATURE_VARIANTS = ['de placas claras', 'con sensores ciegos', 'de muda reciente', 'portador de cicatrices térmicas', 'de patas reforzadas', 'con un protocolo incompleto', 'de pigmento salino', 'de fase irregular'];
const CREATURE_TRAITS: Record<NonNullable<Creature['origin']>, readonly string[]> = {
  real: ['metabolismo orgánico', 'ciclo biológico local', 'termorregulación natural', 'adaptación por selección ambiental'],
  mitologica: ['fisiología ritual', 'respuesta a símbolos', 'presencia intimidante', 'memoria de territorio ancestral'],
  fantastica: ['fisiología no catalogada', 'adaptación de nicho inusual', 'respuesta a estímulos complejos', 'metabolismo de alta variabilidad'],
  original: ['fisiología singular', 'adaptación de frontera', 'patrón conductual emergente', 'ecología especializada'],
  biomecanica: ['tejido y maquinaria integrados', 'reparación mediante materiales locales', 'sensores redundantes', 'metabolismo híbrido'],
  sintetica: ['rutina programada', 'sensores reemplazables', 'dependencia de energía externa', 'respuesta a protocolos antiguos'],
  dimensional: ['percepción fuera de fase', 'fisiología inestable', 'respuesta a geometría anómala', 'presencia parcialmente refractada'],
};
const TROPHIC_TRAITS: Record<Creature['foodChain'], readonly string[]> = {
  depredador: ['cazador de oportunidad', 'selección activa de presas', 'defensa de territorio'],
  presa: ['vigilancia constante', 'huida ante amenazas superiores', 'refugio de acceso estrecho'],
  carroñero: ['aprovechamiento de restos', 'resistencia a dietas variables', 'seguimiento de actividad depredadora'],
  simbionte: ['intercambio ecológico', 'coexistencia con otras especies', 'dependencia de un nicho local'],
  apex: ['depredador dominante', 'presión territorial extrema', 'competencia ecológica limitada'],
};
const ENVIRONMENT_TRAITS: Record<Environment, readonly string[]> = {
  neon: ['tolerancia a luz artificial', 'adaptación a ruido urbano', 'movilidad entre estructuras'],
  paramo: ['tolerancia a sequía', 'resistencia a cambios térmicos', 'búsqueda de refugio mineral'],
  ruinas: ['anidación en estructuras colapsadas', 'aprovechamiento de chatarra', 'orientación entre escombros'],
  cicatriz: ['tolerancia a desfase', 'actividad ligada a la inestabilidad', 'adaptación a geometría variable'],
  marisma: ['tolerancia a salinidad', 'movilidad en suelo saturado', 'respiración o filtrado especializado'],
  orbital: ['tolerancia a baja gravedad', 'adaptación a presión variable', 'anclaje a superficies artificiales'],
  subterraneo: ['orientación sin luz', 'tolerancia a oxígeno reducido', 'lectura de vibraciones'],
};
type CreatureMorph = { name: string; trait: string; ability: string };
const SUBVARIANT_CATALOG: readonly CreatureMorph[] = [
  { name: 'de coraza ferromagnética', trait: 'placas con respuesta magnética', ability: 'blindaje ferromagnético' },
  { name: 'de muda fotocromática', trait: 'camuflaje que cambia con la luz', ability: 'mimetismo fotocromático' },
  { name: 'de sensores laterales', trait: 'lectura de movimiento periférico', ability: 'rastreo de flancos' },
  { name: 'de simbiosis fúngica', trait: 'microbioma simbiótico visible', ability: 'esporas de señalización' },
  { name: 'de núcleo electrogénico', trait: 'descargas bioeléctricas menores', ability: 'pulso de contacto' },
  { name: 'de osamenta hueca', trait: 'esqueleto ligero de alta resonancia', ability: 'salto de impulso' },
  { name: 'de secreción vitrificante', trait: 'secreción que endurece al contacto', ability: 'capa vitrificada' },
  { name: 'de respiración filtrante', trait: 'filtrado de partículas ambientales', ability: 'filtro orgánico' },
  { name: 'de antenas de fase', trait: 'detección de cambios dimensionales', ability: 'lectura de fase' },
  { name: 'de placas regenerativas', trait: 'reparación lenta de la cubierta', ability: 'muda de emergencia' },
];
const TERTIARY_VARIANT_CATALOG: readonly CreatureMorph[] = [
  { name: 'de anatomía recursiva', trait: 'duplicación parcial de órganos funcionales', ability: 'respuesta anatómica recursiva' },
  { name: 'de núcleo doble', trait: 'dos centros metabólicos coordinados', ability: 'segunda descarga' },
  { name: 'de tejido de memoria', trait: 'conserva respuestas de generaciones previas', ability: 'anticipación heredada' },
  { name: 'de resonancia temporal', trait: 'repite movimientos con desfase breve', ability: 'eco temporal' },
  { name: 'de simetría invertida', trait: 'organización corporal bilateral variable', ability: 'ataque desde ángulo invertido' },
  { name: 'de muda interdimensional', trait: 'cambia de fase durante la regeneración', ability: 'muda de fase' },
];

function generatedName(seed: string | number): string {
  const rng = createRng(seed);
  const opening = pick(rng, NAME_OPENINGS);
  const ending = pick(rng, NAME_ENDINGS);
  const suffix = hashSeed(seed).toString(36).slice(-3).toUpperCase();
  return `${opening}${ending}-${suffix}`;
}

function generatedFactionName(seed: string | number): string {
  const rng = createRng(forkSeed(seed, 'faction-name'));
  return `${pick(rng, ['Pacto', 'Concordia', 'Consorcio', 'Círculo', 'Colectivo', 'Frente', 'Alianza', 'Directorio'])} ${generatedName(forkSeed(seed, 'faction-identity'))}`;
}

const normalizeCreatureOrigin = (origin?: string): Creature['origin'] => {
  const value = (origin ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (value.includes('mitolog')) return 'mitologica';
  if (value.includes('fantas')) return 'fantastica';
  if (value.includes('biomecan')) return 'biomecanica';
  if (value.includes('artificial') || value.includes('sintet')) return 'sintetica';
  if (value.includes('dimension') || value.includes('anom')) return 'dimensional';
  if (value.includes('real') || value.includes('fauna') || value.includes('flora') || value.includes('hongo')) return 'real';
  return 'original';
};

const rarityFor = (rng: () => number, level: number): Rarity => weighted(rng, [
  { value: 'comun' as const, weight: Math.max(12, 64 - level * 5) },
  { value: 'poco_comun' as const, weight: 24 + level * 1.8 },
  { value: 'raro' as const, weight: 8 + level * 1.5 },
  { value: 'epico' as const, weight: Math.max(1, level * 0.8) },
  { value: 'anomalo' as const, weight: Math.max(0.4, (level - 3) * 0.4) },
  { value: 'reliquia' as const, weight: Math.max(0.2, (level - 6) * 0.2) },
]);

function chooseCreatureArchetype(
  rng: () => number,
  candidates: readonly (typeof ALL_CREATURE_ARCHETYPES)[number][],
): (typeof ALL_CREATURE_ARCHETYPES)[number] {
  const baseForms = candidates.filter((entry) => !entry.variant || entry.variant === 'base');
  const variantForms = candidates.filter((entry) => entry.variant && entry.variant !== 'base');
  const pool = rng() < MAIN_VARIANT_CHANCE && variantForms.length
    ? variantForms
    : baseForms.length ? baseForms : candidates;
  return pick(rng, pool);
}

const slotFor = (category: ItemCategory, subtype: string): Item['slot'] => {
  if (category === 'arma') return 'arma';
  if (category === 'armadura') return /casco|máscara/i.test(subtype) ? 'cabeza' : 'torso';
  if (category === 'ciberware') return 'implante';
  return undefined;
};

export function generateItem(seed: string | number, category?: ItemCategory, environment: Environment = 'neon', level = 1, biomeId?: string, siteResources?: readonly string[]): Item {
  const rng = createRng(seed);
  const randomizableCategories = Object.keys(ITEM_CATEGORY_BASE_PRICE).filter((key) => key !== 'caja') as ItemCategory[];
  const itemCategory = category ?? pick(rng, randomizableCategories);
  const details = ENVIRONMENT_DETAILS[environment];
  const biome = getBiomeById(biomeId);
  const contextualBiome = biome?.environment === environment ? biome : undefined;
  const component = pick(rng, getItemComponentRecords(itemCategory, environment));
  const subtype = component.name;
  const materialRecords = getMaterials(environment);
  const materialPool = unique([...details.materials, ...materialRecords.map((entry) => entry.name), ...(contextualBiome?.resources ?? [])]);
  const material = pick(rng, materialPool);
  const materialRecord = materialRecords.find((entry) => entry.name === material);
  const rarity = materialRecord?.rarity && rng() < 0.62 ? materialRecord.rarity : rarityFor(rng, Math.max(1, level));
  const quality = weighted(rng, [
    { value: 'improvisada' as const, weight: Math.max(8, 35 - level * 2) },
    { value: 'estandar' as const, weight: 45 },
    { value: 'refinada' as const, weight: 15 + Math.min(15, level * 2) },
    { value: 'experimental' as const, weight: Math.max(1, level * 1.6) },
  ]);
  const prefix = pick(rng, ITEM_PREFIXES);
  const modifier = pick(rng, ITEM_MODIFIERS);
  const generalProperties = sample(rng, ITEM_PROPERTIES.filter((property) => {
    if (itemCategory === 'armadura') return /impactos|temperatura|sellos|descarga|humedad/.test(property);
    if (itemCategory === 'arma') return /carga|descarga|rastro|disipa/.test(property);
    if (itemCategory === 'consumible') return /filtra|herida|temperatura/.test(property);
    if (itemCategory === 'herramienta') return /reparación|desmontarse|ancla|sellos/.test(property);
    return true;
  }), 1, 2);
  const properties = unique([...generalProperties, ...sample(rng, component.properties ?? [], 0, 1), ...sample(rng, materialRecord?.properties ?? [], 0, 1)]);
  const coreStat = itemCategory === 'arma' ? 'daño' : itemCategory === 'armadura' ? 'proteccion' : itemCategory === 'ciberware' ? 'carga' : itemCategory === 'herramienta' ? 'utilidad' : itemCategory === 'consumible' ? 'recuperacion' : 'integridad';
  const base = Math.max(1, Math.round((3 + Math.max(1, level) * 1.7) * RARITY_MULTIPLIERS[rarity] * QUALITY_MULTIPLIERS[quality]));
  const stats: Record<string, number> = { [coreStat]: intBetween(rng, Math.max(1, base - 2), base + 2) };
  if (itemCategory === 'arma') stats.precision = intBetween(rng, 1, 3) + Math.floor(level / 4);
  if (itemCategory === 'armadura') stats.resistencia = intBetween(rng, 1, 4) + Math.floor(level / 5);
  if (itemCategory === 'ciberware') {
    stats.carga_cibernetica = intBetween(rng, 1, 2);
    if (/nervio|tendinosa/i.test(subtype)) stats.reflejos = intBetween(rng, 1, 2);
    else if (/lente|espectro/i.test(subtype)) stats.sintonia = intBetween(rng, 1, 2);
    else if (/dolor/i.test(subtype)) stats.temple = intBetween(rng, 1, 2);
    else if (/sináptico|sinaptico/i.test(subtype)) stats.ingenio = intBetween(rng, 1, 2);
    else if (/filtro sanguíneo|filtro sanguineo/i.test(subtype)) stats.radiation = intBetween(rng, 5, 14);
    else stats.fuerza = intBetween(rng, 1, 2);
  }
  if (itemCategory === 'consumible') stats.usos = intBetween(rng, 1, 3);
  if (itemCategory === 'material') stats.unidades = intBetween(rng, 1, 4);
  const weight = itemCategory === 'material' ? 0.4 : itemCategory === 'ciberware' || itemCategory === 'consumible' ? 0.2 : itemCategory === 'armadura' ? 4.5 : itemCategory === 'arma' ? 2.8 : 1.4;
  const name = `${prefix} ${subtype} ${modifier}`;
  const siteResource = siteResources?.length ? pick(rng, siteResources) : undefined;
  const item: Item = {
    id: idFor('item', seed), seed: asSeed(seed), ...(contextualBiome ? { contextBiomeId: contextualBiome.id, contextBiomeName: contextualBiome.name } : {}), name, category: itemCategory, subtype, rarity, quality,
    condition: intBetween(rng, 55, 100), quantity: itemCategory === 'material' || itemCategory === 'consumible' ? intBetween(rng, 1, 3) : 1,
    value: Math.max(1, Math.round(ITEM_CATEGORY_BASE_PRICE[itemCategory] * RARITY_MULTIPLIERS[rarity] * QUALITY_MULTIPLIERS[quality] * (0.7 + level * 0.12))),
    weight, ...(slotFor(itemCategory, subtype) ? { slot: slotFor(itemCategory, subtype) } : {}), stats, properties, material,
    description: `${subtype} de ${material}, preparada para ${contextualBiome?.terrain ?? details.terrains[0]}${contextualBiome ? ` · bioma ${contextualBiome.name}` : ''} y fabricada o recuperada en el entorno ${environment}. ${properties.join('; ')}.`,
  };
  if (itemCategory === 'material') {
    if (siteResource) {
      item.material = siteResource;
      item.properties = unique([...item.properties, `recurso local: ${siteResource}`]);
      item.description = `${subtype} recuperado de ${siteResource}; material apto para fabricación, trueque e investigación. ${item.description}`;
      const siteFamily = resourceSubcategoryOf({ ...item, name: '', subtype: '', properties: [`recurso local: ${siteResource}`] });
      item.properties = unique([...item.properties, siteFamily, `familia:${siteFamily}`]);
    } else {
      const family = resourceSubcategoryOf(item);
      item.properties = unique([...item.properties, family]);
    }
  }
  return item;
}

export type MarketListingIdentity = Pick<MarketListing, 'itemKey' | 'label' | 'category'>;

interface MarketListingProfile {
  material: string;
  family?: ResourceKind;
  description: string;
  properties: readonly string[];
}

const MARKET_LISTING_PROFILES: Readonly<Record<string, MarketListingProfile>> = {
  racion_compacta: { material: 'Ración compacta envasada', description: 'Alimento deshidratado y sellado para una jornada de campo.', properties: ['consumible', 'sellado al vacío'] },
  filtro_resp: { material: 'Filtro respiratorio de carbón activo', description: 'Máscara filtrante de una etapa para humos, polvo y esporas.', properties: ['consumible', 'filtra partículas y esporas'] },
  ampolla_coagulante: { material: 'Ampolla coagulante', description: 'Inyección hemostática de emergencia para heridas abiertas.', properties: ['consumible', 'cierra una herida superficial'] },
  kit_reparacion: { material: 'Kit de reparación', description: 'Herramientas de mano para reparar y mantener equipo de campo.', properties: ['reutilizable', 'permite una reparación con piezas comunes'] },
  municion_recuperada: { material: 'Munición recuperada', family: 'municion', description: 'Cartuchos revisados y reclasificados para armas de fuego de campo.', properties: ['munición', 'revisada'] },
  placa_aleacion: { material: 'Placa de aleación', family: 'metal', description: 'Placa laminada de aleación para refuerzos y fabricación.', properties: ['metal', 'laminada', 'estructural'] },
  celdas_energia: { material: 'Celda de energía', family: 'circuito', description: 'Batería recargable para herramientas, sensores y equipo portátil.', properties: ['energía', 'recargable'] },
  agua_filtrada: { material: 'Agua filtrada', family: 'otro', description: 'Agua potable envasada tras filtración y hervido controlado.', properties: ['potable', 'sellada'] },
  cable_conductor: { material: 'Cable conductor', family: 'circuito', description: 'Bobina de cable aislado para reparaciones eléctricas y empalmes.', properties: ['conductor', 'aislado'] },
  fibra_tecnica: { material: 'Fibra técnica', family: 'fibra', description: 'Hilo trenzado de alta tensión para vendajes, correas y refuerzos.', properties: ['trenzada', 'resistente a tracción'] },
  metal_recuperado: { material: 'Metal recuperado', family: 'metal', description: 'Chatarra y perfiles metálicos clasificados para fundición, reparación y trueque.', properties: ['metal', 'recuperado', 'estructural'] },
  circuito_recuperable: { material: 'Circuito recuperable', family: 'circuito', description: 'Placa electrónica rescatada con componentes aún aprovechables.', properties: ['electrónico', 'recuperado'] },
  interfaz_sinaptica: { material: 'Interfaz sináptica', description: 'Implante neural de conexión directa con equipos y sensores.', properties: ['implantable', 'modular'] },
  cultivo_resistente: { material: 'Cultivo resistente', family: 'bio', description: 'Semillas y tejido vegetal seleccionados por su tolerancia a suelos pobres.', properties: ['biomaterial', 'cultivado'] },
  datos_ruta: { material: 'Datos de ruta', family: 'circuito', description: 'Paquete de coordenadas y mapas verificados de caminos locales.', properties: ['datos', 'cartografía'] },
  piezas_bomba: { material: 'Piezas de bomba', family: 'piezas', description: 'Repuestos mecanizados para bombas de achique y sistemas hidráulicos.', properties: ['mecánico', 'repuesto'] },
};

function fallbackMarketProfile(listing: MarketListingIdentity): MarketListingProfile {
  const probe = { name: listing.label, subtype: listing.itemKey, material: listing.label, properties: [] as string[] } as unknown as Item;
  const family = resourceSubcategoryOf(probe);
  return {
    material: listing.label,
    ...(listing.category === 'material' || listing.category === 'recurso' ? { family } : {}),
    description: `Artículo de mercado etiquetado como ${listing.label.toLowerCase()}, listo para transporte y uso.`,
    properties: ['comercio local'],
  };
}

/**
 * Aligns a procedurally generated item with its market listing so name, subtype, material,
 * family, description and properties always describe the same object.
 */
export function applyMarketListingIdentity(item: Item, listing: MarketListingIdentity): Item {
  const profile = MARKET_LISTING_PROFILES[listing.itemKey] ?? fallbackMarketProfile(listing);
  item.name = listing.label;
  item.subtype = listing.itemKey;
  item.material = profile.material;
  item.description = `${listing.label}: ${profile.description} ${profile.properties.slice(0, 3).join('; ')}.`;
  if (item.category === 'material' || item.category === 'carcasa') {
    const family = profile.family ?? 'otro';
    const preserved = item.properties.filter((property) =>
      !property.startsWith('familia:')
      && !(RESOURCE_KINDS as readonly string[]).includes(property)
      && !property.startsWith('recurso local:'));
    item.properties = [...new Set([family, `familia:${family}`, ...preserved, ...profile.properties])];
  } else {
    item.properties = [...new Set([...item.properties, ...profile.properties])];
  }
  return item;
}

const SITE_RESOURCE_TEMPLATES: Readonly<Record<ResourceKind, readonly string[]>> = {
  metal: ['metal de escombrera', 'aleación de vigas', 'chatarra férrica'],
  ceramica: ['cerámica de derrumbe', 'vidrio de horno', 'sílice compacta'],
  fibra: ['fibra vegetal', 'tejido de raíz', 'aramida recuperada'],
  bio: ['biomasa de musgo', 'resina de corteza', 'micelio húmedo'],
  polimero: ['polímero de sello', 'goma de junta', 'gel de filtración'],
  circuito: ['circuito de terminal', 'cableado conductor', 'batería de sensor'],
  piezas: ['piezas de mecanismo', 'componente de bomba', 'repuestos de casco'],
  municion: ['munición de reserva', 'cartuchos oxidados'],
  otro: ['material de escombro', 'mineral suelto'],
};

function proceduralSiteResources(seed: string | number, environment: Environment, biome: ReturnType<typeof selectBiome> | undefined): Array<{ kind: ResourceKind; label: string }> {
  const rng = createRng(forkSeed(seed, 'site-resource-nodes'));
  const kindPool: ResourceKind[] = ['metal', 'ceramica', 'fibra', 'bio', 'polimero', 'circuito', 'piezas'];
  const text = `${biome?.name ?? ''} ${biome?.tags.join(' ') ?? ''} ${environment}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/agua|marisma|humedal|pantano|filtr|bio/.test(text)) kindPool.push('bio', 'polimero');
  if (/ruina|industrial|chatarra|mecan|miner|subterraneo/.test(text)) kindPool.push('metal', 'piezas');
  if (/orbita|neon|ciber|dato|tecnolog|energia/.test(text)) kindPool.push('circuito');
  if (/cicatriz|fase|anomal/.test(text)) kindPool.push('ceramica', 'circuito');
  const kinds = unique(shuffle(rng, kindPool)).slice(0, 3);
  return kinds.map((kind) => {
    const template = pick(rng, SITE_RESOURCE_TEMPLATES[kind]);
    return { kind, label: `${template}${biome ? ` de ${biome.name}` : ''}` };
  });
}

export function generateCreature(seed: string | number, environment: Environment, locationId: string, biomeId?: string, allowedOrigins?: readonly NonNullable<Creature['origin']>[]): Creature {
  const rng = createRng(seed);
  const biome = getBiomeById(biomeId);
  const contextualBiome = biome?.environment === environment ? biome : undefined;
  const compatible = getCreatureArchetypes(environment, contextualBiome?.id);
  const themed = allowedOrigins?.length
    ? compatible.filter((entry) => {
        const origin = normalizeCreatureOrigin(entry.origin);
        return origin !== undefined && allowedOrigins.includes(origin);
      })
    : [];
  const archetype = chooseCreatureArchetype(rng, themed.length ? themed : compatible.length ? compatible : ALL_CREATURE_ARCHETYPES);
  const size = pick(rng, archetype.sizes);
  const catalogVariant = archetype.variant && archetype.variant !== 'base' ? archetype.variant : undefined;
  const variant = catalogVariant
    ? `Forma ${catalogVariant}`
    : rng() < 0.72 ? pick(rng, BASE_CREATURE_VARIANTS) : 'fenotipo basal';
  const subvariant = rng() < SUBVARIANT_CHANCE ? pick(rng, SUBVARIANT_CATALOG) : undefined;
  const tertiaryVariant = subvariant && rng() < TERTIARY_VARIANT_CHANCE
    ? pick(rng, TERTIARY_VARIANT_CATALOG)
    : undefined;
  const rarity = weighted(rng, [
    { value: 'comun' as const, weight: 52 }, { value: 'poco_comun' as const, weight: 27 },
    { value: 'raro' as const, weight: 13 }, { value: 'epico' as const, weight: 5 },
    { value: 'anomalo' as const, weight: 2 }, { value: 'reliquia' as const, weight: 1 },
  ]);
  const rarityPressure = rarity === 'epico' ? 2 : rarity === 'anomalo' || rarity === 'reliquia' ? 3 : rarity === 'raro' ? 1 : 0;
  const threat = Math.min(10, intBetween(rng, 1, 4) + rarityPressure + Number(size === 'enorme') + Number(Boolean(subvariant)) + Number(Boolean(tertiaryVariant)));
  const modifier = pick(rng, ['Áspero', 'Ceniciento', 'Ciego', 'Mudo', 'Rasante', 'Errante', 'Ferrítico', 'Umbral', 'Nocturno', 'Hundido']);
  const statsFactor = size === 'enorme' ? 2.6 : size === 'grande' ? 1.7 : size === 'enjambre' ? 1.2 : size === 'mediano' ? 1 : 0.7;
  const maxHealth = Math.round((10 + threat * 4) * statsFactor);
  const details = ENVIRONMENT_DETAILS[environment];
  const ecology = pick(rng, archetype.ecology);
  const foodChain: Creature['foodChain'] = archetype.category === 'máquina' || /recicla|residuos|restos/i.test(ecology)
    ? 'carroñero'
    : /depreda|caza|ataca/i.test(ecology)
      ? 'depredador'
      : /filtra|poliniza|airea|anida/i.test(ecology)
        ? 'simbionte'
        : 'presa';
  const origin = normalizeCreatureOrigin(archetype.origin) ?? 'original';
  const traits = unique([
    ...sample(rng, unique([
      ...CREATURE_TRAITS[origin],
      ...TROPHIC_TRAITS[foodChain],
      ...ENVIRONMENT_TRAITS[environment],
      ...(size === 'enorme' || size === 'grande' ? ['masa corporal dominante', 'presencia territorial'] : []),
      ...(size === 'pequeño' || size === 'enjambre' ? ['perfil difícil de detectar', 'movilidad en espacios estrechos'] : []),
      ...(catalogVariant ? [`fenotipo ${catalogVariant}`] : variant !== 'fenotipo basal' ? [`fenotipo ${variant}`] : []),
    ]), 3, 5),
    ...(subvariant ? [subvariant.trait] : []),
    ...(tertiaryVariant ? [tertiaryVariant.trait] : []),
  ]);
  const lineageSeed = forkSeed(`${archetype.species}:${contextualBiome?.id ?? environment}`, 'bloodline');
  const lineage = `Linaje ${generatedName(lineageSeed)}`;
  const lineageRng = createRng(lineageSeed);
  const lineageTier = weighted(lineageRng, [
    { value: 'inferior' as const, weight: 58 },
    { value: 'intermedio' as const, weight: 32 },
    { value: 'superior' as const, weight: 10 },
  ]);
  const lineageEvolvable = lineageTier !== 'superior' && lineageRng() < 0.48;
  const abilities = unique([
    ...sample(rng, archetype.abilities, 1, 2),
    ...(subvariant ? [subvariant.ability] : []),
    ...(tertiaryVariant ? [tertiaryVariant.ability] : []),
  ]);
  const preySpecies = foodChain === 'depredador'
    ? sample(rng, unique(compatible.filter((entry) => entry.species !== archetype.species && entry.category !== 'anómala').map((entry) => entry.species)), 1, 2)
    : [];
  return {
    id: idFor('creature', seed), seed: asSeed(seed), ...(archetype.id ? { archetypeId: archetype.id } : {}), ...(contextualBiome ? { biomeId: contextualBiome.id, biomeName: contextualBiome.name } : {}), ...(archetype.bodyPlan ? { bodyPlan: archetype.bodyPlan } : {}), origin,
    anatomy: generateAnatomy(forkSeed(seed, `anatomy:${variant}:${subvariant?.name ?? 'base'}:${tertiaryVariant?.name ?? 'base'}`), archetype.bodyPlan ?? 'vertebrado'),
    name: `${modifier} ${archetype.species}`, species: archetype.species, lineage, lineageTier, lineageEvolvable, lineageXp: 0,
    lineageBondRewarded: false, powerExtracted: false,
    category: archetype.category, variant, ...(subvariant ? { subvariant: subvariant.name } : {}),
    ...(tertiaryVariant ? { tertiaryVariant: tertiaryVariant.name } : {}), traits, environment, size, rarity, threat, intelligence: intBetween(rng, 1, 8),
    aggression: intBetween(rng, 1, 8), population: intBetween(rng, 1, size === 'enjambre' ? 24 : 8),
    health: maxHealth, maxHealth, behavior: pick(rng, archetype.behaviors),
    ecology: `${ecology}; suele ocupar ${pick(rng, contextualBiome?.niches.length ? contextualBiome.niches : details.niches)}.`,
    foodChain, preySpecies, territory: locationId,
    reproduction: archetype.category === 'máquina' ? 'none' : archetype.category === 'anómala' && rng() < 0.65 ? 'asexual' : 'sexual',
    migrationTendency: environment === 'cicatriz' ? intBetween(rng, 4, 9) : intBetween(rng, 1, 7),
    abilities, resistances: sample(rng, archetype.resistances, 0, 2),
    weaknesses: sample(rng, archetype.weaknesses, 1, 2), resources: sample(rng, archetype.resources, 1, 2),
    discovered: false, locationId,
  };
}

export function generateScar(seed: string | number, environment: Environment = 'cicatriz', originBiomeId?: string, createdAtTick = 0): Scar {
  const rng = createRng(seed);
  const template = pick(rng, ALL_SCAR_TEMPLATES);
  const scarEnvironment: Environment = 'cicatriz';
  const biome = getScarBiome(forkSeed(seed, 'biome-interior'), template.environment);
  const originBiome = getBiomeById(originBiomeId);
  const instability = intBetween(rng, 18, 96);
  const state: ScarState = instability > 82 ? 'colapsando' : instability > 60 ? 'volatil' : instability > 35 ? 'latente' : 'estable';
  const details = ENVIRONMENT_DETAILS[scarEnvironment];
  return {
    id: idFor('scar', seed), seed: asSeed(seed), createdAtTick, originEnvironment: environment,
    ...(originBiome?.environment === environment ? { originBiomeId: originBiome.id, originBiomeName: originBiome.name } : {}), biomeId: biome.id, biomeName: biome.name,
    name: `${pick(rng, ['Cicatriz', 'Fisura', 'Nudo', 'Brecha', 'Herida'])} ${generatedName(forkSeed(seed, 'scar-name'))}`,
    dimension: template.dimension, environment: scarEnvironment, instability, state, anomaly: `${template.anomaly} ${generateAnomaly(forkSeed(seed, 'anomaly'), scarEnvironment)}`,
    ecosystem: `${template.ecosystem}; ${biome.description}`, creatures: [], resources: sample(rng, [...new Set([...biome.resources, ...details.resources])], 2, 5),
    technology: sample(rng, [...new Set(['núcleo de contención', 'sensor de fase', 'módulo precolapso', 'protocolo de extracción', 'placa de navegación', 'biointerfaz experimental', 'mapa de topología', ...getItemComponents('reliquia', 'cicatriz')])], 1, 3),
    hazards: unique([...template.hazards, ...biome.hazards]), events: template.events.slice(), extraction: pick(rng, ['baliza de Orbeon con línea visual inestable', 'corredor de retorno que solo abre en ciclos', 'esclusa manual a dos sectores del umbral', 'ruta de extracción que requiere anclaje físico']),
    discovered: true, collapsed: false,
  };
}

export function generateNpc(seed: string | number, locationId: string, factions: readonly Faction[], environment: Environment = 'neon', biomeId?: string): Npc {
  const rng = createRng(seed);
  const given = pick(rng, NAME_GIVEN);
  const family = pick(rng, NAME_FAMILY);
  const identity = hashSeed(seed).toString(36).slice(-3).toUpperCase();
  const faction = factions.length && rng() < 0.78 ? pick(rng, factions) : undefined;
  const role = pick(rng, getNpcRoles(faction?.kind ?? 'independent'));
  const stockCategory: ItemCategory = faction?.kind === 'corporacion' || faction?.kind === 'ciencia' || faction?.kind === 'portal' ? 'dispositivo'
    : faction?.kind === 'militar' ? 'armadura'
      : faction?.kind === 'cazadores' ? 'herramienta'
        : rng() < 0.5 ? 'consumible' : 'herramienta';
  const inventory = faction?.kind === 'corporacion' || faction?.kind === 'militar' || rng() < 0.55
    ? [generateItem(forkSeed(seed, 'npc-stock-0'), stockCategory, environment, 1, biomeId)] : [];
  return {
    id: idFor('npc', seed), seed: asSeed(seed), name: `${given} ${family} · ${identity}`, role,
    ...(faction ? { factionId: faction.id } : {}), locationId, disposition: intBetween(rng, -35, 55),
    credits: intBetween(rng, 8, 180), trait: pick(rng, getNpcTraits()), behavior: pick(rng, getNpcBehaviors()), inventory, alive: true,
  };
}

export function generateFaction(seed: string | number, kind?: FactionKind, territoryIds: readonly string[] = []): Faction {
  const rng = createRng(seed);
  const compatible = [...CANON_FACTIONS, ...EXTRA_FACTION_SEEDS].filter((entry) => !kind || entry.kind === kind);
  const emergentKind = kind ?? pick(rng, compatible).kind;
  const profile = pick(rng, getFactionProfiles(emergentKind));
  return {
    id: idFor('faction', seed), name: generatedFactionName(seed), kind: emergentKind, objective: profile.objective,
    resources: intBetween(rng, 20, 100), territoryIds: unique(territoryIds), members: intBetween(rng, emergentKind === 'corporacion' ? 120 : 8, emergentKind === 'corporacion' ? 9000 : 500),
    relations: {}, influence: intBetween(rng, 5, 75), activity: profile.activity, hiddenInfo: profile.hiddenInfo,
  };
}

export function generateLocation(seed: string | number, regionIndex?: number, environment?: Environment): Location {
  const rng = createRng(seed);
  const compatibleRegions = environment ? REGION_SEEDS.filter((region) => region.environment === environment) : [...REGION_SEEDS];
  const pool = compatibleRegions.length ? compatibleRegions : [...REGION_SEEDS];
  const region = regionIndex === undefined ? pick(rng, pool) : pool[rangedSeedIndex(regionIndex, pool.length)];
  const possibleArchetypes = ALL_LOCATION_ARCHETYPES.filter((entry) => (entry.environments as readonly Environment[]).includes(region.environment));
  const archetype = pick(rng, possibleArchetypes.length ? possibleArchetypes : ALL_LOCATION_ARCHETYPES);
  const envDetails = ENVIRONMENT_DETAILS[region.environment];
  const biome = selectBiome(forkSeed(seed, 'site-biome'), { environment: region.environment, dimensional: false });
  const generatedRegion = generatedName(forkSeed(seed, 'region-name'));
  const buildingCount = intBetween(rng, 2, 4);
  return {
    id: idFor('location', seed), seed: asSeed(seed), biomeId: biome.id, biomeName: biome.name, name: `${pick(rng, ['Estación', 'Puesto', 'Terminal', 'Sector', 'Galería', 'Nodo', 'Refugio', 'Dique'])} ${generatedName(forkSeed(seed, 'site-name'))}`,
    region: generatedRegion, environment: region.environment,
    description: `${archetype.description}. ${biome.description} ${pick(rng, envDetails.terrains)} conecta con rutas de ${generatedRegion}; ${pick(rng, region.dangers)} condiciona el acceso.`,
    danger: intBetween(rng, region.environment === 'neon' ? 1 : 2, region.environment === 'cicatriz' ? 10 : region.environment === 'orbital' ? 8 : 7),
    population: intBetween(rng, region.environment === 'cicatriz' ? 0 : 3, region.environment === 'cicatriz' ? 4 : 450),
    tags: [...archetype.tags, ...biome.tags, region.environment, ...sample(rng, region.dangers, 1, 2)], connections: [],
    resources: unique([
      ...archetype.resources,
      ...sample(rng, [...region.resources, ...envDetails.resources, ...biome.resources], 1, 3),
      ...proceduralSiteResources(seed, region.environment, biome).map((resource) => resource.label),
    ]),
    buildings: Array.from({ length: buildingCount }, (_, index) => generateBuilding(forkSeed(seed, `building-${index}`), region.environment)),
    discovered: false,
  };
}

export function generateMission(seed: string | number, locations: readonly Location[], factions: readonly Faction[]): Mission {
  const rng = createRng(seed);
  const location = locations.length ? pick(rng, locations) : generateLocation(forkSeed(seed, 'mission-fallback-location'));
  const faction = factions.length ? pick(rng, factions) : undefined;
  const objectiveType: MissionObjectiveType = pick(rng, ['visit', 'scan', 'survey', 'recover', 'hunt']);
  const contractOptions = MISSION_CONTRACTS.filter((entry) => entry.objectiveType === objectiveType);
  const contract = pick(rng, contractOptions);
  const targetKey = objectiveType === 'recover' ? pick(rng, ['material', 'tecnologia'] as const) : undefined;
  const descriptions: Record<MissionObjectiveType, string> = {
    visit: `Reconoce ${location.name} y registra el estado de sus rutas.`,
    scan: `Escanea una Cicatriz desde ${location.name}.`,
    survey: `Analiza una Cicatriz originada en ${location.name}.`,
    recover: `Recupera y extrae ${targetKey === 'material' ? 'materiales' : 'tecnología'} de una Cicatriz originada en ${location.name}.`,
    hunt: `Neutraliza una criatura en ${location.name}.`,
  };
  const risk: RiskBand = location.danger >= 8 ? 'extremo' : location.danger >= 6 ? 'alto' : location.danger >= 4 ? 'moderado' : 'bajo';
  const payout = intBetween(rng, 45, 130) + location.danger * 18;
  return {
    id: idFor('mission', seed), seed: asSeed(seed), title: `${pick(rng, ['Pago por', 'Rastro de', 'Turno de', 'Contrato:'])} ${objectiveType === 'recover' ? targetKey : objectiveType} · ${location.name}`,
    source: faction?.name ?? pick(rng, ['tablón de rutas', 'refugio local', 'mercado de frontera', 'operadores de esclusa']),
    description: `${contract.hook} ${location.name}. ${contract.complication} ${contract.approach} El contrato no impone una ruta posterior.`,
    objective: descriptions[objectiveType], objectiveType, ...(targetKey ? { targetKey } : {}),
    progress: 0, required: 1, rewardCredits: payout, rewardRep: intBetween(rng, 2, 9),
    targetLocationId: location.id, status: 'disponible', risk,
  };
}

export function generateSettlement(seed: string | number, locationId: string, factions: readonly Faction[], biomeId?: string): Settlement {
  const rng = createRng(seed);
  const selectedFactions = sample(rng, factions, factions.length ? 1 : 0, Math.min(3, factions.length));
  const marketRows: Array<{ key: string; label: string; category: ItemCategory | 'recurso'; basePrice: number }> = [
    { key: 'racion_compacta', label: 'Ración compacta', category: 'consumible', basePrice: 18 },
    { key: 'filtro_resp', label: 'Filtro respiratorio', category: 'consumible', basePrice: 27 },
    { key: 'ampolla_coagulante', label: 'Ampolla coagulante', category: 'consumible', basePrice: 24 },
    { key: 'kit_reparacion', label: 'Kit de reparación', category: 'herramienta', basePrice: 72 },
    { key: 'municion_recuperada', label: 'Munición recuperada', category: 'material', basePrice: 48 },
    { key: 'placa_aleacion', label: 'Placa de aleación', category: 'material', basePrice: 32 },
    { key: 'celdas_energia', label: 'Celdas de energía', category: 'recurso', basePrice: 40 },
    { key: 'agua_filtrada', label: 'Agua filtrada', category: 'recurso', basePrice: 12 },
    { key: 'cable_conductor', label: 'Cable conductor', category: 'material', basePrice: 19 },
    { key: 'fibra_tecnica', label: 'Fibra técnica', category: 'material', basePrice: 24 },
    { key: 'metal_recuperado', label: 'Metal recuperado', category: 'material', basePrice: 28 },
    { key: 'circuito_recuperable', label: 'Circuito recuperable', category: 'material', basePrice: 46 },
    { key: 'interfaz_sinaptica', label: 'Interfaz sináptica', category: 'ciberware', basePrice: 155 },
    { key: 'cultivo_resistente', label: 'Cultivo resistente', category: 'recurso', basePrice: 30 },
    { key: 'datos_ruta', label: 'Datos de ruta', category: 'recurso', basePrice: 64 },
    { key: 'piezas_bomba', label: 'Piezas de bomba', category: 'material', basePrice: 35 },
  ];
  const scarcity = selectedFactions.some((faction) => faction.kind === 'corporacion') ? 0.9 : 1.05;
  const essentialKeys = new Set(['racion_compacta', 'filtro_resp', 'municion_recuperada', 'celdas_energia', 'agua_filtrada']);
  const essentials = marketRows.filter((row) => essentialKeys.has(row.key));
  const optionalRows = marketRows.filter((row) => !essentialKeys.has(row.key));
  const selectedMarketRows = [...essentials, ...sample(rng, optionalRows, 5, 8)];
  const market = selectedMarketRows.map((row) => {
    const supply = intBetween(rng, 1, 12);
    const demand = intBetween(rng, 1, 10);
    return { itemKey: row.key, label: row.label, category: row.category, basePrice: Math.max(1, Math.round(row.basePrice * scarcity)), supply, demand, stock: Math.max(0, supply - Math.floor(demand / 4)) };
  });
  // Cajas en mercado: probabilidad relativamente alta, nunca garantizada; temática según mercado y ubicación.
  if (shouldMarketOfferBox(rng)) {
    market.push({
      itemKey: 'caja_precintada',
      label: 'Caja precintada',
      category: 'caja' as const,
      basePrice: 45,
      supply: 1,
      demand: intBetween(rng, 1, 4),
      stock: intBetween(rng, 1, 2),
    });
  }
  const population = intBetween(rng, 18, 1400);
  const biome = getBiomeById(biomeId);
  const demographics: Record<string, number> = {
    habitantes: Math.floor(population * 0.31), trabajadores: Math.floor(population * 0.25),
    comerciantes: Math.floor(population * 0.12), mercenarios: Math.floor(population * 0.08),
    cazadores: Math.floor(population * 0.08), criminales: Math.floor(population * 0.06),
    científicos: Math.floor(population * 0.04), corporativos: Math.floor(population * 0.06),
  };
  demographics.habitantes += population - Object.values(demographics).reduce((sum, count) => sum + count, 0);
  return {
    id: idFor('settlement', seed), name: `${pick(rng, ['Refugio', 'Cooperativa', 'Puesto', 'Campamento', 'Enclave', 'Mercado'])} ${generatedName(forkSeed(seed, 'settlement-name'))}`,
    locationId, ...(biome ? { biomeId: biome.id, biomeName: biome.name } : {}), population, demographics, stability: intBetween(rng, 28, 94),
    resources: { agua: intBetween(rng, 10, 100), energia: intBetween(rng, 5, 90), repuestos: intBetween(rng, 4, 70), alimentos: intBetween(rng, 8, 80) },
    production: sample(rng, ['filtros reparados', 'herramientas de campo', 'aleaciones recuperadas', 'cultivos resistentes', 'datos de ruta', 'celdas reacondicionadas'], 2, 3),
    consumption: sample(rng, ['agua', 'medicinas', 'energía', 'munición', 'piezas de bomba', 'alimentos'], 2, 4),
    market, factionIds: selectedFactions.map((faction) => faction.id),
  };
}

const starterInventory = (seed: string, environment: Environment, biomeId?: string): Item[] => [
  generateItem(forkSeed(seed, 'starter-weapon'), 'arma', environment, 1, biomeId),
  generateItem(forkSeed(seed, 'starter-armor'), 'armadura', environment, 1, biomeId),
  generateItem(forkSeed(seed, 'starter-supplies'), 'consumible', environment, 1, biomeId),
];

export function createInitialWorld(seed: string | number, player: Character, options: CreateWorldOptions = {}): GameState {
  const theme = getWorldTheme(options.themeId);
  const isCanonTheme = theme.id === DEFAULT_WORLD_THEME_ID;
  const rootSeed = asSeed(seed);
  const worldSeed = isCanonTheme ? rootSeed : forkSeed(rootSeed, `theme:${theme.id}`);
  const localize = <T,>(value: T): T => localizeThemeText(value, theme) as T;
  const layoutRng = createRng(forkSeed(worldSeed, 'world-layout'));
  const origin = { x: 0, y: 0 };
  const originChunkId = getChunkId(origin.x, origin.y);
  const environment = isCanonTheme ? undefined : pick(layoutRng, theme.environments);
  const generatedLocation = generateLocation(forkSeed(worldSeed, 'site:0:0'), undefined, environment);
  const startingLocation: Location = localize({
    ...generatedLocation,
    ...(isCanonTheme ? {} : {
      region: pick(layoutRng, theme.regionNames),
      description: `${generatedLocation.description} ${pick(layoutRng, theme.traits)} de ${theme.name}.`,
    }),
    chunkId: originChunkId,
    chunkX: origin.x,
    chunkY: origin.y,
    discovered: true,
    connections: [],
  });
  const startId = startingLocation.id;

  const factionCount = intBetween(layoutRng, 3, 5);
  const factions: Faction[] = Array.from({ length: factionCount }, (_, index) => {
    const faction = generateFaction(forkSeed(worldSeed, `faction:${index}`), isCanonTheme ? undefined : pick(layoutRng, theme.factionKinds));
    return localize(isCanonTheme ? faction : { ...faction, name: theme.factionNames[index % theme.factionNames.length]! });
  });
  const controllingFaction = factions[0]!;
  if (!controllingFaction.territoryIds.includes(startingLocation.id)) controllingFaction.territoryIds.push(startingLocation.id);
  startingLocation.factionControl = controllingFaction.name;
  for (const building of startingLocation.buildings) building.factionControl = controllingFaction.name;
  for (let first = 0; first < factions.length; first += 1) {
    for (let second = first + 1; second < factions.length; second += 1) {
      const relation = intBetween(layoutRng, -55, 45);
      factions[first]!.relations[factions[second]!.id] = relation;
      factions[second]!.relations[factions[first]!.id] = relation;
    }
  }

  const settlement = localize(generateSettlement(forkSeed(worldSeed, `settlement:${originChunkId}`), startingLocation.id, factions, startingLocation.biomeId));
  startingLocation.population = settlement.population;
  startingLocation.settlementId = settlement.id;
  const settlements = [settlement];
  const origins = isCanonTheme ? undefined : theme.creatureOrigins;
  const creatures: Creature[] = generateLocalFauna(forkSeed(worldSeed, `fauna:${originChunkId}`), startingLocation.environment, startingLocation.id, 0, startingLocation.biomeId, origins)
    .map((creature) => ({ ...localize(creature), discovered: true }));
  const scar = localize(generateScar(forkSeed(worldSeed, 'scar-initial'), startingLocation.environment, startingLocation.biomeId));
  if (!isCanonTheme) {
    scar.name = pick(layoutRng, theme.scarNames);
    scar.dimension = pick(layoutRng, theme.dimensionNames);
  }
  scar.originLocationId = startingLocation.id;
  const scarResidents = generateEncounter(forkSeed(worldSeed, `scar-ecosystem:${scar.id}`), scar.environment, scar.id, scar.instability, scar.biomeId, origins)
    .map((creature) => ({ ...localize(creature), discovered: false }));
  scar.residentCreatureIds = scarResidents.map((creature) => creature.id);
  scar.creatures = Array.from(new Set(scarResidents.map((creature) => creature.species)));
  const npcs = [
    localize(generateSpecialNpc(forkSeed(worldSeed, 'npc-special-0'), startingLocation.id, factions, startingLocation.environment, startingLocation.biomeId)),
    ...(startingLocation.settlementId && layoutRng() < 0.72 ? [localize(generateNpc(forkSeed(worldSeed, 'npc-0-b'), startingLocation.id, factions, startingLocation.environment, startingLocation.biomeId))] : []),
  ];
  const missions = [
    localize(generateMission(forkSeed(worldSeed, 'mission-signal'), [startingLocation], factions)),
    localize(generateMission(forkSeed(worldSeed, 'mission-filter'), [startingLocation], factions)),
    localize(generateMission(forkSeed(worldSeed, 'mission-manifest'), [startingLocation], factions)),
  ];
  const initialInventory = localize(player.inventory.length ? player.inventory.map((item) => ({ ...item, stats: { ...item.stats }, properties: [...item.properties] })) : starterInventory(rootSeed, startingLocation.environment, startingLocation.biomeId));
  const initialWeapon = initialInventory.find((item) => item.slot === 'arma');
  const weaponSubtype = initialWeapon?.subtype.toLowerCase() ?? '';
  const ammunitionKey = weaponSubtype.includes('emisor de pulso') ? 'celda_servicio'
    : /carabina|pistola|escopeta|arco/.test(weaponSubtype) ? 'municion_recuperada' : undefined;
  if (ammunitionKey && !initialInventory.some((item) => item.subtype.includes(ammunitionKey.replace('_', ' ')) || item.subtype.includes(ammunitionKey.split('_')[0]))) {
    const ammunition = generateItem(forkSeed(rootSeed, 'starter-ammunition'), 'material', startingLocation.environment, 1, startingLocation.biomeId);
    const energyCell = ammunitionKey.startsWith('celda');
    ammunition.name = energyCell ? 'Celdas de pulso de servicio' : 'Munición de servicio';
    ammunition.subtype = ammunitionKey;
    ammunition.quantity = energyCell ? 6 : 8;
    ammunition.description = energyCell ? 'Celdas de energía semilladas para el emisor de pulso de salida.' : 'Munición semillada para el arma de fuego de salida.';
    initialInventory.push(ammunition);
  }
  const weapon = initialInventory.find((item) => item.slot === 'arma');
  const torso = initialInventory.find((item) => item.slot === 'torso');
  const equipped = { ...player.equipped, ...(weapon && !player.equipped.arma ? { arma: weapon.id } : {}), ...(torso && !player.equipped.torso ? { torso: torso.id } : {}) };
  const safePlayer: Character = {
    ...player, inventory: initialInventory, equipped, attributes: { ...player.attributes }, skills: player.skills.map((skill) => ({ ...skill })),
    factionStanding: { ...Object.fromEntries(factions.map((faction) => [faction.id, player.factionStanding[faction.id] ?? 0])), ...player.factionStanding }, injuries: [...player.injuries],
  };
  const startingCreatures = creatures.filter((creature) => creature.locationId === startId && creature.discovered);
  const openingFaction = factions.find((faction) => faction.name === startingLocation.factionControl) ?? factions[0];
  const itemsForIntro = initialInventory.length;
  const openingHour = intBetween(createRng(forkSeed(worldSeed, 'opening-hour')), 16, 22);
  const openingText = isCanonTheme
    ? `Registro abierto en ${startingLocation.name}, ${startingLocation.region}. ${itemsForIntro ? 'El equipo inicial está disponible.' : 'El equipo de salida requiere revisión.'} ${openingFaction ? `${openingFaction.name} mantiene presencia en el sector.` : 'Las rutas locales siguen abiertas.'} Rutas, mercado, contactos y lector de umbral disponibles; ningún contrato es obligatorio.`
    : `${theme.openingLine(safePlayer.name, startingLocation.name, scar.name)} ${itemsForIntro ? 'El equipo inicial está disponible.' : 'El equipo de salida requiere revisión.'} ${openingFaction ? `${openingFaction.name} ejerce influencia en ${startingLocation.region}.` : 'Las rutas locales siguen abiertas.'} Rutas, mercado, contactos y lectura de ${theme.terms.scar} disponibles; ningún contrato es obligatorio.`;
  return {
    schemaVersion: GAME_SCHEMA_VERSION, seed: rootSeed,
    themeId: theme.id,
    ...(options.worldName?.trim() ? { worldName: options.worldName.trim().slice(0, 64) } : {}),
    tick: 0, worldTick: 0, actionCount: 0, day: 1, hour: openingHour, player: safePlayer,
    currentLocationId: startId, loadedChunkIds: [originChunkId], chunkStates: [], locations: [startingLocation],
    creatures: [...creatures, ...scarResidents], npcs, factions, settlements, scars: [scar], missions,
    researchProjects: [], unlockedRecipeIds: [],
    events: [
      localize(generateWorldEvent(forkSeed(worldSeed, 'event-start'), 0, startingLocation, 'asentamiento')),
      localize(generateWorldEvent(forkSeed(worldSeed, 'event-scar'), 0, startingLocation, 'cicatriz')),
    ],
    journal: [{ id: idFor('journal', forkSeed(worldSeed, 'journal-opening')), tick: 0, timeLabel: `Día 1 · ${String(openingHour).padStart(2, '0')}:00`, kind: 'sistema', text: openingText, tags: ['inicio', startingLocation.region] }],
    discoveries: [startId], knownCreatureIds: startingCreatures.map((creature) => creature.id),
    fieldCache: { corpses: [], respawnSalt: hashSeed(rootSeed).toString(16) },
  };
}


/**
 * Deterministically generates the complete content of one coordinate chunk.
 * The chunk is returned archived; scouting stores it without materializing it
 * in the active top-level state until the player travels there.
 */
export function generateWorldChunk(
  seed: string | number,
  coordinate: ChunkCoordinate,
  options: GenerateWorldChunkOptions = {},
): WorldChunkState {
  const theme = getWorldTheme(options.themeId);
  const isCanonTheme = theme.id === DEFAULT_WORLD_THEME_ID;
  const rootSeed = asSeed(seed);
  const worldSeed = isCanonTheme ? rootSeed : forkSeed(rootSeed, `theme:${theme.id}`);
  const localize = <T,>(value: T): T => localizeThemeText(value, theme) as T;
  const chunkId = getChunkId(coordinate.x, coordinate.y);
  const chunkSeed = forkSeed(worldSeed, `chunk:${chunkId}`);
  const rng = createRng(forkSeed(chunkSeed, 'layout'));
  const environment = isCanonTheme ? undefined : pick(rng, theme.environments);
  const generatedLocation = generateLocation(forkSeed(chunkSeed, 'location'), undefined, environment);
  const location: Location = localize({
    ...generatedLocation,
    ...(isCanonTheme ? {} : {
      region: pick(rng, theme.regionNames),
      description: `${generatedLocation.description} ${pick(rng, theme.traits)} de ${theme.name}.`,
    }),
    chunkId,
    chunkX: coordinate.x,
    chunkY: coordinate.y,
    discovered: true,
    connections: [],
  });
  const factions = options.factions ?? [];
  const settlements: Settlement[] = [];
  const npcs: Npc[] = [];
  if (location.population > 55 && rng() < 0.58) {
    const settlement = localize(generateSettlement(forkSeed(chunkSeed, 'settlement'), location.id, factions, location.biomeId));
    location.population = settlement.population;
    location.settlementId = settlement.id;
    settlements.push(settlement);
  }
  const origins = isCanonTheme ? undefined : theme.creatureOrigins;
  const creatures: Creature[] = generateLocalFauna(
    forkSeed(chunkSeed, 'fauna'),
    location.environment,
    location.id,
    0,
    location.biomeId,
    origins,
  ).map((creature) => localize(creature));
  npcs.push(localize(generateNpc(forkSeed(chunkSeed, 'contact-a'), location.id, factions, location.environment, location.biomeId)));
  if (location.settlementId && rng() < 0.75) {
    npcs.push(localize(generateNpc(forkSeed(chunkSeed, 'contact-b'), location.id, factions, location.environment, location.biomeId)));
  }
  const scars: Scar[] = [];
  if (rng() < 0.22) {
    const scar = localize(generateScar(
      forkSeed(chunkSeed, 'scar'),
      location.environment,
      location.biomeId,
      Math.max(0, Math.floor(options.tick ?? 0)),
    ));
    if (!isCanonTheme) {
      scar.name = pick(rng, theme.scarNames);
      scar.dimension = pick(rng, theme.dimensionNames);
    }
    scar.originLocationId = location.id;
    const residents = generateEncounter(
      forkSeed(chunkSeed, `scar-ecosystem:${scar.id}`),
      scar.environment,
      scar.id,
      scar.instability,
      scar.biomeId,
      origins,
    ).map((creature) => ({ ...localize(creature), discovered: false }));
    scar.residentCreatureIds = residents.map((creature) => creature.id);
    scar.creatures = Array.from(new Set(residents.map((creature) => creature.species)));
    scars.push(scar);
    creatures.push(...residents);
  }
  const population = creatures.reduce((total, creature) => total + Math.max(0, creature.population), 0);
  const averageStability = settlements.length
    ? settlements.reduce((total, settlement) => total + settlement.stability, 0) / settlements.length
    : 0;
  return {
    id: chunkId,
    x: coordinate.x,
    y: coordinate.y,
    lastSimulatedWorldTick: Math.max(0, Math.floor(options.tick ?? 0)),
    summary: {
      population,
      settlementCount: settlements.length,
      averageStability,
      activeScarCount: scars.filter(isScarAccessible).length,
    },
    locations: [location],
    creatures,
    npcs,
    settlements,
    scars,
  };
}

const BUILDING_TYPES: Record<Environment, readonly string[]> = {
  neon: ['clínica de implantes', 'torre de microviviendas', 'bolsa de contratos', 'terminal de tránsito', 'mercado de pasarela'],
  paramo: ['estación de filtrado', 'garaje de extracción', 'búnker de dosificación', 'torre de vigilancia', 'pozo de servicio'],
  ruinas: ['laboratorio precolapso', 'nave industrial', 'centro de datos sellado', 'búnker de mantenimiento', 'archivo de tránsito'],
  cicatriz: ['ancla dimensional', 'cúpula sin exterior', 'plataforma de fase', 'vivero de otra ecología', 'estructura de retorno'],
  marisma: ['planta de bombeo', 'pasarela de pilotes', 'tanque de descontaminación', 'refugio elevado', 'invernadero salino'],
  orbital: ['dique de casco', 'módulo presurizado', 'grúa de astillero', 'esclusa de transferencia', 'cámara de carga'],
  subterraneo: ['estación de bombas', 'galería de mercado', 'refugio de andén', 'sala de ventilación', 'cámara de válvulas'],
};

export function generateBuilding(seed: string | number, environment: Environment, factionControl?: string): Building {
  const rng = createRng(seed);
  const details = ENVIRONMENT_DETAILS[environment];
  const servicePool = environment === 'neon' ? ['reparación', 'ciberclínica', 'comercio', 'información']
    : environment === 'paramo' ? ['filtrado', 'refugio', 'extracción', 'reparación']
      : environment === 'cicatriz' ? ['anclaje', 'análisis', 'salvamento', 'contención']
        : ['salvamento', 'refugio', 'reparación', 'archivo técnico'];
  const era: Building['era'] = (environment === 'ruinas' || environment === 'orbital') && rng() < 0.68
    ? 'precolapso' : rng() < 0.56 ? 'reconstruccion' : 'hibrido';
  return {
    id: idFor('building', seed), seed: asSeed(seed),
    name: `${pick(rng, ['Bloque', 'Anexo', 'Nave', 'Módulo', 'Pabellón', 'Subnivel'])} ${pick(rng, ['Cero', 'de Servicio', 'K-9', 'sin Registro', 'V-12', 'de Retorno'])}`,
    type: pick(rng, [...BUILDING_TYPES[environment], ...BUILDING_CATALOG[environment]]),
    description: `${pick(rng, details.terrains)} condiciona los accesos; ${pick(rng, details.hazards)} limita el uso de las instalaciones.`,
    condition: intBetween(rng, 8, 96), era, services: sample(rng, servicePool, 1, 3), ...(factionControl ? { factionControl } : {}),
  };
}

export function generateResource(seed: string | number, environment: Environment, level = 1, biomeId?: string, siteResources?: readonly string[]): Item {
  const resource = generateItem(seed, 'material', environment, level, biomeId, siteResources);
  resource.properties = unique([...resource.properties, 'recurso contextual']);
  return resource;
}

export function generateTechnology(seed: string | number, environment: Environment, level = 1, biomeId?: string): Item {
  const rng = createRng(seed);
  const category: ItemCategory = pick(rng, ['dispositivo', 'ciberware', 'reliquia']);
  const technology = generateItem(forkSeed(seed, `technology-${category}`), category, environment, level + 1, biomeId);
  technology.properties = unique([...technology.properties, environment === 'cicatriz' ? 'tecnología dimensional' : 'tecnología recuperada']);
  return technology;
}

export function generateCreatureVariant(seed: string | number, base: Creature): Creature {
  const rng = createRng(seed);
  const physical = pick(rng, ['de placas translúcidas', 'con antenas fracturadas', 'de articulaciones invertidas', 'con órganos de cerámica', 'de muda ferrosa', 'con un ojo de fase']);
  const adaptation = pick(rng, ['filtra metales del suelo', 'cambia de territorio al caer la presión', 'imita señales de maquinaria', 'anida cerca de fuentes de calor', 'sigue rutas de carroñeros', 'evita luz ultravioleta']);
  const subvariant = !base.subvariant && rng() < SUBVARIANT_CHANCE ? pick(rng, SUBVARIANT_CATALOG) : undefined;
  const tertiaryVariant = !base.tertiaryVariant && (base.subvariant || subvariant) && rng() < TERTIARY_VARIANT_CHANCE
    ? pick(rng, TERTIARY_VARIANT_CATALOG)
    : undefined;
  return {
    ...base,
    id: idFor('creature-variant', seed),
    seed: asSeed(seed),
    anatomy: generateAnatomy(forkSeed(seed, `variant-anatomy:${physical}:${adaptation}`), base.bodyPlan ?? 'dimensional'),
    name: `${pick(rng, ['Rasante', 'Ferrítico', 'Ciego', 'Umbral', 'Errante'])} ${base.species}`,
    variant: `${physical}; ${adaptation}`,
    ...(subvariant ? { subvariant: subvariant.name } : {}),
    ...(tertiaryVariant ? { tertiaryVariant: tertiaryVariant.name } : {}),
    traits: unique([
      ...base.traits,
      physical,
      adaptation,
      ...(subvariant ? [subvariant.trait] : []),
      ...(tertiaryVariant ? [tertiaryVariant.trait] : []),
    ]),
    behavior: `${base.behavior}; ${adaptation}`,
    abilities: unique([
      ...base.abilities,
      pick(rng, ['eco de proximidad', 'muda blindada', 'salto de fase breve', 'señuelo de calor']),
      ...(subvariant ? [subvariant.ability] : []),
      ...(tertiaryVariant ? [tertiaryVariant.ability] : []),
    ]),
    threat: Math.min(10, base.threat + Number(Boolean(subvariant)) + Number(Boolean(tertiaryVariant))),
  };
}

/** Populates a sector with 2–4 live individuals, usually grouped in one or two local species. */
export function generateLocalFauna(
  seed: string | number,
  environment: Environment,
  locationId: string,
  pressure = 0,
  biomeId?: string,
  allowedOrigins?: readonly NonNullable<Creature['origin']>[],
  count?: number,
): Creature[] {
  const rng = createRng(seed);
  const total = Math.min(MAX_LIVE_CREATURES_PER_ZONE, Math.max(MIN_LIVE_CREATURES_PER_ZONE, count ?? intBetween(rng, MIN_LIVE_CREATURES_PER_ZONE, MAX_LIVE_CREATURES_PER_ZONE)));
  const speciesCount = total >= 3 && rng() < 0.55 ? 2 : 1;
  const prototypes = Array.from({ length: speciesCount }, (_, index) =>
    generateCreature(forkSeed(seed, `local-species-${index}`), environment, locationId, biomeId, allowedOrigins));
  const pressureBonus = Math.min(3, Math.floor(Math.max(0, pressure) / 38));
  return Array.from({ length: total }, (_, index) => {
    const prototype = prototypes[index % prototypes.length]!;
    const individualSeed = forkSeed(seed, `local-individual-${index}`);
    const individualRng = createRng(individualSeed);
    const base = structuredClone(prototype);
    const creature = index > 0 && individualRng() < 0.34
      ? generateCreatureVariant(forkSeed(individualSeed, 'variant'), base)
      : base;
    const maxHealth = creature.maxHealth + pressureBonus * 3;
    return {
      ...creature,
      id: idFor('creature', individualSeed),
      seed: asSeed(individualSeed),
      name: index === 0 ? creature.name : `${pick(individualRng, ['Joven', 'Errante', 'Vigía', 'Acechador', 'Alfa'])} ${creature.name}`,
      threat: Math.min(10, creature.threat + pressureBonus),
      maxHealth,
      health: maxHealth,
      population: Math.max(1, Math.round(creature.population / speciesCount)),
      discovered: true,
      territory: locationId,
      locationId,
      behavior: `${creature.behavior}; ${pick(individualRng, ['comparte el territorio con su grupo', 'patrulla un sendero cercano', 'responde al movimiento de su grupo'])}`,
    };
  });
}

export function generateEncounter(seed: string | number, environment: Environment, locationId: string, pressure = 0, biomeId?: string, allowedOrigins?: readonly NonNullable<Creature['origin']>[]): Creature[] {
  const rng = createRng(seed);
  const groupSize = pressure >= 78 ? intBetween(rng, 1, 2) : rng() < 0.28 ? 2 : 1;
  return Array.from({ length: groupSize }, (_, index) => {
    const base = generateCreature(forkSeed(seed, `encounter-${index}`), environment, locationId, biomeId, allowedOrigins);
    const creature = rng() < 0.24 ? generateCreatureVariant(forkSeed(seed, `variant-${index}`), base) : base;
    const increase = Math.min(3, Math.floor(Math.max(0, pressure) / 38));
    creature.threat = Math.min(10, creature.threat + increase);
    creature.maxHealth += increase * 3;
    creature.health = creature.maxHealth;
    creature.discovered = true;
    creature.behavior = `${creature.behavior}; ${pick(rng, ['protege su territorio', 'acecha desde un ángulo muerto', 'se repliega si queda aislada', 'responde al movimiento de su grupo'])}`;
    return creature;
  });
}

export function generateSpecialNpc(seed: string | number, locationId: string, factions: readonly Faction[], environment: Environment = 'neon', biomeId?: string): Npc {
  const npc = generateNpc(seed, locationId, factions, environment, biomeId);
  const rng = createRng(forkSeed(seed, 'specialist'));
  const faction = factions.find((candidate) => candidate.id === npc.factionId);
  npc.special = true;
  npc.role = pick(rng, getNpcRoles(faction?.kind ?? 'independent'));
  npc.trait = pick(rng, getNpcTraits());
  npc.behavior = pick(rng, getNpcBehaviors());
  npc.credits += intBetween(rng, 20, 140);
  const category: ItemCategory = faction?.kind === 'corporacion' || faction?.kind === 'ciencia' || faction?.kind === 'portal' ? 'dispositivo' : 'herramienta';
  npc.inventory.push(generateItem(forkSeed(seed, 'specialist-equipment'), category, environment, 2, biomeId));
  return npc;
}

export function generateWorldEvent(seed: string | number, tick: number, location: Location, kind?: WorldEvent['kind']): WorldEvent {
  const rng = createRng(seed);
  const selectedKind = kind ?? pick(rng, ['faccion', 'mercado', 'ecologia', 'cicatriz', 'asentamiento'] as const);
  const templates: Record<WorldEvent['kind'], readonly [string, string][]> = {
    faccion: [['Cambio de perímetro', 'reubica guardias y revisa el acceso a sus rutas'], ['Reserva redistribuida', 'mueve suministros hacia un territorio disputado']],
    mercado: [['Oferta bajo presión', 'cae el stock en el puesto y algunos precios suben'], ['Intercambio de frontera', 'una partida recuperada amplía la oferta de componentes']],
    ecologia: [['Rastro migratorio', 'una población abandona su nicho y ocupa otro corredor'], ['Equilibrio trófico alterado', 'la presión de depredación cambia la actividad local']],
    cicatriz: [['Lectura fuera de fase', 'una señal irregular modifica la interpretación del umbral'], ['Ventana dimensional', 'el patrón de acceso cambia sin revelar aún su causa']],
    asentamiento: [['Turno de producción', 'la comunidad ajusta consumo y reparaciones'], ['Ruta de suministros abierta', 'llegan piezas y alimentos por una conexión secundaria']],
    jugador: [['Registro de frontera', 'el movimiento del jugador queda asentado en el mapa']],
  };
  const expanded = getWorldEventTemplates(selectedKind).map((event) => [event.title, event.action] as [string, string]);
  const [title, action] = pick(rng, [...templates[selectedKind], ...expanded]);
  const control = location.factionControl ? `Bajo control de ${location.factionControl}, ` : '';
  const authorSeedByKind: Record<WorldEvent['kind'], string> = {
    faccion: 'oscuridad-que-responde', mercado: 'economia-de-la-catastrofe',
    ecologia: 'presion-en-los-limites', cicatriz: 'anomalia-volatil',
    asentamiento: 'esperanza-cara', jugador: 'oscuridad-que-responde',
  };
  const authorSeedId = CANON_AUTHOR_SEEDS.find((entry) => entry.id === authorSeedByKind[selectedKind])?.id;
  return { id: idFor('event', seed), tick, title, description: `${control}${location.name}: ${action} en el entorno ${location.environment}.`, kind: selectedKind, locationId: location.id, ...(authorSeedId ? { authorSeedId } : {}) };
}

export function generateAnomaly(seed: string | number, environment: Environment): string {
  const rng = createRng(seed);
  const anomaly = pick(rng, ANOMALY_CATALOG);
  const detail = pick(rng, ENVIRONMENT_DETAILS[environment].terrains);
  return `${anomaly.mechanism}: ${anomaly.manifestation}; ${anomaly.effect} en ${detail}. Firma: ${anomaly.signature}.`;
}
