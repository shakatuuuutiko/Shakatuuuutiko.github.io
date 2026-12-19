import type { ActionOutcome, GameState } from '../engine/types';
import type { GameAction } from '../engine/actions';
import type { FieldActionPorts } from '../engine/fieldActionPorts';
import { performAction as resolveMechanicalAction } from '../engine/actions';
import {
  generateCreature,
  generateEncounter,
  generateFaction,
  generateLocation,
  generateMission,
  generateNpc,
  generateScar,
  generateSettlement,
} from '../generation/generators';
import { advanceProductionWorld } from './world';

export const productionFieldActionPorts: FieldActionPorts = {
  generateCreature,
  generateEncounter,
  generateFaction,
  generateLocation,
  generateMission,
  generateNpc,
  generateScar,
  generateSettlement,
  advanceWorld: advanceProductionWorld,
};

/** Application boundary: keeps the deterministic engine independent of field-action adapters. */
export function performGameAction(
  state: GameState,
  action: GameAction,
  ports: FieldActionPorts = productionFieldActionPorts,
): ActionOutcome {
  return resolveMechanicalAction(state, action, ports);
}
