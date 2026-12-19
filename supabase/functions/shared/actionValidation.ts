import type { GameAction } from '../../../src/engine/actions.ts';
import { CRAFTING_RECIPES } from '../../../src/engine/crafting.ts';
import { RESEARCH_BLUEPRINTS, RESEARCH_METHODS } from '../../../src/engine/research.ts';

type JsonRecord = Record<string, unknown>;

export class ActionRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ActionRequestError';
  }
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const REQUIRED_TEXT: Record<string, string[]> = {
  travel: ['locationId'], enterScar: ['scarId'], exploreScar: ['mode'], attack: ['targetId'],
  buy: ['itemKey'], sell: ['itemId'], craft: ['recipeId'], research: ['method'], repair: ['itemId'], modify: ['itemId'],
  dismantle: ['itemId'], installCyberware: [], equip: ['itemId'], useItem: ['itemId'],
  joinFaction: ['factionId'], foundOrganization: ['name'], interactNpc: ['npcId', 'approach'],
  learnSkill: ['name'], train: ['skillId'], acceptMission: ['missionId'], completeMission: ['missionId'],
  invalidCommand: ['text'], command: ['text'],
  wait: [], scout: [], scan: [], extract: [], forage: [],
};

/** Validates an untrusted multiplayer action before it reaches the shared mechanical engine. */
export function parseAction(value: unknown): GameAction {
  if (!isRecord(value) || typeof value.type !== 'string') throw new ActionRequestError('La acción no es válida.', 400);
  const required = REQUIRED_TEXT[value.type];
  if (!required) throw new ActionRequestError('Ese tipo de acción no está permitido.', 400);
  for (const key of required) {
    if (typeof value[key] !== 'string' || (value[key] as string).length > 1000) {
      throw new ActionRequestError(`Falta un valor válido para ${key}.`, 400);
    }
  }
  if (value.type === 'exploreScar' && !['survey', 'salvage', 'hunt'].includes(String(value.mode))) {
    throw new ActionRequestError('El modo de exploración no es válido.', 400);
  }
  if (value.type === 'exploreScar' && value.combatStyle !== undefined && !['auto', 'ranged', 'melee'].includes(String(value.combatStyle))) {
    throw new ActionRequestError('El estilo de combate no es válido.', 400);
  }
  if (value.type === 'attack' && value.style !== undefined && !['auto', 'ranged', 'melee'].includes(String(value.style))) {
    throw new ActionRequestError('El estilo de combate no es válido.', 400);
  }
  if (value.type === 'craft' && !CRAFTING_RECIPES.some((recipe) => recipe.id === value.recipeId)) {
    throw new ActionRequestError('La receta no es válida.', 400);
  }
  if (value.type === 'research') {
    if (!RESEARCH_METHODS.some((method) => method.id === value.method)) throw new ActionRequestError('El método de investigación no es válido.', 400);
    for (const key of ['domain', 'targetId', 'projectId']) {
      if (value[key] !== undefined && (typeof value[key] !== 'string' || !(value[key] as string).trim() || (value[key] as string).length > 1000)) {
        throw new ActionRequestError(`El valor de ${key} no es válido.`, 400);
      }
    }
    if (value.domain !== undefined && !RESEARCH_BLUEPRINTS.some((blueprint) => blueprint.domain === value.domain)) {
      throw new ActionRequestError('La disciplina de investigación no es válida.', 400);
    }
    const hasTarget = typeof value.targetId === 'string' && value.targetId.trim().length > 0;
    const hasProject = typeof value.projectId === 'string' && value.projectId.trim().length > 0;
    if ((value.method === 'reverse_engineering' || value.method === 'information_theft') && !hasTarget && !hasProject) {
      throw new ActionRequestError('Este método requiere un objeto o una facción como fuente, o un proyecto existente.', 400);
    }
  }
  if (value.type === 'interactNpc' && !['conversar', 'negociar', 'presionar'].includes(String(value.approach))) {
    throw new ActionRequestError('El enfoque de interacción no es válido.', 400);
  }
  if (value.quantity !== undefined && (typeof value.quantity !== 'number' || !Number.isInteger(value.quantity) || value.quantity < 1 || value.quantity > 1000)) {
    throw new ActionRequestError('La cantidad solicitada no es válida.', 400);
  }
  return value as unknown as GameAction;
}
