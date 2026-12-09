import { isScarAccessible } from '../engine/scars';
import type { WorldChunkState } from '../engine/types';
import { createRng, forkSeed } from '../engine/random';
import { calculateScarDissipationChance } from './simulation';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}

function withSummary(chunk: Omit<WorldChunkState, 'summary'>): WorldChunkState {
  const population = chunk.creatures.reduce((total, creature) => total + Math.max(0, creature.population), 0);
  const settlements = chunk.settlements;
  const averageStability = settlements.length
    ? settlements.reduce((total, settlement) => total + settlement.stability, 0) / settlements.length
    : 0;
  return {
    ...chunk,
    summary: {
      population,
      settlementCount: settlements.length,
      averageStability,
      activeScarCount: chunk.scars.filter(isScarAccessible).length,
    },
  };
}

export function createWorldChunkState(input: Omit<WorldChunkState, 'summary'>): WorldChunkState {
  return withSummary(input);
}

export function advanceInactiveWorldChunk(
  source: WorldChunkState,
  worldSeed: string,
  targetWorldTick: number,
  protectedScarIds: ReadonlySet<string> = new Set(),
): WorldChunkState {
  const elapsed = Math.max(0, Math.floor(targetWorldTick) - source.lastSimulatedWorldTick);
  if (elapsed === 0) return source;

  const creatures = source.creatures.map((creature) => {
    if (creature.population <= 0) return creature;
    const rng = createRng(forkSeed(worldSeed, `inactive-creature:${source.id}:${creature.id}:${source.lastSimulatedWorldTick}:${targetWorldTick}`));
    const reproduction = creature.reproduction === 'none' ? 0 : 0.034;
    const mortality = creature.aggression >= 7 ? 0.018 : 0.009;
    const expectedChange = elapsed * (reproduction - mortality);
    const noise = (rng() - 0.5) * Math.sqrt(elapsed) * 0.8;
    return { ...creature, population: clamp(Math.round(creature.population + expectedChange + noise), 0, 100_000) };
  });

  const settlements = source.settlements.map((settlement) => {
    const rng = createRng(forkSeed(worldSeed, `inactive-settlement:${source.id}:${settlement.id}:${source.lastSimulatedWorldTick}:${targetWorldTick}`));
    const productionPressure = settlement.production.length - settlement.consumption.length;
    const populationDrift = (settlement.stability - 50) * elapsed * 0.0004;
    const populationNoise = (rng() - 0.5) * Math.sqrt(elapsed) * 2;
    const population = clamp(Math.round(settlement.population + populationDrift + populationNoise), 0, 1_000_000_000);
    const stabilityNoise = (rng() - 0.5) * Math.min(8, Math.sqrt(elapsed) * 0.2);
    const stability = clamp(50 + (settlement.stability - 50) * Math.exp(-elapsed / 600) + stabilityNoise, 0, 100);
    const market = settlement.market.map((listing) => {
      const listingRng = createRng(forkSeed(worldSeed, `inactive-market:${source.id}:${settlement.id}:${listing.itemKey}:${source.lastSimulatedWorldTick}:${targetWorldTick}`));
      const drift = productionPressure * elapsed * 0.012 + (listingRng() - 0.5) * Math.sqrt(elapsed);
      return {
        ...listing,
        stock: clamp(Math.round(listing.stock + drift), 0, 100_000),
        supply: clamp(listing.supply + drift * 0.12, 0, 100_000),
        demand: clamp(listing.demand - drift * 0.08, 0, 100_000),
      };
    });
    return { ...settlement, population, stability, market };
  });

  const scars = source.scars.map((scar) => {
    if (!isScarAccessible(scar) || protectedScarIds.has(scar.id)) return scar;
    const age = Math.max(0, targetWorldTick - scar.createdAtTick);
    const perTickChance = calculateScarDissipationChance(scar.instability, age);
    const cumulativeChance = 1 - Math.pow(1 - perTickChance, elapsed);
    const rng = createRng(forkSeed(worldSeed, `inactive-scar:${source.id}:${scar.id}:${source.lastSimulatedWorldTick}:${targetWorldTick}`));
    return rng() < cumulativeChance
      ? { ...scar, state: 'disipada' as const, dissipatedAtTick: targetWorldTick }
      : scar;
  });

  return withSummary({
    ...source,
    lastSimulatedWorldTick: targetWorldTick,
    creatures,
    settlements,
    scars,
  });
}
