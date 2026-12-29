import type { AttributeKey, AttributeProgress, Attributes, AttributeTrainingMethod, GameState } from './types';
import { MAX_BONDED_CREATURES, MAX_BONDED_CREATURES_CAP } from './types';

export const ATTRIBUTE_KEYS: readonly AttributeKey[] = ['fuerza', 'reflejos', 'temple', 'ingenio', 'sintonia', 'nexo'];

export const ATTRIBUTE_LABELS: Readonly<Record<AttributeKey, string>> = {
  fuerza: 'Fuerza',
  reflejos: 'Reflejos',
  temple: 'Temple',
  ingenio: 'Ingenio',
  sintonia: 'Sintonía',
  nexo: 'Nexo',
};

/** Etiqueta corta de una sola palabra que se muestra en la ficha. */
export const ATTRIBUTE_SHORT_LABELS: Readonly<Record<AttributeKey, string>> = {
  fuerza: 'FUE',
  reflejos: 'REF',
  temple: 'TEM',
  ingenio: 'ING',
  sintonia: 'SIN',
  nexo: 'NEX',
};

export const MAX_ATTRIBUTE_VALUE = 10_000;

export const ATTRIBUTE_TRAINING_METHODS: readonly {
  id: AttributeTrainingMethod;
  name: string;
  description: string;
}[] = [
  { id: 'academia', name: 'Academia', description: 'Instrucción reglada: consume créditos y algo de energía.' },
  { id: 'campo', name: 'Campo', description: 'Práctica directa y gratuita: consume bastante energía.' },
  { id: 'nexo', name: 'Nexo', description: 'Resonancia neutral con el Nexo: usa una tirada de Nexo y habilidades mentales.' },
];

export function isAttributeKey(value: unknown): value is AttributeKey {
  return typeof value === 'string' && (ATTRIBUTE_KEYS as readonly string[]).includes(value);
}

export function isAttributeTrainingMethod(value: unknown): value is AttributeTrainingMethod {
  return value === 'academia' || value === 'campo' || value === 'nexo';
}

export function createEmptyAttributeProgress(): AttributeProgress {
  return { fuerza: 0, reflejos: 0, temple: 0, ingenio: 0, sintonia: 0, nexo: 0 };
}

export function getAttributeXpThreshold(_attribute: AttributeKey, currentValue: number): number {
  return 100 + Math.max(0, Math.floor(currentValue)) * 50;
}

/** Incrementa la experiencia de práctica de un atributo y sube su valor al cruzar el umbral. */
export function awardAttributeExperience(state: GameState, attribute: AttributeKey, amount: number): number {
  const player = state.player;
  if (!player.attributeXp) player.attributeXp = createEmptyAttributeProgress();
  if (player.attributes[attribute] >= MAX_ATTRIBUTE_VALUE) return 0;
  player.attributeXp[attribute] = (player.attributeXp[attribute] ?? 0) + Math.max(0, amount);
  let gained = 0;
  let threshold = getAttributeXpThreshold(attribute, player.attributes[attribute]);
  while (player.attributes[attribute] < MAX_ATTRIBUTE_VALUE && player.attributeXp[attribute] >= threshold) {
    player.attributeXp[attribute] -= threshold;
    player.attributes[attribute] += 1;
    gained += 1;
    threshold = getAttributeXpThreshold(attribute, player.attributes[attribute]);
  }
  return gained;
}

/** Sube directamente un atributo respetando el máximo validado de la ficha. */
export function applyAttributeGain(state: GameState, attribute: AttributeKey, amount = 1): number {
  const current = state.player.attributes[attribute];
  const next = Math.min(MAX_ATTRIBUTE_VALUE, current + Math.max(0, Math.floor(amount)));
  state.player.attributes[attribute] = next;
  return next - current;
}

export interface AttributeTrainingCost {
  credits: number;
  stamina: number;
  difficulty: number;
}

export function getAttributeTrainingCost(
  _attribute: AttributeKey,
  currentValue: number,
  method: AttributeTrainingMethod,
): AttributeTrainingCost {
  const value = Math.max(0, Math.floor(currentValue));
  if (method === 'academia') return { credits: 30 + value * 12, stamina: 4, difficulty: 0 };
  if (method === 'campo') return { credits: 0, stamina: 12, difficulty: 0 };
  return { credits: 0, stamina: 10, difficulty: 8 + value };
}

/** Capacidad base de vínculos más el crecimiento derivado de la estadística mental Nexo. */
export function getBondedCreatureCapacity(attributes: Pick<Attributes, 'nexo'>): number {
  const nexoValue = Number.isFinite(attributes.nexo) ? Math.max(0, Math.floor(attributes.nexo)) : 0;
  return Math.min(MAX_BONDED_CREATURES_CAP, MAX_BONDED_CREATURES + Math.floor(nexoValue / 2));
}
