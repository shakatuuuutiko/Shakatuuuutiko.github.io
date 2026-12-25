import { GAME_SCHEMA_VERSION, type GameState } from '../engine/types';
import { getWorldTheme, type WorldThemeId } from '../engine/multiverse';
import { legacyPresentationSnapshot, migrateGameState } from './gameStateMigration';
export { migrateGameState } from './gameStateMigration';

const DB_NAME = 'cazadores-cicatrices';
const DB_VERSION = 4;
const STORE = 'partidas';
const MUNDOS = 'mundos';
const SAVE_KEY = 'principal';
const EMERGENCY_KEY = 'cazadores-cicatrices:respaldo-v2';
const MAX_IMPORT_BYTES = 8 * 1024 * 1024;

interface SaveEnvelope {
  savedAt: number;
  state: GameState;
}

interface LoadedSave extends SaveEnvelope {
  needsRewrite: boolean;
  legacyPresentation?: unknown;
}

export interface LoadedGame {
  state: GameState;
  legacyPresentation?: unknown;
}

export interface LocalWorldSummary {
  key: string;
  name: string;
  themeId: WorldThemeId;
  playerName: string;
  profession: string;
  seed: string;
  day: number;
  hour: number;
  savedAt: number;
}

function summarizeWorld(envelope: SaveEnvelope): LocalWorldSummary {
  const state = envelope.state;
  const theme = getWorldTheme(state.themeId);
  return {
    key: state.seed,
    name: state.worldName ?? `${state.player.name} · ${theme.name}`,
    themeId: theme.id,
    playerName: state.player.name,
    profession: state.player.profession,
    seed: state.seed,
    day: state.day,
    hour: state.hour,
    savedAt: envelope.savedAt,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

let pendingWrite: Promise<void> = Promise.resolve();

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
      if (!db.objectStoreNames.contains(MUNDOS)) db.createObjectStore(MUNDOS);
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
    return {
      savedAt,
      state: migrateGameState(parsed.state),
      needsRewrite: false,
      legacyPresentation: legacyPresentationSnapshot(parsed.state),
    };
  } catch {
    return null;
  }
}

async function persistEnvelope(envelope: SaveEnvelope): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction([STORE, MUNDOS], 'readwrite');
      transaction.objectStore(STORE).put(envelope, SAVE_KEY);
      transaction.objectStore(MUNDOS).put(envelope, envelope.state.seed);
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

function parseEnvelope(stored: unknown): LoadedSave | null {
  if (stored === undefined) return null;
  if (isRecord(stored) && 'state' in stored) {
    const savedAt = typeof stored.savedAt === 'number' && Number.isFinite(stored.savedAt) ? stored.savedAt : 0;
    const sourceState = stored.state;
    let migrated: GameState;
    try {
      migrated = migrateGameState(sourceState);
    } catch {
      // Un guardado de una versión antigua que no puede migrarse se descarta en lugar de romper la página.
      return null;
    }
    const sourceVersion = isRecord(sourceState) ? sourceState.schemaVersion : undefined;
    return {
      savedAt,
      state: migrated,
      needsRewrite: sourceVersion !== GAME_SCHEMA_VERSION,
      legacyPresentation: legacyPresentationSnapshot(sourceState),
    };
  }
  let migrated: GameState;
  try {
    migrated = migrateGameState(stored);
  } catch {
    return null;
  }
  return { savedAt: 0, state: migrated, needsRewrite: true, legacyPresentation: legacyPresentationSnapshot(stored) };
}

async function readDatabaseSave(key = SAVE_KEY, store = STORE): Promise<LoadedSave | null> {
  const db = await openDatabase();
  let stored: unknown;
  try {
    stored = await new Promise<unknown>((resolve, reject) => {
      const request = db.transaction(store, 'readonly').objectStore(store).get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('No se pudo leer la partida guardada.'));
    });
  } finally {
    db.close();
  }
  return parseEnvelope(stored);
}

export async function loadGame(key = SAVE_KEY): Promise<LoadedGame | null> {
  await pendingWrite;
  let databaseSave: LoadedSave | null = null;
  let databaseError: unknown;
  const isActiveSlot = key === SAVE_KEY;
  try {
    if (isActiveSlot) {
      databaseSave = await readDatabaseSave(SAVE_KEY, STORE);
    } else {
      databaseSave = await readDatabaseSave(key, MUNDOS);
      if (!databaseSave) {
        const active = await readDatabaseSave(SAVE_KEY, STORE);
        if (active?.state.seed === key) databaseSave = active;
      }
    }
  } catch (error: unknown) {
    databaseError = error;
  }
  const emergencySave = isActiveSlot ? readEmergencyBackup() : null;
  if (!databaseSave && !emergencySave) {
    if (databaseError) throw databaseError;
    return null;
  }
  const chosen = emergencySave && (!databaseSave || emergencySave.savedAt > databaseSave.savedAt) ? emergencySave : databaseSave!;
  if (chosen.needsRewrite || chosen === emergencySave || !isActiveSlot) {
    try { await saveGame(chosen.state); } catch { /* The emergency snapshot still restores the game without IndexedDB. */ }
  }
  return { state: chosen.state, legacyPresentation: chosen.legacyPresentation };
}

export async function listSavedWorlds(): Promise<LocalWorldSummary[]> {
  await pendingWrite;
  const db = await openDatabase();
  let stored: unknown[];
  try {
    stored = await new Promise<unknown[]>((resolve, reject) => {
      const request = db.transaction(MUNDOS, 'readonly').objectStore(MUNDOS).getAll();
      request.onsuccess = () => resolve(request.result ?? []);
      request.onerror = () => reject(request.error ?? new Error('No se pudo leer la biblioteca de mundos.'));
    });
  } finally {
    db.close();
  }
  const worlds = new Map<string, LocalWorldSummary>();
  for (const entry of stored) {
    try {
      const parsed = parseEnvelope(entry);
      if (parsed) worlds.set(parsed.state.seed, summarizeWorld(parsed));
    } catch { /* Ignore an unreadable world entry without blocking the library. */ }
  }
  try {
    const active = await readDatabaseSave(SAVE_KEY, STORE);
    if (active && !worlds.has(active.state.seed)) worlds.set(active.state.seed, summarizeWorld(active));
  } catch { /* The active save is optional when the world library is readable. */ }
  return [...worlds.values()].sort((first, second) => second.savedAt - first.savedAt);
}

export async function deleteSavedWorld(key: string): Promise<void> {
  await pendingWrite;
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction([STORE, MUNDOS], 'readwrite');
      transaction.objectStore(MUNDOS).delete(key);
      const active = transaction.objectStore(STORE).get(SAVE_KEY);
      active.onsuccess = () => {
        const parsed = parseEnvelope(active.result);
        if (parsed?.state.seed === key) transaction.objectStore(STORE).delete(SAVE_KEY);
      };
      active.onerror = () => reject(active.error ?? new Error('No se pudo comprobar la partida activa.'));
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('No se pudo borrar el mundo.'));
      transaction.onabort = () => reject(transaction.error ?? new Error('Se canceló el borrado.'));
    });
  } finally {
    db.close();
  }
  const active = readEmergencyBackup();
  if (active?.state.seed === key) {
    try { if (typeof localStorage !== 'undefined') localStorage.removeItem(EMERGENCY_KEY); } catch { /* IndexedDB deletion is authoritative. */ }
  }
}

export async function deleteGame(): Promise<void> {
  await pendingWrite;
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction([STORE, MUNDOS], 'readwrite');
      const active = transaction.objectStore(STORE).get(SAVE_KEY);
      active.onsuccess = () => {
        const parsed = parseEnvelope(active.result);
        if (parsed) transaction.objectStore(MUNDOS).delete(parsed.state.seed);
        transaction.objectStore(STORE).delete(SAVE_KEY);
      };
      active.onerror = () => reject(active.error ?? new Error('No se pudo leer la partida activa.'));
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

export async function importGame(file: File): Promise<LoadedGame> {
  if (file.size > MAX_IMPORT_BYTES) throw new Error('El respaldo supera el límite de 8 MB.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text()) as unknown;
  } catch {
    throw new Error('El respaldo no contiene JSON válido.');
  }
  const legacyPresentation = legacyPresentationSnapshot(parsed);
  const state = migrateGameState(parsed);
  await saveGame(state);
  return { state, legacyPresentation };
}

export async function readSavedWorld(key: string): Promise<LoadedGame | null> {
  return loadGame(key);
}
