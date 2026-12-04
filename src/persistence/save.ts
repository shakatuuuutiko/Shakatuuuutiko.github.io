import { GAME_SCHEMA_VERSION, type GameState } from '../engine/types';
import { getBiomeEnvironmentById } from '../generation/biome-index';

const DB_NAME = 'cazadores-cicatrices';
const DB_VERSION = 2;
const STORE = 'partidas';
const SAVE_KEY = 'principal';
const EMERGENCY_KEY = 'cazadores-cicatrices:respaldo-v2';
const MAX_IMPORT_BYTES = 8 * 1024 * 1024;

interface SaveEnvelope {
  savedAt: number;
  state: GameState;
}

interface LoadedSave extends SaveEnvelope {
  needsRewrite: boolean;
}

let pendingWrite: Promise<void> = Promise.resolve();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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
  const locations = recordArray(state.locations, 'locations', ['id', 'name', 'region', 'environment', 'description']);
  const creatures = recordArray(state.creatures, 'creatures', ['id', 'name', 'species', 'locationId', 'environment']);
  const npcs = recordArray(state.npcs, 'npcs', ['id', 'name', 'role', 'locationId']);
  const factions = recordArray(state.factions, 'factions', ['id', 'name', 'kind', 'objective']);
  const settlements = recordArray(state.settlements, 'settlements', ['id', 'name', 'locationId']);
  const scars = recordArray(state.scars, 'scars', ['id', 'name', 'dimension', 'environment', 'anomaly', 'ecosystem', 'extraction']);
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

  for (const scar of scars) {
    if (scar.collapsed === true || scar.state === 'sellada' || (typeof scar.instability === 'number' && scar.instability >= 100)) {
      scar.collapsed = true;
      scar.state = 'sellada';
    }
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
  if (!isRecord(state.narratorSettings)) state.narratorSettings = { mode: 'local', baseUrl: 'http://localhost:1234/v1', model: '', enabled: false };
  if (!['local', 'lmstudio'].includes(String((state.narratorSettings as Record<string, unknown>).mode))) {
    (state.narratorSettings as Record<string, unknown>).mode = 'local';
  }
  if (typeof (state.narratorSettings as Record<string, unknown>).baseUrl !== 'string') (state.narratorSettings as Record<string, unknown>).baseUrl = 'http://localhost:1234/v1';
  if (typeof (state.narratorSettings as Record<string, unknown>).model !== 'string') (state.narratorSettings as Record<string, unknown>).model = '';
  if (typeof (state.narratorSettings as Record<string, unknown>).enabled !== 'boolean') (state.narratorSettings as Record<string, unknown>).enabled = false;
  if (typeof state.selectedPanel !== 'string') state.selectedPanel = 'mundo';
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
  for (const key of ['fuerza', 'reflejos', 'temple', 'ingenio', 'sintonia']) boundedNumberField(attributes, key, 'player.attributes', 0, 10_000);
  numericRecord(player.factionStanding, 'player.factionStanding');
  stringArray(player.memberFactionIds, 'player.memberFactionIds');
  stringArray(player.injuries, 'player.injuries');
  const equipped = record(player.equipped, 'player.equipped');
  for (const value of Object.values(equipped)) if (typeof value !== 'string') throw new Error('La ranura de equipo apunta a un identificador inválido.');
  const skills = recordArray(player.skills, 'player.skills', ['id', 'name', 'branch', 'description']);
  for (const [index, skill] of skills.entries()) {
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
  const validSlots = new Set(['arma', 'torso', 'cabeza', 'implante']);
  for (const [slot, itemId] of Object.entries(equipped)) {
    if (!validSlots.has(slot)) throw new Error(`La ranura de equipo ${slot} no existe.`);
    const item = itemsById.get(itemId as string);
    const storedInCorrectCollection = slot === 'implante' ? cyberwareIds.has(itemId as string) : inventoryIds.has(itemId as string);
    if (!item || item.slot !== slot || !storedInCorrectCollection) throw new Error(`La ranura ${slot} no coincide con un objeto equipable del inventario.`);
  }

  const locationIds = new Set(locations.map((location) => location.id as string));
  const locationsById = new Map(locations.map((location) => [location.id as string, location]));
  const scarIds = new Set(scars.map((scar) => scar.id as string));
  if (!locationIds.has(state.currentLocationId)) throw new Error('La posición guardada no existe en el mapa.');
  for (const [index, location] of locations.entries()) {
    optionalBiomeField(location, 'biomeId', `locations[${index}]`, location.environment);
    optionalStringField(location, 'biomeName', `locations[${index}]`);
    for (const key of ['danger', 'population'] as const) numberField(location, key, `locations[${index}]`, 0);
    booleanField(location, 'discovered', `locations[${index}]`);
    stringArray(location.tags, `locations[${index}].tags`);
    stringArray(location.connections, `locations[${index}].connections`);
    stringArray(location.resources, `locations[${index}].resources`);
    const buildings = recordArray(location.buildings, `locations[${index}].buildings`, ['id', 'name', 'type', 'description', 'era']);
    for (const [buildingIndex, building] of buildings.entries()) {
      numberField(building, 'condition', `locations[${index}].buildings[${buildingIndex}]`, 0);
      stringArray(building.services, `locations[${index}].buildings[${buildingIndex}].services`);
    }
    for (const connection of location.connections as string[]) if (!locationIds.has(connection)) throw new Error(`La ruta ${connection} no existe en el mapa.`);
  }
  for (const [index, creature] of creatures.entries()) {
    optionalBiomeField(creature, 'biomeId', `creatures[${index}]`, creature.environment);
    for (const key of ['biomeName', 'archetypeId', 'bodyPlan', 'origin'] as const) optionalStringField(creature, key, `creatures[${index}]`);
    if (creature.anatomy !== undefined) validateAnatomy(creature.anatomy, `creatures[${index}].anatomy`);
    for (const key of ['threat', 'intelligence', 'aggression', 'population', 'health', 'maxHealth', 'migrationTendency'] as const) numberField(creature, key, `creatures[${index}]`, 0);
    boundedNumberField(creature, 'threat', `creatures[${index}]`, 0, 100);
    boundedNumberField(creature, 'intelligence', `creatures[${index}]`, 0, 100);
    boundedNumberField(creature, 'aggression', `creatures[${index}]`, 0, 100);
    boundedNumberField(creature, 'maxHealth', `creatures[${index}]`, 1, 1_000_000);
    boundedNumberField(creature, 'health', `creatures[${index}]`, 0, creature.maxHealth as number);
    boundedNumberField(creature, 'migrationTendency', `creatures[${index}]`, 0, 100);
    for (const key of ['behavior', 'ecology', 'foodChain', 'territory', 'size', 'variant'] as const) stringField(creature, key, `creatures[${index}]`);
    for (const key of ['preySpecies', 'abilities', 'resistances', 'weaknesses', 'resources'] as const) stringArray(creature[key], `creatures[${index}].${key}`);
    booleanField(creature, 'discovered', `creatures[${index}]`);
    if (!locationIds.has(creature.locationId as string) && !scarIds.has(creature.locationId as string)) throw new Error(`La criatura ${String(creature.name)} apunta a una ubicación inexistente.`);
  }
  for (const [index, npc] of npcs.entries()) {
    numberField(npc, 'disposition', `npcs[${index}]`);
    numberField(npc, 'credits', `npcs[${index}]`, 0);
    booleanField(npc, 'alive', `npcs[${index}]`);
    validateItems(npc.inventory, `npcs[${index}].inventory`);
    if (!locationIds.has(npc.locationId as string)) throw new Error(`El contacto ${String(npc.name)} apunta a una ubicación inexistente.`);
  }
  for (const [index, faction] of factions.entries()) {
    for (const key of ['resources', 'members', 'influence'] as const) numberField(faction, key, `factions[${index}]`, 0);
    for (const key of ['activity', 'hiddenInfo'] as const) stringField(faction, key, `factions[${index}]`);
    stringArray(faction.territoryIds, `factions[${index}].territoryIds`);
    numericRecord(faction.relations, `factions[${index}].relations`);
  }
  for (const [index, settlement] of settlements.entries()) {
    optionalBiomeField(settlement, 'biomeId', `settlements[${index}]`, locationsById.get(settlement.locationId as string)?.environment);
    optionalStringField(settlement, 'biomeName', `settlements[${index}]`);
    for (const key of ['population', 'stability'] as const) numberField(settlement, key, `settlements[${index}]`, 0);
    numericRecord(settlement.demographics, `settlements[${index}].demographics`);
    numericRecord(settlement.resources, `settlements[${index}].resources`);
    stringArray(settlement.production, `settlements[${index}].production`);
    stringArray(settlement.consumption, `settlements[${index}].consumption`);
    stringArray(settlement.factionIds, `settlements[${index}].factionIds`);
    const market = recordArray(settlement.market, `settlements[${index}].market`, ['itemKey', 'label', 'category']);
    for (const [listingIndex, listing] of market.entries()) {
      for (const key of ['basePrice', 'supply', 'demand', 'stock'] as const) numberField(listing, key, `settlements[${index}].market[${listingIndex}]`, 0);
      if (listing.eventModifier !== undefined) numberField(listing, 'eventModifier', `settlements[${index}].market[${listingIndex}]`, 0);
    }
    if (!locationIds.has(settlement.locationId as string)) throw new Error(`El asentamiento ${String(settlement.name)} no está situado en el mapa.`);
  }
  for (const [index, scar] of scars.entries()) {
    optionalBiomeField(scar, 'biomeId', `scars[${index}]`, scar.environment);
    optionalStringField(scar, 'biomeName', `scars[${index}]`);
    optionalStringField(scar, 'originEnvironment', `scars[${index}]`);
    optionalBiomeField(scar, 'originBiomeId', `scars[${index}]`, scar.originEnvironment);
    optionalStringField(scar, 'originBiomeName', `scars[${index}]`);
    boundedNumberField(scar, 'instability', `scars[${index}]`, 0, 100);
    numberField(scar, 'createdAtTick', `scars[${index}]`, 0);
    if (!Number.isInteger(scar.createdAtTick)) throw new Error(`scars[${index}].createdAtTick debe ser un tick entero.`);
    if (scar.dissipatedAtTick !== undefined) {
      numberField(scar, 'dissipatedAtTick', `scars[${index}]`, 0);
      if (!Number.isInteger(scar.dissipatedAtTick)) throw new Error(`scars[${index}].dissipatedAtTick debe ser un tick entero.`);
    }
    if (!['latente', 'estable', 'volatil', 'colapsando', 'sellada', 'disipada'].includes(String(scar.state))) throw new Error(`scars[${index}].state no es compatible.`);
    if (scar.state === 'disipada' && scar.dissipatedAtTick === undefined) scar.dissipatedAtTick = scar.createdAtTick;
    if (scar.state !== 'disipada' && scar.dissipatedAtTick !== undefined) throw new Error(`scars[${index}] conserva una fecha de disipación sin estar disipada.`);
    if (scar.dissipatedAtTick !== undefined && (scar.dissipatedAtTick as number) < (scar.createdAtTick as number)) throw new Error(`scars[${index}] se disipó antes de ser creada.`);
    booleanField(scar, 'discovered', `scars[${index}]`);
    booleanField(scar, 'collapsed', `scars[${index}]`);
    stringArray(scar.creatures, `scars[${index}].creatures`);
    stringArray(scar.residentCreatureIds, `scars[${index}].residentCreatureIds`);
    stringArray(scar.resources, `scars[${index}].resources`);
    stringArray(scar.technology, `scars[${index}].technology`);
    stringArray(scar.hazards, `scars[${index}].hazards`);
    stringArray(scar.events, `scars[${index}].events`);
    if (scar.originLocationId !== undefined && !locationIds.has(scar.originLocationId as string)) throw new Error(`La procedencia de ${String(scar.name)} apunta a una ubicación inexistente.`);
    if (scar.apexDefeated === undefined) scar.apexDefeated = false;
    else booleanField(scar, 'apexDefeated', `scars[${index}]`);
  }
  for (const [index, mission] of missions.entries()) {
    numberField(mission, 'rewardCredits', `missions[${index}]`, 0);
    numberField(mission, 'rewardRep', `missions[${index}]`, 0);
    if (!locationIds.has(mission.targetLocationId as string)) throw new Error(`El contrato ${String(mission.title)} apunta a un objetivo inexistente.`);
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
  for (const key of ['tick', 'day', 'hour'] as const) numberField(state, key, 'state', 0);
  for (const [index, scar] of scars.entries()) {
    if ((scar.createdAtTick as number) > (state.tick as number) || (scar.dissipatedAtTick !== undefined && (scar.dissipatedAtTick as number) > (state.tick as number))) {
      throw new Error(`scars[${index}] contiene un tick futuro respecto de la partida.`);
    }
  }
  if (!['mundo', 'inventario', 'mapa', 'bestiario', 'facciones', 'mercado', 'misiones', 'cicatrices', 'progresion'].includes(String(state.selectedPanel))) {
    throw new Error('El panel activo no es compatible con esta versión.');
  }
  const narratorSettings = record(state.narratorSettings, 'narratorSettings');
  stringField(narratorSettings, 'baseUrl', 'narratorSettings');
  if (typeof narratorSettings.model !== 'string') throw new Error('La configuración del narrador tiene un modelo inválido.');
  booleanField(narratorSettings, 'enabled', 'narratorSettings');
  if (state.expedition !== undefined) {
    const expedition = record(state.expedition, 'expedition');
    stringField(expedition, 'scarId', 'expedition');
    numberField(expedition, 'turns', 'expedition', 0);
    boundedNumberField(expedition, 'extractionWindow', 'expedition', 0, 10_000);
    booleanField(expedition, 'apexAwakened', 'expedition');
    stringArray(expedition.discovered, 'expedition.discovered');
    validateItems(expedition.collected, 'expedition.collected');
    if (!scarIds.has(expedition.scarId as string)) throw new Error('La expedición apunta a una Cicatriz inexistente.');
  }
  return state as unknown as GameState;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) {
      reject(new Error('Este navegador no ofrece IndexedDB; se intentará recuperar el respaldo local.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('No se pudo abrir el almacén de partidas.'));
    request.onblocked = () => reject(new Error('Cierra otra pestaña del juego para actualizar el almacén local.'));
  });
}

function writeEmergencyBackup(envelope: SaveEnvelope): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(EMERGENCY_KEY, JSON.stringify(envelope));
  } catch {
    // IndexedDB remains the primary save if synchronous browser storage is unavailable or full.
  }
}

function readEmergencyBackup(): LoadedSave | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(EMERGENCY_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !isRecord(parsed.state)) return null;
    const savedAt = typeof parsed.savedAt === 'number' && Number.isFinite(parsed.savedAt) ? parsed.savedAt : 0;
    return { savedAt, state: migrateGameState(parsed.state), needsRewrite: false };
  } catch {
    return null;
  }
}

async function persistEnvelope(envelope: SaveEnvelope): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readwrite');
      transaction.objectStore(STORE).put(envelope, SAVE_KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('No se pudo guardar la partida.'));
      transaction.onabort = () => reject(transaction.error ?? new Error('Se canceló el guardado.'));
    });
  } finally {
    db.close();
  }
}

export async function saveGame(state: GameState): Promise<void> {
  const validated = migrateGameState(state);
  const envelope: SaveEnvelope = { savedAt: Date.now(), state: validated };
  writeEmergencyBackup(envelope);
  const operation = pendingWrite.then(() => persistEnvelope(envelope));
  pendingWrite = operation.catch(() => undefined);
  await operation;
}

async function readDatabaseSave(): Promise<LoadedSave | null> {
  const db = await openDatabase();
  let stored: unknown;
  try {
    stored = await new Promise<unknown>((resolve, reject) => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(SAVE_KEY);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('No se pudo leer la partida guardada.'));
    });
  } finally {
    db.close();
  }
  if (stored === undefined) return null;
  if (isRecord(stored) && 'state' in stored) {
    const savedAt = typeof stored.savedAt === 'number' && Number.isFinite(stored.savedAt) ? stored.savedAt : 0;
    const sourceState = stored.state;
    const migrated = migrateGameState(sourceState);
    const sourceVersion = isRecord(sourceState) ? sourceState.schemaVersion : undefined;
    return { savedAt, state: migrated, needsRewrite: sourceVersion !== GAME_SCHEMA_VERSION };
  }
  return { savedAt: 0, state: migrateGameState(stored), needsRewrite: true };
}

export async function loadGame(): Promise<GameState | null> {
  await pendingWrite;
  let databaseSave: LoadedSave | null = null;
  let databaseError: unknown;
  try {
    databaseSave = await readDatabaseSave();
  } catch (error: unknown) {
    databaseError = error;
  }
  const emergencySave = readEmergencyBackup();
  if (!databaseSave && !emergencySave) {
    if (databaseError) throw databaseError;
    return null;
  }
  const chosen = emergencySave && (!databaseSave || emergencySave.savedAt > databaseSave.savedAt) ? emergencySave : databaseSave!;
  if (chosen.needsRewrite || chosen === emergencySave) {
    try { await saveGame(chosen.state); } catch { /* The emergency snapshot still restores the game without IndexedDB. */ }
  }
  return chosen.state;
}

export async function deleteGame(): Promise<void> {
  await pendingWrite;
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readwrite');
      transaction.objectStore(STORE).delete(SAVE_KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('No se pudo borrar la partida.'));
      transaction.onabort = () => reject(transaction.error ?? new Error('Se canceló el borrado.'));
    });
  } finally {
    db.close();
  }
  try { if (typeof localStorage !== 'undefined') localStorage.removeItem(EMERGENCY_KEY); } catch { /* IndexedDB deletion is authoritative. */ }
}

export function exportGame(state: GameState): void {
  const validated = migrateGameState(state);
  const blob = new Blob([JSON.stringify(validated, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `cazadores-${validated.seed}-dia-${validated.day}.json`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function importGame(file: File): Promise<GameState> {
  if (file.size > MAX_IMPORT_BYTES) throw new Error('El respaldo supera el límite de 8 MB.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text()) as unknown;
  } catch {
    throw new Error('El respaldo no contiene JSON válido.');
  }
  const validated = migrateGameState(parsed);
  await saveGame(validated);
  return validated;
}
