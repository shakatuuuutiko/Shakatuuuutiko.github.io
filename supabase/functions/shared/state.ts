import type { Character, GameState } from '../../../src/engine/types.ts';

export type WorldState = Omit<GameState, 'tick' | 'actionCount' | 'player' | 'currentLocationId' | 'expedition' | 'journal' | 'discoveries' | 'knownCreatureIds'> & {
  startLocationId: string;
};

export type CharacterState = Pick<GameState, 'player' | 'currentLocationId' | 'expedition' | 'journal' | 'discoveries' | 'knownCreatureIds' | 'actionCount'>;

export function splitGameState(state: GameState, startLocationId: string): { world: WorldState; character: CharacterState } {
  const { tick: _tick, actionCount, player, currentLocationId, expedition, journal, discoveries, knownCreatureIds, ...shared } = state;
  return {
    world: { ...shared, startLocationId },
    character: { actionCount, player, currentLocationId, expedition, journal, discoveries, knownCreatureIds },
  };
}

export function composeGameState(world: WorldState, character: CharacterState): GameState {
  const { startLocationId: _startLocationId, ...shared } = world;
  return {
    ...shared,
    tick: shared.worldTick + character.actionCount,
    ...character,
  };
}

export function newCharacterState(
  player: Character,
  currentLocationId: string,
  world: WorldState,
): CharacterState {
  return {
    actionCount: 0,
    player,
    currentLocationId,
    journal: [{
      id: `opening-${crypto.randomUUID()}`,
      tick: world.worldTick,
      timeLabel: `Día ${world.day} · ${String(world.hour).padStart(2, '0')}:00`,
      kind: 'narracion',
      text: `${player.name} inicia una nueva vida en este mundo compartido.`,
      tags: ['Inicio de personaje'],
    }],
    discoveries: [],
    knownCreatureIds: [],
  };
}
