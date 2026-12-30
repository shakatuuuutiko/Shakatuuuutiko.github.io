import type { Building, Item, ItemCategory, ResearchDomain } from './types';
import { createRng, hashSeed, intBetween, pick } from './random';
import { resourceSubcategoryOf, type ResourceKind } from './resourceCategories';

export interface CraftingMaterial {
  key: string;
  amount: number;
}

export interface ItemRecipeOutput {
  kind: 'item';
  category: ItemCategory;
  name: string;
  subtype: string;
  description: string;
  quantity?: number;
  slot?: Item['slot'];
  stats?: Record<string, number>;
  properties?: string[];
}

export interface BuildingRecipeOutput {
  kind: 'building';
  type: string;
  name: string;
  description: string;
  services: string[];
}

export interface CraftingRecipe {
  id: string;
  name: string;
  description: string;
  materials: CraftingMaterial[];
  output: ItemRecipeOutput | BuildingRecipeOutput;
  researchId?: string;
  /** True when the recipe and its blueprint are generated procedurally from its id. */
  procedural?: boolean;
  /** Relative power tier of a procedural recipe. */
  tier?: number;
}

export const CRAFTING_RECIPES: readonly CraftingRecipe[] = [
  {
    id: 'field_patch',
    name: 'Parche de campo',
    description: 'Un vendaje sellado con polímero flexible para estabilizar heridas leves.',
    materials: [{ key: 'fibra', amount: 2 }],
    output: { kind: 'item', category: 'consumible', name: 'Parche de campo', subtype: 'parche_campo', description: 'Recupera integridad al usarlo.', quantity: 1, stats: { heal: 12 }, properties: ['primeros auxilios'] },
  },
  {
    id: 'ammo_pack',
    name: 'Munición reacondicionada',
    description: 'Cuatro cartuchos compatibles recuperados y revisados para uso de campo.',
    materials: [{ key: 'metal', amount: 2 }],
    output: { kind: 'item', category: 'material', name: 'Munición de campo', subtype: 'municion_recuperada', description: 'Munición ligera reacondicionada.', quantity: 4, properties: ['munición'] },
  },
  {
    id: 'weapon_mod',
    name: 'Módulo de arma',
    description: 'Una pieza de ajuste universal que mejora el equipo durante una modificación.',
    materials: [{ key: 'circuito', amount: 2 }],
    output: { kind: 'item', category: 'dispositivo', name: 'Módulo de arma', subtype: 'modulo_arma', description: 'Componente de precisión para modificaciones. Se consume al modificar equipo y añade +1 adicional a su atributo principal.', properties: ['modificación'] },
  },
  {
    id: 'field_toolkit',
    name: 'Kit de herramientas',
    description: 'Útiles reparables para mantenimiento básico y trabajo de campo.',
    materials: [{ key: 'metal', amount: 2 }, { key: 'circuito', amount: 1 }],
    output: { kind: 'item', category: 'herramienta', name: 'Kit de herramientas', subtype: 'herramienta_mantenimiento', description: 'Herramientas modulares para reparar y desmontar equipo. Equipado en la ranura de herramienta: +15 a la reparación y +1 a las tiradas de ingenio.', slot: 'herramienta', stats: { ingenio: 1 }, properties: ['mantenimiento', 'modular'] },
  },
  {
    id: 'field_filter',
    name: 'Filtro portátil',
    description: 'Un filtro mecánico de una sola etapa para agua con sedimentos.',
    materials: [{ key: 'fibra', amount: 2 }, { key: 'metal', amount: 1 }],
    output: { kind: 'item', category: 'herramienta', name: 'Filtro portátil', subtype: 'herramienta_filtrado', description: 'Filtro mecánico de una etapa para agua con sedimentos. Equipado en la ranura de herramienta: reduce la radiación al descansar (-3) y en 1 el incremento al viajar por páramo o marisma.', slot: 'herramienta', properties: ['filtrado de agua'] },
  },
  {
    id: 'melee_knife',
    name: 'Cuchillo de campo',
    description: 'Arma de contacto sencilla, equilibrada para golpes y cortes cortos.',
    materials: [{ key: 'metal', amount: 2 }, { key: 'fibra', amount: 1 }],
    researchId: 'research-armament',
    output: { kind: 'item', category: 'arma', name: 'Cuchillo de campo', subtype: 'cuchillo_cuerpo_a_cuerpo', description: 'Arma cuerpo a cuerpo; no utiliza munición.', slot: 'arma', stats: { damage: 3 }, properties: ['corte cinético', 'cuerpo a cuerpo'] },
  },
  {
    id: 'reconditioned_carbine',
    name: 'Carabina reacondicionada',
    description: 'Un arma de fuego de alcance medio ensamblada con piezas recuperadas.',
    materials: [{ key: 'metal', amount: 3 }, { key: 'circuito', amount: 1 }],
    researchId: 'research-armament',
    output: { kind: 'item', category: 'arma', name: 'Carabina reacondicionada', subtype: 'carabina_recuperada', description: 'Arma de fuego de alcance medio; requiere munición.', slot: 'arma', stats: { damage: 3, precision: 1 }, properties: ['proyectil cinético'] },
  },
  {
    id: 'reinforced_armor',
    name: 'Armadura modular',
    description: 'Placas reemplazables sobre un arnés de fibra resistente.',
    materials: [{ key: 'metal', amount: 3 }, { key: 'fibra', amount: 2 }],
    researchId: 'research-protection',
    output: { kind: 'item', category: 'armadura', name: 'Armadura modular', subtype: 'armadura_modular', description: 'Blindaje reparable con placas de recambio.', slot: 'torso', stats: { defense: 3 }, properties: ['protección modular'] },
  },
  {
    id: 'survey_kit',
    name: 'Kit de prospección',
    description: 'Sensores portátiles para catalogar materiales y anomalías del entorno.',
    materials: [{ key: 'circuito', amount: 2 }, { key: 'metal', amount: 1 }],
    researchId: 'research-tools',
    output: { kind: 'item', category: 'herramienta', name: 'Kit de prospección', subtype: 'herramienta_prospeccion', description: 'Instrumentos reutilizables para análisis de campo. Equipado en la ranura de herramienta: +2 a las tiradas de ingenio y +1 unidad al forrajear con éxito.', slot: 'herramienta', stats: { ingenio: 2 }, properties: ['análisis', 'prospección'] },
  },
  {
    id: 'analysis_implant',
    name: 'Implante de lectura',
    description: 'Un módulo neural de diagnóstico con interfaz de baja carga.',
    materials: [{ key: 'circuito', amount: 3 }, { key: 'reactivo', amount: 1 }],
    researchId: 'research-cybernetics',
    output: { kind: 'item', category: 'ciberware', name: 'Implante de lectura', subtype: 'implante_analisis', description: 'Interfaz de lectura que mejora el análisis del entorno.', slot: 'implante', stats: { ingenio: 2 }, properties: ['lectura de señales'] },
  },
  {
    id: 'field_shelter',
    name: 'Refugio de campaña',
    description: 'Un módulo desplegable para descanso y almacenamiento seguro.',
    materials: [{ key: 'metal', amount: 4 }, { key: 'fibra', amount: 3 }, { key: 'circuito', amount: 1 }],
    researchId: 'research-architecture',
    output: { kind: 'building', type: 'refugio', name: 'Refugio de campaña', description: 'Módulo desplegable para descanso y resguardo temporal. En su sector, descansar recupera más integridad y energía.', services: ['descanso', 'almacenamiento'] },
  },
  {
    id: 'field_workshop',
    name: 'Taller modular',
    description: 'Una mesa de montaje con herramientas y energía para reparaciones avanzadas.',
    materials: [{ key: 'metal', amount: 3 }, { key: 'circuito', amount: 3 }, { key: 'fibra', amount: 1 }],
    researchId: 'research-architecture',
    output: { kind: 'building', type: 'taller', name: 'Taller modular', description: 'Puesto permanente para mantenimiento y fabricación avanzada. En su sector, reparar suma +15 y las piezas fabricadas empiezan con +10 de condición.', services: ['fabricación', 'reparación'] },
  },
  {
    id: 'field_medkit',
    name: 'Botiquín de biofibras',
    description: 'Materiales hemostáticos y un sellador de heridas de emergencia.',
    materials: [{ key: 'fibra', amount: 2 }, { key: 'reactivo', amount: 1 }],
    researchId: 'research-medicine',
    output: { kind: 'item', category: 'consumible', name: 'Botiquín de biofibras', subtype: 'botiquin_campo', description: 'Suministro médico de mayor capacidad.', stats: { heal: 24 }, properties: ['primeros auxilios', 'biofibras'] },
  },
  {
    id: 'weapon_parts',
    name: 'Piezas de armamento',
    description: 'Conjunto de resortes, guías y piezas mecanizadas para ensamblar o reparar armas.',
    materials: [{ key: 'metal', amount: 2 }, { key: 'circuito', amount: 1 }],
    output: { kind: 'item', category: 'material', name: 'Piezas de armamento', subtype: 'pieza_arma', description: 'Componentes mecanizados para ensamblaje de armas.', quantity: 2, properties: ['componente', 'armamento'] },
  },
  {
    id: 'armor_plate',
    name: 'Placa balística',
    description: 'Placa laminada para reforzar chalecos y blindajes de campo.',
    materials: [{ key: 'metal', amount: 2 }, { key: 'fibra', amount: 1 }],
    output: { kind: 'item', category: 'material', name: 'Placa balística', subtype: 'placa_blindaje', description: 'Placa de blindaje modular para armaduras.', quantity: 1, properties: ['componente', 'blindaje'] },
  },
  {
    id: 'salvage_pistol',
    name: 'Pistola recuperada',
    description: 'Arma corta ensamblada a partir de piezas recuperadas y calibrada para uso fiable.',
    materials: [{ key: 'pieza_arma', amount: 1 }, { key: 'metal', amount: 1 }, { key: 'circuito', amount: 1 }],
    researchId: 'research-armament',
    output: { kind: 'item', category: 'arma', name: 'Pistola recuperada', subtype: 'pistola_recuperada', description: 'Arma de fuego corta; requiere munición.', slot: 'arma', stats: { damage: 2, precision: 1 }, properties: ['proyectil cinético', 'compacta'] },
  },
  {
    id: 'assault_rifle',
    name: 'Fusil de asalto modular',
    description: 'Fusil automático ensamblado con piezas mecanizadas y rail de accesorios.',
    materials: [{ key: 'pieza_arma', amount: 2 }, { key: 'metal', amount: 2 }, { key: 'circuito', amount: 1 }],
    researchId: 'research-armament',
    output: { kind: 'item', category: 'arma', name: 'Fusil de asalto modular', subtype: 'fusil_asalto', description: 'Arma de fuego automática de alto impacto; requiere munición.', slot: 'arma', stats: { damage: 4, precision: 1 }, properties: ['proyectil cinético', 'automático'] },
  },
  {
    id: 'tactical_armor',
    name: 'Armadura táctica',
    description: 'Blindaje corporal con placas intercambiables y acolchado de fibra.',
    materials: [{ key: 'placa_blindaje', amount: 2 }, { key: 'fibra', amount: 2 }, { key: 'metal', amount: 1 }],
    researchId: 'research-protection',
    output: { kind: 'item', category: 'armadura', name: 'Armadura táctica', subtype: 'armadura_tactica', description: 'Protección corporal militar con placas reemplazables.', slot: 'torso', stats: { defense: 4 }, properties: ['protección modular', 'táctica'] },
  },
  {
    id: 'reinforced_helmet',
    name: 'Casco reforzado',
    description: 'Casco balístico con visor sellado y forro absorbente.',
    materials: [{ key: 'placa_blindaje', amount: 1 }, { key: 'fibra', amount: 1 }, { key: 'circuito', amount: 1 }],
    researchId: 'research-protection',
    output: { kind: 'item', category: 'armadura', name: 'Casco reforzado', subtype: 'casco_reforzado', description: 'Protección craneal con visor y sellado ambiental.', slot: 'cabeza', stats: { defense: 2, temple: 1 }, properties: ['balístico', 'sellado'] },
  },
  {
    id: 'military_field_kit',
    name: 'Kit militar de campo',
    description: 'Equipo de campaña con herramientas de mantenimiento, navegación y brecha.',
    materials: [{ key: 'metal', amount: 2 }, { key: 'circuito', amount: 2 }, { key: 'fibra', amount: 1 }],
    researchId: 'research-tools',
    output: { kind: 'item', category: 'herramienta', name: 'Kit militar de campo', subtype: 'herramienta_militar', description: 'Equipo militar multiusos. Equipado: +2 ingenio y mejora de mantenimiento en campo.', slot: 'herramienta', stats: { ingenio: 2, temple: 1 }, properties: ['militar', 'mantenimiento', 'navegación'] },
  },
  {
    id: 'combat_implant',
    name: 'Implante de combate',
    description: 'Implante neural-motor que mejora reflejos y coordinación bajo estrés.',
    materials: [{ key: 'circuito', amount: 2 }, { key: 'reactivo', amount: 1 }, { key: 'pieza_arma', amount: 1 }],
    researchId: 'research-cybernetics',
    output: { kind: 'item', category: 'ciberware', name: 'Implante de combate', subtype: 'implante_combate', description: 'Aumenta reflejos y respuesta táctica.', slot: 'implante', stats: { reflejos: 2, fuerza: 1 }, properties: ['militar', 'neural'] },
  },
  {
    id: 'beast_bio_sealant',
    name: 'Sellador de biofibras',
    description: 'Emulsión hemostática obtenida de tejidos de bestias desmanteladas.',
    materials: [{ key: 'muestra de bestia', amount: 1 }, { key: 'fibra', amount: 2 }],
    researchId: 'research-medicine',
    output: { kind: 'item', category: 'consumible', name: 'Sellador de biofibras', subtype: 'sellador_biologico', description: 'Suministro médico de origen biológico de alta potencia.', stats: { heal: 30 }, properties: ['primeros auxilios', 'biofibras'] },
  },
  {
    id: 'chitin_carapace_plate',
    name: 'Placa de caparazón',
    description: 'Placa laminar tallada de la armadura natural de una bestia.',
    materials: [{ key: 'muestra de bestia', amount: 1 }, { key: 'metal', amount: 2 }],
    researchId: 'research-protection',
    output: { kind: 'item', category: 'material', name: 'Placa de caparazón', subtype: 'placa_blindaje', description: 'Placa orgánica reforzada para armaduras modulares.', quantity: 2, properties: ['componente', 'blindaje', 'muestra de bestia'] },
  },
  {
    id: 'fang_edge_knife',
    name: 'Cuchillo de colmillo',
    description: 'Hoja de filo biomineral montada sobre un mango reforzado.',
    materials: [{ key: 'muestra de bestia', amount: 1 }, { key: 'pieza_arma', amount: 1 }],
    researchId: 'research-armament',
    output: { kind: 'item', category: 'arma', name: 'Cuchillo de colmillo', subtype: 'cuchillo_biomineral', description: 'Arma cuerpo a cuerpo de filo orgánico; no consume munición.', slot: 'arma', stats: { damage: 4 }, properties: ['corte cinético', 'cuerpo a cuerpo', 'muestra de bestia'] },
  },
];

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

const MATERIAL_KEY_KINDS: Readonly<Record<string, ResourceKind>> = {
  metal: 'metal',
  metales: 'metal',
  ceramica: 'ceramica',
  fibra: 'fibra',
  fibras: 'fibra',
  bio: 'bio',
  biomaterial: 'bio',
  biomateriales: 'bio',
  polimero: 'polimero',
  polimeros: 'polimero',
  circuito: 'circuito',
  circuitos: 'circuito',
  municion: 'municion',
  piezas: 'piezas',
  reactivo: 'bio',
  reactivos: 'bio',
};

const ANATOMY_ALIASES: Readonly<Record<string, readonly string[]>> = {
  colmillo: ['colmillo', 'garra', 'cuerno', 'aguijon', 'diente', 'parte anatomica', 'muestra de bestia'],
  garra: ['garra', 'colmillo', 'uña', 'pinza', 'parte anatomica', 'muestra de bestia'],
  caparazon: ['caparazon', 'placas', 'coraza', 'escama', 'blindaje', 'parte anatomica', 'muestra de bestia'],
  ala: ['ala', 'elitro', 'pluma', 'membrana de vuelo', 'parte anatomica', 'muestra de bestia'],
  muestra: ['muestra de bestia', 'parte anatomica', 'bio'],
};

/** Resolves whether an item can satisfy a crafting material key, including generic material families. */
export function itemMatchesCraftingMaterial(item: Item, key: string): boolean {
  if (item.category !== 'material') return false;
  const normalizedKey = normalize(key);
  const searchable = normalize(`${item.name} ${item.subtype} ${item.material} ${item.properties.join(' ')}`);
  if (searchable.includes(normalizedKey)) return true;
  const kind = MATERIAL_KEY_KINDS[normalizedKey];
  if (kind && resourceSubcategoryOf(item) === kind) return true;
  const aliases = ANATOMY_ALIASES[normalizedKey];
  if (aliases) {
    const kind = resourceSubcategoryOf(item);
    if (kind === 'bio' && aliases.some((alias) => searchable.includes(normalize(alias)))) return true;
  }
  return false;
}

export function getCraftingMaterialCount(items: readonly Item[], key: string): number {
  return items.reduce((total, item) => itemMatchesCraftingMaterial(item, key) ? total + item.quantity : total, 0);
}

export function getCraftingAvailability(recipe: CraftingRecipe, items: readonly Item[]): { available: boolean; missing: CraftingMaterial[] } {
  const missing = recipe.materials.filter((material) => getCraftingMaterialCount(items, material.key) < material.amount);
  return { available: missing.length === 0, missing };
}

export function consumeCraftingMaterials(items: Item[], materials: readonly CraftingMaterial[]): Item[] {
  return consumeCraftingMaterialsDetailed(items, materials).items;
}

export interface ConsumedCraftingEntry {
  item: Item;
  amount: number;
}

/** Consumes recipe inputs and returns which objects were used, enabling material-aware crafted outcomes. */
export function consumeCraftingMaterialsDetailed(
  items: Item[],
  materials: readonly CraftingMaterial[],
): { items: Item[]; consumed: ConsumedCraftingEntry[] } {
  let remainingItems = items;
  const consumed: ConsumedCraftingEntry[] = [];
  for (const material of materials) {
    let remaining = material.amount;
    remainingItems = remainingItems.flatMap((item) => {
      if (remaining <= 0 || !itemMatchesCraftingMaterial(item, material.key)) return [item];
      const used = Math.min(item.quantity, remaining);
      remaining -= used;
      consumed.push({ item, amount: used });
      return item.quantity > used ? [{ ...item, quantity: item.quantity - used }] : [];
    });
  }
  return { items: remainingItems, consumed };
}

const RARITY_SCORE: Readonly<Record<string, number>> = {
  comun: 0,
  poco_comun: 1,
  raro: 2,
  epico: 3,
  anomalo: 4,
  reliquia: 5,
};

const QUALITY_SCORE: Readonly<Record<string, number>> = {
  improvisada: 0,
  estandar: 1,
  refinada: 2,
  experimental: 3,
};

export interface CraftVariation {
  statBonus: number;
  conditionBonus: number;
  valueMultiplier: number;
  usedLabels: string[];
  dominantFamily: ResourceKind | 'mixto';
}

/** Derives deterministic-ish crafting variation from the quality, rarity and families of consumed objects. */
export function getCraftingVariation(consumed: readonly ConsumedCraftingEntry[]): CraftVariation {
  if (!consumed.length) return { statBonus: 0, conditionBonus: 0, valueMultiplier: 1, usedLabels: [], dominantFamily: 'mixto' };
  const counts = new Map<ResourceKind, number>();
  let rarityTotal = 0;
  let qualityTotal = 0;
  let weight = 0;
  for (const entry of consumed) {
    const family = resourceSubcategoryOf(entry.item);
    counts.set(family, (counts.get(family) ?? 0) + entry.amount);
    rarityTotal += (RARITY_SCORE[entry.item.rarity] ?? 0) * entry.amount;
    qualityTotal += (QUALITY_SCORE[entry.item.quality] ?? 1) * entry.amount;
    weight += entry.amount;
  }
  const dominantFamily = [...counts.entries()].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))[0]?.[0] ?? 'mixto';
  const varieties = counts.size;
  const statBonus = Math.max(0, Math.min(4, Math.round(rarityTotal / Math.max(1, weight) + (varieties > 1 ? 1 : 0))));
  const conditionBonus = Math.max(0, Math.min(15, Math.round(4 + qualityTotal / Math.max(1, weight) * 4)));
  const valueMultiplier = 1 + statBonus * 0.08;
  const usedLabels = [...new Set(consumed.map((entry) => entry.item.name))];
  return { statBonus, conditionBonus, valueMultiplier, usedLabels, dominantFamily };
}

const PROCEDURAL_RECIPE_PATTERN = /^proc-(armamento|proteccion|herramientas|ciberware|arquitectura|medicina)-(\d+)-([a-z0-9]+)$/;

export function isProceduralRecipeId(recipeId: string): boolean {
  return PROCEDURAL_RECIPE_PATTERN.test(recipeId);
}

/** Returns the domain encoded in a procedural recipe id. */
export function getProceduralRecipeDomain(recipeId: string): ResearchDomain | undefined {
  const match = PROCEDURAL_RECIPE_PATTERN.exec(recipeId);
  return match ? (match[1] as ResearchDomain) : undefined;
}

/** Builds a deterministic unique procedural recipe id for a world seed, domain and discovery index. */
export function nextProceduralRecipeId(seed: string | number, domain: ResearchDomain, index: number): string {
  const safeIndex = Math.max(0, Math.floor(index));
  const tag = hashSeed(`${String(seed)}:${domain}:${safeIndex}`).toString(36).padStart(7, '0').slice(0, 7);
  return `proc-${domain}-${safeIndex}-${tag}`;
}

const PROCEDURAL_NOUNS: Readonly<Record<ResearchDomain, readonly string[]>> = {
  armamento: ['Filo', 'Cuchilla', 'Lanza', 'Martillo', 'Hacha', 'Estoque', 'Maza', 'Guadaña'],
  proteccion: ['Coraza', 'Arnés', 'Malla', 'Casco', 'Escudo', 'Caparazón', 'Chaleco', 'Greba'],
  herramientas: ['Sonda', 'Llave', 'Kit', 'Analizador', 'Baliza', 'Faro', 'Bastón', 'Módulo'],
  ciberware: ['Interfaz', 'Implante', 'Puerto', 'Regulador', 'Nervio', 'Óptica', 'Núcleo', 'Filtro'],
  arquitectura: ['Refugio', 'Taller', 'Módulo', 'Pabellón', 'Búnker', 'Estación', 'Anclaje', 'Cúpula'],
  medicina: ['Sérum', 'Parche', 'Sellador', 'Bálsamo', 'Cápsula', 'Suero', 'Inyección', 'Emulsión'],
};

const PROCEDURAL_MATERIALS: Readonly<Record<ResearchDomain, readonly ResourceKind[]>> = {
  armamento: ['metal', 'ceramica', 'fibra', 'piezas', 'circuito'],
  proteccion: ['metal', 'ceramica', 'fibra', 'polimero', 'bio'],
  herramientas: ['metal', 'circuito', 'piezas', 'polimero'],
  ciberware: ['circuito', 'metal', 'polimero', 'bio'],
  arquitectura: ['metal', 'fibra', 'ceramica', 'polimero', 'piezas'],
  medicina: ['bio', 'fibra', 'polimero', 'ceramica'],
};

const PROCEDURAL_TRAITS: readonly string[] = [
  'de aleación resonante', 'de fibra trenzada', 'de cerámica reactiva', 'de biomaterial estabilizado',
  'de circuito adaptativo', 'de polímero conductor', 'de piezas recicladas', 'de matriz compuesta',
  'de fase templada', 'de núcleo reciclado', 'de membrana viva', 'de anclaje reforzado',
];

const PROCEDURAL_SUFFIXES: readonly string[] = [
  'de campo', 'de asalto', 'de prospección', 'de contención', 'de umbral', 'de rescate',
  'de campaña', 'de taller', 'de emergencia', 'de extracción', 'de frontera', 'de precisión',
];

/** Generates a fully deterministic procedural recipe from its id; unknown ids return undefined. */
export function getProceduralRecipe(recipeId: string): CraftingRecipe | undefined {
  const match = PROCEDURAL_RECIPE_PATTERN.exec(recipeId);
  if (!match) return undefined;
  const domain = match[1] as ResearchDomain;
  const index = Math.max(0, Number.parseInt(match[2]!, 10) || 0);
  const rng = createRng(recipeId);
  const tier = 1 + Math.min(9, Math.floor(index / 4));
  const nouns = PROCEDURAL_NOUNS[domain];
  const noun = pick(rng, nouns);
  const trait = pick(rng, PROCEDURAL_TRAITS);
  const suffix = pick(rng, PROCEDURAL_SUFFIXES);
  const name = `${noun} ${trait} ${suffix}`;
  const familyPool = PROCEDURAL_MATERIALS[domain];
  const primary = pick(rng, familyPool);
  const secondaryPool = familyPool.filter((entry) => entry !== primary);
  const secondary = pick(rng, secondaryPool.length ? secondaryPool : familyPool);
  const tertiaryPool = familyPool.filter((entry) => entry !== primary && entry !== secondary);
  const tertiary = tier >= 3 && tertiaryPool.length && rng() < 0.6 ? pick(rng, tertiaryPool) : undefined;
  const materials: CraftingMaterial[] = [
    { key: primary, amount: 2 + Math.min(4, Math.floor(tier / 2)) },
    { key: secondary, amount: 1 + Math.floor(tier / 3) },
    ...(tertiary ? [{ key: tertiary, amount: 1 }] : []),
  ];
  const tierLabel = tier >= 7 ? 'prototipo de umbral' : tier >= 4 ? 'diseño avanzado' : 'diseño de campo';
  const description = `${tierLabel} generado a partir de ${primary}${tertiary ? `, ${secondary} y ${tertiary}` : ` y ${secondary}`}; combina principios de ${domain} en una variante ${trait.replace(/^de /, '')}.`;
  if (domain === 'arquitectura' && rng() < 0.45) {
    const services = [pick(rng, ['descanso', 'refugio', 'almacenamiento']), pick(rng, ['taller', 'fabricación', 'reparación', 'análisis'])];
    return {
      id: recipeId, name, description, materials, researchId: `proc-${domain}`, procedural: true, tier,
      output: {
        kind: 'building',
        type: `proc_${hashSeed(recipeId).toString(36)}`,
        name,
        description: `${description} Estructura desplegable con servicios de ${services.join(' y ')}.`,
        services: [...new Set(services)],
      },
    };
  }
  let category: ItemCategory = 'herramienta';
  let slot: Item['slot'] | undefined = 'herramienta';
  const stats: Record<string, number> = {};
  const properties: string[] = [domain, tierLabel.replace(/\s+/g, '_')];
  if (domain === 'armamento') {
    category = 'arma';
    slot = 'arma';
    stats.damage = 2 + tier + intBetween(rng, 0, 1);
    stats.precision = 1 + Math.floor(tier / 2);
    properties.push('cuerpo a cuerpo', 'corte cinético', `familia ${primary}`);
  } else if (domain === 'proteccion') {
    category = 'armadura';
    slot = noun === 'Casco' || noun === 'Escudo' ? 'cabeza' : 'torso';
    stats.defense = 2 + tier + intBetween(rng, 0, 1);
    stats.resistencia = 1 + Math.floor(tier / 2);
    properties.push('protección modular', `familia ${primary}`);
  } else if (domain === 'herramientas') {
    category = rng() < 0.35 ? 'dispositivo' : 'herramienta';
    slot = category === 'herramienta' ? 'herramienta' : undefined;
    stats.ingenio = 1 + Math.floor(tier / 2);
    if (category === 'herramienta') stats.utilidad = 1 + tier;
    properties.push('reparable', 'prospección', `familia ${primary}`);
  } else if (domain === 'ciberware') {
    category = 'ciberware';
    slot = 'implante';
    stats.carga_cibernetica = 1 + Math.floor(tier / 4);
    stats[primary === 'bio' ? 'sintonia' : 'ingenio'] = 1 + Math.floor(tier / 3);
    properties.push('neural', 'modular', `familia ${primary}`);
  } else {
    category = 'consumible';
    slot = undefined;
    stats.heal = 10 + tier * 5 + intBetween(rng, 0, 4);
    stats.usos = 1;
    properties.push('primeros auxilios', 'biofibras', `familia ${primary}`);
  }
  const quantity = category === 'consumible' ? 1 + Math.floor(tier / 3) : 1;
  return {
    id: recipeId,
    name,
    description,
    materials,
    researchId: `proc-${domain}`,
    procedural: true,
    tier,
    output: {
      kind: 'item',
      category,
      name,
      subtype: `proc_${domain}_${hashSeed(recipeId).toString(36)}`,
      description: `${description} Fabricado con ${materials.map((entry) => `${entry.amount} ${entry.key}`).join(', ')}.`,
      quantity,
      ...(slot ? { slot } : {}),
      stats,
      properties,
    },
  };
}

/** Static catalog plus the procedural recipes the character has unlocked. */
export function getCraftingRecipesForState(unlockedRecipeIds: readonly string[] = []): CraftingRecipe[] {
  const recipes = [...CRAFTING_RECIPES];
  for (const id of new Set(unlockedRecipeIds)) {
    if (!isProceduralRecipeId(id)) continue;
    const recipe = getProceduralRecipe(id);
    if (recipe) recipes.push(recipe);
  }
  return recipes;
}

export function isRecipeUnlocked(recipe: CraftingRecipe, unlockedRecipeIds: readonly string[]): boolean {
  return !recipe.researchId || unlockedRecipeIds.includes(recipe.id);
}

export function getRecipeById(recipeId: string): CraftingRecipe | undefined {
  const catalogRecipe = CRAFTING_RECIPES.find((recipe) => recipe.id === recipeId);
  if (catalogRecipe) return catalogRecipe;
  return isProceduralRecipeId(recipeId) ? getProceduralRecipe(recipeId) : undefined;
}

export function getRecipeBuildingOutput(recipe: CraftingRecipe): BuildingRecipeOutput | undefined {
  return recipe.output.kind === 'building' ? recipe.output : undefined;
}

export function buildCraftedBuilding(seed: string, output: BuildingRecipeOutput): Building {
  return {
    id: `building-${seed}`,
    seed,
    name: output.name,
    type: output.type,
    description: output.description,
    condition: 100,
    era: 'reconstruccion',
    services: [...output.services],
  };
}
