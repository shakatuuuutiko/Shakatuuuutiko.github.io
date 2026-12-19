import type { Environment, Item, ItemCategory } from '../engine/types';

/** Deterministic request used by the world simulation to create trade goods. */
export interface MarketItemRequest {
  seed: string | number;
  category: ItemCategory;
  environment: Environment;
  level: number;
  biomeId?: string;
}

/** Runtime capability that supplies procedural merchandise to NPC markets. */
export type MarketItemFactory = (request: MarketItemRequest) => Item;

export interface WorldSimulationPorts {
  generateMarketItem: MarketItemFactory;
}
