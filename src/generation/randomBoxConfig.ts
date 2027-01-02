import type { ItemCategory, Rarity } from '../engine/types';

/**
 * Reglas del sistema de Random Boxes.
 *
 * Todas las probabilidades, sesgos de rareza/calidad y topes son configurables
 * y ampliables sin tocar la lógica de generación. Las cajas nunca se generan
 * como recompensa aleatoria dentro de otra caja: `caja` queda excluida del
 * pool de recompensas de `generateItem`.
 */

export type BoxSource = 'mercado' | 'tarea' | 'exploracion' | 'desmantelamiento_objeto' | 'desmantelamiento_criatura';

export interface BoxSourceRule {
  /** Probabilidad de que la actividad origine una caja (0-1). */
  dropChance: number;
  /** Sesgo de rareza aplicado a la caja generada (0-1, más alto = más rara). */
  rarityBias: number;
  /** Sesgo de calidad aplicado a la caja (0-1, más alto = mejor calidad). */
  qualityBias: number;
  /** Nivel base adicional sobre el nivel del jugador/origen. */
  levelBonus: number;
  /** Número de recompensas al abrir: [mín, máx]. */
  rewardCount: [number, number];
  /** Probabilidad de que una recompensa sea de categoría 'material' (componente/base). */
  materialBias: number;
}

export const RANDOM_BOX_RULES: Readonly<Record<BoxSource, BoxSourceRule>> = {
  mercado: {
    dropChance: 0.12,
    rarityBias: 0.25,
    qualityBias: 0.15,
    levelBonus: 0,
    rewardCount: [1, 2],
    materialBias: 0.35,
  },
  tarea: {
    dropChance: 0.14,
    rarityBias: 0.3,
    qualityBias: 0.2,
    levelBonus: 1,
    rewardCount: [1, 2],
    materialBias: 0.3,
  },
  exploracion: {
    dropChance: 0.025,
    rarityBias: 0.45,
    qualityBias: 0.35,
    levelBonus: 2,
    rewardCount: [1, 3],
    materialBias: 0.2,
  },
  desmantelamiento_objeto: {
    dropChance: 0.035,
    rarityBias: 0.35,
    qualityBias: 0.25,
    levelBonus: 1,
    rewardCount: [1, 2],
    materialBias: 0.45,
  },
  desmantelamiento_criatura: {
    dropChance: 0.03,
    rarityBias: 0.4,
    qualityBias: 0.3,
    levelBonus: 1,
    rewardCount: [1, 2],
    materialBias: 0.4,
  },
} as const;

/**
 * Probabilidad de que un asentamento genere un listing de caja en su mercado.
 * Nunca garantizada; temática según mercado y ubicación.
 */
export const MARKET_BOX_DROP_CHANCE = 0.07;

/** Capacidad máxima práctica de cajas por fuente en inventario o expediente. */
export const BOX_INVENTORY_CAPS: Readonly<Record<BoxSource, number>> = {
  mercado: 8,
  tarea: 6,
  exploracion: 3,
  desmantelamiento_objeto: 4,
  desmantelamiento_criatura: 4,
};

/**
 * Claves de metadatos de origen guardadas en `properties` de la caja.
 */
export const BOX_PROPERTY_KEYS = {
  origin: 'origen_caja',
  source: 'fuente_caja',
  level: 'nivel_caja',
  environment: 'entorno_caja',
  biome: 'bioma_caja',
  species: 'especie_origen',
  faction: 'faccion_origen',
  region: 'region_origen',
  trait: 'rasgo_origen',
  material: 'material_origen',
} as const;

/**
 * Lexicón genérico de conceptos para afinidades dinámicas.
 *
 * Cada entrada mapea una palabra clave (normalizada, sin tildes) a:
 *  - `categories`: categorías de ítem favorecidas (peso mayor = más probable)
 *  - `families`: familias de material favorecidas
 *  - `rarityBoost`: incremento de rareza (0-1)
 *
 * Se interpreta automáticamente a partir de atributos, etiquetas, propiedades,
 * materiales, categorías, especies, biomas, facciones, etc. Añadir una criatura,
 * región, facción u objeto nuevo funciona sin tabla específica: sus términos
 * se cotejan contra este lexicón y contra los catálogos existentes.
 */
export type AffinityEntry = {
  categories: Partial<Record<ItemCategory, number>>;
  families?: readonly string[];
  rarityBoost?: number;
};

export const AFFINITY_LEXICON: Readonly<Record<string, AffinityEntry>> = {
  // Criaturas - mecanismos de ataque / extremidades / capacidades ofensivas
  garra: { categories: { arma: 3, herramienta: 1 }, rarityBoost: 0.15 },
  colmillo: { categories: { arma: 3, consumible: 1 }, rarityBoost: 0.1 },
  cuerno: { categories: { arma: 2, armadura: 1 }, rarityBoost: 0.1 },
  ala: { categories: { dispositivo: 2, arma: 1 }, rarityBoost: 0.1 },
  caparazon: { categories: { armadura: 3, dispositivo: 1 }, rarityBoost: 0.15 },
  placas: { categories: { armadura: 3, material: 1 }, rarityBoost: 0.15 },
  glandula: { categories: { consumible: 3, dispositivo: 1 }, rarityBoost: 0.1 },
  piel: { categories: { armadura: 2, consumible: 1 }, rarityBoost: 0.05 },
  hueso: { categories: { arma: 2, herramienta: 1 }, rarityBoost: 0.05 },
  ojo: { categories: { ciberware: 3, dispositivo: 1 }, rarityBoost: 0.2 },
  organo: { categories: { consumible: 2, material: 1 }, rarityBoost: 0.05 },

  // Capacidades y comportamientos
  veneno: { categories: { consumible: 3, arma: 1 }, rarityBoost: 0.1 },
  electricidad: { categories: { dispositivo: 3, ciberware: 1 }, rarityBoost: 0.15 },
  fuego: { categories: { arma: 2, dispositivo: 1 }, rarityBoost: 0.1 },
  hielo: { categories: { arma: 2, consumible: 1 }, rarityBoost: 0.1 },
  acido: { categories: { arma: 2, herramienta: 1 }, rarityBoost: 0.1 },
  sonido: { categories: { dispositivo: 2, arma: 1 }, rarityBoost: 0.05 },
  fase: { categories: { reliquia: 3, dispositivo: 1 }, rarityBoost: 0.25 },
  sigilo: { categories: { herramienta: 2, arma: 1 }, rarityBoost: 0.1 },
  rastreo: { categories: { dispositivo: 2, herramienta: 1 }, rarityBoost: 0.05 },
  vuelo: { categories: { dispositivo: 2, armadura: 1 }, rarityBoost: 0.1 },
  excavacion: { categories: { herramienta: 3 }, rarityBoost: 0.05 },
  camuflaje: { categories: { armadura: 2, dispositivo: 1 }, rarityBoost: 0.1 },
  corrosivo: { categories: { arma: 2, herramienta: 1 }, rarityBoost: 0.1 },

  // Familias de materiales
  metal: { categories: { arma: 2, armadura: 2, herramienta: 1 }, families: ['metal'] },
  ceramica: { categories: { armadura: 2, dispositivo: 1 }, families: ['ceramica'] },
  fibra: { categories: { armadura: 1, herramienta: 1, consumible: 1 }, families: ['fibra'] },
  bio: { categories: { consumible: 2, material: 2 }, families: ['bio'] },
  polimero: { categories: { dispositivo: 2, armadura: 1 }, families: ['polimero'] },
  circuito: { categories: { ciberware: 3, dispositivo: 2 }, families: ['circuito'] },
  piezas: { categories: { herramienta: 2, dispositivo: 1 }, families: ['piezas'] },

  // Entornos / biomas
  neon: { categories: { ciberware: 2, dispositivo: 1 }, rarityBoost: 0.05 },
  ruinas: { categories: { reliquia: 2, herramienta: 1 }, rarityBoost: 0.1 },
  paramo: { categories: { arma: 1, herramienta: 1 }, rarityBoost: 0.05 },
  marisma: { categories: { consumible: 1, material: 1 }, rarityBoost: 0.05 },
  orbital: { categories: { dispositivo: 2, ciberware: 1 }, rarityBoost: 0.15 },
  subterraneo: { categories: { herramienta: 2, material: 1 }, rarityBoost: 0.05 },
  cicatriz: { categories: { reliquia: 3, dispositivo: 1 }, rarityBoost: 0.2 },

  // Facciones y roles
  corporacion: { categories: { dispositivo: 2, ciberware: 1 }, rarityBoost: 0.1 },
  militar: { categories: { arma: 2, armadura: 1 }, rarityBoost: 0.1 },
  sindicato: { categories: { arma: 1, herramienta: 1 }, rarityBoost: 0.05 },
  comunidad: { categories: { consumible: 1, herramienta: 1 }, rarityBoost: 0.05 },
  cazadores: { categories: { arma: 2, herramienta: 1 }, rarityBoost: 0.1 },
  ciencia: { categories: { dispositivo: 2, ciberware: 1 }, rarityBoost: 0.1 },
  portal: { categories: { reliquia: 3, dispositivo: 1 }, rarityBoost: 0.2 },

  // Objetos desmantelados - categorías
  arma: { categories: { arma: 3, herramienta: 1 }, rarityBoost: 0.1 },
  armadura: { categories: { armadura: 3, material: 1 }, rarityBoost: 0.1 },
  ciberware: { categories: { ciberware: 3, dispositivo: 1 }, rarityBoost: 0.15 },
  herramienta: { categories: { herramienta: 3, dispositivo: 1 }, rarityBoost: 0.05 },
  dispositivo: { categories: { dispositivo: 3, ciberware: 1 }, rarityBoost: 0.1 },
  reliquia: { categories: { reliquia: 3, dispositivo: 1 }, rarityBoost: 0.2 },
  consumible: { categories: { consumible: 3, material: 1 }, rarityBoost: 0.05 },
  carcasa: { categories: { material: 3, consumible: 1 }, rarityBoost: 0.1 },

  // Genérico / fallback
  generico: {
    categories: {
      material: 1, consumible: 1, herramienta: 1, dispositivo: 1,
      arma: 1, armadura: 1, ciberware: 1, reliquia: 1,
    },
    rarityBoost: 0,
  },
} as const;

/**
 * Pesos de rareza por fuente. Las actividades poco frecuentes (exploración,
 * desmantelamiento) pueden alcanzar calidades superiores a mercados/tareas.
 */
export type QualityName = 'improvisada' | 'estandar' | 'refinada' | 'experimental';

export const RARITY_WEIGHTS_BY_SOURCE: Readonly<Record<BoxSource, Partial<Record<Rarity, number>>>> = {
  mercado: { comun: 50, poco_comun: 30, raro: 14, epico: 5, anomalo: 1, reliquia: 0.5 },
  tarea: { comun: 45, poco_comun: 32, raro: 16, epico: 6, anomalo: 1, reliquia: 0.3 },
  exploracion: { comun: 30, poco_comun: 35, raro: 22, epico: 10, anomalo: 2.5, reliquia: 1 },
  desmantelamiento_objeto: { comun: 35, poco_comun: 32, raro: 20, epico: 10, anomalo: 2, reliquia: 0.8 },
  desmantelamiento_criatura: { comun: 30, poco_comun: 35, raro: 22, epico: 10, anomalo: 2, reliquia: 1 },
} as const;

/**
 * Pesos de calidad por fuente.
 */
export const QUALITY_WEIGHTS_BY_SOURCE: Readonly<Record<BoxSource, Partial<Record<QualityName, number>>>> = {
  mercado: { improvisada: 20, estandar: 50, refinada: 25, experimental: 5 },
  tarea: { improvisada: 15, estandar: 50, refinada: 30, experimental: 5 },
  exploracion: { improvisada: 10, estandar: 40, refinada: 35, experimental: 15 },
  desmantelamiento_objeto: { improvisada: 15, estandar: 45, refinada: 30, experimental: 10 },
  desmantelamiento_criatura: { improvisada: 10, estandar: 45, refinada: 35, experimental: 10 },
} as const;

export function isBoxSource(value: string): value is BoxSource {
  return value in RANDOM_BOX_RULES;
}

export function getBoxRule(source: BoxSource): BoxSourceRule {
  return RANDOM_BOX_RULES[source];
}

export function shouldDropBox(source: BoxSource, rng: () => number): boolean {
  return rng() < getBoxRule(source).dropChance;
}

/**
 * Determina si un mercado debe incluir una caja en su oferta.
 * Nunca garantizada; temática según mercado y ubicación.
 */
export function shouldMarketOfferBox(rng: () => number): boolean {
  return rng() < MARKET_BOX_DROP_CHANCE;
}

