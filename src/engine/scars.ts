import type { Scar } from './types';

/** A historical Scar record can remain in the world after its crossing has ended. */
export function isScarAccessible(scar: Pick<Scar, 'collapsed' | 'state'>): boolean {
  return !scar.collapsed && scar.state !== 'sellada' && scar.state !== 'disipada';
}

/** Penalización a la tirada de extracción según la condición de salida del umbral. */
export function extractionConditionPenalty(condition: string): number {
  const normalized = condition.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (normalized.includes('anclaje fisico')) return 12;
  if (normalized.includes('solo abre en ciclos')) return 10;
  if (normalized.includes('linea visual inestable')) return 8;
  if (normalized.includes('esclusa manual')) return 5;
  return 0;
}
