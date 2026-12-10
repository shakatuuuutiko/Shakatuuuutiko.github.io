import type { NarratorSettings } from '../narrative/settings';
import { DEFAULT_NARRATOR_SETTINGS } from '../narrative/settings';

export const PANEL_IDS = [
  'mundo', 'inventario', 'fabricacion', 'investigacion', 'mapa', 'bestiario', 'facciones', 'mercado', 'misiones', 'cicatrices', 'progresion',
] as const;

export type PanelId = typeof PANEL_IDS[number];

export interface PresentationState {
  selectedPanel: PanelId;
  narratorSettings: NarratorSettings;
}

export interface LegacyPresentationSnapshot {
  selectedPanel?: unknown;
  narratorSettings?: unknown;
}

export interface PresentationPreferencesRead {
  value: PresentationState;
  hasStored: boolean;
}

const STORAGE_KEY = 'cazadores-cicatrices:preferencias-presentacion-v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isPanelId(value: unknown): value is PanelId {
  return typeof value === 'string' && (PANEL_IDS as readonly string[]).includes(value);
}

export function createDefaultPresentationState(): PresentationState {
  return {
    selectedPanel: 'mundo',
    narratorSettings: { ...DEFAULT_NARRATOR_SETTINGS },
  };
}

/** Normalize untrusted legacy save data or browser preferences without admitting it into GameState. */
export function restoreLegacyPresentation(snapshot: LegacyPresentationSnapshot | unknown): PresentationState {
  const source = isRecord(snapshot) ? snapshot : {};
  const rawSettings = isRecord(source.narratorSettings) ? source.narratorSettings : {};
  const mode = rawSettings.mode === 'lmstudio' ? 'lmstudio' : 'local';
  const settings: NarratorSettings = {
    mode,
    baseUrl: typeof rawSettings.baseUrl === 'string' && rawSettings.baseUrl.trim()
      ? rawSettings.baseUrl
      : DEFAULT_NARRATOR_SETTINGS.baseUrl,
    model: typeof rawSettings.model === 'string' ? rawSettings.model : DEFAULT_NARRATOR_SETTINGS.model,
    enabled: typeof rawSettings.enabled === 'boolean' ? rawSettings.enabled : DEFAULT_NARRATOR_SETTINGS.enabled,
  };
  return {
    selectedPanel: isPanelId(source.selectedPanel) ? source.selectedPanel : 'mundo',
    narratorSettings: settings,
  };
}

export function readPresentationPreferences(): PresentationPreferencesRead {
  try {
    if (typeof localStorage === 'undefined') return { value: createDefaultPresentationState(), hasStored: false };
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { value: createDefaultPresentationState(), hasStored: false };
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return { value: createDefaultPresentationState(), hasStored: false };
    return { value: restoreLegacyPresentation(parsed), hasStored: true };
  } catch {
    return { value: createDefaultPresentationState(), hasStored: false };
  }
}

export function writePresentationPreferences(value: PresentationState): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Preferences are optional; a storage restriction must not block play or affect the saved world.
  }
}
