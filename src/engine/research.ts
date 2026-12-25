import type { FactionKind, ItemCategory, ResearchDomain, ResearchMethod } from './types';
import { CRAFTING_RECIPES } from './crafting.ts';

export interface ResearchBlueprint {
  id: string;
  domain: ResearchDomain;
  title: string;
  description: string;
  difficulty: number;
  requiredProgress: number;
  proceduralTopics: string[];
}

export const RESEARCH_BLUEPRINTS: readonly ResearchBlueprint[] = [
  {
    id: 'research-armament',
    domain: 'armamento',
    title: 'Armería de frontera',
    description: 'Diseños de armas reacondicionadas y herramientas de combate de campo.',
    difficulty: 4,
    requiredProgress: 3,
    proceduralTopics: ['geometría de impacto', 'recuperación balística', 'aleaciones para herramientas de combate'],
  },
  {
    id: 'research-protection',
    domain: 'proteccion',
    title: 'Protección modular',
    description: 'Patrones de blindaje reparable y gestión de impactos.',
    difficulty: 3,
    requiredProgress: 3,
    proceduralTopics: ['dispersión de impacto', 'fibras de contención', 'placas de recambio'],
  },
  {
    id: 'research-tools',
    domain: 'herramientas',
    title: 'Instrumentación de campo',
    description: 'Sensores y útiles reconfigurables para prospección y mantenimiento.',
    difficulty: 2,
    requiredProgress: 2,
    proceduralTopics: ['lectura de señales', 'calibración de sensores', 'instrumentos de diagnóstico'],
  },
  {
    id: 'research-cybernetics',
    domain: 'ciberware',
    title: 'Interfaz de diagnóstico',
    description: 'Sistemas neuronales de lectura con carga y riesgo controlados.',
    difficulty: 5,
    requiredProgress: 4,
    proceduralTopics: ['latencia neuronal', 'aislamiento de bioseñal', 'interfaz de lectura'],
  },
  {
    id: 'research-architecture',
    domain: 'arquitectura',
    title: 'Estructuras de campaña',
    description: 'Módulos habitables y puestos permanentes construidos con recursos locales.',
    difficulty: 4,
    requiredProgress: 4,
    proceduralTopics: ['anclaje de estructuras', 'energía de bajo consumo', 'habitabilidad modular'],
  },
  {
    id: 'research-medicine',
    domain: 'medicina',
    title: 'Biofibras de emergencia',
    description: 'Protocolos de sellado, hemostasia y recuperación de campo.',
    difficulty: 3,
    requiredProgress: 3,
    proceduralTopics: ['sellado de heridas', 'cultivo de biofibras', 'estabilización hemostática'],
  },
];

export const RESEARCH_METHODS: ReadonlyArray<{ id: ResearchMethod; name: string; description: string }> = [
  { id: 'procedural', name: 'Análisis procedural', description: 'Formula hipótesis a partir del entorno, materiales y señales locales.' },
  { id: 'reverse_engineering', name: 'Ingeniería inversa', description: 'Estudia y consume una unidad de un objeto propio para reconstruir su principio de diseño; requiere un banco de estudio exterior.' },
  { id: 'information_theft', name: 'Robo de información', description: 'Filtra archivos de una facción; una operación fallida puede dañar la reputación.' },
];

const FACTION_RESEARCH_DOMAINS: Record<FactionKind, ResearchDomain> = {
  corporacion: 'ciberware',
  militar: 'armamento',
  sindicato: 'herramientas',
  cazadores: 'proteccion',
  comunidad: 'medicina',
  ciencia: 'arquitectura',
  portal: 'ciberware',
};

export function getResearchBlueprintById(blueprintId: string): ResearchBlueprint | undefined {
  return RESEARCH_BLUEPRINTS.find((blueprint) => blueprint.id === blueprintId);
}

export function getResearchBlueprintForDomain(domain: ResearchDomain): ResearchBlueprint | undefined {
  return RESEARCH_BLUEPRINTS.find((blueprint) => blueprint.domain === domain);
}

export function getResearchDomainForItem(category: ItemCategory): ResearchDomain | undefined {
  if (category === 'arma') return 'armamento';
  if (category === 'armadura') return 'proteccion';
  if (category === 'herramienta' || category === 'dispositivo') return 'herramientas';
  if (category === 'ciberware' || category === 'reliquia') return 'ciberware';
  if (category === 'consumible' || category === 'carcasa') return 'medicina';
  return undefined;
}

export function getResearchDomainForFaction(kind: FactionKind): ResearchDomain {
  return FACTION_RESEARCH_DOMAINS[kind];
}

export function getBlueprintRecipeIds(blueprintId: string): string[] {
  return CRAFTING_RECIPES.filter((recipe) => recipe.researchId === blueprintId).map((recipe) => recipe.id);
}

export function isBlueprintCompleted(blueprintId: string, unlockedRecipeIds: readonly string[]): boolean {
  const recipeIds = getBlueprintRecipeIds(blueprintId);
  return recipeIds.length > 0 && recipeIds.every((recipeId) => unlockedRecipeIds.includes(recipeId));
}

export function getMethodName(method: ResearchMethod): string {
  return RESEARCH_METHODS.find((entry) => entry.id === method)?.name ?? 'Investigación';
}
