import type {
  Creature,
  Faction,
  GameState,
  Location,
  MarketListing,
  Npc,
  Scar,
  Settlement,
  WorldEvent,
} from '../engine/types';
import { createRng, forkSeed } from '../engine/random';
import { generateItem } from '../generation/generators';
import { getCreatureArchetypes } from '../generation/catalogs';
import { canonicalEconomyKey } from '../generation/datasets';
import { isScarAccessible } from '../engine/scars';

const MAX_EVENT_HISTORY = 100;
const MAX_MARKET_VALUE = 1_000_000;
const SCAR_DISSIPATION_GRACE_TICKS = 2;
const SCAR_DISSIPATION_BASE_CHANCE = 0.025;
const SCAR_DISSIPATION_INSTABILITY_FACTOR = 0.055;
const SCAR_DISSIPATION_AGE_FACTOR = 0.0012;
const SCAR_DISSIPATION_MAX_CHANCE = 0.22;

export function calculateScarDissipationChance(instability: number, ageTicks: number): number {
  const age = Math.max(0, Math.floor(Number.isFinite(ageTicks) ? ageTicks : 0));
  if (age < SCAR_DISSIPATION_GRACE_TICKS) return 0;
  const instabilityPressure = clamp(instability, 0, 100) / 100;
  return Math.min(
    SCAR_DISSIPATION_MAX_CHANCE,
    SCAR_DISSIPATION_BASE_CHANCE + instabilityPressure * SCAR_DISSIPATION_INSTABILITY_FACTOR + age * SCAR_DISSIPATION_AGE_FACTOR,
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}

function chance(rng: () => number, probability: number): boolean {
  return rng() < probability;
}

function normalized(value: string): string {
  return value.trim().toLowerCase();
}

function matchesListing(name: string, listing: MarketListing): boolean {
  const resource = canonicalEconomyKey(name);
  return resource.length > 0 && [listing.itemKey, listing.label].some((candidate) => canonicalEconomyKey(candidate) === resource);
}

function emitEvent(
  events: WorldEvent[],
  tick: number,
  kind: WorldEvent['kind'],
  title: string,
  description: string,
  locationId?: string,
): void {
  const event: WorldEvent = {
    id: `world-${tick}-${kind}-${events.length}`,
    tick,
    title,
    description,
    kind,
    ...(locationId ? { locationId } : {}),
  };
  events.push(event);
}

function advanceScars(
  scars: readonly Scar[],
  seed: string,
  tick: number,
  expeditionScarId: string | undefined,
  events: WorldEvent[],
): Scar[] {
  return scars.map((scar) => {
    if (!isScarAccessible(scar) || scar.id === expeditionScarId) return scar;
    const age = Math.max(0, tick - scar.createdAtTick);
    const chanceThisTick = calculateScarDissipationChance(scar.instability, age);
    if (chanceThisTick <= 0) return scar;
    const rng = createRng(forkSeed(seed, `scar-dissipation:${scar.id}:${tick}`));
    if (!chance(rng, chanceThisTick)) return scar;
    emitEvent(
      events,
      tick,
      'cicatriz',
      'Disipación de Cicatriz',
      `${scar.name} pierde su vínculo con el territorio y deja de ser cruzable. La lectura y sus consecuencias quedan en el registro.`,
      scar.originLocationId,
    );
    return { ...scar, state: 'disipada', dissipatedAtTick: tick };
  });
}

function priceRisk(location: Location): number {
  // Danger values are commonly authored on a 0–10 scale; tolerate 0–100 too.
  const danger = clamp(location.danger > 10 ? location.danger / 100 : location.danger / 10, 0, 1);
  return 1 + danger * 0.45;
}

export interface MarketRelationship {
  standing?: number;
  affiliated?: boolean;
  commerceRank?: number;
}

export function getPlayerMarketRelationship(state: Pick<GameState, 'player' | 'factions'>, location: Location): MarketRelationship {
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
  return Math.round(clamp(base * balance * stockPressure * priceRisk(location) * territorialRisk * eventImpact * affiliation * commerce * reputation, 0, MAX_MARKET_VALUE));
}

function factionActivity(kind: Faction['kind'], roll: number): string {
  const activities: Record<Faction['kind'], string[]> = {
    corporacion: ['asegura rutas de suministro', 'recalibra sus contratos', 'consolida activos en la región'],
    militar: ['refuerza puestos de vigilancia', 'redistribuye patrullas', 'audita sus reservas'],
    sindicato: ['negocia derechos de paso', 'reorganiza una ruta de contrabando', 'reparte recursos entre células'],
    cazadores: ['rastrea señales de criaturas', 'prepara una expedición', 'comparte informes de campo'],
    comunidad: ['repara infraestructura común', 'organiza el reparto de víveres', 'refuerza defensas locales'],
    ciencia: ['analiza lecturas de anomalía', 'calibra instrumentos', 'comparte muestras entre laboratorios'],
    portal: ['estudia una fluctuación dimensional', 'estabiliza un perímetro', 'registra cambios en la Cicatriz'],
  };
  const options = activities[kind];
  return options[Math.floor(roll * options.length)] ?? options[0];
}

function advanceFactions(
  factions: readonly Faction[],
  tick: number,
  rng: () => number,
  events: WorldEvent[],
): Faction[] {
  const next = factions.map((faction) => {
    const resourceBias = faction.kind === 'corporacion' || faction.kind === 'sindicato' ? 0.12 : 0.04;
    const resourceDelta = rng() < 0.28 + resourceBias ? 1 : rng() < 0.16 ? -1 : 0;
    const resources = Math.max(0, faction.resources + resourceDelta);
    const influenceDrift = rng() < 0.12 ? 1 : rng() < 0.08 ? -1 : 0;
    const influence = clamp(faction.influence + influenceDrift + (resources > faction.resources && rng() < 0.08 ? 1 : 0), 0, 100);
    const activity = chance(rng, 0.16) ? factionActivity(faction.kind, rng()) : faction.activity;
    return {
      ...faction,
      resources,
      influence,
      activity,
      relations: { ...faction.relations },
    };
  });

  // Small, symmetric diplomatic shifts happen occasionally rather than every tick.
  if (next.length > 1 && chance(rng, 0.07)) {
    const firstIndex = Math.floor(rng() * next.length);
    let secondIndex = Math.floor(rng() * (next.length - 1));
    if (secondIndex >= firstIndex) secondIndex += 1;
    const first = next[firstIndex];
    const second = next[secondIndex];
    const delta = rng() < 0.62 ? 1 : -1;
    first.relations[second.id] = clamp((first.relations[second.id] ?? 0) + delta, -100, 100);
    second.relations[first.id] = clamp((second.relations[first.id] ?? 0) + delta, -100, 100);
    if (chance(rng, 0.18)) {
      emitEvent(events, tick, 'faccion', 'Movimiento entre facciones', `${first.name} y ${second.name} ajustan discretamente su relación en la región.`);
    }
  }

  for (let index = 0; index < next.length; index += 1) {
    const current = next[index];
    const previous = factions[index];
    if (current.activity !== previous.activity && chance(rng, 0.11)) {
      const locationId = current.territoryIds[0];
      emitEvent(events, tick, 'faccion', `${current.name}: actividad detectada`, current.activity, locationId);
    }
  }
  return next;
}

function resourceFlow(
  settlement: Settlement,
  rng: () => number,
): { resources: Record<string, number>; production: Record<string, number>; consumption: Record<string, number> } {
  const resources = { ...settlement.resources };
  const production: Record<string, number> = {};
  const consumption: Record<string, number> = {};
  const productionNames = [...new Set(settlement.production.map(normalized).filter(Boolean))];
  const consumptionNames = [...new Set(settlement.consumption.map(normalized).filter(Boolean))];

  for (const name of productionNames) {
    const quantity = 1 + Math.floor(rng() * 2);
    production[name] = quantity;
    resources[name] = Math.max(0, (resources[name] ?? 0) + quantity);
  }
  for (const name of consumptionNames) {
    const quantity = Math.min(resources[name] ?? 0, 1 + Math.floor(rng() * 2));
    consumption[name] = quantity;
    resources[name] = Math.max(0, (resources[name] ?? 0) - quantity);
  }
  return { resources, production, consumption };
}

function advanceSettlements(
  settlements: readonly Settlement[],
  locations: readonly Location[],
  tick: number,
  rng: () => number,
  events: WorldEvent[],
): Settlement[] {
  const byLocation = new Map(locations.map((location) => [location.id, location]));
  return settlements.map((settlement) => {
    const flows = resourceFlow(settlement, rng);
    let shortage = 0;
    let surplus = 0;
    const market = settlement.market.map((listing) => {
      const production = Object.entries(flows.production)
        .filter(([name]) => matchesListing(name, listing))
        .reduce((sum, [, amount]) => sum + amount, 0);
      const consumption = Object.entries(flows.consumption)
        .filter(([name]) => matchesListing(name, listing))
        .reduce((sum, [, amount]) => sum + amount, 0);
      const stock = Math.max(0, Math.min(100_000, listing.stock + production - consumption));
      const supply = Math.max(0, Math.min(100_000, listing.supply * 0.99 + production * 0.3 - consumption * 0.15));
      const populationDemand = (listing.category === 'consumible' || listing.category === 'recurso') && settlement.population > 0
        ? Math.min(2, Math.floor(settlement.population / 500))
        : 0;
      const demand = Math.max(0, Math.min(100_000, listing.demand * 0.99 + consumption * 0.3 + populationDemand * 0.12 - production * 0.1));
      if (consumption > production && stock < 5) shortage += 1;
      if (production > consumption && stock > 10) surplus += 1;
      const eventPressure = consumption > production && stock < 5 ? 0.12 : production > consumption && stock > 10 ? -0.08 : 0;
      const eventModifier = clamp(1 + ((listing.eventModifier ?? 1) - 1) * 0.88 + eventPressure, 0.65, 1.8);
      return { ...listing, supply, demand, stock, eventModifier };
    });

    let population = Math.max(0, settlement.population);
    if (settlement.stability >= 55 && chance(rng, 0.035)) population += 1;
    else if (settlement.stability < 35 && population > 0 && chance(rng, 0.025)) population -= 1;
    const demographics = { ...(settlement.demographics ?? {}) };
    if (population > settlement.population) demographics.habitantes = (demographics.habitantes ?? 0) + 1;
    else if (population < settlement.population && (demographics.habitantes ?? 0) > 0) demographics.habitantes -= 1;

    let stability = clamp(settlement.stability + (surplus > shortage ? 0.12 : shortage > 0 ? -0.22 : 0), 0, 100);
    // Settlement order trends toward a viable middle without resetting past consequences.
    stability += (50 - stability) * 0.002;
    stability = clamp(stability, 0, 100);

    if (chance(rng, 0.025) && (shortage > 0 || surplus > 0)) {
      const location = byLocation.get(settlement.locationId);
      const stressed = shortage > 0;
      emitEvent(
        events,
        tick,
        stressed ? 'mercado' : 'asentamiento',
        stressed ? 'Escasez en el mercado local' : 'Intercambio en el asentamiento',
        stressed
          ? `Las reservas de ${settlement.name} se ajustan a la baja; los precios locales reflejan la escasez.`
          : `La producción sostiene el intercambio en ${settlement.name}; aumenta la disponibilidad de algunos bienes.`,
        location?.id ?? settlement.locationId,
      );
    }
    return { ...settlement, population, demographics, stability, resources: flows.resources, market };
  });
}

function advanceCreatures(
  creatures: readonly Creature[],
  locations: readonly Location[],
  scars: GameState['scars'],
  tick: number,
  rng: () => number,
  events: WorldEvent[],
): Creature[] {
  type Habitat = { id: string; name: string; environment: Creature['environment']; biomeId?: string; biomeName?: string; danger: number; connections: string[] };
  const byId = new Map(locations.map((location) => [location.id, location]));
  const closedScarIds = new Set(scars.filter((scar) => !isScarAccessible(scar)).map((scar) => scar.id));
  const habitats = new Map<string, Habitat>(locations.map((location) => [location.id, {
    id: location.id, name: location.name, environment: location.environment, biomeId: location.biomeId,
    biomeName: location.biomeName, danger: location.danger, connections: [...location.connections],
  }]));
  for (const scar of scars) {
    if (!isScarAccessible(scar)) continue;
    const connections = scar.originLocationId && habitats.has(scar.originLocationId) ? [scar.originLocationId] : [];
    habitats.set(scar.id, {
      id: scar.id, name: scar.name, environment: scar.environment, biomeId: scar.biomeId,
      biomeName: scar.biomeName, danger: scar.instability / 10, connections,
    });
    const origin = scar.originLocationId ? habitats.get(scar.originLocationId) : undefined;
    if (origin && !origin.connections.includes(scar.id)) origin.connections.push(scar.id);
  }
  const next = creatures.map((creature) => {
    const population = Math.max(0, creature.population);
    if (closedScarIds.has(creature.locationId)) return { ...creature, preySpecies: [...(creature.preySpecies ?? [])] };
    const habitat = habitats.get(creature.locationId);
    const habitatFit = habitat?.environment === creature.environment
      && (!habitat.biomeId || !creature.biomeId || habitat.biomeId === creature.biomeId);
    let delta = 0;
    if (population > 0 && creature.reproduction !== 'none' && chance(rng, habitatFit ? 0.075 : 0.035)) delta = 1;
    else if (population > 0 && chance(rng, creature.aggression > 7 ? 0.075 : 0.045)) delta = -1;
    return { ...creature, population: clamp(population + delta, 0, 100_000), preySpecies: [...(creature.preySpecies ?? [])] };
  });

  // Local food webs are tied to co-located, compatible species instead of a fixed encounter list.
  for (let predatorIndex = 0; predatorIndex < next.length; predatorIndex += 1) {
    const predator = next[predatorIndex];
    if (!predator || !habitats.has(predator.locationId) || (predator.foodChain !== 'depredador' && predator.foodChain !== 'apex') || predator.population <= 0 || !chance(rng, 0.08)) continue;
    const preferred = new Set(predator.preySpecies ?? []);
    const preyIndex = next.findIndex((candidate, index) => index !== predatorIndex
      && candidate.locationId === predator.locationId
      && candidate.population > 0
      && (preferred.has(candidate.species) || (preferred.size === 0 && candidate.threat < predator.threat && candidate.category !== 'máquina')));
    if (preyIndex < 0) continue;
    const prey = next[preyIndex];
    next[preyIndex] = { ...prey, population: Math.max(0, prey.population - 1) };
    if (predator.reproduction !== 'none' && chance(rng, 0.18)) {
      next[predatorIndex] = { ...predator, population: clamp(predator.population + 1, 0, 100_000) };
    }
    if (chance(rng, 0.35)) {
      const location = byId.get(predator.locationId);
      emitEvent(events, tick, 'ecologia', 'Interacción trófica registrada', `${predator.name} reduce la población local de ${prey.name}; la relación depredador-presa altera el equilibrio del sector.`, location?.id);
    }
  }

  // A group moves as one population; compatible groups merge, so migration never creates an unbounded entity trail.
  const migrationPressure = next.length ? next.reduce((sum, creature) => sum + (creature.migrationTendency ?? 0), 0) / next.length : 0;
  if (!chance(rng, 0.025 + migrationPressure * 0.009) || habitats.size === 0) return next;
  const offset = Math.floor(rng() * Math.max(1, next.length));
  for (let step = 0; step < next.length; step += 1) {
    const index = (offset + step) % next.length;
    const creature = next[index];
    if (!creature || creature.population < 6) continue;
    const source = habitats.get(creature.locationId);
    if (!source || source.connections.length === 0) continue;
    const destinations = source.connections
      .map((id) => habitats.get(id))
      .filter((candidate): candidate is Habitat => Boolean(candidate))
      .filter((candidate) => candidate.id !== source.id && candidate.danger <= source.danger + 2)
      .filter((candidate) => getCreatureArchetypes(candidate.environment, candidate.biomeId)
        .some((profile) => profile.id === creature.archetypeId || profile.species === creature.species))
      .sort((a, b) => Number(b.environment === creature.environment && b.biomeId === creature.biomeId) - Number(a.environment === creature.environment && a.biomeId === creature.biomeId));
    if (destinations.length === 0) continue;
    const destination = destinations[Math.floor(rng() * destinations.length)];
    if (!destination) continue;
    const destinationGroupIndex = next.findIndex((candidate, candidateIndex) => candidateIndex !== index
      && candidate.locationId === destination.id
      && (candidate.archetypeId && creature.archetypeId
        ? candidate.archetypeId === creature.archetypeId
        : candidate.species === creature.species));
    const movedPopulation = creature.population;
    if (destinationGroupIndex >= 0) {
      const existing = next[destinationGroupIndex]!;
      next[destinationGroupIndex] = { ...existing, population: existing.population + movedPopulation };
      next.splice(index, 1);
    } else {
      next[index] = {
        ...creature, locationId: destination.id, territory: destination.id,
        environment: destination.environment, biomeId: destination.biomeId, biomeName: destination.biomeName,
      };
    }
    if (chance(rng, 0.5)) {
      emitEvent(events, tick, 'ecologia', 'Migración detectada', `${movedPopulation} ${creature.name} se desplazan desde ${source.name} hacia ${destination.name}${destination.biomeName ? ` · bioma ${destination.biomeName}` : ''}.`, destination.id);
    }
    break;
  }
  return next;
}

function advanceNpcMarkets(
  npcs: readonly Npc[],
  settlements: Settlement[],
  locations: readonly Location[],
  tick: number,
  rng: () => number,
  events: WorldEvent[],
): Npc[] {
  const locationById = new Map(locations.map((location) => [location.id, location]));
  return npcs.map((source) => {
    const npc = { ...source, inventory: source.inventory.map((item) => ({ ...item, stats: { ...item.stats }, properties: [...item.properties] })) };
    const origin = locationById.get(npc.locationId);
    if (origin && origin.connections.length > 0 && chance(rng, 0.018)) {
      const route = origin.connections.map((id) => locationById.get(id)).find((candidate): candidate is Location => Boolean(candidate));
      if (route) {
        npc.locationId = route.id;
        if (chance(rng, 0.3)) emitEvent(events, tick, 'asentamiento', 'Contacto en tránsito', `${npc.name}, ${npc.role}, cambia de ruta hacia ${route.name}.`, route.id);
      }
    }
    const settlement = settlements.find((candidate) => candidate.locationId === npc.locationId);
    const location = locationById.get(npc.locationId);
    if (!settlement || !location || !chance(rng, 0.13) || settlement.market.length === 0) return npc;
    const listing = settlement.market[Math.floor(rng() * settlement.market.length)];
    if (!listing) return npc;
    const buy = rng() < 0.58;
    if (buy && listing.stock > 0) {
      const price = getMarketPrice(listing, location);
      if (npc.credits < price) return npc;
      listing.stock = Math.max(0, listing.stock - 1);
      listing.demand += 0.25;
      npc.credits -= price;
      const existing = npc.inventory.find((item) => item.subtype === listing.itemKey);
      if (existing) existing.quantity += 1;
      else {
        const category = listing.category === 'recurso' ? 'material' : listing.category;
        const item = generateItem(forkSeed(npc.seed, `trade:${tick}:${listing.itemKey}`), category, location.environment, 1, location.biomeId);
        item.name = listing.label;
        item.subtype = listing.itemKey;
        item.value = price;
        npc.inventory.push(item);
      }
      if (chance(rng, 0.24)) emitEvent(events, tick, 'mercado', 'Compra de un comerciante', `${npc.name} adquiere ${listing.label} en ${settlement.name}; el stock disponible disminuye.`, location.id);
      return npc;
    }
    const stockItem = npc.inventory.find((item) => item.quantity > 0);
    if (!stockItem) return npc;
    const target = settlement.market.find((candidate) => candidate.itemKey === stockItem.subtype) ?? settlement.market.find((candidate) => candidate.category === stockItem.category);
    if (!target) return npc;
    const price = Math.max(1, Math.floor(getMarketPrice(target, location) * 0.65));
    target.stock += 1;
    target.supply += 0.2;
    npc.credits += price;
    npc.inventory = npc.inventory.flatMap((item) => item.id !== stockItem.id ? [item] : item.quantity > 1 ? [{ ...item, quantity: item.quantity - 1 }] : []);
    if (chance(rng, 0.24)) emitEvent(events, tick, 'mercado', 'Venta de un comerciante', `${npc.name} aporta ${target.label} a ${settlement.name}; la oferta local sube.`, location.id);
    return npc;
  });
}

function advanceFactionMarkets(
  factions: readonly Faction[],
  settlements: Settlement[],
  tick: number,
  rng: () => number,
  events: WorldEvent[],
): Faction[] {
  const next = factions.map((faction) => ({ ...faction, relations: { ...faction.relations } }));
  for (const faction of next) {
    const settlement = settlements.find((candidate) => candidate.factionIds.includes(faction.id) || faction.territoryIds.includes(candidate.locationId));
    if (!settlement || settlement.market.length === 0 || !chance(rng, 0.09)) continue;
    const listing = settlement.market[Math.floor(rng() * settlement.market.length)];
    if (!listing) continue;
    if (faction.resources > 3 && (listing.stock === 0 || chance(rng, 0.55))) {
      faction.resources -= 1;
      listing.stock += 1;
      listing.supply += 0.4;
    } else if (listing.stock > 0) {
      faction.resources += 1;
      listing.stock -= 1;
      listing.demand += 0.35;
    } else continue;
    if (chance(rng, 0.22)) emitEvent(events, tick, 'faccion', 'Facción mueve existencias', `${faction.name} intercambia ${listing.label} en ${settlement.name}; cambian la reserva y la disponibilidad de la plaza.`, settlement.locationId);
  }
  return next;
}

/** Advances one deterministic world hour and returns a new, immutable game state. */
export function advanceWorld(state: GameState): { state: GameState; events: WorldEvent[] } {
  const tick = state.tick + 1;
  const rng = createRng(`${state.seed}:${tick}`);
  const events: WorldEvent[] = [];
  let factions = advanceFactions(state.factions, tick, rng, events);
  const settlements = advanceSettlements(state.settlements, state.locations, tick, rng, events);
  const scars = advanceScars(state.scars, state.seed, tick, state.expedition?.scarId, events);
  const creatures = advanceCreatures(state.creatures, state.locations, scars, tick, rng, events);
  const npcs = advanceNpcMarkets(state.npcs, settlements, state.locations, tick, rng, events);
  factions = advanceFactionMarkets(factions, settlements, tick, rng, events);

  const hourTotal = Math.floor(Number.isFinite(state.hour) ? state.hour : 0) + 1;
  const hour = ((hourTotal % 24) + 24) % 24;
  const day = Math.max(0, Math.floor(Number.isFinite(state.day) ? state.day : 0)) + Math.floor(hourTotal / 24);
  const nextState: GameState = {
    ...state,
    tick,
    day,
    hour,
    factions,
    settlements,
    scars,
    creatures,
    npcs,
    events: [...state.events, ...events].slice(-MAX_EVENT_HISTORY),
  };
  return { state: nextState, events };
}
