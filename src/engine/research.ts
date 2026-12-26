import type {
  Environment,
  FactionKind,
  GameState,
  ItemCategory,
  Rarity,
  ResearchDomain,
  ResearchMethod,
  ResearchProject,
  WorldEvent,
} from './types';
import { CRAFTING_RECIPES, getRecipeById } from './crafting';
import { createRng, forkSeed, intBetween } from './random';

export const MAX_RESEARCH_HOURS = 168;

export interface ResearchDomainDefinition {
  id: ResearchDomain;
  name: string;
  description: string;
}

export interface ResearchBlueprint {
  id: string;
  domain: ResearchDomain;
  recipeIds: string[];
  title: string;
  description: string;
  difficulty: number;
  requiredHours: number;
  proceduralTopics: string[];
}

export const RESEARCH_DOMAINS: readonly ResearchDomainDefinition[] = [
  { id: 'armamento', name: 'Armamento', description: 'Diseños de armas y piezas de combate.' },
  { id: 'proteccion', name: 'Protección', description: 'Blindaje modular y equipo defensivo.' },
  { id: 'herramientas', name: 'Herramientas', description: 'Instrumentos de campo, prospección y mantenimiento.' },
  { id: 'ciberware', name: 'Ciberware', description: 'Implantes neurales e interfaces de diagnóstico.' },
  { id: 'arquitectura', name: 'Arquitectura', description: 'Refugios, talleres y módulos desplegables.' },
  { id: 'medicina', name: 'Medicina', description: 'Biofibras, sellado y suministros médicos.' },
];

export const RESEARCH_METHODS: ReadonlyArray<{ id: ResearchMethod; name: string; description: string }> = [
  { id: 'procedural', name: 'Análisis procedural', description: 'Genera una línea de estudio según la semilla del mundo, el entorno y el bioma; el proyecto avanza con las horas del mundo.' },
  { id: 'reverse_engineering', name: 'Ingeniería inversa', description: 'Estudia y consume una unidad de un objeto propio para reconstruir su plano; requiere un banco de estudio exterior y avanza con el tiempo.' },
  { id: 'information_theft', name: 'Robo de información', description: 'Filtra archivos de una facción; el proyecto avanza con el tiempo y una extracción fallida puede dañar la reputación al concluir.' },
];

const RESEARCH_DOMAIN_IDS = new Set<string>(RESEARCH_DOMAINS.map((domain) => domain.id));

const RECIPE_DOMAIN_BY_RESEARCH_ID: Readonly<Record<string, ResearchDomain>> = {
  'research-armament': 'armamento',
  'research-protection': 'proteccion',
  'research-tools': 'herramientas',
  'research-cybernetics': 'ciberware',
  'research-architecture': 'arquitectura',
  'research-medicine': 'medicina',
};

const LEGACY_BLUEPRINT_DOMAINS: Readonly<Record<string, ResearchDomain>> = {
  'research-armament': 'armamento',
  'research-protection': 'proteccion',
  'research-tools': 'herramientas',
  'research-cybernetics': 'ciberware',
  'research-architecture': 'arquitectura',
  'research-medicine': 'medicina',
};

const LEGACY_BLUEPRINT_DIFFICULTY: Readonly<Record<string, number>> = {
  'research-armament': 4,
  'research-protection': 3,
  'research-tools': 2,
  'research-cybernetics': 5,
  'research-architecture': 4,
  'research-medicine': 3,
};

const FACTION_RESEARCH_DOMAINS: Readonly<Record<FactionKind, ResearchDomain>> = {
  corporacion: 'ciberware',
  militar: 'armamento',
  sindicato: 'herramientas',
  cazadores: 'proteccion',
  comunidad: 'medicina',
  ciencia: 'arquitectura',
  portal: 'ciberware',
};

const TOPIC_POOLS: Readonly<Record<ResearchDomain, readonly string[]>> = {
  armamento: ['geometría de impacto', 'recuperación balística', 'aleaciones de combate', 'retroceso compensado', 'munición de campo', 'filos biominerales'],
  proteccion: ['dispersión de impacto', 'fibras de contención', 'placas de recambio', 'sellado craneal', 'caparazones orgánicos', 'acolchado balístico'],
  herramientas: ['lectura de señales', 'calibración de sensores', 'prospección portátil', 'mantenimiento de campo', 'navegación de emergencia'],
  ciberware: ['latencia neuronal', 'aislamiento de bioseñal', 'interfaz de lectura', 'respuesta motora', 'carga neural segura'],
  arquitectura: ['anclaje de estructuras', 'energía de bajo consumo', 'habitabilidad modular', 'talleres desplegables', 'refugios de campaña'],
  medicina: ['sellado de heridas', 'cultivo de biofibras', 'estabilización hemostática', 'botiquines de campaña', 'tejidos de bestia'],
};

const ENVIRONMENT_DIFFICULTY: Readonly<Record<Environment, number>> = {
  neon: 0,
  paramo: 1,
  ruinas: 1,
  cicatriz: 2,
  marisma: 1,
  orbital: 2,
  subterraneo: 1,
};

const RARITY_DIFFICULTY: Readonly<Record<Rarity, number>> = {
  comun: 0,
  poco_comun: 1,
  raro: 2,
  epico: 3,
  anomalo: 4,
  reliquia: 5,
};

const FACTION_DIFFICULTY: Readonly<Partial<Record<FactionKind, number>>> = {
  corporacion: 1,
  militar: 1,
  ciencia: 1,
};

function clampNumber(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function pickFrom<T>(rng: () => number, entries: readonly T[]): T {
  return entries[intBetween(rng, 0, entries.length - 1)]!;
}

export function isResearchDomain(value: unknown): value is ResearchDomain {
  return typeof value === 'string' && RESEARCH_DOMAIN_IDS.has(value);
}

export function isResearchMethod(value: unknown): value is ResearchMethod {
  return typeof value === 'string' && RESEARCH_METHODS.some((method) => method.id === value);
}

export function methodRequiresExterior(method: ResearchMethod): boolean {
  return method === 'reverse_engineering' || method === 'information_theft';
}

export function getResearchMethodAttribute(method: ResearchMethod): 'reflejos' | 'ingenio' {
  return method === 'information_theft' ? 'reflejos' : 'ingenio';
}

export function getResearchMethodSkillTerms(method: ResearchMethod): string[] {
  if (method === 'procedural') return ['investigación', 'ciencia', 'análisis', 'xenobiología', 'tecnología'];
  if (method === 'reverse_engineering') return ['ingeniería', 'mecánica', 'electrónica', 'tecnología', 'artesanía'];
  return ['sigilo', 'espionaje', 'intrusión', 'hackeo', 'negociación'];
}

export function getResearchDomainForRecipe(recipeId: string): ResearchDomain | undefined {
  const recipe = getRecipeById(recipeId);
  if (!recipe?.researchId) return undefined;
  return RECIPE_DOMAIN_BY_RESEARCH_ID[recipe.researchId];
}

export function getResearchRecipeIds(domain: ResearchDomain): string[] {
  return CRAFTING_RECIPES
    .filter((recipe) => recipe.researchId !== undefined && RECIPE_DOMAIN_BY_RESEARCH_ID[recipe.researchId] === domain)
    .map((recipe) => recipe.id);
}

export function getBlueprintIdForRecipe(recipeId: string): string | undefined {
  return getResearchDomainForRecipe(recipeId) ? `research-${recipeId}` : undefined;
}

export function getResearchRecipeIdFromBlueprint(blueprintId: string): string | undefined {
  if (!blueprintId.startsWith('research-')) return undefined;
  const recipeId = blueprintId.slice('research-'.length);
  return getResearchDomainForRecipe(recipeId) ? recipeId : undefined;
}

export function getBlueprintRecipeIds(blueprintId: string): string[] {
  const recipeId = getResearchRecipeIdFromBlueprint(blueprintId);
  return recipeId ? [recipeId] : [];
}

export function getBlueprintRecipeNames(blueprintId: string): string[] {
  return getBlueprintRecipeIds(blueprintId)
    .map((recipeId) => CRAFTING_RECIPES.find((recipe) => recipe.id === recipeId)?.name)
    .filter((name): name is string => Boolean(name));
}

export function isBlueprintCompleted(blueprintId: string, unlockedRecipeIds: readonly string[]): boolean {
  const recipeIds = getBlueprintRecipeIds(blueprintId);
  return recipeIds.length > 0 && recipeIds.every((recipeId) => unlockedRecipeIds.includes(recipeId));
}

export function getLegacyResearchDomain(legacyBlueprintId: string): ResearchDomain | undefined {
  return LEGACY_BLUEPRINT_DOMAINS[legacyBlueprintId];
}

export function getLegacyResearchRecipeIds(legacyBlueprintId: string): string[] {
  return CRAFTING_RECIPES.filter((recipe) => recipe.researchId === legacyBlueprintId).map((recipe) => recipe.id);
}

export function getLegacyResearchHours(legacyBlueprintId: string): number {
  const difficulty = LEGACY_BLUEPRINT_DIFFICULTY[legacyBlueprintId] ?? 3;
  return Math.max(2, Math.ceil(difficulty / 2) + 1);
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

export function getMethodName(method: ResearchMethod): string {
  return RESEARCH_METHODS.find((entry) => entry.id === method)?.name ?? 'Investigación';
}

export interface ResearchBlueprintOptions {
  recipeId: string;
  method: ResearchMethod;
  targetId?: string;
}

/** Generates a deterministic, context-aware research blueprint for a recipe. */
export function buildResearchBlueprint(state: GameState, options: ResearchBlueprintOptions): ResearchBlueprint | undefined {
  const recipe = getRecipeById(options.recipeId);
  const domain = getResearchDomainForRecipe(options.recipeId);
  const blueprintId = getBlueprintIdForRecipe(options.recipeId);
  if (!recipe || !domain || !blueprintId) return undefined;

  const location = state.locations.find((entry) => entry.id === state.currentLocationId);
  const environment = location?.environment ?? 'ruinas';
  const locationName = location?.name ?? 'un sector sin registrar';
  const biomeName = location?.biomeName ?? environment;
  const reverseItem = options.method === 'reverse_engineering'
    ? state.player.inventory.find((item) => item.id === options.targetId)
    : undefined;
  const theftFaction = options.method === 'information_theft'
    ? state.factions.find((faction) => faction.id === options.targetId)
    : undefined;
  const sourceLabel = reverseItem?.name ?? theftFaction?.name ?? '';
  const rng = createRng(forkSeed(state.seed, `research-blueprint:${options.method}:${options.recipeId}:${state.themeId ?? ''}:${location?.id ?? ''}:${environment}:${biomeName}:${options.targetId ?? ''}`));

  const shuffled = [...TOPIC_POOLS[domain]];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swap = intBetween(rng, 0, index);
    const current = shuffled[index]!;
    shuffled[index] = shuffled[swap]!;
    shuffled[swap] = current;
  }
  const proceduralTopics = shuffled.slice(0, Math.min(3, shuffled.length));
  const topic = proceduralTopics[0] ?? recipe.name;

  const prefix = options.method === 'reverse_engineering'
    ? pickFrom(rng, ['Reconstrucción inversa', 'Desmontaje guiado', 'Ingeniería inversa'])
    : options.method === 'information_theft'
      ? pickFrom(rng, ['Archivo filtrado', 'Filtración táctica', 'Auditoría encubierta'])
      : '';

  const title = options.method === 'procedural'
    ? `${capitalize(topic)} · ${recipe.name}`
    : `${prefix} · ${recipe.name}`;

  const description = options.method === 'procedural'
    ? `Línea de estudio generada en ${locationName} (${biomeName}) a partir de ${topic}; al concluir habilita el plano «${recipe.name}».`
    : options.method === 'reverse_engineering'
      ? `Estudio inverso de ${sourceLabel || 'un objeto de campo'} en ${locationName}; reconstruye los principios de «${recipe.name}» y requiere un banco de estudio exterior.`
      : `Archivo atribuido a ${sourceLabel || 'una facción'}${theftFaction ? ` (${theftFaction.kind})` : ''} sobre ${topic}; la verificación puede dejar rastro y afectar tu reputación con la facción.`;

  const difficulty = clampNumber(
    2
      + intBetween(rng, 0, 2)
      + ENVIRONMENT_DIFFICULTY[environment]
      + (options.method === 'reverse_engineering' ? -1 : options.method === 'information_theft' ? 1 : 0)
      + (reverseItem ? RARITY_DIFFICULTY[reverseItem.rarity] : 0)
      + (theftFaction ? (FACTION_DIFFICULTY[theftFaction.kind] ?? 0) : 0),
    1,
    10,
  );
  const baseHours = Math.max(2, Math.ceil(difficulty / 2) + 1);
  const requiredHours = clampNumber(baseHours + (options.method === 'information_theft' ? 1 : 0), 1, MAX_RESEARCH_HOURS);

  return {
    id: blueprintId,
    domain,
    recipeIds: [options.recipeId],
    title,
    description,
    difficulty,
    requiredHours,
    proceduralTopics,
  };
}

/** Deterministically chooses an available recipe blueprint for the next action. */
export function selectResearchRecipeForAction(
  state: GameState,
  method: ResearchMethod,
  domain: ResearchDomain,
  targetId?: string,
): string | undefined {
  const activeBlueprintIds = new Set(state.researchProjects.filter((project) => project.status === 'active').map((project) => project.blueprintId));
  const available = getResearchRecipeIds(domain).filter((recipeId) => {
    const blueprintId = getBlueprintIdForRecipe(recipeId);
    return Boolean(blueprintId) && !state.unlockedRecipeIds.includes(recipeId) && !activeBlueprintIds.has(blueprintId!);
  });
  if (available.length === 0) return undefined;
  const rng = createRng(forkSeed(state.seed, `${state.player.id}:${state.actionCount}:research-select:${method}:${domain}:${targetId ?? ''}`));
  return pickFrom(rng, available);
}

/** Preview of the generated blueprint for a reverse-engineering or theft source. */
export function getResearchPreview(state: GameState, method: ResearchMethod, targetId: string): ResearchBlueprint | undefined {
  let domain: ResearchDomain | undefined;
  if (method === 'reverse_engineering') {
    const item = state.player.inventory.find((entry) => entry.id === targetId);
    if (!item) return undefined;
    domain = getResearchDomainForItem(item.category);
  } else if (method === 'information_theft') {
    const faction = state.factions.find((entry) => entry.id === targetId);
    if (!faction) return undefined;
    domain = getResearchDomainForFaction(faction.kind);
  }
  if (!domain) return undefined;
  const recipeId = selectResearchRecipeForAction(state, method, domain, targetId);
  if (!recipeId) return undefined;
  return buildResearchBlueprint(state, { recipeId, method, targetId });
}

/** Lists deterministic procedural research opportunities available in the current context. */
export function getResearchOpportunities(state: GameState, method: ResearchMethod = 'procedural', domain?: ResearchDomain): ResearchBlueprint[] {
  if (method !== 'procedural') return [];
  const activeBlueprintIds = new Set(state.researchProjects.filter((project) => project.status === 'active').map((project) => project.blueprintId));
  const domains = domain ? [domain] : RESEARCH_DOMAINS.map((entry) => entry.id);
  const opportunities: ResearchBlueprint[] = [];
  for (const domainId of domains) {
    for (const recipeId of getResearchRecipeIds(domainId)) {
      const blueprintId = getBlueprintIdForRecipe(recipeId);
      if (!blueprintId || activeBlueprintIds.has(blueprintId) || state.unlockedRecipeIds.includes(recipeId)) continue;
      const blueprint = buildResearchBlueprint(state, { recipeId, method });
      if (blueprint) opportunities.push(blueprint);
    }
  }
  return opportunities;
}

export interface ResearchWorldTickResult {
  researchProjects: ResearchProject[];
  unlockedRecipeIds: string[];
  factionStanding: Record<string, number> | null;
  events: WorldEvent[];
}

/** Advances active research by one elapsed world hour and resolves completions. */
export function advanceResearchForWorldTick(state: GameState, tick: number): ResearchWorldTickResult {
  if (!state.researchProjects.some((project) => project.status === 'active')) {
    return {
      researchProjects: state.researchProjects,
      unlockedRecipeIds: state.unlockedRecipeIds,
      factionStanding: null,
      events: [],
    };
  }

  let unlockedRecipeIds = [...state.unlockedRecipeIds];
  let factionStanding: Record<string, number> | null = null;
  const events: WorldEvent[] = [];
  const researchProjects: ResearchProject[] = state.researchProjects.map((project) => {
    if (project.status !== 'active') return project;
    if (state.expedition && methodRequiresExterior(project.method)) return project;
    const elapsedHours = Math.min(project.requiredHours, project.elapsedHours + 1);
    if (elapsedHours < project.requiredHours) return { ...project, elapsedHours };

    const recipeIds = getBlueprintRecipeIds(project.blueprintId);
    const missingRecipes = recipeIds.filter((recipeId) => !unlockedRecipeIds.includes(recipeId));
    if (missingRecipes.length > 0) unlockedRecipeIds = [...unlockedRecipeIds, ...missingRecipes];
    const recipeNames = getBlueprintRecipeNames(project.blueprintId);
    let penaltyNote = '';
    if (project.method === 'information_theft' && project.compromised && project.targetId) {
      const faction = state.factions.find((entry) => entry.id === project.targetId);
      if (faction) {
        const baseStanding = factionStanding ?? state.player.factionStanding;
        const nextStanding = Math.max(-100, (baseStanding[faction.id] ?? 0) - 2);
        factionStanding = { ...baseStanding, [faction.id]: nextStanding };
        penaltyNote = ` La facción ${faction.name} detecta la filtración: tu reputación cae a ${nextStanding}.`;
      }
    }
    events.push({
      id: `research-plan-${tick}-${project.id}`,
      tick,
      title: `Planos desbloqueados · ${project.title}`,
      description: `${project.description} Desbloqueas ${recipeNames.join(', ')}.${penaltyNote}`,
      kind: 'jugador',
      locationId: state.currentLocationId,
    });
    return { ...project, elapsedHours, status: 'completed', completedAtTick: tick };
  });
  return { researchProjects, unlockedRecipeIds, factionStanding, events };
}
