import type { WorldAdvanceResult } from '../engine/fieldActionPorts';
import type { GameState } from '../engine/types';
import { applyMarketListingIdentity, generateCreature, generateItem } from '../generation/generators';
import type { WorldSimulationPorts } from '../world/ports';
import { advanceWorld } from '../world/simulation';

/** Application adapter: the only production bridge from world simulation to procedural generation. */
export const productionWorldSimulationPorts: WorldSimulationPorts = {
  generateMarketItem: ({ seed, category, environment, level, biomeId, listing }) => {
    const item = generateItem(seed, category, environment, level, biomeId);
    return listing ? applyMarketListingIdentity(item, listing) : item;
  },
  generateCreature: ({ seed, environment, locationId, biomeId }) =>
    generateCreature(seed, environment, locationId, biomeId),
};

/** Advances world time with the production merchandise factory. */
export function advanceProductionWorld(
  state: GameState,
  protectedScarIds?: ReadonlySet<string>,
): WorldAdvanceResult {
  return advanceWorld(state, protectedScarIds, productionWorldSimulationPorts);
}
