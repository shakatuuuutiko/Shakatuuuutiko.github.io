import type { ActionOutcome } from '../engine/types';
import type { GameAction } from '../engine/actions';
import type { GameState } from '../engine/types';
import { getSupabaseClient, getSupabaseUrl } from './client';

import type { WorldThemeId } from '../engine/multiverse';

export interface WorldSummary {
  id: string;
  name: string;
  joinCode: string;
  version: number;
  createdAt: string;
  role: 'owner' | 'player';
  themeId?: WorldThemeId;
}

export interface CharacterSummary {
  id: string;
  name: string;
  profession: string;
  status: 'alive' | 'dead' | 'archived';
  diedAt: string | null;
  createdAt: string;
}

interface ApiResponse<T> {
  data: T;
}

async function request<T>(operation: string, fields: Record<string, unknown> = {}): Promise<T> {
  const supabase = getSupabaseClient();
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw new Error(`No se pudo leer la sesión: ${sessionError.message}`);
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) throw new Error('Inicia sesión para continuar.');

  const response = await fetch(`${getSupabaseUrl()}/functions/v1/world-api`, {
    method: 'POST',
    headers: {
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ operation, ...fields }),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const message = typeof payload === 'object' && payload !== null && 'error' in payload && typeof payload.error === 'string'
      ? payload.error
      : `El servicio respondió con HTTP ${response.status}.`;
    throw new Error(message);
  }
  if (typeof payload !== 'object' || payload === null || !('data' in payload)) {
    throw new Error('El servicio devolvió una respuesta inválida.');
  }
  return (payload as ApiResponse<T>).data;
}

export const listWorlds = () => request<WorldSummary[]>('list_worlds');
export const listCharacters = (worldId: string) => request<CharacterSummary[]>('list_characters', { worldId });
export const createWorld = (name: string, characterName: string, profession: string, themeId?: WorldThemeId) =>
  request<{ world: WorldSummary; character: CharacterSummary }>('create_world', { name, characterName, profession, themeId });
export const importLocalSave = (name: string, state: GameState) => {
  if (new TextEncoder().encode(JSON.stringify(state)).byteLength > 8 * 1024 * 1024) {
    throw new Error('El guardado supera el límite de importación de 8 MiB.');
  }
  return request<{ world: WorldSummary; character: CharacterSummary }>('import_local_save', { name, state });
};
export const joinWorld = (joinCode: string) => request<WorldSummary>('join_world', { joinCode });
export const createCharacter = (worldId: string, name: string, profession: string) =>
  request<CharacterSummary>('create_character', { worldId, name, profession });
export const loadCharacterGame = (worldId: string, characterId: string) =>
  request<{ state: GameState }>('load_game', { worldId, characterId });
export const performRemoteAction = (worldId: string, characterId: string, action: GameAction) =>
  request<ActionOutcome>('perform_action', { worldId, characterId, action });
export const heartbeat = (worldId: string, characterId: string) =>
  request<{ lastActiveAt: string }>('heartbeat', { worldId, characterId });

export function subscribeToWorld(worldId: string, characterId: string, onChange: () => void): () => void {
  const supabase = getSupabaseClient();
  const channel = supabase.channel(`world:${worldId}:character:${characterId}`)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'worlds', filter: `id=eq.${worldId}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'characters', filter: `id=eq.${characterId}` }, onChange)
    .subscribe();
  return () => { void supabase.removeChannel(channel); };
}
