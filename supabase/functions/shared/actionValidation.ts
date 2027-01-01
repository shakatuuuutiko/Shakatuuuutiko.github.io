import type { ActionBase, GameAction } from '../../../src/engine/actions.ts';
import { getRecipeById } from '../../../src/engine/crafting.ts';
import { RESEARCH_DOMAINS, RESEARCH_METHODS, getResearchDomainForRecipe, getResearchRecipeIdFromBlueprint } from '../../../src/engine/research.ts';
import { MAX_REPEAT_QUANTITY } from '../../../src/engine/repeat.ts';
import { MAX_RESOURCE_BATCH_UNITS, RESOURCE_KINDS } from '../../../src/engine/resourceCategories.ts';

type JsonRecord = Record<string, unknown>;
type FieldType = 'string' | 'number';
type ActionSchema = { required: Record<string, FieldType>; optional: Record<string, FieldType> };

export class ActionRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ActionRequestError';
  }
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateField(key: string, value: unknown, type: FieldType, max = 1000): void {
  if (type === 'number') {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > max) {
      throw new ActionRequestError(`Falta un valor válido para ${key}.`, 400);
    }
    return;
  }
  if (typeof value !== 'string' || !value.trim() || value.length > 1000) {
    throw new ActionRequestError(`Falta un valor válido para ${key}.`, 400);
  }
}

const ACTION_SCHEMAS: Record<string, ActionSchema> = {
  travel: { required: { locationId: 'string' }, optional: {} },
  scout: { required: {}, optional: {} },
  scan: { required: {}, optional: {} },
  enterScar: { required: { scarId: 'string' }, optional: {} },
  exploreScar: { required: { mode: 'string' }, optional: { combatStyle: 'string' } },
  extract: { required: {}, optional: {} },
  attack: { required: { targetId: 'string' }, optional: { style: 'string' } },
  bondCreature: { required: { targetId: 'string', method: 'string' }, optional: {} },
  extractCreaturePower: { required: { targetId: 'string' }, optional: {} },
  trainBloodline: { required: { targetId: 'string' }, optional: {} },
  releaseCreature: { required: { targetId: 'string' }, optional: {} },
  forage: { required: {}, optional: {} },
  searchFauna: { required: {}, optional: {} },
  petForage: { required: {}, optional: { creatureId: 'string' } },
  petTrack: { required: {}, optional: { creatureId: 'string' } },
  petAssistHunt: { required: { targetId: 'string' }, optional: { creatureId: 'string' } },
  collectCorpses: { required: {}, optional: {} },
  buy: { required: { itemKey: 'string' }, optional: { quantity: 'number' } },
  sell: { required: { itemId: 'string' }, optional: { quantity: 'number' } },
  sellBatch: { required: {}, optional: { scope: 'string', maxUnits: 'number', resourceCategory: 'string' } },
  craft: { required: { recipeId: 'string' }, optional: {} },
  research: { required: { method: 'string' }, optional: { domain: 'string', targetId: 'string', projectId: 'string', blueprintId: 'string' } },
  repair: { required: { itemId: 'string' }, optional: {} },
  repairBatch: { required: {}, optional: {} },
  modify: { required: { itemId: 'string' }, optional: {} },
  dismantle: { required: { itemId: 'string' }, optional: { quantity: 'number' } },
  dismantleBatch: { required: {}, optional: { scope: 'string', maxUnits: 'number', resourceCategory: 'string' } },
  trainBatch: { required: {}, optional: {} },
  installCyberware: { required: {}, optional: { itemId: 'string' } },
  equip: { required: { itemId: 'string' }, optional: {} },
  useItem: { required: { itemId: 'string' }, optional: { targetId: 'string' } },
  joinFaction: { required: { factionId: 'string' }, optional: {} },
  foundOrganization: { required: { name: 'string' }, optional: {} },
  interactNpc: { required: { npcId: 'string', approach: 'string' }, optional: {} },
  learnSkill: { required: { name: 'string' }, optional: {} },
  train: { required: { skillId: 'string' }, optional: {} },
  trainAttribute: { required: { attribute: 'string', method: 'string' }, optional: {} },
  acceptMission: { required: { missionId: 'string' }, optional: {} },
  completeMission: { required: { missionId: 'string' }, optional: {} },
  invalidCommand: { required: { text: 'string' }, optional: {} },
  command: { required: { text: 'string' }, optional: {} },
  wait: { required: {}, optional: {} },
  repeat: { required: { quantity: 'number' }, optional: {} },
  setHomeBase: { required: { locationId: 'string' }, optional: {} },
  travelToHomeBase: { required: {}, optional: {} },
  claimOutpost: { required: { locationId: 'string' }, optional: {} },
  manageOutpost: { required: { locationId: 'string' }, optional: {} },
  useVehicle: { required: { targetId: 'string' }, optional: {} },
  repairVehicle: { required: { targetId: 'string' }, optional: {} },
  appropriateVehicle: { required: { targetId: 'string' }, optional: {} },
  investigatePlace: { required: { targetId: 'string' }, optional: {} },
  recyclePlace: { required: { targetId: 'string' }, optional: {} },
  openBox: { required: { itemId: 'string' }, optional: {} },
};

/** Validates and sanitizes an untrusted multiplayer action before it reaches the shared engine. */
export function parseAction(value: unknown, depth = 0): GameAction {
  if (!isRecord(value) || typeof value.type !== 'string') throw new ActionRequestError('La acción no es válida.', 400);
  const schema = Object.prototype.hasOwnProperty.call(ACTION_SCHEMAS, value.type)
    ? ACTION_SCHEMAS[value.type]
    : undefined;
  if (!schema) throw new ActionRequestError('Ese tipo de acción no está permitido.', 400);

  const clean: JsonRecord = { type: value.type };
  const fieldMax = (key: string) => value.type === 'repeat' && key === 'quantity'
    ? MAX_REPEAT_QUANTITY
    : (key === 'maxUnits' || ((value.type === 'sell' || value.type === 'dismantle') && key === 'quantity'))
      ? MAX_RESOURCE_BATCH_UNITS
      : undefined;
  for (const [key, type] of Object.entries(schema.required)) {
    validateField(key, value[key], type, fieldMax(key));
    clean[key] = value[key];
  }
  for (const [key, type] of Object.entries(schema.optional)) {
    if (value[key] === undefined) continue;
    validateField(key, value[key], type, fieldMax(key));
    clean[key] = value[key];
  }

  if (value.type === 'repeat') {
    if (depth > 0) throw new ActionRequestError('Las repeticiones no pueden anidarse.', 400);
    if (!isRecord(value.action)) throw new ActionRequestError('La acción repetida no es válida.', 400);
    clean.action = parseAction(value.action, depth + 1) as ActionBase;
  }
  if (value.type === 'bondCreature' && !['domar', 'esclavizar'].includes(String(clean.method))) {
    throw new ActionRequestError('El método de vinculación no es válido.', 400);
  }
  if (value.type === 'exploreScar' && !['survey', 'salvage', 'hunt'].includes(String(clean.mode))) {
    throw new ActionRequestError('El modo de exploración no es válido.', 400);
  }
  if (value.type === 'exploreScar' && clean.combatStyle !== undefined && !['auto', 'ranged', 'melee'].includes(String(clean.combatStyle))) {
    throw new ActionRequestError('El estilo de combate no es válido.', 400);
  }
  if (value.type === 'attack' && clean.style !== undefined && !['auto', 'ranged', 'melee'].includes(String(clean.style))) {
    throw new ActionRequestError('El estilo de combate no es válido.', 400);
  }
  if (value.type === 'craft' && !getRecipeById(String(clean.recipeId))) {
    throw new ActionRequestError('La receta no es válida.', 400);
  }
  if (value.type === 'research') {
    if (!RESEARCH_METHODS.some((method) => method.id === clean.method)) throw new ActionRequestError('El método de investigación no es válido.', 400);
    if (clean.domain !== undefined && !RESEARCH_DOMAINS.some((domain) => domain.id === clean.domain)) {
      throw new ActionRequestError('La disciplina de investigación no es válida.', 400);
    }
    if (clean.blueprintId !== undefined) {
      const recipeId = getResearchRecipeIdFromBlueprint(String(clean.blueprintId));
      if (!recipeId || !getRecipeById(recipeId) || !getResearchDomainForRecipe(recipeId)) {
        throw new ActionRequestError('El plano de investigación no es válido.', 400);
      }
    }
    const hasTarget = typeof clean.targetId === 'string' && clean.targetId.trim().length > 0;
    const hasProject = typeof clean.projectId === 'string' && clean.projectId.trim().length > 0;
    if ((clean.method === 'reverse_engineering' || clean.method === 'information_theft') && !hasTarget && !hasProject) {
      throw new ActionRequestError('Este método requiere un objeto o una facción como fuente, o un proyecto existente.', 400);
    }
  }
  if (value.type === 'interactNpc' && !['conversar', 'negociar', 'presionar'].includes(String(clean.approach))) {
    throw new ActionRequestError('El enfoque de interacción no es válido.', 400);
  }
  if (value.type === 'trainAttribute') {
    if (!['fuerza', 'reflejos', 'temple', 'ingenio', 'sintonia', 'nexo'].includes(String(clean.attribute))) {
      throw new ActionRequestError('El atributo de entrenamiento no es válido.', 400);
    }
    if (!['academia', 'campo', 'nexo'].includes(String(clean.method))) {
      throw new ActionRequestError('El método de entrenamiento no es válido.', 400);
    }
  }
  if (value.type === 'sellBatch' && clean.scope !== undefined && !['all', 'material', 'equipment'].includes(String(clean.scope))) {
    throw new ActionRequestError('El alcance de la venta no es válido.', 400);
  }
  if (value.type === 'dismantleBatch' && clean.scope !== undefined && !['all', 'material', 'unequipped'].includes(String(clean.scope))) {
    throw new ActionRequestError('El alcance del desmantelamiento no es válido.', 400);
  }
  if ((value.type === 'sellBatch' || value.type === 'dismantleBatch') && clean.resourceCategory !== undefined) {
    if (!RESOURCE_KINDS.includes(String(clean.resourceCategory) as (typeof RESOURCE_KINDS)[number])) {
      throw new ActionRequestError('La categoría del recurso no es válida.', 400);
    }
    if (clean.scope !== undefined && clean.scope !== 'material') {
      throw new ActionRequestError('Una categoría de recurso requiere alcance material.', 400);
    }
  }
  return clean as unknown as GameAction;
}
