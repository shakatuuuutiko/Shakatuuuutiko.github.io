import type { NarratorSettings } from '../narrative/settings';
import { DEFAULT_NARRATOR_SETTINGS } from '../narrative/settings';

export const PANEL_IDS = [
  'mundo', 'inventario', 'fabricacion', 'investigacion', 'mapa', 'bestiario', 'facciones', 'mercado', 'misiones', 'cicatrices', 'progresion',
] as const;

export type PanelId = typeof PANEL_IDS[number];

export interface PresentationState {
  selectedPanel: PanelId;
  narratorSettings: NarratorSettings;
  /** Interface spacing multiplier, 0.85 (compact) to 1.15 (spacious). */
  density: number;
  /** Ambient signal glow/scanline intensity, 0 to 1. */
  fxIntensity: number;
  /** Independent text size multiplier, 0.9 to 1.25. */
  textScale: number;
  /** Optional first-minutes guide dismissed or completed by the player. */
  onboardingDismissed: boolean;
}

export interface LegacyPresentationSnapshot {
  selectedPanel?: unknown;
  narratorSettings?: unknown;
  density?: unknown;
  fxIntensity?: unknown;
  textScale?: unknown;
  onboardingDismissed?: unknown;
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

export function clampDensity(value: unknown): number {
  const parsed = typeof value === 'number' && Number.isFinite(value) ? value : 1;
  return Math.round(Math.min(1.15, Math.max(0.85, parsed)) * 100) / 100;
}

export function clampFxIntensity(value: unknown): number {
  const parsed = typeof value === 'number' && Number.isFinite(value) ? value : 0.7;
  return Math.round(Math.min(1, Math.max(0, parsed)) * 100) / 100;
}

export function clampTextScale(value: unknown): number {
  const parsed = typeof value === 'number' && Number.isFinite(value) ? value : 1;
  return Math.round(Math.min(1.25, Math.max(0.9, parsed)) * 100) / 100;
}

export function createDefaultPresentationState(): PresentationState {
  return {
    selectedPanel: 'mundo',
    narratorSettings: { ...DEFAULT_NARRATOR_SETTINGS },
    density: 1,
    fxIntensity: 0.7,
    textScale: 1,
    onboardingDismissed: false,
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
    density: clampDensity(source.density),
    fxIntensity: clampFxIntensity(source.fxIntensity),
    textScale: clampTextScale(source.textScale),
    onboardingDismissed: typeof source.onboardingDismissed === 'boolean' ? source.onboardingDismissed : false,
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
