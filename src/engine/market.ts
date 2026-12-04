import type { GameState, Location, MarketListing } from './types';

const MAX_MARKET_VALUE = 1_000_000;

export interface MarketRelationship {
  standing?: number;
  affiliated?: boolean;
  commerceRank?: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}

function priceRisk(location: Location): number {
  // Danger values are commonly authored on a 0–10 scale; tolerate 0–100 too.
  const danger = clamp(location.danger > 10 ? location.danger / 100 : location.danger / 10, 0, 1);
  return 1 + danger * 0.45;
}

export function getPlayerMarketRelationship(
  state: Pick<GameState, 'player' | 'factions'>,
  location: Location,
): MarketRelationship {
  const controller = state.factions.find((faction) => faction.name === location.factionControl);
  const commerceRank = state.player.skills
    .filter((skill) => skill.name.toLowerCase().includes('comercio'))
    .reduce((rank, skill) => Math.max(rank, skill.rank), 0);
  return {
    standing: controller ? state.player.factionStanding[controller.id] ?? 0 : 0,
    affiliated: controller ? state.player.memberFactionIds.includes(controller.id) : false,
    commerceRank,
  };
}

/** Returns a location-, control-, scarcity- and stock-adjusted integer market price. */
export function getMarketPrice(
  listing: MarketListing,
  location: Location,
  controlFactor?: number,
  relationship: MarketRelationship = {},
): number {
  const base = Math.max(0, Number.isFinite(listing.basePrice) ? listing.basePrice : 0);
  const supply = Math.max(0, Number.isFinite(listing.supply) ? listing.supply : 0);
  const demand = Math.max(0, Number.isFinite(listing.demand) ? listing.demand : 0);
  const stock = Math.max(0, Number.isFinite(listing.stock) ? listing.stock : 0);
  const balance = clamp((demand + 1) / (supply + 1), 0.35, 3.5);
  const stockPressure = stock <= 0 ? 1.55 : stock < 3 ? 1.3 : stock < 8 ? 1.12 : stock > 40 ? 0.9 : 1;
  const localControl = controlFactor === undefined
    ? (location.factionControl ? 0.8 : 0.35)
    : clamp(controlFactor, 0, 1);
  const territorialRisk = 1 + (1 - localControl) * 0.25;
  const eventImpact = clamp(listing.eventModifier ?? 1, 0.65, 1.8);
  const standing = clamp(relationship.standing ?? 0, -100, 100);
  const affiliation = relationship.affiliated ? 0.95 : 1;
  const commerce = 1 - clamp(relationship.commerceRank ?? 0, 0, 20) * 0.003;
  const reputation = 1 - standing * 0.001;
  return Math.round(clamp(
    base * balance * stockPressure * priceRisk(location) * territorialRisk * eventImpact * affiliation * commerce * reputation,
    0,
    MAX_MARKET_VALUE,
  ));
}
