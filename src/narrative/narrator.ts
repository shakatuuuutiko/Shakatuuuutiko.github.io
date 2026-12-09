import type { ActionOutcome, GameState } from '../engine/types';
import { narrateWithLmStudio } from './lmstudio';
import type { NarratorSettings } from './settings';

export interface NarrationResult {
  text: string;
  source: 'local' | 'lmstudio';
  warning?: string;
}

function clean(value: string | undefined): string {
  return value?.replace(/\s+/g, ' ').trim() ?? '';
}

/** Construye una narración repetible usando exclusivamente los datos del resultado. */
export function narrateLocally(outcome: ActionOutcome): string {
  const parts: string[] = [];
  const heading = clean(outcome.heading);
  const narrative = clean(outcome.narrative);

  if (heading) parts.push(heading);
  if (narrative && narrative !== heading) parts.push(narrative);

  if (outcome.roll) {
    const label = clean(outcome.roll.label);
    const rollLabel = label ? `Tirada de ${label}` : 'Tirada';
    const result = outcome.roll.success ? 'éxito' : 'fallo';
    parts.push(`${rollLabel}: ${outcome.roll.total} frente a ${outcome.roll.target}; ${result}.`);
  }

  for (const event of outcome.events) {
    const title = clean(event.title);
    const description = clean(event.description);
    const eventText = [title, description].filter(Boolean).join(': ');
    if (eventText) parts.push(eventText);
  }

  const consequence = clean(outcome.consequence);
  if (consequence) parts.push(consequence);

  return parts.length > 0 ? parts.join(' ') : 'El resultado no incluye detalles narrativos.';
}

/**
 * Produce texto narrativo sin conceder al proveedor capacidad para acceder o
 * cambiar el estado del juego. Cualquier problema se degrada a modo local.
 */
export async function narrateOutcome(
  outcome: ActionOutcome,
  state: GameState,
  settings: NarratorSettings,
): Promise<NarrationResult> {
  const localText = narrateLocally(outcome);

  if (settings.mode !== 'lmstudio') {
    return { text: localText, source: 'local' };
  }

  if (!settings.enabled) {
    return {
      text: localText,
      source: 'local',
      warning: 'LM Studio está desactivado; se utilizó la narración local.',
    };
  }

  try {
    const text = await narrateWithLmStudio(outcome, state, settings);
    return { text, source: 'lmstudio' };
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : 'error de conexión desconocido';
    return {
      text: localText,
      source: 'local',
      warning: `No se pudo usar LM Studio (${reason}); se utilizó la narración local.`,
    };
  }
}
