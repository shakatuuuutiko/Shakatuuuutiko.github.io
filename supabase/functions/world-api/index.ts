import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { createCharacter, professions } from '../../../src/engine/character.ts';
import type { GameAction } from '../../../src/engine/actions.ts';
import type { Character, GameState } from '../../../src/engine/types.ts';
import { performGameAction } from '../../../src/application/actions.ts';
import { createInitialWorld } from '../../../src/generation/generators.ts';
import { migrateGameState } from '../../../src/persistence/gameStateMigration.ts';
import { composeGameState, newCharacterState, splitGameState, type CharacterState, type WorldState } from '../shared/state.ts';

type JsonRecord = Record<string, unknown>;
const corsHeaders = {
  'Access-Control-Allow-Origin': Deno.env.get('APP_ORIGIN') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const MAX_ACTION_RETRIES = 3;

class RequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, label: string, maxLength: number): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.trim().length > maxLength) {
    throw new RequestError(`${label} no es válido.`, 400);
  }
  return value.trim();
}

function parseAction(value: unknown): GameAction {
  if (!isRecord(value) || typeof value.type !== 'string') throw new RequestError('La acción no es válida.', 400);
  const requiredText: Record<string, string[]> = {
    travel: ['locationId'], enterScar: ['scarId'], exploreScar: ['mode'], attack: ['targetId'],
    buy: ['itemKey'], sell: ['itemId'], craft: ['recipe'], repair: ['itemId'], modify: ['itemId'],
    dismantle: ['itemId'], installCyberware: [], equip: ['itemId'], useItem: ['itemId'],
    joinFaction: ['factionId'], foundOrganization: ['name'], interactNpc: ['npcId', 'approach'],
    learnSkill: ['name'], train: ['skillId'], acceptMission: ['missionId'], completeMission: ['missionId'],
    invalidCommand: ['text'], command: ['text'],
    wait: [], scout: [], scan: [], extract: [], forage: [],
  };
  const required = requiredText[value.type];
  if (!required) throw new RequestError('Ese tipo de acción no está permitido.', 400);
  for (const key of required) {
    if (typeof value[key] !== 'string' || (value[key] as string).length > 1000) {
      throw new RequestError(`Falta un valor válido para ${key}.`, 400);
    }
  }
  if (value.type === 'exploreScar' && !['survey', 'salvage', 'hunt'].includes(String(value.mode))) {
    throw new RequestError('El modo de exploración no es válido.', 400);
  }
  if (value.type === 'craft' && !['field_patch', 'ammo_pack', 'weapon_mod'].includes(String(value.recipe))) {
    throw new RequestError('La receta no es válida.', 400);
  }
  if (value.type === 'interactNpc' && !['conversar', 'negociar', 'presionar'].includes(String(value.approach))) {
    throw new RequestError('El enfoque de interacción no es válido.', 400);
  }
  if (value.quantity !== undefined && (typeof value.quantity !== 'number' || !Number.isInteger(value.quantity) || value.quantity < 1 || value.quantity > 1000)) {
    throw new RequestError('La cantidad solicitada no es válida.', 400);
  }
  return value as GameAction;
}

function requireEnvironment(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Falta la variable de servidor ${name}.`);
  return value;
}

function adminClient(): SupabaseClient {
  return createClient(requireEnvironment('SUPABASE_URL'), requireEnvironment('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function authenticatedUser(request: Request): Promise<{ id: string; client: SupabaseClient }> {
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) throw new RequestError('Inicia sesión para continuar.', 401);
  const token = authorization.slice('Bearer '.length);
  const authClient = createClient(requireEnvironment('SUPABASE_URL'), requireEnvironment('SUPABASE_ANON_KEY'), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data.user) throw new RequestError('La sesión no es válida o ha caducado.', 401);
  return { id: data.user.id, client: adminClient() };
}

async function assertMembership(client: SupabaseClient, worldId: string, userId: string): Promise<void> {
  const { data, error } = await client.from('world_members').select('world_id')
    .eq('world_id', worldId).eq('user_id', userId).maybeSingle();
  if (error) throw error;
  if (!data) throw new RequestError('No perteneces a ese mundo.', 403);
}

async function getWorld(client: SupabaseClient, worldId: string): Promise<JsonRecord> {
  const { data, error } = await client.from('worlds').select('id,name,join_code,seed,state,version,real_seconds_per_game_hour,last_simulated_at,created_at')
    .eq('id', worldId).maybeSingle();
  if (error) throw error;
  if (!data) throw new RequestError('No se encontró ese mundo.', 404);
  return data as JsonRecord;
}

async function getCharacter(client: SupabaseClient, worldId: string, characterId: string, userId: string): Promise<JsonRecord> {
  const { data, error } = await client.from('characters')
    .select('id,name,profession,state,status,died_at,created_at')
    .eq('id', characterId).eq('world_id', worldId).eq('owner_id', userId).maybeSingle();
  if (error) throw error;
  if (!data) throw new RequestError('No se encontró un personaje tuyo en ese mundo.', 404);
  return data as JsonRecord;
}

function summaryWorld(world: JsonRecord, role: 'owner' | 'player'): JsonRecord {
  return {
    id: world.id,
    name: world.name,
    joinCode: world.join_code,
    version: world.version,
    createdAt: world.created_at,
    role,
  };
}

async function handleOperation(body: JsonRecord, userId: string, client: SupabaseClient): Promise<unknown> {
  const operation = text(body.operation, 'La operación', 40);

  if (operation === 'list_worlds') {
    const { data: memberships, error: membershipError } = await client.from('world_members')
      .select('world_id,role').eq('user_id', userId);
    if (membershipError) throw membershipError;
    const worldIds = (memberships ?? []).map((entry) => entry.world_id);
    if (worldIds.length === 0) return [];
    const { data: worlds, error } = await client.from('worlds')
      .select('id,name,join_code,version,created_at').in('id', worldIds).order('created_at', { ascending: true });
    if (error) throw error;
    return (worlds ?? []).map((world) => summaryWorld(world, memberships?.find((entry) => entry.world_id === world.id)?.role ?? 'player'));
  }

  if (operation === 'create_world') {
    const name = text(body.name, 'El nombre del mundo', 64);
    const characterName = text(body.characterName, 'El nombre del personaje', 48);
    const profession = text(body.profession, 'La profesión', 64);
    if (!professions.includes(profession)) throw new RequestError('La profesión no existe.', 400);
    const worldId = crypto.randomUUID();
    const seed = `world-${crypto.randomUUID()}`;
    const character = createCharacter(characterName, profession, `${seed}:${userId}:${worldId}`);
    const state = createInitialWorld(seed, character);
    const characterId = crypto.randomUUID();
    const joinCode = crypto.randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase();
    const startLocationId = state.currentLocationId;
    const split = splitGameState(state, startLocationId);
    const { error } = await client.rpc('create_world_bundle', {
      p_world_id: worldId,
      p_owner_id: userId,
      p_name: name,
      p_join_code: joinCode,
      p_seed: seed,
      p_world_state: split.world,
      p_character_id: characterId,
      p_character_name: character.name,
      p_profession: profession,
      p_character_state: split.character,
      p_real_seconds_per_game_hour: 300,
    });
    if (error) throw error;
    const { data: createdWorld, error: worldError } = await client.from('worlds').select('*').eq('id', worldId).single();
    if (worldError) throw worldError;
    return {
      world: summaryWorld(createdWorld, 'owner'),
      character: { id: characterId, name: character.name, profession, status: 'alive', diedAt: null, createdAt: new Date().toISOString() },
    };
  }

  if (operation === 'import_local_save') {
    const name = text(body.name, 'El nombre del mundo', 64);
    let state: GameState;
    try {
      state = migrateGameState(body.state);
    } catch (error) {
      throw new RequestError(error instanceof Error ? `El guardado no es válido: ${error.message}` : 'El guardado no es válido.', 400);
    }
    if (!professions.includes(state.player.profession)) throw new RequestError('La profesión del personaje importado no existe.', 400);
    text(state.player.name, 'El nombre del personaje importado', 48);
    const worldId = crypto.randomUUID();
    const characterId = crypto.randomUUID();
    const joinCode = crypto.randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase();
    const dead = state.player.health <= 0;
    const split = splitGameState(state, state.currentLocationId);
    const { error } = await client.rpc('create_world_bundle', {
      p_world_id: worldId,
      p_owner_id: userId,
      p_name: name,
      p_join_code: joinCode,
      p_seed: state.seed,
      p_world_state: split.world,
      p_character_id: characterId,
      p_character_name: state.player.name,
      p_profession: state.player.profession,
      p_character_state: split.character,
      p_character_status: dead ? 'dead' : 'alive',
      p_died_at: dead ? new Date().toISOString() : null,
      p_real_seconds_per_game_hour: 300,
    });
    if (error) throw error;
    const { data: world, error: worldError } = await client.from('worlds').select('*').eq('id', worldId).single();
    if (worldError) throw worldError;
    return {
      world: summaryWorld(world, 'owner'),
      character: {
        id: characterId, name: state.player.name, profession: state.player.profession,
        status: dead ? 'dead' : 'alive', diedAt: dead ? new Date().toISOString() : null, createdAt: new Date().toISOString(),
      },
    };
  }

  if (operation === 'join_world') {
    const joinCode = text(body.joinCode, 'El código de acceso', 8).toUpperCase();
    if (joinCode.length !== 8) throw new RequestError('El código de acceso debe tener 8 caracteres.', 400);
    const { data: world, error: worldError } = await client.from('worlds')
      .select('id,name,join_code,version,created_at').eq('join_code', joinCode).maybeSingle();
    if (worldError) throw worldError;
    if (!world) throw new RequestError('No existe un mundo con ese código.', 404);
    const { error } = await client.from('world_members').upsert({ world_id: world.id, user_id: userId, role: 'player' }, { onConflict: 'world_id,user_id', ignoreDuplicates: true });
    if (error) throw error;
    return summaryWorld(world, 'player');
  }

  if (operation === 'list_characters') {
    const worldId = text(body.worldId, 'El mundo', 64);
    await assertMembership(client, worldId, userId);
    const { data, error } = await client.from('characters')
      .select('id,name,profession,status,died_at,created_at')
      .eq('world_id', worldId).eq('owner_id', userId).order('created_at', { ascending: true });
    if (error) throw error;
    return (data ?? []).map((character) => ({
      id: character.id, name: character.name, profession: character.profession, status: character.status,
      diedAt: character.died_at, createdAt: character.created_at,
    }));
  }

  if (operation === 'create_character') {
    const worldId = text(body.worldId, 'El mundo', 64);
    const name = text(body.name, 'El nombre del personaje', 48);
    const profession = text(body.profession, 'La profesión', 64);
    if (!professions.includes(profession)) throw new RequestError('La profesión no existe.', 400);
    await assertMembership(client, worldId, userId);
    const world = await getWorld(client, worldId);
    const worldState = world.state as WorldState;
    const characterSeed = `${world.seed}:${userId}:${crypto.randomUUID()}`;
    const player: Character = createCharacter(name, profession, characterSeed);
    const characterState = newCharacterState(player, worldState.startLocationId, worldState);
    const characterId = crypto.randomUUID();
    const { error } = await client.from('characters').insert({
      id: characterId, world_id: worldId, owner_id: userId, name: player.name, profession, state: characterState,
    });
    if (error?.code === '23514') throw new RequestError('Ya tienes 3 personajes vivos en este mundo. Archiva uno antes de crear otro.', 409);
    if (error) throw error;
    return { id: characterId, name: player.name, profession, status: 'alive', diedAt: null, createdAt: new Date().toISOString() };
  }

  if (operation === 'load_game') {
    const worldId = text(body.worldId, 'El mundo', 64);
    const characterId = text(body.characterId, 'El personaje', 64);
    await assertMembership(client, worldId, userId);
    const [world, character] = await Promise.all([
      getWorld(client, worldId),
      getCharacter(client, worldId, characterId, userId),
    ]);
    if (character.status !== 'alive') throw new RequestError('Este personaje no está vivo. Puedes crear otro desde el selector.', 409);
    return { state: composeGameState(world.state as WorldState, character.state as CharacterState) };
  }

  if (operation === 'perform_action') {
    const worldId = text(body.worldId, 'El mundo', 64);
    const characterId = text(body.characterId, 'El personaje', 64);
    const action = parseAction(body.action);
    await assertMembership(client, worldId, userId);

    for (let attempt = 0; attempt < MAX_ACTION_RETRIES; attempt += 1) {
      const [world, character] = await Promise.all([
        getWorld(client, worldId),
        getCharacter(client, worldId, characterId, userId),
      ]);
      if (character.status !== 'alive') throw new RequestError('Este personaje ya no puede actuar.', 409);
      const state = composeGameState(world.state as WorldState, character.state as CharacterState);
      const outcome = performGameAction(state, action);
      if (outcome.state.actionCount === state.actionCount) return outcome;
      const split = splitGameState(outcome.state, (world.state as WorldState).startLocationId);
      const { data: version, error } = await client.rpc('commit_character_action', {
        p_world_id: worldId,
        p_character_id: characterId,
        p_owner_id: userId,
        p_expected_version: world.version,
        p_world_state: split.world,
        p_character_state: split.character,
      });
      if (error) throw error;
      if (version !== null) return outcome;
    }
    throw new RequestError('El mundo cambió mientras se resolvía tu acción. Vuelve a intentarlo.', 409);
  }

  throw new RequestError('La operación solicitada no existe.', 400);
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return Response.json({ error: 'Método no permitido.' }, { status: 405, headers: corsHeaders });

  try {
    const parsed: unknown = await request.json();
    if (!isRecord(parsed)) throw new RequestError('El cuerpo de la solicitud no es válido.', 400);
    const user = await authenticatedUser(request);
    const data = await handleOperation(parsed, user.id, user.client);
    return Response.json({ data }, { headers: corsHeaders });
  } catch (error) {
    const status = error instanceof RequestError ? error.status : 500;
    if (status >= 500) console.error('world-api operation failed', error);
    const message = error instanceof RequestError ? error.message : 'No se pudo completar la operación del mundo.';
    return Response.json({ error: message }, { status, headers: corsHeaders });
  }
});
