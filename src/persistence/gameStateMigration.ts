import { GAME_SCHEMA_VERSION, MAX_BEAST_POWERS, type GameState } from '../engine/types';
import { ATTRIBUTE_KEYS, createEmptyAttributeProgress, getBondedCreatureCapacity } from '../engine/attributes';
import { hashSeed } from '../engine/random';
import { getChunkId, LEGACY_CHUNK_ID, parseChunkId } from '../world/chunkCoordinates';
import { getBiomeEnvironmentById } from '../generation/biome-index';
import { CRAFTING_RECIPES, getRecipeById, isProceduralRecipeId } from '../engine/crafting';
import { DEFAULT_WORLD_THEME_ID, isWorldThemeId } from '../engine/multiverse';
import { getResearchDomainForRecipe, getResearchRecipeIdFromBlueprint, getLegacyResearchDomain, getLegacyResearchRecipeIds, getLegacyResearchHours, getBlueprintRecipeIds, MAX_RESEARCH_HOURS, RESEARCH_METHODS } from '../engine/research';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function legacyPresentationSnapshot(value: unknown): unknown | undefined {
  if (!isRecord(value) || (!('selectedPanel' in value) && !('narratorSettings' in value))) return undefined;
  return { selectedPanel: value.selectedPanel, narratorSettings: value.narratorSettings };
}

function record(value: unknown, path: string): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(`El campo ${path} debe ser un objeto.`);
  return value;
}

function stringField(value: Record<string, unknown>, key: string, path: string): void {
  if (typeof value[key] !== 'string' || !value[key].trim()) throw new Error(`Falta el texto obligatorio ${path}.${key}.`);
}

function numberField(value: Record<string, unknown>, key: string, path: string, minimum?: number): void {
  const number = value[key];
  if (typeof number !== 'number' || !Number.isFinite(number) || (minimum !== undefined && number < minimum)) {
    throw new Error(`El campo ${path}.${key} debe ser un número válido.`);
  }
}

function boundedNumberField(value: Record<string, unknown>, key: string, path: string, minimum: number, maximum: number): void {
  numberField(value, key, path, minimum);
  if ((value[key] as number) > maximum) throw new Error(`El campo ${path}.${key} excede su rango permitido.`);
}

function booleanField(value: Record<string, unknown>, key: string, path: string): void {
  if (typeof value[key] !== 'boolean') throw new Error(`El campo ${path}.${key} debe ser booleano.`);
}

function stringArray(value: unknown, path: string): asserts value is string[] {
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== 'string')) {
    throw new Error(`El campo ${path} debe ser una lista de textos.`);
  }
}

function optionalStringField(value: Record<string, unknown>, key: string, path: string): void {
  if (value[key] !== undefined && (typeof value[key] !== 'string' || !value[key].trim())) {
    throw new Error(`El campo opcional ${path}.${key} debe ser un texto no vacío.`);
  }
}

function validChunkId(value: string): boolean {
  if (value === LEGACY_CHUNK_ID) return true;
  const coordinate = parseChunkId(value);
  return Boolean(coordinate && getChunkId(coordinate.x, coordinate.y) === value);
}

function optionalBiomeField(value: Record<string, unknown>, key: string, path: string, environment?: unknown): void {
  if (value[key] === undefined) return;
  optionalStringField(value, key, path);
  const biomeEnvironment = getBiomeEnvironmentById(value[key] as string);
  if (!biomeEnvironment) throw new Error(`El bioma ${String(value[key])} de ${path}.${key} no existe en el catálogo.`);
  if (environment !== undefined && biomeEnvironment !== environment) {
    throw new Error(`El bioma ${String(value[key])} de ${path}.${key} no corresponde al entorno ${String(environment)}.`);
  }
}

function validateAnatomy(value: unknown, path: string): void {
  if (!Array.isArray(value)) throw new Error(`El campo ${path} debe ser una lista de partes anatómicas.`);
  const pending = value.map((node, index) => ({ node, path: `${path}[${index}]`, depth: 0 }));
  const ids = new Set<string>();
  let count = 0;
  while (pending.length) {
    const current = pending.pop()!;
    count += 1;
    if (count > 4096 || current.depth > 16) throw new Error(`La estructura ${path} excede los límites de tamaño o profundidad.`);
    const node = record(current.node, current.path);
    stringField(node, 'id', current.path);
    stringField(node, 'name', current.path);
    stringField(node, 'function', current.path);
    if (ids.has(node.id as string)) throw new Error(`La parte anatómica ${node.id as string} está duplicada en ${path}.`);
    ids.add(node.id as string);
    boundedNumberField(node, 'quantity', current.path, 0, 100_000);
    if (!Number.isInteger(node.quantity)) throw new Error(`La cantidad anatómica de ${current.path} debe ser entera.`);
    if (node.exotic !== undefined) booleanField(node, 'exotic', current.path);
    if (!Array.isArray(node.children)) throw new Error(`El campo ${current.path}.children debe ser una lista.`);
    node.children.forEach((child, index) => pending.push({ node: child, path: `${current.path}.children[${index}]`, depth: current.depth + 1 }));
  }
}

function recordArray(value: unknown, path: string, requiredStrings: string[] = []): Record<string, unknown>[] {
  if (!Array.isArray(value)) throw new Error(`El campo ${path} debe ser una lista.`);
  return value.map((entry, index) => {
    const item = record(entry, `${path}[${index}]`);
    for (const key of requiredStrings) stringField(item, key, `${path}[${index}]`);
    return item;
  });
}

function numericRecord(value: unknown, path: string): Record<string, number> {
  const candidate = record(value, path);
  for (const [key, entry] of Object.entries(candidate)) {
    if (typeof entry !== 'number' || !Number.isFinite(entry)) throw new Error(`El valor ${path}.${key} no es numérico.`);
  }
  return candidate as Record<string, number>;
}

function validateItems(value: unknown, path: string): void {
  const items = recordArray(value, path, ['id', 'name', 'category', 'rarity', 'quality', 'material', 'description']);
  for (const [index, item] of items.entries()) {
    boundedNumberField(item, 'condition', `${path}[${index}]`, 0, 100);
    boundedNumberField(item, 'quantity', `${path}[${index}]`, 1, 1_000_000);
    numberField(item, 'value', `${path}[${index}]`, 0);
    numberField(item, 'weight', `${path}[${index}]`, 0);
    numericRecord(item.stats, `${path}[${index}].stats`);
    stringArray(item.properties, `${path}[${index}].properties`);
    optionalBiomeField(item, 'contextBiomeId', `${path}[${index}]`);
    optionalStringField(item, 'contextBiomeName', `${path}[${index}]`);
  }
}

function validateChunkCoordinate(chunkId: string, x: number, y: number, path: string): void {
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) {
    throw new Error(`${path} debe tener coordenadas enteras de chunk.`);
  }
  if (!validChunkId(chunkId)) throw new Error(`${path} contiene un identificador de chunk inválido.`);
  if (chunkId === LEGACY_CHUNK_ID) {
    if (x !== 0 || y !== 0) throw new Error(`${path} no coincide con su chunk legado.`);
    return;
  }
  const parsed = parseChunkId(chunkId);
  if (!parsed || parsed.x !== x || parsed.y !== y || getChunkId(parsed.x, parsed.y) !== chunkId) {
    throw new Error(`${path} no coincide con las coordenadas de su chunk.`);
  }
}

function validateLocationRecord(location: Record<string, unknown>, path: string, locationIds: ReadonlySet<string>): void {
  stringField(location, 'chunkId', path);
  numberField(location, 'chunkX', path);
  numberField(location, 'chunkY', path);
  validateChunkCoordinate(location.chunkId as string, location.chunkX as number, location.chunkY as number, path);
  optionalBiomeField(location, 'biomeId', path, location.environment);
  optionalStringField(location, 'biomeName', path);
  for (const key of ['danger', 'population'] as const) numberField(location, key, path, 0);
  booleanField(location, 'discovered', path);
  stringArray(location.tags, `${path}.tags`);
  stringArray(location.connections, `${path}.connections`);
  stringArray(location.resources, `${path}.resources`);
  const buildings = recordArray(location.buildings, `${path}.buildings`, ['id', 'name', 'type', 'description', 'era']);
  for (const [buildingIndex, building] of buildings.entries()) {
    numberField(building, 'condition', `${path}.buildings[${buildingIndex}]`, 0);
    stringArray(building.services, `${path}.buildings[${buildingIndex}].services`);
    optionalStringField(building, 'ownerId', `${path}.buildings[${buildingIndex}]`);
  }
  for (const connection of location.connections as string[]) {
    if (!locationIds.has(connection)) throw new Error(`La ruta ${connection} no existe en el mapa.`);
  }
}

function validateCreatureRecord(
  creature: Record<string, unknown>,
  path: string,
  playerId: string,
  locationIds: ReadonlySet<string>,
  scarIds: ReadonlySet<string>,
): void {
  optionalBiomeField(creature, 'biomeId', path, creature.environment);
  for (const key of ['biomeName', 'archetypeId', 'bodyPlan', 'origin', 'subvariant', 'tertiaryVariant'] as const) optionalStringField(creature, key, path);
  stringField(creature, 'lineage', path);
  if (!['inferior', 'intermedio', 'superior'].includes(String(creature.lineageTier))) throw new Error(`El rango del linaje de ${String(creature.name)} no es válido.`);
  booleanField(creature, 'lineageEvolvable', path);
  boundedNumberField(creature, 'lineageXp', path, 0, 100_000);
  booleanField(creature, 'lineageBondRewarded', path);
  booleanField(creature, 'powerExtracted', path);
  if (creature.bond !== undefined) {
    const bond = record(creature.bond, `${path}.bond`);
    stringField(bond, 'kind', `${path}.bond`);
    if (bond.kind !== 'domada' && bond.kind !== 'esclavizada') throw new Error(`El vínculo de ${String(creature.name)} no es válido.`);
    stringField(bond, 'ownerId', `${path}.bond`);
    if (bond.ownerId !== playerId) throw new Error(`El vínculo de ${String(creature.name)} pertenece a otro personaje.`);
    boundedNumberField(bond, 'loyalty', `${path}.bond`, 0, 100);
    numberField(bond, 'bondedAtTick', `${path}.bond`, 0);
  }
  if (creature.anatomy !== undefined) validateAnatomy(creature.anatomy, `${path}.anatomy`);
  for (const key of ['threat', 'intelligence', 'aggression', 'population', 'health', 'maxHealth', 'migrationTendency'] as const) numberField(creature, key, path, 0);
  boundedNumberField(creature, 'threat', path, 0, 10);
  boundedNumberField(creature, 'intelligence', path, 0, 100);
  boundedNumberField(creature, 'aggression', path, 0, 100);
  boundedNumberField(creature, 'maxHealth', path, 1, 1_000_000);
  boundedNumberField(creature, 'health', path, 0, creature.maxHealth as number);
  boundedNumberField(creature, 'migrationTendency', path, 0, 100);
  for (const key of ['behavior', 'ecology', 'foodChain', 'territory', 'size', 'variant'] as const) stringField(creature, key, path);
  for (const key of ['preySpecies', 'abilities', 'resistances', 'weaknesses', 'resources', 'traits'] as const) stringArray(creature[key], `${path}.${key}`);
  if (creature.tertiaryVariant !== undefined && creature.subvariant === undefined) {
    throw new Error(`La variante terciaria de ${String(creature.name)} requiere una subvariante.`);
  }
  booleanField(creature, 'discovered', path);
  if (!locationIds.has(creature.locationId as string) && !scarIds.has(creature.locationId as string)) throw new Error(`La criatura ${String(creature.name)} apunta a una ubicación inexistente.`);
}

function validateNpcRecord(npc: Record<string, unknown>, path: string, locationIds: ReadonlySet<string>): void {
  numberField(npc, 'disposition', path);
  numberField(npc, 'credits', path, 0);
  booleanField(npc, 'alive', path);
  validateItems(npc.inventory, `${path}.inventory`);
  if (!locationIds.has(npc.locationId as string)) throw new Error(`El contacto ${String(npc.name)} apunta a una ubicación inexistente.`);
}

function validateSettlementRecord(
  settlement: Record<string, unknown>,
  path: string,
  locationsById: ReadonlyMap<string, Record<string, unknown>>,
  locationIds: ReadonlySet<string>,
): void {
  optionalBiomeField(settlement, 'biomeId', path, locationsById.get(settlement.locationId as string)?.environment);
  optionalStringField(settlement, 'biomeName', path);
  for (const key of ['population', 'stability'] as const) numberField(settlement, key, path, 0);
  numericRecord(settlement.demographics, `${path}.demographics`);
  numericRecord(settlement.resources, `${path}.resources`);
  stringArray(settlement.production, `${path}.production`);
  stringArray(settlement.consumption, `${path}.consumption`);
  stringArray(settlement.factionIds, `${path}.factionIds`);
  const market = recordArray(settlement.market, `${path}.market`, ['itemKey', 'label', 'category']);
  for (const [listingIndex, listing] of market.entries()) {
    for (const key of ['basePrice', 'supply', 'demand', 'stock'] as const) numberField(listing, key, `${path}.market[${listingIndex}]`, 0);
    if (listing.eventModifier !== undefined) numberField(listing, 'eventModifier', `${path}.market[${listingIndex}]`, 0);
  }
  if (!locationIds.has(settlement.locationId as string)) throw new Error(`El asentamiento ${String(settlement.name)} no está situado en el mapa.`);
}

function validateScarRecord(scar: Record<string, unknown>, path: string, locationIds: ReadonlySet<string>): void {
  optionalBiomeField(scar, 'biomeId', path, scar.environment);
  optionalStringField(scar, 'biomeName', path);
  optionalStringField(scar, 'originEnvironment', path);
  optionalBiomeField(scar, 'originBiomeId', path, scar.originEnvironment);
  optionalStringField(scar, 'originBiomeName', path);
  boundedNumberField(scar, 'instability', path, 0, 100);
  numberField(scar, 'createdAtTick', path, 0);
  if (!Number.isInteger(scar.createdAtTick)) throw new Error(`${path}.createdAtTick debe ser un tick entero.`);
  if (scar.dissipatedAtTick !== undefined) {
    numberField(scar, 'dissipatedAtTick', path, 0);
    if (!Number.isInteger(scar.dissipatedAtTick)) throw new Error(`${path}.dissipatedAtTick debe ser un tick entero.`);
  }
  if (!['latente', 'estable', 'volatil', 'colapsando', 'sellada', 'disipada'].includes(String(scar.state))) throw new Error(`${path}.state no es compatible.`);
  if (scar.state === 'disipada' && scar.dissipatedAtTick === undefined) scar.dissipatedAtTick = scar.createdAtTick;
  if (scar.state !== 'disipada' && scar.dissipatedAtTick !== undefined) throw new Error(`${path} conserva una fecha de disipación sin estar disipada.`);
  if (scar.dissipatedAtTick !== undefined && (scar.dissipatedAtTick as number) < (scar.createdAtTick as number)) throw new Error(`${path} se disipó antes de ser creada.`);
  booleanField(scar, 'discovered', path);
  booleanField(scar, 'collapsed', path);
  stringArray(scar.creatures, `${path}.creatures`);
  stringArray(scar.residentCreatureIds, `${path}.residentCreatureIds`);
  stringArray(scar.resources, `${path}.resources`);
  stringArray(scar.technology, `${path}.technology`);
  stringArray(scar.hazards, `${path}.hazards`);
  stringArray(scar.events, `${path}.events`);
  if (scar.originLocationId !== undefined && !locationIds.has(scar.originLocationId as string)) throw new Error(`La procedencia de ${String(scar.name)} apunta a una ubicación inexistente.`);
  if (scar.apexDefeated === undefined) scar.apexDefeated = false;
  else booleanField(scar, 'apexDefeated', path);
}

function chunkSummary(
  creatures: readonly Record<string, unknown>[],
  settlements: readonly Record<string, unknown>[],
  scars: readonly Record<string, unknown>[],
): { population: number; settlementCount: number; averageStability: number; activeScarCount: number } {
  const population = creatures.reduce((total, creature) => total + Math.max(0, Number(creature.population) || 0), 0);
  const averageStability = settlements.length
    ? settlements.reduce((total, settlement) => total + (Number(settlement.stability) || 0), 0) / settlements.length
    : 0;
  const activeScarCount = scars.filter((scar) => scar.collapsed !== true && scar.state !== 'sellada' && scar.state !== 'disipada').length;
  return { population, settlementCount: settlements.length, averageStability, activeScarCount };
}

/** Validates the imported/stored object and migrates supported old schemas. */
export function migrateGameState(value: unknown): GameState {
  if (!isRecord(value)) throw new Error('El archivo no contiene una partida válida.');
  const state = structuredClone(value);
  const rawVersion = state.schemaVersion;
  const version = rawVersion === undefined ? 1 : rawVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1 || version > GAME_SCHEMA_VERSION) {
    throw new Error(`Versión de partida no compatible (${String(version)}).`);
  }

  const player = record(state.player, 'player');
  let locations = recordArray(state.locations, 'locations', ['id', 'name', 'region', 'environment', 'description']);
  let creatures = recordArray(state.creatures, 'creatures', ['id', 'name', 'species', 'locationId', 'environment']);
  let npcs = recordArray(state.npcs, 'npcs', ['id', 'name', 'role', 'locationId']);
  const factions = recordArray(state.factions, 'factions', ['id', 'name', 'kind', 'objective']);
  let settlements = recordArray(state.settlements, 'settlements', ['id', 'name', 'locationId']);
  let scars = recordArray(state.scars, 'scars', ['id', 'name', 'dimension', 'environment', 'anomaly', 'ecosystem', 'extraction']);
  const missions = recordArray(state.missions, 'missions', ['id', 'title', 'source', 'objective', 'targetLocationId', 'status']);
  if (typeof state.seed !== 'string' || !state.seed.trim() || state.seed.length > 256) throw new Error('La semilla de mundo está vacía o no es válida.');
  if (typeof state.currentLocationId !== 'string' || !state.currentLocationId) throw new Error('Falta la posición actual del personaje.');

  // v1 → v2: add durable expedition provenance, unique Apex state and verifiable contract progress.
  if (version < 2) {
    player.installedCyberware ??= [];
    player.memberFactionIds ??= [];
    player.injuries ??= [];
    player.factionStanding ??= {};
    player.equipped ??= {};
    player.cyberwareLoad ??= 0;
    player.cyberwareLimit ??= 3;
    for (const scar of scars) {
      scar.originLocationId ??= state.currentLocationId;
      scar.residentCreatureIds ??= creatures.filter((creature) => creature.locationId === scar.id).map((creature) => creature.id);
      scar.apexDefeated ??= false;
    }
    for (const mission of missions) {
      mission.objectiveType ??= 'visit';
      mission.progress ??= 0;
      mission.required ??= 1;
    }
  }

  // v2 → v3: preserve Scar history while adding autonomous lifetime timestamps.
  if (version < 3) {
    const migrationTick = Number.isInteger(state.tick) && typeof state.tick === 'number' ? Math.max(0, state.tick) : 0;
    for (const scar of scars) {
      scar.createdAtTick ??= migrationTick;
      if (scar.state === 'disipada') scar.dissipatedAtTick ??= migrationTick;
    }
  }

  // v3 → v4: presentation settings are device-local configuration, not authoritative world state.
  delete state.selectedPanel;
  delete state.narratorSettings;

  // v4 → v5: separate elapsed world hours from player actions.
  if (version < 5) {
    const legacyTick = Number.isInteger(state.tick) && typeof state.tick === 'number' ? Math.max(0, state.tick) : 0;
    state.worldTick = legacyTick;
    state.actionCount = legacyTick;
    state.tick = legacyTick * 2;
  }

  // v5 → v6: preserve existing maps as one legacy chunk; new worlds use coordinate chunks.
  if (version < 6) {
    for (const location of locations) {
      location.chunkId = LEGACY_CHUNK_ID;
      location.chunkX = 0;
      location.chunkY = 0;
    }
    state.loadedChunkIds = [LEGACY_CHUNK_ID];
  }
  for (const [index, location] of locations.entries()) {
    const path = `locations[${index}]`;
    if (typeof location.chunkId !== 'string') throw new Error(`Falta ${path}.chunkId.`);
    numberField(location, 'chunkX', path);
    numberField(location, 'chunkY', path);
    const chunkX = location.chunkX;
    const chunkY = location.chunkY;
    if (typeof chunkX !== 'number' || typeof chunkY !== 'number' || !Number.isSafeInteger(chunkX) || !Number.isSafeInteger(chunkY)) {
      throw new Error(`Las coordenadas de ${path} deben ser enteros seguros.`);
    }
    if (location.chunkId === LEGACY_CHUNK_ID) {
      if (chunkX !== 0 || chunkY !== 0) throw new Error(`${path} no coincide con su chunk legado.`);
    } else if (!parseChunkId(location.chunkId) || location.chunkId !== getChunkId(chunkX, chunkY)) {
      throw new Error(`${path} no coincide con las coordenadas de su chunk.`);
    }
  }

  // v6 → v7: add inspectable creature phenotypes and a stable species-line label.
  if (version < 7) {
    for (const creature of creatures) {
      creature.traits ??= [creature.size, creature.foodChain].filter((trait): trait is string => typeof trait === 'string');
      creature.lineage ??= `Linaje basal de ${String(creature.species)}`;
      if (typeof creature.threat === 'number') creature.threat = Math.min(10, creature.threat);
    }
  }

  // v7 → v8: add shared bloodline progression and creature-derived player powers.
  if (version < 8) {
    player.beastPowers ??= [];
    for (const creature of creatures) {
      const rarity = String(creature.rarity);
      creature.lineageTier ??= rarity === 'reliquia' || rarity === 'anomalo' ? 'superior'
        : rarity === 'epico' || rarity === 'raro' ? 'intermedio' : 'inferior';
      creature.lineageEvolvable ??= creature.lineageTier !== 'superior' && hashSeed(String(creature.lineage)) % 2 === 0;
      creature.lineageXp ??= 0;
      creature.lineageBondRewarded ??= false;
      creature.powerExtracted ??= false;
    }
    const lineageMembers = new Map<string, Record<string, unknown>[]>();
    for (const creature of creatures) {
      const lineage = String(creature.lineage);
      lineageMembers.set(lineage, [...(lineageMembers.get(lineage) ?? []), creature]);
    }
    const tierOrder = { inferior: 0, intermedio: 1, superior: 2 } as const;
    for (const members of lineageMembers.values()) {
      const tier = members.reduce((highest, creature) => {
        const candidate = creature.lineageTier as keyof typeof tierOrder;
        return tierOrder[candidate] > tierOrder[highest] ? candidate : highest;
      }, 'inferior' as keyof typeof tierOrder);
      const evolvable = tier !== 'superior' && members.some((creature) => creature.lineageEvolvable === true);
      const xp = Math.max(...members.map((creature) => Number(creature.lineageXp) || 0));
      for (const creature of members) {
        creature.lineageTier = tier;
        creature.lineageEvolvable = evolvable;
        creature.lineageXp = xp;
      }
    }
  }

  // v8 → v9: persist research projects and recipes learned by the character.
  if (version < 9) {
    state.researchProjects ??= [];
    state.unlockedRecipeIds ??= [];
  }

  // v10 → v11: attribute every world to a multiverse theme.
  if (version < 11) {
    state.themeId ??= DEFAULT_WORLD_THEME_ID;
  }

  // v11 → v12: field caches hold beast corpses until they are collected and dismantled.
  if (version < 12) {
    state.fieldCache ??= { corpses: [], respawnSalt: hashSeed(String(state.seed)).toString(16) };
  }

  // v12 → v13: home base and outposts system.
  if (version < 13) {
    state.homeBaseId ??= undefined;
    state.outposts ??= [];
  }

  // Tolerancia con guardados antiguos: limpiar referencias rotas en lugar de rechazar.
  // Unlocked recipes que ya no existen en el catálogo se descartan solo al migrar de versiones previas.
  const knownRecipeIds = new Set(CRAFTING_RECIPES.map((recipe) => recipe.id));
  const isKnownRecipeId = (id: string): boolean => knownRecipeIds.has(id) || (isProceduralRecipeId(id) && Boolean(getRecipeById(id)));
  let unlockedRecipeIds = [...new Set((state.unlockedRecipeIds as unknown[]).filter((id: unknown): id is string => typeof id === 'string' && isKnownRecipeId(id)))];
  if (version === GAME_SCHEMA_VERSION) {
    // Para la versión actual, mantener validación estricta: IDs desconocidos siguen siendo rechazados.
    const rawIds = state.unlockedRecipeIds as unknown[];
    for (const id of rawIds) {
      if (typeof id !== 'string' || !isKnownRecipeId(id)) throw new Error(`El plano desbloqueado ${String(id)} no existe en el catálogo de fabricación.`);
    }
    unlockedRecipeIds = [...new Set(rawIds as string[])];
  }
  state.unlockedRecipeIds = unlockedRecipeIds;
  const unlockedRecipeSet = new Set(unlockedRecipeIds);
  // v13 → v14: research advances automatically by world hours and uses one procedural blueprint per recipe.
  if (version < GAME_SCHEMA_VERSION) {
    const validResearchMethods = new Set<string>(RESEARCH_METHODS.map((method) => method.id));
    const validDomains = new Set<string>(['armamento', 'proteccion', 'herramientas', 'ciberware', 'arquitectura', 'medicina']);
    const rawProjects = Array.isArray(state.researchProjects) ? state.researchProjects : [];
    const validProjects: Record<string, unknown>[] = [];
    const usedProjectIds = new Set<string>();
    const qualifyProjectId = (baseId: string): string => {
      let candidate = baseId;
      let suffix = 2;
      while (usedProjectIds.has(candidate)) {
        candidate = `${baseId}-${suffix}`;
        suffix += 1;
      }
      usedProjectIds.add(candidate);
      return candidate;
    };
    const unlockRecipes = (recipeIds: readonly string[]): void => {
      for (const recipeId of recipeIds) {
        if (!isKnownRecipeId(recipeId) || unlockedRecipeSet.has(recipeId)) continue;
        unlockedRecipeSet.add(recipeId);
        unlockedRecipeIds.push(recipeId);
      }
    };
    const worldTick = typeof state.worldTick === 'number' && Number.isFinite(state.worldTick)
      ? Math.max(0, Math.floor(state.worldTick))
      : 0;
    for (const rawProject of rawProjects) {
      if (!isRecord(rawProject)) continue;
      const rawBlueprintId = typeof rawProject.blueprintId === 'string' ? rawProject.blueprintId : '';
      const method = validResearchMethods.has(String(rawProject.method)) ? String(rawProject.method) : 'procedural';
      const baseId = typeof rawProject.id === 'string' && rawProject.id.trim() ? rawProject.id : `research-migrated-${validProjects.length}`;
      const seed = typeof rawProject.seed === 'string' && rawProject.seed.trim() ? rawProject.seed : String(state.seed);
      const baseTitle = typeof rawProject.title === 'string' && rawProject.title.trim() ? rawProject.title : 'Investigación heredada';
      const baseDescription = typeof rawProject.description === 'string' && rawProject.description.trim()
        ? rawProject.description
        : 'Proyecto migrado al sistema de investigación por tiempo.';
      const targetId = typeof rawProject.targetId === 'string' && rawProject.targetId.trim() ? rawProject.targetId : undefined;
      const createdAtTick = typeof rawProject.createdAtTick === 'number' && Number.isFinite(rawProject.createdAtTick)
        ? Math.max(0, Math.floor(rawProject.createdAtTick))
        : 0;
      const legacyDomain = getLegacyResearchDomain(rawBlueprintId);
      if (legacyDomain) {
        const legacyRecipes = getLegacyResearchRecipeIds(rawBlueprintId).filter((recipeId) => knownRecipeIds.has(recipeId));
        if (legacyRecipes.length === 0) continue;
        const progress = typeof rawProject.progress === 'number' && Number.isFinite(rawProject.progress) ? Math.max(0, rawProject.progress) : 0;
        const requiredProgress = typeof rawProject.requiredProgress === 'number' && Number.isFinite(rawProject.requiredProgress) && rawProject.requiredProgress > 0
          ? rawProject.requiredProgress
          : 1;
        const ratio = Math.min(1, progress / requiredProgress);
        const completed = rawProject.status === 'completed' || ratio >= 1;
        const requiredHours = Math.max(1, getLegacyResearchHours(rawBlueprintId));
        const completedAtTick = completed
          ? (typeof rawProject.completedAtTick === 'number' && Number.isFinite(rawProject.completedAtTick)
            ? Math.max(createdAtTick, Math.floor(rawProject.completedAtTick))
            : Math.max(createdAtTick, worldTick))
          : undefined;
        for (const recipeId of legacyRecipes) {
          const recipe = CRAFTING_RECIPES.find((entry) => entry.id === recipeId);
          const domain = getResearchDomainForRecipe(recipeId) ?? legacyDomain;
          if (!recipe || !validDomains.has(domain)) continue;
          const project: Record<string, unknown> = {
            id: qualifyProjectId(legacyRecipes.length === 1 ? baseId : `${baseId}:${recipeId}`),
            seed,
            method,
            domain,
            blueprintId: `research-${recipeId}`,
            title: `${recipe.name} · ${baseTitle}`,
            description: baseDescription,
            elapsedHours: completed ? requiredHours : Math.min(Math.max(0, Math.floor(ratio * requiredHours)), Math.max(0, requiredHours - 1)),
            requiredHours,
            status: completed ? 'completed' : 'active',
            createdAtTick,
            ...(targetId ? { targetId } : {}),
            ...(completedAtTick !== undefined ? { completedAtTick } : {}),
            ...(method === 'information_theft' && rawProject.compromised === true ? { compromised: true } : {}),
          };
          if (completed) unlockRecipes([recipeId]);
          validProjects.push(project);
        }
        continue;
      }

      // Ya usa un plano por receta (posible guardado v14 en migración forzada o parcial).
      const recipeId = getResearchRecipeIdFromBlueprint(rawBlueprintId);
      const recipe = recipeId ? CRAFTING_RECIPES.find((entry) => entry.id === recipeId) : undefined;
      const domain = recipeId ? getResearchDomainForRecipe(recipeId) : undefined;
      if (!recipe || !recipeId || !domain || !validDomains.has(domain)) continue;
      const requiredHours = typeof rawProject.requiredHours === 'number' && Number.isFinite(rawProject.requiredHours) && rawProject.requiredHours >= 1
        ? Math.min(MAX_RESEARCH_HOURS, Math.max(1, Math.round(rawProject.requiredHours)))
        : Math.max(1, getLegacyResearchHours(rawBlueprintId));
      const completed = rawProject.status === 'completed'
        || (typeof rawProject.elapsedHours === 'number' && Number.isFinite(rawProject.elapsedHours) && rawProject.elapsedHours >= requiredHours);
      const elapsedHours = completed
        ? requiredHours
        : (typeof rawProject.elapsedHours === 'number' && Number.isFinite(rawProject.elapsedHours)
          ? Math.min(requiredHours - 1, Math.max(0, Math.floor(rawProject.elapsedHours)))
          : 0);
      const completedAtTick = completed
        ? (typeof rawProject.completedAtTick === 'number' && Number.isFinite(rawProject.completedAtTick)
          ? Math.max(createdAtTick, Math.floor(rawProject.completedAtTick))
          : Math.max(createdAtTick, worldTick))
        : undefined;
      const project: Record<string, unknown> = {
        id: qualifyProjectId(baseId),
        seed,
        method,
        domain,
        blueprintId: `research-${recipeId}`,
        title: baseTitle,
        description: baseDescription,
        elapsedHours,
        requiredHours,
        status: completed ? 'completed' : 'active',
        createdAtTick,
        ...(targetId ? { targetId } : {}),
        ...(completedAtTick !== undefined ? { completedAtTick } : {}),
        ...(method === 'information_theft' && rawProject.compromised === true ? { compromised: true } : {}),
      };
      if (completed) unlockRecipes([recipeId]);
      validProjects.push(project);
    }
    state.researchProjects = validProjects as unknown as GameState['researchProjects'];
  } else {
    // Versión actual: validación estricta de proyectos de investigación.
    const researchProjects = recordArray(state.researchProjects, 'researchProjects', [
      'id', 'seed', 'method', 'domain', 'blueprintId', 'title', 'description', 'status',
    ]);
    const projectIds = new Set<string>();
    const activeBlueprintIds = new Set<string>();
    const validResearchMethods = new Set<string>(RESEARCH_METHODS.map((method) => method.id));
    const validDomains = new Set<string>(['armamento', 'proteccion', 'herramientas', 'ciberware', 'arquitectura', 'medicina']);
    for (const [index, project] of researchProjects.entries()) {
      const path = `researchProjects[${index}]`;
      for (const key of ['id', 'seed', 'blueprintId', 'title', 'description'] as const) stringField(project, key, path);
      if (projectIds.has(project.id as string)) throw new Error(`${path}.id está duplicado.`);
      projectIds.add(project.id as string);
      if (!validResearchMethods.has(String(project.method))) throw new Error(`${path}.method no es válido.`);
      if (!validDomains.has(String(project.domain))) throw new Error(`${path}.domain no es válido.`);
      const recipeId = getResearchRecipeIdFromBlueprint(project.blueprintId as string);
      const recipeDomain = recipeId ? getResearchDomainForRecipe(recipeId) : undefined;
      if (!recipeId || !recipeDomain) throw new Error(`${path}.blueprintId no existe en el catálogo de investigación.`);
      if (project.domain !== recipeDomain) throw new Error(`${path}.domain no coincide con el plano ${String(project.blueprintId)}.`);
      numberField(project, 'elapsedHours', path);
      numberField(project, 'requiredHours', path);
      numberField(project, 'createdAtTick', path);
      boundedNumberField(project, 'requiredHours', path, 1, MAX_RESEARCH_HOURS);
      if (!Number.isInteger(project.requiredHours)) throw new Error(`${path}.requiredHours debe ser un entero.`);
      boundedNumberField(project, 'elapsedHours', path, 0, project.requiredHours as number);
      if (!Number.isInteger(project.elapsedHours)) throw new Error(`${path}.elapsedHours debe ser un entero.`);
      boundedNumberField(project, 'createdAtTick', path, 0, Number.MAX_SAFE_INTEGER);
      optionalStringField(project, 'targetId', path);
      if (project.completedAtTick !== undefined) boundedNumberField(project, 'completedAtTick', path, 0, Number.MAX_SAFE_INTEGER);
      if (project.compromised !== undefined && typeof project.compromised !== 'boolean') throw new Error(`${path}.compromised debe ser booleano.`);
      if (project.compromised === true && project.method !== 'information_theft') throw new Error(`${path}.compromised solo aplica a robo de información.`);
      if (!['active', 'completed'].includes(String(project.status))) throw new Error(`${path}.status no es válido.`);
      const missingRecipes = getBlueprintRecipeIds(project.blueprintId as string).filter((id) => !unlockedRecipeSet.has(id));
      if (project.status === 'completed') {
        if (project.elapsedHours !== project.requiredHours) throw new Error(`${path} figura completado sin completar las horas requeridas.`);
        if (missingRecipes.length > 0) {
          throw new Error(`${path} figura completado sin los planos desbloqueados: ${missingRecipes.join(', ')}.`);
        }
      } else {
        if (Number(project.elapsedHours) >= Number(project.requiredHours)) throw new Error(`${path} sigue activo con las horas completadas.`);
        if (project.completedAtTick !== undefined) throw new Error(`${path} activo no puede tener completedAtTick.`);
        if (activeBlueprintIds.has(project.blueprintId as string)) throw new Error(`${path}.blueprintId tiene más de un proyecto activo.`);
        if (missingRecipes.length === 0) throw new Error(`${path} sigue activo pero sus planos ya están desbloqueados.`);
        activeBlueprintIds.add(project.blueprintId as string);
      }
    }
    state.researchProjects = researchProjects as unknown as GameState['researchProjects'];
  }
  state.unlockedRecipeIds = unlockedRecipeIds;
  for (const scar of scars) {
    if (scar.collapsed === true || scar.state === 'sellada' || (typeof scar.instability === 'number' && scar.instability >= 100)) {
      scar.collapsed = true;
      scar.state = 'sellada';
    }
  }

  // v14 → v15: only the current chunk stays materialized; every other discovered chunk is archived with a summary.
  if (version < 15) {
    const current = locations.find((location) => location.id === state.currentLocationId);
    const legacyLoadedChunks = Array.isArray(state.loadedChunkIds) ? state.loadedChunkIds as unknown[] : [];
    const activeChunkId = typeof current?.chunkId === 'string'
      ? current.chunkId
      : (typeof legacyLoadedChunks[0] === 'string' && validChunkId(legacyLoadedChunks[0])
        ? legacyLoadedChunks[0]
        : LEGACY_CHUNK_ID);
    const locationChunk = new Map<string, string>();
    for (const location of locations) {
      const chunkId = typeof location.chunkId === 'string' ? location.chunkId : LEGACY_CHUNK_ID;
      locationChunk.set(String(location.id), chunkId);
    }
    const scarChunk = new Map<string, string>();
    for (const scar of scars) {
      const originChunk = typeof scar.originLocationId === 'string' ? locationChunk.get(scar.originLocationId) : undefined;
      scarChunk.set(String(scar.id), originChunk ?? activeChunkId);
    }
    const chunkOf = (entityLocationId: unknown): string => {
      const id = String(entityLocationId);
      return locationChunk.get(id) ?? scarChunk.get(id) ?? activeChunkId;
    };
    type EntityGroup = { locations: Record<string, unknown>[]; creatures: Record<string, unknown>[]; npcs: Record<string, unknown>[]; settlements: Record<string, unknown>[]; scars: Record<string, unknown>[] };
    const emptyGroup = (): EntityGroup => ({ locations: [], creatures: [], npcs: [], settlements: [], scars: [] });
    const activeGroup = emptyGroup();
    const archivedGroups = new Map<string, EntityGroup>();
    const groupFor = (chunkId: string): EntityGroup => {
      if (chunkId === activeChunkId) return activeGroup;
      let group = archivedGroups.get(chunkId);
      if (!group) {
        group = emptyGroup();
        archivedGroups.set(chunkId, group);
      }
      return group;
    };
    for (const location of locations) groupFor(locationChunk.get(String(location.id)) ?? activeChunkId).locations.push(location);
    for (const scar of scars) groupFor(scarChunk.get(String(scar.id)) ?? activeChunkId).scars.push(scar);
    for (const creature of creatures) groupFor(chunkOf(creature.locationId)).creatures.push(creature);
    for (const npc of npcs) groupFor(chunkOf(npc.locationId)).npcs.push(npc);
    for (const settlement of settlements) groupFor(chunkOf(settlement.locationId)).settlements.push(settlement);

    const archivedChunks = [...archivedGroups.entries()].map(([chunkId, group]) => {
      const archivedLocation = group.locations[0];
      let x = 0;
      let y = 0;
      if (chunkId === LEGACY_CHUNK_ID) {
        x = 0;
        y = 0;
      } else {
        const parsed = parseChunkId(chunkId);
        x = parsed?.x ?? (typeof archivedLocation?.chunkX === 'number' ? archivedLocation.chunkX : 0);
        y = parsed?.y ?? (typeof archivedLocation?.chunkY === 'number' ? archivedLocation.chunkY : 0);
      }
      const lastTick = typeof state.worldTick === 'number' && Number.isFinite(state.worldTick)
        ? Math.max(0, Math.floor(state.worldTick))
        : 0;
      return {
        id: chunkId,
        x,
        y,
        lastSimulatedWorldTick: lastTick,
        summary: chunkSummary(group.creatures, group.settlements, group.scars),
        locations: group.locations,
        creatures: group.creatures,
        npcs: group.npcs,
        settlements: group.settlements,
        scars: group.scars,
      };
    }).sort((left, right) => left.y - right.y || left.x - right.x || left.id.localeCompare(right.id));

    locations = activeGroup.locations;
    creatures = activeGroup.creatures;
    npcs = activeGroup.npcs;
    settlements = activeGroup.settlements;
    scars = activeGroup.scars;
    state.locations = locations;
    state.creatures = creatures;
    state.npcs = npcs;
    state.settlements = settlements;
    state.scars = scars;
    state.chunkStates = archivedChunks;
    state.loadedChunkIds = [activeChunkId];
  } else if (!Array.isArray(state.chunkStates)) {
    throw new Error('La lista de chunks archivados debe existir en la versión actual.');
  }

  if (!Array.isArray(player.installedCyberware)) player.installedCyberware = [];
  if (!Array.isArray(player.memberFactionIds)) player.memberFactionIds = [];
  if (!Array.isArray(player.injuries)) player.injuries = [];
  if (!isRecord(player.factionStanding)) player.factionStanding = {};
  if (!isRecord(player.equipped)) player.equipped = {};
  if (typeof player.cyberwareLoad !== 'number') player.cyberwareLoad = 0;
  if (typeof player.cyberwareLimit !== 'number') player.cyberwareLimit = 3;
  if (!Array.isArray(state.events)) state.events = [];
  if (!Array.isArray(state.journal)) state.journal = [];
  if (!Array.isArray(state.discoveries)) state.discoveries = [];
  if (!Array.isArray(state.knownCreatureIds)) state.knownCreatureIds = [];

  const activeLocation = locations.find((location) => location.id === state.currentLocationId);
  if (!activeLocation) throw new Error('La posición guardada no existe en el mapa.');
  if (typeof activeLocation.chunkId !== 'string' || !validChunkId(activeLocation.chunkId)) throw new Error('La posición guardada no tiene un chunk válido.');
  const activeChunkId = activeLocation.chunkId;
  validateChunkCoordinate(activeChunkId, activeLocation.chunkX as number, activeLocation.chunkY as number, 'currentLocation');
  if (!Array.isArray(state.loadedChunkIds) || state.loadedChunkIds.length !== 1 || state.loadedChunkIds[0] !== activeChunkId) {
    throw new Error('La lista de chunks cargados debe contener únicamente el chunk activo.');
  }
  if (!Array.isArray(state.chunkStates)) throw new Error('La lista de chunks archivados debe existir.');
  if (state.chunkStates.length > 0) {
    const occupiedCoordinates = new Set([`${activeLocation.chunkX}:${activeLocation.chunkY}`]);
    const occupiedChunkIds = new Set([activeChunkId]);
    for (const [index, rawChunk] of state.chunkStates.entries()) {
      const path = `chunkStates[${index}]`;
      const chunk = record(rawChunk, path);
      stringField(chunk, 'id', path);
      numberField(chunk, 'x', path);
      numberField(chunk, 'y', path);
      if (!validChunkId(chunk.id as string)) throw new Error(`${path}.id no es un identificador de chunk válido.`);
      validateChunkCoordinate(chunk.id as string, chunk.x as number, chunk.y as number, path);
      if (occupiedChunkIds.has(chunk.id as string)) throw new Error(`${path}.id está duplicado entre chunks.`);
      const coordinateKey = `${chunk.x}:${chunk.y}`;
      if (occupiedCoordinates.has(coordinateKey)) throw new Error(`${path} duplica las coordenadas de otro chunk.`);
      occupiedChunkIds.add(chunk.id as string);
      occupiedCoordinates.add(coordinateKey);
      numberField(chunk, 'lastSimulatedWorldTick', path, 0);
      if (!Number.isInteger(chunk.lastSimulatedWorldTick)) throw new Error(`${path}.lastSimulatedWorldTick debe ser un entero.`);
      recordArray(chunk.locations, `${path}.locations`, ['id', 'name', 'region', 'environment', 'description']);
      const archiveCreatures = recordArray(chunk.creatures, `${path}.creatures`, ['id', 'name', 'species', 'locationId', 'environment']);
      recordArray(chunk.npcs, `${path}.npcs`, ['id', 'name', 'role', 'locationId']);
      const archiveSettlements = recordArray(chunk.settlements, `${path}.settlements`, ['id', 'name', 'locationId']);
      const archiveScars = recordArray(chunk.scars, `${path}.scars`, ['id', 'name', 'dimension', 'environment', 'anomaly', 'ecosystem', 'extraction']);
      const summary = record(chunk.summary, `${path}.summary`);
      for (const key of ['population', 'settlementCount', 'averageStability', 'activeScarCount'] as const) numberField(summary, key, `${path}.summary`, 0);
      const expectedSummary = chunkSummary(archiveCreatures, archiveSettlements, archiveScars);
      if (
        (summary.population as number) !== expectedSummary.population
        || (summary.settlementCount as number) !== expectedSummary.settlementCount
        || Math.abs((summary.averageStability as number) - expectedSummary.averageStability) > 1e-9
        || (summary.activeScarCount as number) !== expectedSummary.activeScarCount
      ) {
        throw new Error(`${path}.summary no coincide con las entidades archivadas.`);
      }
    }
  }
  state.themeId ??= DEFAULT_WORLD_THEME_ID;
  if (!isWorldThemeId(state.themeId)) throw new Error('La temática del mundo no existe en el catálogo multiversal.');
  if (state.worldName !== undefined) {
    optionalStringField(state, 'worldName', 'state');
    if ((state.worldName as string).length > 64) throw new Error('El nombre del mundo excede 64 caracteres.');
  }
  if (state.repeatCooldowns !== undefined) {
    const cooldowns = record(state.repeatCooldowns, 'state.repeatCooldowns');
    if (Object.keys(cooldowns).length > 256) throw new Error('state.repeatCooldowns excede el número máximo de temporizadores.');
    for (const [commandKey, until] of Object.entries(cooldowns)) {
      if (!commandKey.trim() || commandKey.length > 512) throw new Error('state.repeatCooldowns contiene una clave de comando no válida.');
      if (typeof until !== 'number' || !Number.isSafeInteger(until) || until < 0) {
        throw new Error(`El temporizador state.repeatCooldowns.${commandKey} no es un entero válido.`);
      }
    }
  }
  // v15 → v16: add the mental Nexo attribute, practice progress and derived bond capacity.
  if (version < GAME_SCHEMA_VERSION) {
    const legacyAttributes = isRecord(player.attributes) ? player.attributes : (player.attributes = {});
    if (typeof legacyAttributes.nexo !== 'number' || !Number.isFinite(legacyAttributes.nexo)) legacyAttributes.nexo = 1;
    if (!isRecord(player.attributeXp)) {
      player.attributeXp = createEmptyAttributeProgress();
    } else {
      const progress = player.attributeXp as Record<string, unknown>;
      for (const key of ATTRIBUTE_KEYS) {
        const value = progress[key];
        progress[key] = typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
      }
    }
  }
  state.schemaVersion = GAME_SCHEMA_VERSION;

  const playerPath = 'player';
  for (const key of ['id', 'name', 'profession', 'background'] as const) stringField(player, key, playerPath);
  for (const key of ['level', 'xp', 'health', 'maxHealth', 'stamina', 'maxStamina', 'radiation', 'credits', 'cyberwareLoad', 'cyberwareLimit'] as const) numberField(player, key, playerPath);
  boundedNumberField(player, 'level', playerPath, 1, 50);
  boundedNumberField(player, 'maxHealth', playerPath, 1, 100_000);
  boundedNumberField(player, 'health', playerPath, 0, player.maxHealth as number);
  boundedNumberField(player, 'maxStamina', playerPath, 1, 100_000);
  boundedNumberField(player, 'stamina', playerPath, 0, player.maxStamina as number);
  boundedNumberField(player, 'radiation', playerPath, 0, 100);
  boundedNumberField(player, 'credits', playerPath, 0, 1_000_000_000_000);
  boundedNumberField(player, 'cyberwareLimit', playerPath, 0, 100);
  boundedNumberField(player, 'cyberwareLoad', playerPath, 0, player.cyberwareLimit as number);
  const attributes = record(player.attributes, 'player.attributes');
  for (const key of ATTRIBUTE_KEYS) boundedNumberField(attributes, key, 'player.attributes', 0, 10_000);
  const attributeXp = record(player.attributeXp, 'player.attributeXp');
  for (const key of ATTRIBUTE_KEYS) boundedNumberField(attributeXp, key, 'player.attributeXp', 0, 1_000_000);
  numericRecord(player.factionStanding, 'player.factionStanding');
  stringArray(player.memberFactionIds, 'player.memberFactionIds');
  stringArray(player.injuries, 'player.injuries');
  const equipped = record(player.equipped, 'player.equipped');
  for (const value of Object.values(equipped)) if (typeof value !== 'string') throw new Error('La ranura de equipo apunta a un identificador inválido.');
  const skills = recordArray(player.skills, 'player.skills', ['id', 'name', 'branch', 'description']);
  for (const [index, skill] of skills.entries()) {
    if (!['combate', 'infiltracion', 'cibermejoras', 'saber_portales', 'mente'].includes(String(skill.branch))) {
      throw new Error(`La rama de la habilidad ${String(skill.name)} no es válida.`);
    }
    boundedNumberField(skill, 'rank', `player.skills[${index}]`, 0, 20);
    numberField(skill, 'xp', `player.skills[${index}]`, 0);
  }
  validateItems(player.inventory, 'player.inventory');
  validateItems(player.installedCyberware, 'player.installedCyberware');
  const inventoryItems = recordArray(player.inventory, 'player.inventory');
  const cyberwareItems = recordArray(player.installedCyberware, 'player.installedCyberware');
  const inventoryIds = new Set(inventoryItems.map((item) => item.id as string));
  const cyberwareIds = new Set(cyberwareItems.map((item) => item.id as string));
  const itemsById = new Map([...inventoryItems, ...cyberwareItems].map((item) => [item.id as string, item]));
  const validSlots = new Set(['arma', 'torso', 'cabeza', 'implante', 'herramienta']);
  for (const [slot, itemId] of Object.entries(equipped)) {
    if (!validSlots.has(slot)) throw new Error(`La ranura de equipo ${slot} no existe.`);
    const item = itemsById.get(itemId as string);
    const storedInCorrectCollection = slot === 'implante' ? cyberwareIds.has(itemId as string) : inventoryIds.has(itemId as string);
    if (!item || item.slot !== slot || !storedInCorrectCollection) throw new Error(`La ranura ${slot} no coincide con un objeto equipable del inventario.`);
  }

  const archivedGroups = ((state.chunkStates ?? []) as unknown[]).map((raw, index) => {
    const path = `chunkStates[${index}]`;
    const chunk = record(raw, path);
    return {
      chunk,
      path,
      locations: recordArray(chunk.locations, `${path}.locations`, ['id', 'name', 'region', 'environment', 'description']),
      creatures: recordArray(chunk.creatures, `${path}.creatures`, ['id', 'name', 'species', 'locationId', 'environment']),
      npcs: recordArray(chunk.npcs, `${path}.npcs`, ['id', 'name', 'role', 'locationId']),
      settlements: recordArray(chunk.settlements, `${path}.settlements`, ['id', 'name', 'locationId']),
      scars: recordArray(chunk.scars, `${path}.scars`, ['id', 'name', 'dimension', 'environment', 'anomaly', 'ecosystem', 'extraction']),
    };
  });
  const activeLocationIds = new Set(locations.map((location) => location.id as string));
  const activeScarIds = new Set(scars.map((scar) => scar.id as string));
  const allLocations = [...locations, ...archivedGroups.flatMap((group) => group.locations)];
  const allLocationIds = new Set(allLocations.map((location) => location.id as string));
  const locationsById = new Map(allLocations.map((location) => [location.id as string, location]));
  const allScars = [...scars, ...archivedGroups.flatMap((group) => group.scars)];
  const allScarIds = new Set(allScars.map((scar) => scar.id as string));
  const allCreatures = [...creatures, ...archivedGroups.flatMap((group) => group.creatures)];
  const allNpcs = [...npcs, ...archivedGroups.flatMap((group) => group.npcs)];
  const allSettlements = [...settlements, ...archivedGroups.flatMap((group) => group.settlements)];
  const ensureUniqueIds = (entries: readonly Record<string, unknown>[], label: string): void => {
    const ids = new Set<string>();
    for (const entry of entries) {
      const id = entry.id as string;
      if (ids.has(id)) throw new Error(`El identificador de ${label} ${id} está duplicado.`);
      ids.add(id);
    }
  };
  ensureUniqueIds(allLocations, 'ubicación');
  ensureUniqueIds(allScars, 'Cicatriz');
  ensureUniqueIds(allCreatures, 'criatura');
  ensureUniqueIds(allNpcs, 'contacto');
  ensureUniqueIds(allSettlements, 'asentamiento');
  if (!allLocationIds.has(state.currentLocationId)) throw new Error('La posición guardada no existe en el mapa.');
  for (const [index, location] of locations.entries()) {
    const path = `locations[${index}]`;
    validateLocationRecord(location, path, allLocationIds);
    if (location.chunkId !== activeChunkId) throw new Error(`${path} pertenece a un chunk inactivo y debe residir en chunkStates.`);
  }
  for (const group of archivedGroups) {
    const archiveLocationIds = new Set(group.locations.map((location) => location.id as string));
    const archiveScarIds = new Set(group.scars.map((scar) => scar.id as string));
    const archiveId = group.chunk.id as string;
    for (const [index, location] of group.locations.entries()) {
      const path = `${group.path}.locations[${index}]`;
      validateLocationRecord(location, path, allLocationIds);
      if (location.chunkId !== archiveId || location.chunkX !== group.chunk.x || location.chunkY !== group.chunk.y) {
        throw new Error(`${path} no pertenece al chunk archivado que lo contiene.`);
      }
    }
    for (const [index, scar] of group.scars.entries()) {
      const path = `${group.path}.scars[${index}]`;
      validateScarRecord(scar, path, allLocationIds);
      if (scar.originLocationId !== undefined && !archiveLocationIds.has(scar.originLocationId as string)) {
        throw new Error(`${path}.originLocationId debe pertenecer al mismo chunk archivado.`);
      }
    }
    for (const [index, creature] of group.creatures.entries()) {
      const path = `${group.path}.creatures[${index}]`;
      validateCreatureRecord(creature, path, player.id as string, allLocationIds, allScarIds);
      if (!archiveLocationIds.has(creature.locationId as string) && !archiveScarIds.has(creature.locationId as string)) {
        throw new Error(`${path} apunta a una ubicación fuera de su chunk archivado.`);
      }
    }
    for (const [index, npc] of group.npcs.entries()) {
      const path = `${group.path}.npcs[${index}]`;
      validateNpcRecord(npc, path, allLocationIds);
      if (!archiveLocationIds.has(npc.locationId as string)) throw new Error(`${path} apunta a una ubicación fuera de su chunk archivado.`);
    }
    for (const [index, settlement] of group.settlements.entries()) {
      const path = `${group.path}.settlements[${index}]`;
      validateSettlementRecord(settlement, path, locationsById, allLocationIds);
      if (!archiveLocationIds.has(settlement.locationId as string)) throw new Error(`${path} apunta a una ubicación fuera de su chunk archivado.`);
    }
  }
  for (const [index, creature] of creatures.entries()) {
    const path = `creatures[${index}]`;
    validateCreatureRecord(creature, path, player.id as string, allLocationIds, allScarIds);
    if (!activeLocationIds.has(creature.locationId as string) && !activeScarIds.has(creature.locationId as string)) {
      throw new Error(`${path} apunta a una ubicación de un chunk inactivo y debe residir en chunkStates.`);
    }
  }
  const lineageStates = new Map<string, { tier: unknown; evolvable: unknown; xp: unknown }>();
  for (const creature of allCreatures) {
    const previous = lineageStates.get(creature.lineage as string);
    if (previous && (previous.tier !== creature.lineageTier || previous.evolvable !== creature.lineageEvolvable || previous.xp !== creature.lineageXp)) {
      throw new Error(`El estado compartido del linaje ${String(creature.lineage)} no es coherente.`);
    }
    lineageStates.set(creature.lineage as string, { tier: creature.lineageTier, evolvable: creature.lineageEvolvable, xp: creature.lineageXp });
  }
  const beastPowers = recordArray(player.beastPowers, 'player.beastPowers', ['id', 'name', 'sourceCreatureId', 'sourceSpecies', 'lineage', 'lineageTier', 'attribute']);
  if (beastPowers.length > MAX_BEAST_POWERS) throw new Error(`El personaje excede el límite de ${MAX_BEAST_POWERS} poderes de criaturas.`);
  const creatureIds = new Set(allCreatures.map((creature) => creature.id as string));
  const creaturesById = new Map(allCreatures.map((creature) => [creature.id as string, creature]));
  const powerSourceIds = new Set<string>();
  const powerIds = new Set<string>();
  const attributesSet = new Set<string>(ATTRIBUTE_KEYS);
  for (const [index, power] of beastPowers.entries()) {
    const path = `player.beastPowers[${index}]`;
    for (const key of ['id', 'name', 'sourceCreatureId', 'sourceSpecies', 'lineage'] as const) stringField(power, key, path);
    const sourceCreature = creaturesById.get(power.sourceCreatureId as string);
    if (!creatureIds.has(power.sourceCreatureId as string) || !sourceCreature || sourceCreature.powerExtracted !== true || powerSourceIds.has(power.sourceCreatureId as string)) {
      throw new Error(`La fuente de ${path} no existe, no registra la extracción o ya fue absorbida.`);
    }
    if (power.sourceSpecies !== sourceCreature.species || power.lineage !== sourceCreature.lineage) throw new Error(`La procedencia de ${path} no coincide con su criatura fuente.`);
    if (powerIds.has(power.id as string)) throw new Error(`El poder ${power.id as string} está duplicado.`);
    powerIds.add(power.id as string);
    powerSourceIds.add(power.sourceCreatureId as string);
    if (!['inferior', 'intermedio', 'superior'].includes(String(power.lineageTier))) throw new Error(`El rango de ${path} no es válido.`);
    if (!attributesSet.has(String(power.attribute))) throw new Error(`El atributo de ${path} no existe.`);
    boundedNumberField(power, 'bonus', path, 1, 3);
    const expectedBonus = power.lineageTier === 'superior' ? 3 : power.lineageTier === 'intermedio' ? 2 : 1;
    if (power.bonus !== expectedBonus) throw new Error(`La intensidad de ${path} no coincide con el rango de su linaje.`);
    numberField(power, 'acquiredTick', path, 0);
  }
  const bondCapacity = getBondedCreatureCapacity({ nexo: Number(attributes.nexo) || 0 });
  if (allCreatures.filter((creature) => creature.bond !== undefined).length > bondCapacity) {
    throw new Error(`La partida excede la capacidad de ${bondCapacity} criaturas vinculadas según su estadística Nexo.`);
  }
  for (const creature of allCreatures) {
    if (creature.powerExtracted === true && !powerSourceIds.has(creature.id as string)) {
      throw new Error(`La criatura ${String(creature.name)} figura agotada sin un poder registrado.`);
    }
  }
  for (const [index, npc] of npcs.entries()) {
    const path = `npcs[${index}]`;
    validateNpcRecord(npc, path, allLocationIds);
    if (!activeLocationIds.has(npc.locationId as string)) throw new Error(`${path} apunta a una ubicación de un chunk inactivo y debe residir en chunkStates.`);
  }
  for (const [index, faction] of factions.entries()) {
    for (const key of ['resources', 'members', 'influence'] as const) numberField(faction, key, `factions[${index}]`, 0);
    for (const key of ['activity', 'hiddenInfo'] as const) stringField(faction, key, `factions[${index}]`);
    stringArray(faction.territoryIds, `factions[${index}].territoryIds`);
    numericRecord(faction.relations, `factions[${index}].relations`);
  }
  for (const [index, settlement] of settlements.entries()) {
    const path = `settlements[${index}]`;
    validateSettlementRecord(settlement, path, locationsById, allLocationIds);
    if (!activeLocationIds.has(settlement.locationId as string)) throw new Error(`${path} apunta a una ubicación de un chunk inactivo y debe residir en chunkStates.`);
  }
  for (const [index, scar] of scars.entries()) {
    const path = `scars[${index}]`;
    validateScarRecord(scar, path, allLocationIds);
    if (scar.originLocationId !== undefined && !activeLocationIds.has(scar.originLocationId as string)) {
      throw new Error(`${path}.originLocationId pertenece a un chunk inactivo y debe residir en chunkStates.`);
    }
  }
  for (const [index, mission] of missions.entries()) {
    numberField(mission, 'rewardCredits', `missions[${index}]`, 0);
    numberField(mission, 'rewardRep', `missions[${index}]`, 0);
    if (!allLocationIds.has(mission.targetLocationId as string)) throw new Error(`El contrato ${String(mission.title)} apunta a un objetivo inexistente.`);
    if (mission.objectiveType === undefined) mission.objectiveType = 'visit';
    if (!['visit', 'scan', 'survey', 'recover', 'hunt'].includes(String(mission.objectiveType))) throw new Error(`El contrato ${String(mission.title)} usa un objetivo desconocido.`);
    if (mission.progress === undefined) mission.progress = 0;
    if (mission.required === undefined) mission.required = 1;
    numberField(mission, 'progress', `missions[${index}]`, 0);
    numberField(mission, 'required', `missions[${index}]`, 1);
  }

  const events = recordArray(state.events, 'events', ['id', 'title', 'description', 'kind']);
  for (const [index, event] of events.entries()) numberField(event, 'tick', `events[${index}]`, 0);
  const journal = recordArray(state.journal, 'journal', ['id', 'timeLabel', 'kind', 'text']);
  for (const [index, entry] of journal.entries()) {
    numberField(entry, 'tick', `journal[${index}]`, 0);
    if (entry.tags !== undefined) stringArray(entry.tags, `journal[${index}].tags`);
  }
  stringArray(state.discoveries, 'discoveries');
  stringArray(state.knownCreatureIds, 'knownCreatureIds');
  stringArray(state.loadedChunkIds, 'loadedChunkIds');
  const fieldCache = isRecord(state.fieldCache) ? state.fieldCache : (state.fieldCache = { corpses: [] });
  if (!Array.isArray(fieldCache.corpses)) throw new Error('El caché de campo no contiene cuerpos válidos.');
  if (fieldCache.respawnSalt !== undefined) optionalStringField(fieldCache, 'respawnSalt', 'fieldCache');
  validateItems(fieldCache.corpses, 'fieldCache.corpses');
  for (const key of ['tick', 'worldTick', 'actionCount', 'day', 'hour'] as const) numberField(state, key, 'state', 0);
  for (const key of ['tick', 'worldTick', 'actionCount'] as const) {
    if (!Number.isInteger(state[key])) throw new Error(`state.${key} debe ser un contador entero.`);
  }
  for (const [index, scar] of scars.entries()) {
    if ((scar.createdAtTick as number) > (state.worldTick as number) || (scar.dissipatedAtTick !== undefined && (scar.dissipatedAtTick as number) > (state.worldTick as number))) {
      throw new Error(`scars[${index}] contiene un tick futuro respecto de la partida.`);
    }
  }
  if (state.expedition !== undefined) {
    const expedition = record(state.expedition, 'expedition');
    stringField(expedition, 'scarId', 'expedition');
    numberField(expedition, 'turns', 'expedition', 0);
    boundedNumberField(expedition, 'extractionWindow', 'expedition', 0, 10_000);
    booleanField(expedition, 'apexAwakened', 'expedition');
    stringArray(expedition.discovered, 'expedition.discovered');
    validateItems(expedition.collected, 'expedition.collected');
    if (!allScarIds.has(expedition.scarId as string)) throw new Error('La expedición apunta a una Cicatriz inexistente.');
  }
  return state as unknown as GameState;
}

