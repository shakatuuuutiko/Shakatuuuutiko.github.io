import { createClient } from 'npm:@supabase/supabase-js@2';
import type { GameState, WorldChunkState } from '../../../src/engine/types.ts';
import { advanceWorld } from '../../../src/world/simulation.ts';
import type { CharacterState } from '../shared/state.ts';
import { composeGameState, splitGameState, type WorldState } from '../shared/state.ts';

const MAX_HOURS_PER_WORLD_PER_RUN = 24;
const MAX_WORLDS_PER_RUN = 100;
const ACTIVE_CHUNK_PRESENCE_MILLISECONDS = 2 * 60 * 1000;

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing server environment variable ${name}.`);
  return value;
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return Response.json({ error: 'Method not allowed.' }, { status: 405 });
  const configuredSecret = requiredEnv('WORLD_CLOCK_SECRET');
  if (request.headers.get('x-world-clock-secret') !== configuredSecret) {
    return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  try {
    const client = createClient(requiredEnv('SUPABASE_URL'), requiredEnv('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const now = new Date();
    const { data: worlds, error: worldsError } = await client.from('worlds')
      .select('id,state,version,real_seconds_per_game_hour,last_simulated_at')
      .lt('last_simulated_at', now.toISOString())
      .order('last_simulated_at', { ascending: true })
      .limit(MAX_WORLDS_PER_RUN);
    if (worldsError) throw worldsError;

    let updatedWorlds = 0;
    let advancedHours = 0;
    for (const world of worlds ?? []) {
      const state = world.state as WorldState;
      const lastSimulatedAt = Date.parse(world.last_simulated_at);
      const interval = world.real_seconds_per_game_hour * 1000;
      const dueHours = Math.min(Math.floor((now.getTime() - lastSimulatedAt) / interval), MAX_HOURS_PER_WORLD_PER_RUN);
      if (dueHours < 1) continue;

      const { data: characters, error: characterError } = await client.from('characters')
        .select('state,status,active_chunk_id,last_active_at').eq('world_id', world.id);
      if (characterError) throw characterError;
      if (!characters?.length) continue;

      const storedCharacters = characters.map((entry) => ({ state: entry.state as CharacterState, status: entry.status }));
      const activeCharacters = storedCharacters.filter((entry) => entry.status === 'alive').map((entry) => entry.state);
      const activeSince = now.getTime() - ACTIVE_CHUNK_PRESENCE_MILLISECONDS;
      const activeChunkIds = [...new Set((characters ?? [])
        .filter((entry) => entry.status === 'alive' && entry.active_chunk_id && Date.parse(entry.last_active_at ?? '') >= activeSince)
        .map((entry) => entry.active_chunk_id as string))];
      const protectedScarIds = new Set(activeCharacters
        .map((character) => character.expedition?.scarId)
        .filter((scarId): scarId is string => Boolean(scarId)));
      const seedCharacter = storedCharacters[0]?.state;
      if (!seedCharacter) continue;

      const { data: storedChunks, error: chunkError } = activeChunkIds.length
        ? await client.from('world_chunks').select('state').eq('world_id', world.id).in('chunk_id', activeChunkIds)
        : { data: [], error: null };
      if (chunkError) throw chunkError;
      const activeChunks = (storedChunks ?? []).map((entry) => entry.state as WorldChunkState);
      const legacyState = state as WorldState & Partial<Pick<GameState, 'locations' | 'creatures' | 'npcs' | 'settlements' | 'scars'>>;
      const chunksForSimulation = activeChunks.length > 0 || !legacyState.locations?.length ? activeChunks : undefined;
      let simulated: GameState = composeGameState(state, seedCharacter, chunksForSimulation);
      for (let hour = 0; hour < dueHours; hour += 1) {
        simulated = advanceWorld(simulated, protectedScarIds).state;
      }
      const split = splitGameState(simulated, state.startLocationId);
      const { data: version, error: commitError } = await client.rpc('commit_world_clock_v2', {
        p_world_id: world.id,
        p_expected_version: world.version,
        p_world_state: split.world,
        p_last_simulated_at: new Date(lastSimulatedAt + dueHours * interval).toISOString(),
        p_chunks: split.chunks,
      });
      if (commitError) throw commitError;
      if (version !== null) {
        updatedWorlds += 1;
        advancedHours += dueHours;
      }
    }

    return Response.json({ updatedWorlds, advancedHours, cappedCatchUpHours: MAX_HOURS_PER_WORLD_PER_RUN });
  } catch (error) {
    console.error('advance-world failed', error);
    return Response.json({ error: 'World simulation could not be advanced.' }, { status: 500 });
  }
});
