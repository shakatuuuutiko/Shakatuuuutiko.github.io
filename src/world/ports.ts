import type { Creature, Environment, Item, ItemCategory } from '../engine/types';

/** Deterministic request used by the world simulation to create trade goods. */
export interface MarketItemRequest {
  seed: string | number;
  category: ItemCategory;
  environment: Environment;
  level: number;
  biomeId?: string;
}

/** Deterministic request used by the world simulation to repopulate local fauna. */
export interface CreatureRequest {
  seed: string | number;
  environment: Environment;
  locationId: string;
  biomeId?: string;
}

/** Runtime capability that supplies procedural merchandise to NPC markets. */
export type MarketItemFactory = (request: MarketItemRequest) => Item;

/** Runtime capability that supplies procedural animals to local habitats. */
export type CreatureFactory = (request: CreatureRequest) => Creature;

export interface WorldSimulationPorts {
  generateMarketItem: MarketItemFactory;
  generateCreature?: CreatureFactory;
}
