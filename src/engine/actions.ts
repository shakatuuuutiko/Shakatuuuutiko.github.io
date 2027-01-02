import type { ActionOutcome, AttributeKey, AttributeTrainingMethod, BloodlineTier, Building, Creature, Environment, GameState, Item, JournalEntry, Location, MarketListing, ResearchDomain, ResearchMethod, ResearchProject, Settlement, WorldEvent } from './types';
import { MAX_BEAST_POWERS } from './types';
import { ATTRIBUTE_LABELS, MAX_ATTRIBUTE_VALUE, awardAttributeExperience, getAttributeTrainingCost, getBondedCreatureCapacity, isAttributeKey, isAttributeTrainingMethod } from './attributes';
import { findWorldMentalSkillOffer, getMentalSkillRollBonus, getMentalSkillXpThreshold, getWorldMentalSkillOffers } from './mentalSkills';
import { buildCraftedBuilding, consumeCraftingMaterialsDetailed, CRAFTING_RECIPES, getCraftingAvailability, getCraftingVariation, getRecipeById, isRecipeUnlocked } from './crafting';
import { buildResearchBlueprint, getBlueprintRecipeNames, getMethodName, getResearchDomainForFaction, getResearchDomainForItem, getResearchDomainForRecipe, getResearchMethodAttribute, getResearchMethodSkillTerms, getResearchRecipeIdFromBlueprint, isBlueprintCompleted, isResearchDomain, isResearchMethod, methodRequiresExterior, resolveFieldResearchSource, selectResearchRecipeForAction } from './research';
import type { FieldActionPorts } from './fieldActionPorts';
import { createRng, forkSeed, intBetween } from './random';
import { applyMarketListingIdentity, generateCreature, generateEncounter, generateFaction, generateItem, generateResource, generateTechnology } from '../generation/generators';
import { createRandomBox, openRandomBox, shouldBoxDropFrom, type BoxSource } from '../generation/randomBoxes';
import { getMarketPrice, getPlayerMarketRelationship } from '../world/simulation';
import { missionIsReady, recordMissionProgress, recordRecoveredMissionProgress } from './missions';
import { learnableSkills, SKILL_UNLOCK_COST } from './character';
import { extractionConditionPenalty, isScarAccessible } from './scars';
import { activateKnownChunk, chunkIdForLocation, findFrontierCoordinate, findKnownLocation, getActiveChunkId, getChunkCoordinates, getKnownLocations, getOccupiedChunkIds, setArchivedChunk } from '../world/chunkLifecycle';
import { getCreatureAffinityAttribute, getCreatureBondSupportBonus } from './creatureSupport';
import { normalizeCommandText, parseCommandIntent } from './commandIntents';
import { addFieldCorpse, corpsesInSector, createBeastCorpse, dismantleCorpseItem } from './fieldObjects';
import { isShipBuilding } from './localMap';
import { formatRepeatDuration, getRepeatActionKey, getRepeatCommandKey, getRepeatCooldownMs, getRepeatCooldownRemaining, MAX_REPEAT_QUANTITY, parseRepeatCommand } from './repeat';
import { MAX_RESOURCE_BATCH_UNITS, resourceSubcategoryOf, type ResourceKind } from './resourceCategories';
import { DEFAULT_WORLD_THEME_ID, getWorldTheme, localizeWorldText } from './multiverse';

export type ActionBase =
  | { type: 'wait' }
  | { type: 'travel'; locationId: string }
  | { type: 'scout' }
  | { type: 'scan' }
  | { type: 'enterScar'; scarId: string }
  | { type: 'exploreScar'; mode: 'survey' | 'salvage' | 'hunt'; combatStyle?: 'auto' | 'ranged' | 'melee' }
  | { type: 'extract' }
  | { type: 'attack'; targetId: string; style?: 'auto' | 'ranged' | 'melee' }
  | { type: 'bondCreature'; targetId: string; method: 'domar' | 'esclavizar' }
  | { type: 'extractCreaturePower'; targetId: string }
  | { type: 'trainBloodline'; targetId: string }
  | { type: 'releaseCreature'; targetId: string }
  | { type: 'forage' }
  | { type: 'searchFauna' }
  | { type: 'petForage'; creatureId?: string }
  | { type: 'petTrack'; creatureId?: string }
  | { type: 'petAssistHunt'; targetId: string; creatureId?: string }
  | { type: 'collectCorpses' }
  | { type: 'buy'; itemKey: string; quantity?: number }
  | { type: 'sell'; itemId: string; quantity?: number }
  | { type: 'sellBatch'; scope?: 'all' | 'material' | 'equipment'; maxUnits?: number; resourceCategory?: ResourceKind }
  | { type: 'craft'; recipeId: string }
  | { type: 'research'; method: ResearchMethod; domain?: ResearchDomain; targetId?: string; projectId?: string; blueprintId?: string }
  | { type: 'repair'; itemId: string }
  | { type: 'repairBatch' }
  | { type: 'modify'; itemId: string }
  | { type: 'dismantle'; itemId: string; quantity?: number }
  | { type: 'dismantleBatch'; scope?: 'all' | 'material' | 'unequipped'; maxUnits?: number; resourceCategory?: ResourceKind }
  | { type: 'trainBatch' }
  | { type: 'installCyberware'; itemId?: string }
  | { type: 'equip'; itemId: string }
  | { type: 'useItem'; itemId: string; targetId?: string }
  | { type: 'joinFaction'; factionId: string }
  | { type: 'foundOrganization'; name: string }
  | { type: 'interactNpc'; npcId: string; approach: 'conversar' | 'negociar' | 'presionar' }
  | { type: 'learnSkill'; name: string }
  | { type: 'train'; skillId: string }
  | { type: 'trainAttribute'; attribute: AttributeKey; method: AttributeTrainingMethod }
  | { type: 'acceptMission'; missionId: string }
  | { type: 'completeMission'; missionId: string }
  | { type: 'invalidCommand'; text: string }
  | { type: 'command'; text: string }
  | { type: 'setHomeBase'; locationId: string }
  | { type: 'travelToHomeBase' }
  | { type: 'claimOutpost'; locationId: string }
  | { type: 'manageOutpost'; locationId: string }
  | { type: 'useVehicle'; targetId: string }
  | { type: 'repairVehicle'; targetId: string }
  | { type: 'appropriateVehicle'; targetId: string }
  | { type: 'investigatePlace'; targetId: string }
  | { type: 'recyclePlace'; targetId: string }
  | { type: 'openBox'; itemId: string };

export type GameAction = ActionBase | { type: 'repeat'; action: ActionBase; quantity: number };

function itemCount(items: Item[], key: string): number {
  return items.filter((item) => item.subtype.includes(key) || item.name.toLowerCase().includes(key)).reduce((sum, item) => sum + item.quantity, 0);
}

function consumeByKey(items: Item[], key: string, amount: number, excludedId?: string): Item[] {
  let remaining = amount;
  const result: Item[] = [];
  for (const item of items) {
    if (item.id !== excludedId && remaining > 0 && (item.subtype.includes(key) || item.name.toLowerCase().includes(key))) {
      const take = Math.min(item.quantity, remaining);
      remaining -= take;
      if (item.quantity > take) result.push({ ...item, quantity: item.quantity - take });
    } else result.push(item);
  }
  return result;
}

function addItem(items: Item[], item: Item): Item[] {
  const existing = items.find((candidate) => candidate.id === item.id);
  return existing
    ? items.map((candidate) => candidate.id === item.id ? { ...candidate, quantity: candidate.quantity + item.quantity } : candidate)
    : [...items, item];
}

function actionSeed(state: GameState, salt: string): string {
  return forkSeed(state.seed, `${state.player.id}:${state.actionCount}:${salt}`);
}

/** Busca un edificio solo en la localización actual (el alcance válido para las acciones del plano local). */
function findBuildingInLocation(state: GameState, buildingId: string): { location: Location; building: Building } | undefined {
  const location = state.locations.find((entry) => entry.id === state.currentLocationId);
  if (!location) return undefined;
  const building = location.buildings.find((b) => b.id === buildingId);
  return building ? { location, building } : undefined;
}

/** A defeated beast leaves a collectible corpse in its sector (or in Scar field loot). */
function recordBeastCorpse(state: GameState, creature: Creature, salt: string, sectorName?: string): Item {
  const corpse = createBeastCorpse(creature, actionSeed(state, salt), creature.locationId, sectorName);
  if (state.expedition) state.expedition.collected.push(corpse);
  else state.fieldCache = addFieldCorpse(state.fieldCache, corpse);
  return corpse;
}

function sellItemInPlace(state: GameState, item: Item, quantity: number, settlement: Settlement, marketLocation: Location): number {
  const listing = settlement.market.find((candidate) => candidate.itemKey === item.subtype) ?? {
    itemKey: item.subtype, label: item.name, basePrice: item.value, supply: 1, demand: 1, stock: 0, category: item.category,
  } satisfies MarketListing;
  if (!settlement.market.some((candidate) => candidate.itemKey === listing.itemKey)) settlement.market.push(listing);
  const relationship = getPlayerMarketRelationship(state, marketLocation);
  const unitPrice = Math.max(1, Math.floor(getMarketPrice(listing, marketLocation, undefined, relationship) * 0.72 * item.condition / 100));
  const total = unitPrice * quantity;
  state.player.credits += total;
  listing.stock += quantity;
  listing.supply += quantity;
  state.player.inventory = state.player.inventory.flatMap((candidate) => candidate.id !== item.id ? [candidate] : candidate.quantity > quantity ? [{ ...candidate, quantity: candidate.quantity - quantity }] : []);
  return total;
}

function dismantleItemInPlace(state: GameState, item: Item, env: Environment, location?: Location, extraSamples = 0, requestedQuantity = 1): string {
  const units = Math.max(1, Math.min(item.quantity, Math.floor(Number.isFinite(requestedQuantity) ? requestedQuantity : 1)));
  state.player.inventory = state.player.inventory.flatMap((candidate) => candidate.id !== item.id
    ? [candidate]
    : candidate.quantity > units ? [{ ...candidate, quantity: candidate.quantity - units }] : []);
  const results = item.category === 'carcasa'
    ? dismantleCorpseItem(item, extraSamples, units)
    : [(() => {
        const material = generateResource(actionSeed(state, `dismantle:${item.id}`), env, state.player.level, location?.biomeId, location?.resources);
        const perUnitYield = Math.max(1, Math.ceil(item.condition / 40)) + Math.floor(getSkill(state, ['electrónica', 'acceso a sistemas']) / 4) + extraSamples;
        material.quantity = perUnitYield * units;
        return material;
      })()];
  state.player.inventory = results.reduce(addItem, state.player.inventory);
  let boxNote = '';
  // Caja de desmantelamiento: probabilidad baja, nunca garantizada.
  const dismantleSource: BoxSource = item.category === 'carcasa' ? 'desmantelamiento_criatura' : 'desmantelamiento_objeto';
  const dismantleOrigin = { name: item.name, category: item.category, material: item.material, properties: item.properties, environment: env };
  if (shouldBoxDropFrom(dismantleSource, createRng(actionSeed(state, `dismantle-box:${item.id}`)), state.player.inventory)) {
    const dismantleBox = createRandomBox(actionSeed(state, `dismantle-box:${item.id}`), dismantleSource, dismantleOrigin, env, state.player.level, location?.biomeId);
    dismantleBox.quantity = 1;
    state.player.inventory = addItem(state.player.inventory, dismantleBox);
    boxNote = ` También hallas una caja vinculada al origen: ${dismantleBox.name}.`;
  }
  return `Desarmas ${units} unidad(es) de ${item.name} y recuperas ${results.map((entry) => `${entry.quantity} unidad(es) de ${entry.name}`).join(' y ')}.${boxNote}`;
}

function makeId(state: GameState, salt: string): string {
  return `${salt}-${actionSeed(state, salt).split('-')[0]}`;
}

function getSkill(state: GameState, terms: string[]): number {
  return bestSkillForTerms(state, terms)?.rank ?? 0;
}

function skillMatches(name: string, term: string): boolean {
  const normalize = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const normalizedName = normalize(name);
  const normalizedTerm = normalize(term);
  const variants = [normalizedTerm];
  if (normalizedTerm.endsWith('z')) variants.push(`${normalizedTerm.slice(0, -1)}ces`);
  else if (!normalizedTerm.endsWith('s')) variants.push(`${normalizedTerm}s`);
  return variants.some((variant) => variant.length > 2 && normalizedName.includes(variant));
}

function bestSkillForTerms(state: GameState, terms: string[]) {
  return state.player.skills
    .filter((skill) => terms.some((term) => skillMatches(skill.name, term)))
    .sort((left, right) => right.rank - left.rank)[0];
}

function awardCharacterExperience(state: GameState, amount: number): number {
  const character = state.player;
  character.xp += Math.max(0, amount);
  let levelsGained = 0;
  while (character.level < 50 && character.xp >= character.level * 100) {
    character.xp -= character.level * 100;
    character.level += 1;
    character.maxHealth += 2;
    character.health = Math.min(character.maxHealth, character.health + 2);
    character.maxStamina += 1;
    character.stamina = Math.min(character.maxStamina, character.stamina + 1);
    levelsGained += 1;
  }
  return levelsGained;
}

function awardSkillExperience(state: GameState, terms: string[], amount: number): number {
  const skill = bestSkillForTerms(state, terms);
  if (!skill || skill.rank >= 20) return 0;
  skill.xp += Math.max(0, amount);
  const offer = skill.branch === 'mente' ? findWorldMentalSkillOffer(state.themeId, state.seed, skill.name) : undefined;
  const thresholdFor = (rank: number) => skill.branch === 'mente'
    ? getMentalSkillXpThreshold(offer, rank)
    : Math.max(20, rank * 20);
  const initialRank = skill.rank;
  while (skill.rank < 20 && skill.xp >= thresholdFor(skill.rank)) {
    skill.xp -= thresholdFor(skill.rank);
    skill.rank += 1;
  }
  return skill.rank - initialRank;
}

function branchAttribute(branch: GameState['player']['skills'][number]['branch']): AttributeKey {
  if (branch === 'combate') return 'fuerza';
  if (branch === 'infiltracion') return 'reflejos';
  if (branch === 'cibermejoras') return 'ingenio';
  if (branch === 'saber_portales') return 'temple';
  return 'nexo';
}

function currentEnvironment(state: GameState): Environment {
  return state.locations.find((location) => location.id === state.currentLocationId)?.environment ?? 'neon';
}

function normalizeText(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function commandUnitCount(command: string): number | undefined {
  const batchMatch = command.match(/(?:^|\s)(?:[x×]\s*(\d+)|(\d+)\s*[x×])(?=\s|$)/);
  const porMatch = command.match(/\bpor\s+(\d+)\b/);
  const raw = batchMatch?.[1] ?? batchMatch?.[2] ?? porMatch?.[1];
  if (!raw) return undefined;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? Math.min(MAX_RESOURCE_BATCH_UNITS, parsed) : undefined;
}

function resourceKindFromCommand(command: string): ResourceKind | undefined {
  const categories: Array<[ResourceKind, RegExp]> = [
    ['municion', /\b(municion|cartuchos?|balas?|ammo)\b/],
    ['piezas', /\b(piezas?|componentes?|repuestos?|modulos?)\b/],
    ['metal', /\b(metal(?:es)?|aleaciones?|acero|cobre|titanio|aluminio|niquel|hierro|cromo|tungsteno|ferrita|chatarra)\b/],
    ['ceramica', /\b(ceramicas?|vidrios?|porcelana|silice|carburo|cristal|basalto)\b/],
    ['fibra', /\b(fibras?|tejidos?|aramida|lino|seda|hifa|tela|cuero)\b/],
    ['bio', /\b(bio|biomateriales?|biofibras?|biologicos?|organos?|quitina|colageno|cartilago|membrana|micelio|muestras?)\b/],
    ['polimero', /\b(polimeros?|geles?|espumas?|sinteticos?)\b/],
    ['circuito', /\b(circuitos?|energia|electronica|chips?|datos|sensores?|microbaterias?|conductores?)\b/],
    ['otro', /\b(otros?|otras?)\b/],
  ];
  return categories.find(([, pattern]) => pattern.test(command))?.[0];
}

function equippedTool(state: GameState): Item | undefined {
  const toolId = state.player.equipped.herramienta;
  if (!toolId) return undefined;
  return state.player.inventory.find((item) => item.id === toolId && item.slot === 'herramienta' && item.condition > 0);
}

function toolHas(state: GameState, term: string): boolean {
  const tool = equippedTool(state);
  if (!tool) return false;
  const needle = normalizeText(term);
  return [tool.name, tool.subtype, ...tool.properties].some((value) => normalizeText(value).includes(needle));
}

function equippedToolBonus(state: GameState, stat: string): number {
  const tool = equippedTool(state);
  if (!tool) return 0;
  return Math.round((tool.stats[stat] ?? 0) * tool.condition / 100);
}

function locationHasService(location: GameState['locations'][number] | undefined, services: string | string[]): boolean {
  if (!location) return false;
  const wanted = (Array.isArray(services) ? services : [services]).map(normalizeText);
  return location.buildings.some((building) => building.services.some((service) => wanted.includes(normalizeText(service))));
}

function consumeOneItem(state: GameState, itemId: string): void {
  state.player.inventory = state.player.inventory.flatMap((candidate) => {
    if (candidate.id !== itemId) return [candidate];
    return candidate.quantity > 1 ? [{ ...candidate, quantity: candidate.quantity - 1 }] : [];
  });
  if (!state.player.inventory.some((candidate) => candidate.id === itemId)) {
    for (const slot of Object.keys(state.player.equipped) as Array<keyof GameState['player']['equipped']>) {
      if (state.player.equipped[slot] === itemId) delete state.player.equipped[slot];
    }
  }
}

function equippedStat(state: GameState, stat: string, excludedItemId?: string): number {
  const aliases: Record<string, string[]> = {
    damage: ['damage', 'daño'],
    defense: ['defense', 'proteccion', 'protección', 'resistencia'],
    precision: ['precision', 'precisión'],
  };
  const keys = aliases[stat] ?? [stat];
  return Object.values(state.player.equipped).reduce((sum, id) => {
    if (!id || id === excludedItemId) return sum;
    const item = [...state.player.inventory, ...state.player.installedCyberware].find((candidate) => candidate.id === id);
    const value = item ? keys.reduce((total, key) => total + (item.stats[key] ?? 0), 0) : 0;
    return sum + value * (item ? item.condition / 100 : 0);
  }, 0);
}

function weaponAmmoKey(weapon?: Item): string | undefined {
  const subtype = weapon?.subtype.toLowerCase() ?? '';
  return subtype.includes('emisor de pulso') ? 'celda'
    : /carabina|pistola|escopeta|arco/.test(subtype) ? 'municion' : undefined;
}

function weaponAffinityMultiplier(weapon: Item | undefined, creature: Creature): number {
  const weaponTraits = [weapon?.subtype ?? '', weapon?.material ?? '', ...(weapon?.properties ?? [])]
    .map((trait) => trait.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());
  const affinityClass = (value: string) => {
    const normalized = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (/electri|descarg|energia|carga/.test(normalized)) return 'electricidad';
    if (/proyectil|fragment|corte|impacto|cinet/.test(normalized)) return 'cinética';
    if (/llama|calor|termic|fuego/.test(normalized)) return 'térmica';
    if (/magnet|interferencia|senal/.test(normalized)) return 'electromagnética';
    if (/fase|dimensional|umbral/.test(normalized)) return 'dimensional';
    return '';
  };
  const weaponClasses = new Set(weaponTraits.map(affinityClass).filter((value) => value !== ''));
  const matchesAffinity = (affinities: string[]) => affinities.some((affinity) => {
    const normalized = affinity.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const affinityType = affinityClass(affinity);
    return normalized.length >= 4 && (weaponTraits.some((trait) => trait.length >= 4 && (trait.includes(normalized) || normalized.includes(trait))) || Boolean(affinityType && weaponClasses.has(affinityType)));
  });
  return matchesAffinity(creature.weaknesses) ? 1.5 : matchesAffinity(creature.resistances) ? 0.55 : 1;
}

function resolveCreatureResponse(
  state: GameState,
  creature: Creature,
  rng: () => number,
  minimumDamage = 1,
): { damage: number; staminaLoss: number; narrative: string } {
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const behavior = normalize(creature.behavior);
  const aggressive = creature.aggression >= 6 || /ataca|depreda|caza|persigue|rodea a la presa|defiende/.test(behavior);
  const evasive = /huye|evita|se repliega|se oculta|permanece inmovil|esquiva|abandona/.test(behavior);
  if (evasive && !aggressive && rng() < (creature.intelligence >= 7 ? 0.58 : 0.34)) {
    return { damage: 0, staminaLoss: 0, narrative: `${creature.name} evita el contacto siguiendo su patrón: ${creature.behavior}. No consigue alcanzarte en esta maniobra.` };
  }

  const ability = creature.abilities.length ? creature.abilities[intBetween(rng, 0, creature.abilities.length - 1)] ?? '' : '';
  const abilityKey = normalize(ability);
  const impactBonus = /mordida|pinza|aguijon|cortador|embestida|ondas? de presion|filamento/.test(abilityKey) ? 2 : 0;
  const damage = Math.max(minimumDamage, creature.threat + intBetween(rng, 1, 4) + (aggressive ? 1 : 0) + impactBonus - equippedStat(state, 'defense') - Math.floor(getSkill(state, ['resistencia']) / 2));
  const staminaLoss = /descarga|electri|presion|filamento|veneno|toxina|acido|corrosiv/.test(abilityKey) ? 2 : 0;
  const behaviorNote = aggressive ? `Su conducta («${creature.behavior}») mantiene la presión.` : evasive ? `La criatura mide una retirada: ${creature.behavior}.` : `Patrón observado: ${creature.behavior}.`;
  const abilityNote = ability ? ` Habilidad: ${ability}.` : '';
  const staminaNote = staminaLoss ? ` La habilidad reduce tu resistencia en ${staminaLoss}.` : '';
  return { damage, staminaLoss, narrative: `${creature.name} responde con ${damage} de daño.${abilityNote}${staminaNote} ${behaviorNote}` };
}

function addJournal(state: GameState, tick: number, kind: JournalEntry['kind'], text: string, tags: string[] = []): GameState {
  const timeLabel = `Día ${state.day} · ${String(state.hour).padStart(2, '0')}:00`;
  const baseId = makeId(state, 'log');
  let id = baseId;
  for (let suffix = 1; state.journal.some((entry) => entry.id === id); suffix += 1) id = `${baseId}-${suffix}`;
  return { ...state, journal: [...state.journal, { id, tick, timeLabel, kind, text, tags }].slice(-180) };
}

function advance(
  state: GameState,
  heading: string,
  narrative: string,
  roll?: ActionOutcome['roll'],
  kind: JournalEntry['kind'] = 'accion',
  specificEvents: WorldEvent[] = [],
  consequence?: string,
): ActionOutcome {
  const theme = getWorldTheme(state.themeId);
  const appliedModifiers = roll?.label.split(' · ').filter((part) => part.startsWith('eco de linaje') || part.startsWith('apoyo de fauna') || part.startsWith('herramienta') || part.startsWith('mente')) ?? [];
  if (appliedModifiers.length > 0) narrative += ` Modificadores: ${appliedModifiers.join(' · ')}.`;
  heading = localizeWorldText(heading, theme);
  narrative = localizeWorldText(narrative, theme);
  let prepared = state;
  const alreadyCharged = ['Lectura de campo', 'Recuperación', 'Contacto hostil'].includes(heading);
  if (state.expedition && !alreadyCharged && !heading.startsWith('Cruce ·') && !heading.startsWith('Extracción')) {
    prepared = { ...state, expedition: { ...state.expedition, turns: state.expedition.turns + 1, extractionWindow: Math.max(0, state.expedition.extractionWindow - 1) }, scars: state.scars.map((scar) => scar.id === state.expedition?.scarId ? { ...scar, instability: Math.min(100, scar.instability + 7), state: scar.instability + 7 >= 88 ? 'colapsando' : scar.instability + 7 >= 60 ? 'volatil' : 'estable' } : scar) };
    const currentScar = prepared.scars.find((scar) => scar.id === prepared.expedition?.scarId);
    if (currentScar && currentScar.instability >= 100 && !currentScar.collapsed) {
      currentScar.collapsed = true;
      currentScar.state = 'sellada';
      specificEvents = [...specificEvents, { id: makeId(prepared, 'evt-collapse'), tick: prepared.worldTick, title: 'Cicatriz colapsada', description: `${currentScar.name} pierde estabilidad mientras realizabas otra acción; el botín en campo queda en riesgo.`, kind: 'cicatriz' }];
    }
  }
  const events = specificEvents.map((event) => ({
    ...event,
    title: localizeWorldText(event.title, theme),
    description: localizeWorldText(event.description, theme),
  }));
  const persistedEventIds = new Set(prepared.events.map((event) => event.id));
  const missingPersistedEvents = events.filter((event) => {
    if (persistedEventIds.has(event.id)) return false;
    persistedEventIds.add(event.id);
    return true;
  });
  let next: GameState = {
    ...prepared,
    tick: prepared.tick + 1,
    actionCount: prepared.actionCount + 1,
    events: [...prepared.events, ...missingPersistedEvents].slice(-100),
  };
  if (next.player.health <= 0) {
    narrative = `${narrative} La integridad llega a cero: la señal biométrica se extingue y la expedición termina aquí.`;
    const deathEvent: WorldEvent = { id: makeId(next, 'evt-player-death'), tick: next.worldTick, title: 'Señal biométrica extinguida', description: localizeWorldText(`${next.player.name} murió en ${next.locations.find((entry) => entry.id === next.currentLocationId)?.name ?? 'un sector sin registrar'}.`, theme), kind: 'jugador', locationId: next.currentLocationId };
    events.push(deathEvent);
    next = { ...next, events: [...next.events.filter((event) => event.id !== deathEvent.id), deathEvent].slice(-100) };
  }
  for (const event of events) next = addJournal(next, event.tick, 'mundo', event.description, [event.kind]);
  next = addJournal(next, next.worldTick, kind, narrative, [heading]);
  const localizedRoll = roll ? { ...roll, label: localizeWorldText(roll.label, theme) } : undefined;
  return { state: next, heading, narrative, roll: localizedRoll, events, consequence };
}

function fail(state: GameState, reason: string, costTurn = false): ActionOutcome {
  const localizedReason = localizeWorldText(reason, state.themeId);
  if (costTurn) return advance(state, 'Acción bloqueada', localizedReason, undefined, 'sistema');
  const outcome: ActionOutcome = { state, heading: 'Acción bloqueada', narrative: localizedReason, events: [] };
  return outcome;
}

function rollCheck(state: GameState, salt: string, attribute: keyof GameState['player']['attributes'], skillTerms: string[], difficulty: number) {
  const rng = createRng(actionSeed(state, salt));
  const die = intBetween(rng, 1, 20);
  const skillRecord = bestSkillForTerms(state, skillTerms);
  const skill = skillRecord?.rank ?? 0;
  const beastBonus = Math.min(3, state.player.beastPowers.filter((power) => power.attribute === attribute).reduce((sum, power) => sum + power.bonus, 0));
  const companionBonus = state.expedition ? 0 : Math.min(2, state.creatures
    .filter((creature) => creature.bond?.ownerId === state.player.id
      && creature.locationId === state.currentLocationId
      && creature.health > 0
      && getCreatureAffinityAttribute(creature) === attribute)
    .reduce((sum, creature) => sum + getCreatureBondSupportBonus(creature), 0));
  const appliedCompanionBonus = Math.min(companionBonus, Math.max(0, 3 - beastBonus));
  const equipmentBonus = equippedToolBonus(state, attribute);
  const mentalBonus = attribute === 'nexo' ? getMentalSkillRollBonus(state) : 0;
  const total = die + (state.player.attributes[attribute] + beastBonus + appliedCompanionBonus) * 2 + skill * 3 + equipmentBonus + mentalBonus;
  awardSkillExperience(state, skillTerms, 4);
  return { total, target: difficulty, success: total >= difficulty, beastBonus, companionBonus: appliedCompanionBonus, equipmentBonus, mentalBonus };
}

function inheritLineageProgress(state: GameState, creature: Creature): Creature {
  const sibling = state.creatures.find((candidate) => candidate.lineage === creature.lineage);
  return sibling ? {
    ...creature,
    lineageTier: sibling.lineageTier,
    lineageEvolvable: sibling.lineageEvolvable,
    lineageXp: sibling.lineageXp,
  } : creature;
}

function gainLineageExperience(state: GameState, creature: Creature, amount: number): string {
  const members = state.creatures.filter((candidate) => candidate.lineage === creature.lineage);
  const tierOrder: BloodlineTier[] = ['inferior', 'intermedio', 'superior'];
  let tier = members.reduce((highest, member) => tierOrder.indexOf(member.lineageTier) > tierOrder.indexOf(highest) ? member.lineageTier : highest, 'inferior' as BloodlineTier);
  const evolvable = tier !== 'superior' && members.some((member) => member.lineageEvolvable);
  if (!evolvable) return 'Este linaje no puede evolucionar.';
  const strengthensPowers = state.player.beastPowers.some((power) => power.lineage === creature.lineage);
  let xp = Math.max(...members.map((member) => member.lineageXp)) + amount;
  let evolved = false;
  while (xp >= 3 && tier !== 'superior') {
    xp -= 3;
    tier = tierOrder[tierOrder.indexOf(tier) + 1]!;
    evolved = true;
  }
  for (const member of members) {
    member.lineageTier = tier;
    member.lineageEvolvable = tier !== 'superior' && evolvable;
    member.lineageXp = xp;
    if (evolved) {
      const wasHealthy = member.health >= member.maxHealth;
      member.threat = Math.min(10, member.threat + 1);
      member.maxHealth += 5;
      if (wasHealthy) member.health = member.maxHealth;
    }
  }
  if (evolved) {
    const bonus = tier === 'superior' ? 3 : tier === 'intermedio' ? 2 : 1;
    for (const power of state.player.beastPowers) {
      if (power.lineage === creature.lineage) {
        power.lineageTier = tier;
        power.bonus = bonus;
      }
    }
  }
  return evolved
    ? `El linaje ${creature.lineage} asciende a rango ${tier}.${strengthensPowers ? ' Las capacidades ya absorbidas también se fortalecen.' : ''}`
    : `Progreso del linaje: ${xp}/3.`;
}

function withRoll(label: string, roll: ReturnType<typeof rollCheck>) {
  const modifiers = [
    roll.beastBonus ? `eco de linaje +${roll.beastBonus}` : '',
    roll.companionBonus ? `apoyo de fauna +${roll.companionBonus}` : '',
    roll.equipmentBonus ? `herramienta +${roll.equipmentBonus}` : '',
    roll.mentalBonus ? `mente +${roll.mentalBonus}` : '',
  ].filter(Boolean);
  return { label: modifiers.length ? `${label} · ${modifiers.join(' · ')}` : label, total: roll.total, target: roll.target, success: roll.success };
}

function createApex(state: GameState, scar: GameState['scars'][number]): Creature {
  const apex = generateCreature(forkSeed(state.seed, `apex:${scar.id}`), scar.environment, scar.id, scar.biomeId);
  apex.name = `Apex · ${apex.name}`;
  apex.species = `Entidad Apex / ${apex.species}`;
  apex.variant = 'Entidad dimensional única';
  apex.category = 'entidad dimensional';
  apex.size = 'colosal';
  apex.lineage = `Linaje Apex ${scar.id.slice(-8)}`;
  apex.lineageTier = 'superior';
  apex.lineageEvolvable = false;
  apex.lineageXp = 0;
  apex.traits = Array.from(new Set([...apex.traits, 'depredador dominante', 'presencia dimensional persistente', 'respuesta a umbrales inestables']));
  apex.threat = 10;
  apex.health = 92;
  apex.maxHealth = 92;
  apex.aggression = 10;
  apex.intelligence = 9;
  apex.foodChain = 'apex';
  apex.reproduction = 'none';
  apex.migrationTendency = 0;
  apex.rarity = 'reliquia';
  apex.abilities = [...apex.abilities, 'presencia de pliegue', 'respuesta dimensional'];
  apex.resources = ['núcleo Apex', ...apex.resources];
  apex.discovered = true;
  return apex;
}

function salvageScarContent(state: GameState, scar: GameState['scars'][number]): Item | undefined {
  const hasTechnology = scar.technology.length > 0;
  const hasResources = scar.resources.length > 0;
  if (!hasTechnology && !hasResources) return undefined;
  const seed = actionSeed(state, `scar-content:${scar.id}`);
  const rng = createRng(seed);
  const useTechnology = hasTechnology && (!hasResources || rng() >= 0.48);
  const source = useTechnology ? scar.technology : scar.resources;
  const contentIndex = intBetween(rng, 0, source.length - 1);
  const sourceName = source.splice(contentIndex, 1)[0];
  if (!sourceName) return undefined;
  const item = useTechnology
    ? generateTechnology(forkSeed(seed, 'technology'), scar.environment, state.player.level, scar.biomeId)
    : generateResource(forkSeed(seed, 'resource'), scar.environment, state.player.level, scar.biomeId);
  item.name = sourceName;
  item.properties = Array.from(new Set([...item.properties, `hallazgo de ${scar.name}`]));
  item.description = `${item.description} Procedencia: ${scar.name}.`;
  return item;
}

export function resolveCommand(state: GameState, text: string): ActionBase {
  const command = normalizeCommandText(text);
  const findNamed = <T,>(entries: readonly T[], getName: (entry: T) => string) => {
    const normalizedName = (entry: T) => getName(entry).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const matches = entries.filter((entry) => {
      const name = normalizedName(entry);
      return Boolean(name) && command.includes(name);
    });
    if (matches.length === 0) return { entry: undefined, count: 0 };
    const distinctNames = Array.from(new Set(matches.map(normalizedName)));
    if (distinctNames.length === 1) return { entry: matches[0]!, count: 1 };
    const longest = Math.max(...distinctNames.map((name) => name.length));
    const specific = matches.filter((entry) => normalizedName(entry).length === longest);
    return new Set(specific.map(normalizedName)).size === 1
      ? { entry: specific[0]!, count: 1 }
      : { entry: undefined, count: distinctNames.length };
  };
  if (/\b(extraer|robar)\b/.test(command) && /\b(poder|capacidad|habilidad|eco)\b/.test(command)) {
    const candidates = state.creatures.filter((creature) => creature.locationId === state.currentLocationId && creature.health > 0 && creature.bond?.ownerId === state.player.id);
    const match = findNamed(candidates, (entry) => entry.name);
    const target = match.entry ?? (candidates.length === 1 ? candidates[0] : undefined);
    return target ? { type: 'extractCreaturePower', targetId: target.id } : { type: 'invalidCommand', text };
  }
  if (command.includes('extraer') || command.includes('evacuar')) return { type: 'extract' };
  // Companion helper orders are parsed before generic fauna-search intents.
  const bonded = state.creatures.filter((creature) => creature.bond?.ownerId === state.player.id && creature.health > 0 && creature.locationId === state.currentLocationId);
  const namedBond = findNamed(bonded, (entry) => entry.name);
  const companionId = namedBond.entry ? { creatureId: namedBond.entry.id } : {};
  const petMention = /\b(mascota|companion|companero|vinculad[ao]|domad[ao]|esclavizad[ao])\b/.test(command);
  if (petMention && /\b(cazar|atacar|ayudar|ayuda)\b/.test(command) && /\b(caza|presa|bestia|criatura|fauna|objetivo)\b/.test(command)) {
    const targets = state.creatures.filter((creature) => creature.locationId === state.currentLocationId && creature.health > 0 && creature.bond?.ownerId !== state.player.id);
    const targetMatch = findNamed(targets, (entry) => entry.name);
    const target = targetMatch.entry ?? (!targetMatch.count && targets.length === 1 ? targets[0] : undefined);
    return target ? { type: 'petAssistHunt', targetId: target.id, ...companionId } : { type: 'invalidCommand', text };
  }
  if (petMention && /\b(rastrear|rastrea|buscar|busca|localizar|detectar)\b/.test(command) && /\b(fauna|bestias?|criaturas?|presas?)\b/.test(command)) {
    return { type: 'petTrack', ...companionId };
  }
  if (petMention && /\b(recursos?|forrajear|forrajea|materiales?)\b/.test(command) && /\b(buscar|busca|recoger|recolectar|forrajear|forrajea|ayudar|ayuda)\b/.test(command)) {
    return { type: 'petForage', ...companionId };
  }
  if (/\b(estudiar|investigar)\b/.test(command) && /\b(criaturas?|fauna|bestias?|especimen(?:es)?|especies?)\b/.test(command)) {
    const liveCreatures = state.creatures.filter((creature) => creature.locationId === state.currentLocationId && creature.health > 0);
    const match = findNamed(liveCreatures, (creature) => creature.name);
    const target = match.entry ?? (liveCreatures.length === 1 ? liveCreatures[0] : undefined);
    return target ? { type: 'research', method: 'procedural', targetId: target.id } : { type: 'invalidCommand', text };
  }
  const intent = parseCommandIntent(command);
  if (intent.kind === 'ambiguous') return { type: 'invalidCommand', text };
  if (intent.kind === 'searchScar') return { type: 'scan' };
  if (intent.kind === 'exploreScar') return state.expedition ? { type: 'exploreScar', mode: 'survey' } : { type: 'scan' };
  // Searching for fauna means locating local wildlife in the current sector. It never creates a
  // Scar and never forces an attack.
  if (intent.kind === 'searchFauna') {
    return state.expedition ? { type: 'exploreScar', mode: 'survey' } : { type: 'searchFauna' };
  }
  if (intent.kind === 'exploreRoute') return { type: 'scout' };
  // Sistema de Base y Puestos (único bloque; va antes del check de viaje para que 'viajar a base' no sea capturado por 'viajar')
  if (/\b(base|puestos?|nave|vehículo|vehiculo|lugar)\b/.test(command)) {
    const locationsHere = state.locations.filter((entry) => entry.id === state.currentLocationId);
    const location = locationsHere[0];
    const buildingsHere = location?.buildings ?? [];
    const namedBuilding = findNamed(buildingsHere, (entry) => entry.name);
    const namedLocation = findNamed(getKnownLocations(state), (entry) => entry.name);
    const shipBuildings = buildingsHere.filter(isShipBuilding);
    const shipTarget = namedBuilding.entry && isShipBuilding(namedBuilding.entry)
      ? namedBuilding.entry
      : shipBuildings.length === 1 ? shipBuildings[0] : undefined;
    const placeTarget = namedBuilding.entry ?? shipTarget ?? (buildingsHere.length === 1 ? buildingsHere[0] : undefined);
    const hasShipSpot = /\b(nave|vehículo|vehiculo)\b/.test(command) && shipBuildings.length > 0;

    if (/\b(base principal|establecer base|mi base|base de operaciones)\b/.test(command) && !/\b(puesto|secundar)\b/.test(command)) {
      if (location) return { type: 'setHomeBase', locationId: location.id };
      return { type: 'invalidCommand', text };
    }
    if (/\b(viajar a base|ir a base|regresar a base|viaje rápido|base principal)\b/.test(command) && state.homeBaseId) {
      return { type: 'travelToHomeBase' };
    }
    if (/\b(reclamar puesto|nuevo puesto|puesto avanzado)\b/.test(command) && location) {
      return { type: 'claimOutpost', locationId: location.id };
    }
    if (/\b(gestionar puesto|gestionar base|ver puesto|ver base)\b/.test(command)) {
      const target = namedLocation.entry ?? location;
      if (target && (state.outposts?.includes(target.id) || state.homeBaseId === target.id)) {
        return { type: 'manageOutpost', locationId: target.id };
      }
      return { type: 'invalidCommand', text };
    }
    if (hasShipSpot && /\b(usar nave|usar vehículo|usar vehiculo|activar nave)\b/.test(command)) {
      if (shipTarget) return { type: 'useVehicle', targetId: shipTarget.id };
    }
    if (hasShipSpot && /\b(reparar nave|reparar vehículo|reparar vehiculo)\b/.test(command)) {
      if (shipTarget) return { type: 'repairVehicle', targetId: shipTarget.id };
    }
    if (hasShipSpot && /\b(apropiar nave|apropiar vehículo|apropiar vehiculo|tomar nave|tomar vehículo)\b/.test(command)) {
      if (shipTarget) return { type: 'appropriateVehicle', targetId: shipTarget.id };
    }
    if (/\b(investigar nave|investigar lugar|investigar vehículo|investigar vehiculo)\b/.test(command)) {
      if (placeTarget) return { type: 'investigatePlace', targetId: placeTarget.id };
    }
    if (/\b(reciclar nave|reciclar lugar|reciclar vehículo|reciclar vehiculo|desmantelar nave)\b/.test(command)) {
      if (placeTarget) return { type: 'recyclePlace', targetId: placeTarget.id };
    }
  }
  if (/\b(viajar|ir a|ir al|desplazarme|moverme)\b/.test(command)) {
    const destination = findNamed(getKnownLocations(state), (entry) => entry.name);
    return destination.entry ? { type: 'travel', locationId: destination.entry.id } : { type: 'invalidCommand', text };
  }
  if (command.includes('entrar') || command.includes('cruzar') || command.includes('atravesar')) {
    const discovered = state.scars.filter((entry) => entry.discovered && isScarAccessible(entry));
    const match = findNamed(discovered, (entry) => entry.name);
    if (match.entry) return { type: 'enterScar', scarId: match.entry.id };
    const targetText = command.replace(/\b(entrar|cruzar|atravesar|a|al|la|el|una|un|cicatriz|cicatrices|umbral|portal|portales)\b/g, '').trim();
    if (!targetText && discovered.length === 1) return { type: 'enterScar', scarId: discovered[0]!.id };
    return { type: 'invalidCommand', text };
  }
  if (/\b(escanear|rastrear|buscar cicatriz|detectar umbral)\b/.test(command)) return { type: 'scan' };
  if (/\b(investigar|estudiar|investigacion procedural|analisis procedural|ingenieria inversa|robar informacion)\b/.test(command)) {
    if (command.includes('ingenieria inversa')) {
      const match = findNamed(state.player.inventory, (entry) => entry.name);
      return match.entry ? { type: 'research', method: 'reverse_engineering', targetId: match.entry.id } : { type: 'invalidCommand', text };
    }
    if (command.includes('robar informacion')) {
      const match = findNamed(state.factions, (entry) => entry.name);
      return match.entry ? { type: 'research', method: 'information_theft', targetId: match.entry.id } : { type: 'invalidCommand', text };
    }
    const domain: ResearchDomain | undefined = command.includes('armamento') || command.includes('armas') ? 'armamento'
      : command.includes('proteccion') || command.includes('armadura') ? 'proteccion'
        : command.includes('herramientas') ? 'herramientas'
          : command.includes('ciberware') || command.includes('implante') ? 'ciberware'
            : command.includes('arquitectura') || command.includes('edificio') ? 'arquitectura'
              : command.includes('medicina') || command.includes('biofibras') ? 'medicina' : undefined;
    return domain ? { type: 'research', method: 'procedural', domain } : { type: 'invalidCommand', text };
  }
  if (/\b(recoger|recolectar)\b/.test(command) && /\b(cuerpos?|restos?|carcasas?)\b/.test(command)) {
    return state.expedition ? { type: 'exploreScar', mode: 'salvage' } : { type: 'collectCorpses' };
  }
  const requestedUnits = commandUnitCount(command);
  const resourceCategory = resourceKindFromCommand(command);
  const resourceScopeMentioned = /\b(recursos?|materiales?)\b/.test(command);

  if (/\b(vender|ofrecer)\b/.test(command) && (/\b(todo|todos|todas|lote|objetos|recursos?|materiales?|equipo|equipamiento)\b/.test(command) || resourceCategory)) {
    if (requestedUnits === 0) return { type: 'invalidCommand', text };
    const scope = /\b(equipo|equipamiento)\b/.test(command) ? 'equipment'
      : resourceScopeMentioned || resourceCategory ? 'material' : 'all';
    return {
      type: 'sellBatch',
      scope,
      ...(requestedUnits !== undefined ? { maxUnits: requestedUnits } : {}),
      ...(resourceCategory && scope === 'material' ? { resourceCategory } : {}),
    };
  }
  if (/\b(desmantelar|desmontar)\b/.test(command) && (/\b(todo|todos|todas|lote|sin equipar|cuerpos|carcasas|recursos?|materiales?)\b/.test(command) || resourceCategory)) {
    if (requestedUnits === 0) return { type: 'invalidCommand', text };
    const scope = resourceScopeMentioned || resourceCategory
      ? 'material'
      : /\b(cuerpos|carcasas|todo|todos|todas|lote)\b/.test(command) ? 'all' : 'unequipped';
    return {
      type: 'dismantleBatch',
      scope,
      ...(requestedUnits !== undefined ? { maxUnits: requestedUnits } : {}),
      ...(resourceCategory && scope === 'material' ? { resourceCategory } : {}),
    };
  }
  if (/\b(reparar)\b/.test(command) && /\b(todo|todos|todas|piezas|equipo)\b/.test(command)) {
    const named = findNamed(state.player.inventory, (entry) => entry.name);
    if (!named.entry) return { type: 'repairBatch' };
  }
  if (command.includes('saquear') || command.includes('recuperar botin') || command.includes('recolectar')) return state.expedition ? { type: 'exploreScar', mode: 'salvage' } : { type: 'forage' };
  if (command.includes('buscar recursos') || command.includes('forrajear')) return state.expedition ? { type: 'exploreScar', mode: 'salvage' } : { type: 'forage' };
  if (command.includes('crear organizacion') || command.includes('fundar')) {
    const name = text.trim().replace(/^crear\s+/i, '').replace(/^(una\s+)?(organización|organizacion|facción|faccion)\s+/i, '').replace(/^fundar\s+/i, '').trim();
    return name ? { type: 'foundOrganization', name } : { type: 'invalidCommand', text };
  }
  if (/\b(afiliarme|unirme|ingresar)\b/.test(command)) {
    const faction = findNamed(state.factions, (entry) => entry.name);
    return faction.entry ? { type: 'joinFaction', factionId: faction.entry.id } : { type: 'invalidCommand', text };
  }
  if (/\b(hablar|conversar|negociar|presionar)\b/.test(command)) {
    const contacts = state.npcs.filter((entry) => entry.alive && entry.locationId === state.currentLocationId);
    const match = findNamed(contacts, (entry) => entry.name);
    const targetText = command.replace(/\b(hablar|conversar|negociar|presionar|con|a|al|la|el|una|un)\b/g, '').trim();
    const npc = match.entry ?? (!match.count && !targetText && contacts.length === 1 ? contacts[0] : undefined);
    const approach = command.includes('negociar') ? 'negociar' : command.includes('presionar') ? 'presionar' : 'conversar';
    return npc ? { type: 'interactNpc', npcId: npc.id, approach } : { type: 'invalidCommand', text };
  }
  if (/\b(comprar|adquirir)\b/.test(command)) {
    const settlement = state.settlements.find((entry) => entry.locationId === state.currentLocationId);
    const listings = settlement?.market.filter((entry) => {
      const label = entry.label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      return command.includes(label) || command.includes(entry.itemKey);
    }) ?? [];
    const quantityMatch = command.match(/\b(?:comprar|adquirir)\s+(\d+)\b/);
    const parsedQuantity = quantityMatch ? Number.parseInt(quantityMatch[1]!, 10) : 1;
    if (!Number.isFinite(parsedQuantity) || parsedQuantity < 1) return { type: 'invalidCommand', text };
    const quantity = Math.min(parsedQuantity, 20);
    return listings.length === 1 ? { type: 'buy', itemKey: listings[0]!.itemKey, quantity } : { type: 'invalidCommand', text };
  }
  if (/\b(vender|ofrecer)\b/.test(command)) {
    if (requestedUnits === 0) return { type: 'invalidCommand', text };
    const item = findNamed(state.player.inventory, (entry) => entry.name);
    return item.entry
      ? { type: 'sell', itemId: item.entry.id, ...(requestedUnits !== undefined ? { quantity: requestedUnits } : {}) }
      : { type: 'invalidCommand', text };
  }
  if (/\b(instalar)\b/.test(command)) {
    const implants = state.player.inventory.filter((entry) => entry.category === 'ciberware');
    const match = findNamed(implants, (entry) => entry.name);
    const targetText = command.replace(/\b(instalar|implante|ciberware|el|la|un|una|de)\b/g, '').trim();
    const implant = match.entry ?? (!match.count && !targetText && implants.length === 1 ? implants[0] : undefined);
    return implant ? { type: 'installCyberware', itemId: implant.id } : { type: 'invalidCommand', text };
  }
  for (const verb of ['equipar', 'usar', 'reparar', 'modificar', 'desmantelar', 'desmontar']) {
    if (!command.includes(verb)) continue;
    if ((verb === 'desmantelar' || verb === 'desmontar') && requestedUnits === 0) return { type: 'invalidCommand', text };
    const match = findNamed(state.player.inventory, (entry) => entry.name);
    if (!match.entry) return { type: 'invalidCommand', text };
    const item = match.entry;
    if (verb === 'equipar') return { type: 'equip', itemId: item.id };
    if (verb === 'usar') return { type: 'useItem', itemId: item.id };
    if (verb === 'reparar') return { type: 'repair', itemId: item.id };
    if (verb === 'modificar') return { type: 'modify', itemId: item.id };
    return { type: 'dismantle', itemId: item.id, ...(requestedUnits !== undefined ? { quantity: requestedUnits } : {}) };
  }
  if (/\b(abrir|open)\b/.test(command) && /\b(caja|cajas)\b/.test(command)) {
    const boxes = state.player.inventory.filter((entry) => entry.category === 'caja');
    const match = findNamed(boxes, (entry) => entry.name);
    const targetText = command.replace(/\b(abrir|open|caja|cajas|la|el|una|un|de)\b/g, '').trim();
    const box = match.entry ?? (!match.count && !targetText ? boxes[0] : undefined);
    if (box) return { type: 'openBox', itemId: box.id };
    return { type: 'invalidCommand', text };
  }
  if (/\b(fabricar|ensamblar)\b/.test(command)) {
    const recipe = CRAFTING_RECIPES.find((entry) => command.includes(entry.id.replace(/_/g, ' ')) || command.includes(entry.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()));
    if (recipe) return { type: 'craft', recipeId: recipe.id };
    const fallbackRecipes: Array<[RegExp, string]> = [
      [/\barmadura\b/, 'reinforced_armor'],
      [/\bcarabina\b/, 'reconditioned_carbine'],
      [/\bcuchillo\b/, 'melee_knife'],
      [/\bmodulo\b/, 'weapon_mod'],
      [/\barma\b/, 'weapon_mod'],
      [/\bbotiquin\b/, 'field_medkit'],
      [/\bfiltro\b/, 'field_filter'],
      [/\brefugio\b/, 'field_shelter'],
      [/\btaller\b/, 'field_workshop'],
      [/\bimplante\b/, 'analysis_implant'],
      [/\bprospeccion\b/, 'survey_kit'],
      [/\bkit\b/, 'field_toolkit'],
      [/\bmunicion\b|\bammo\b/, 'ammo_pack'],
      [/\bparche\b|\bsutura\b/, 'field_patch'],
    ];
    const fallback = fallbackRecipes.find(([pattern]) => pattern.test(command));
    if (fallback) return { type: 'craft', recipeId: fallback[1] };
    return { type: 'invalidCommand', text };
  }
  if (/\b(domar|esclavizar)\b/.test(command)) {
    const candidates = state.creatures.filter((creature) => creature.locationId === state.currentLocationId && creature.health > 0 && !creature.bond?.ownerId);
    const match = findNamed(candidates, (entry) => entry.name);
    const targetText = command.replace(/\b(domar|esclavizar|a|al|la|el|una|un|bestia|bestias|criatura|criaturas|fauna|animal|animales)\b/g, '').trim();
    const target = match.entry ?? (!match.count && !targetText && candidates.length === 1 ? candidates[0] : undefined);
    const method = command.includes('esclavizar') ? 'esclavizar' : 'domar';
    return target ? { type: 'bondCreature', targetId: target.id, method } : { type: 'invalidCommand', text };
  }
  if (/\b(liberar|soltar)\b/.test(command)) {
    const candidates = state.creatures.filter((creature) => creature.bond?.ownerId === state.player.id);
    const match = findNamed(candidates, (entry) => entry.name);
    const targetText = command.replace(/\b(liberar|soltar|a|al|la|el|una|un|bestia|bestias|criatura|criaturas|vinculo|vínculo|animal|animales)\b/g, '').trim();
    const target = match.entry ?? (!match.count && !targetText && candidates.length === 1 ? candidates[0] : undefined);
    return target ? { type: 'releaseCreature', targetId: target.id } : { type: 'invalidCommand', text };
  }
  if (command.includes('cazar') || command.includes('atacar')) {
    const candidates = state.creatures.filter((creature) => creature.locationId === state.currentLocationId && creature.health > 0);
    const match = findNamed(candidates, (entry) => entry.name);
    const targetText = command.replace(/\b(cazar|atacar|a|al|la|el|una|un|bestia|bestias|criatura|criaturas|fauna|animal|animales|monstruo|monstruos|disparar|golpear|cuerpo a cuerpo|a distancia)\b/g, '').trim();
    const target = match.entry ?? (!match.count && !targetText && candidates.length === 1 ? candidates[0] : undefined);
    const style = command.includes('cuerpo a cuerpo') || command.includes('golpear') ? 'melee'
      : command.includes('disparar') || command.includes('a distancia') ? 'ranged' : 'auto';
    if (target) return { type: 'attack', targetId: target.id, style };
    return state.expedition ? { type: 'exploreScar', mode: 'hunt', combatStyle: style } : { type: 'invalidCommand', text };
  }
  if (/\b(descansar|esperar|recuperar fuerzas)\b/.test(command)) return { type: 'wait' };
  if (/\b(aprender|estudiar|desbloquear)\b/.test(command)) {
    const offers = [...learnableSkills, ...getWorldMentalSkillOffers(state.themeId, state.seed)];
    const offer = findNamed(offers, (skill) => skill.name);
    return offer.entry ? { type: 'learnSkill', name: offer.entry.name } : { type: 'invalidCommand', text };
  }
  if (/\b(entrenar|adiestrar)\b/.test(command) && /\b(linaje|sangre|estirpe)\b/.test(command)) {
    const candidates = state.creatures.filter((creature) => creature.bond?.ownerId === state.player.id);
    const match = findNamed(candidates, (entry) => entry.name);
    const target = match.entry ?? (candidates.length === 1 ? candidates[0] : undefined);
    return target ? { type: 'trainBloodline', targetId: target.id } : { type: 'invalidCommand', text };
  }
  if (/\b(entrenar|adiestrar|mejorar)\b/.test(command) && /\b(todo|todos|todas|habilidades|aptitudes)\b/.test(command)) {
    const skill = findNamed(state.player.skills, (entry) => entry.name);
    return skill.entry ? { type: 'train', skillId: skill.entry.id } : { type: 'trainBatch' };
  }
  if (/\b(entrenar|practicar|ejercitar|mejorar|meditar|reforzar)\b/.test(command)) {
    const skill = findNamed(state.player.skills, (entry) => entry.name);
    if (skill.entry) return { type: 'train', skillId: skill.entry.id };
    const attributeMatchers: Array<[AttributeKey, RegExp]> = [
      ['fuerza', /\bfuerza\b/],
      ['reflejos', /\breflejos\b/],
      ['temple', /\btemple\b/],
      ['ingenio', /\bingenio\b/],
      ['sintonia', /\bsintonia\b/],
      ['nexo', /\bnexo\b/],
    ];
    const matched = attributeMatchers.find(([, pattern]) => pattern.test(command));
    if (matched) {
      const method: AttributeTrainingMethod = /\b(academia|instruccion|curso|clase)\b/.test(command)
        ? 'academia'
        : /\b(nexo|resonancia|meditar)\b/.test(command)
          ? 'nexo'
          : 'campo';
      return { type: 'trainAttribute', attribute: matched[0], method };
    }
  }
  if (command.includes('entrenar')) {
    const skill = findNamed(state.player.skills, (entry) => entry.name);
    return skill.entry ? { type: 'train', skillId: skill.entry.id } : { type: 'invalidCommand', text };
  }
  return { type: 'invalidCommand', text };
}

function shouldStopRepeat(outcome: ActionOutcome): boolean {
  return outcome.heading === 'Orden inválida' || outcome.heading === 'Señal perdida' || outcome.heading === 'Acción bloqueada';
}

function applyRepeatCooldown(outcome: ActionOutcome, commandKey: string, commandLabel: string, executedActions: number, now: number, clamped: boolean): ActionOutcome {
  const cooldownMs = getRepeatCooldownMs(executedActions);
  if (cooldownMs <= 0) return outcome;
  const cooldowns: Record<string, number> = {};
  for (const [key, until] of Object.entries(outcome.state.repeatCooldowns ?? {})) {
    if (getRepeatCooldownRemaining(until, now) > 0) cooldowns[key] = until;
  }
  cooldowns[commandKey] = now + cooldownMs;
  const limitNote = clamped ? ` La repetición se limitó a ×${MAX_REPEAT_QUANTITY}.` : '';
  const timerNote = ` Temporizador de repetición: «${commandLabel}» queda bloqueado para nuevos ×N durante ${formatRepeatDuration(cooldownMs)}.`;
  return {
    ...outcome,
    state: { ...outcome.state, repeatCooldowns: cooldowns },
    narrative: `${outcome.narrative}${limitNote}${timerNote}`,
  };
}

function performBeastAttack(
  state: GameState,
  targetId: string,
  requestedStyle: 'auto' | 'ranged' | 'melee',
  companion?: Creature,
): ActionOutcome {
  if (state.expedition) return fail(state, 'No puedes atacar fauna exterior desde el interior de una Cicatriz. Enfrenta a sus residentes con la acción de caza y recupera el botín solo mediante extracción.');
  const creature = state.creatures.find((candidate) => candidate.id === targetId && candidate.health > 0);
  if (!creature) return fail(state, 'No hay una criatura activa con esa identificación.');
  if (creature.locationId !== state.currentLocationId) return fail(state, 'La criatura no está en este sector. Las distancias del bestiario no permiten un ataque remoto.');
  if (creature.bond?.ownerId === state.player.id) return fail(state, 'No atacas a una criatura vinculada. Libérala antes si quieres romper el vínculo.');
  const location = state.locations.find((entry) => entry.id === state.currentLocationId);
  const weapon = state.player.inventory.find((item) => item.id === state.player.equipped.arma);
  const ammoKey = weaponAmmoKey(weapon);
  const hasAmmo = Boolean(ammoKey && itemCount(state.player.inventory, ammoKey) > 0);
  if (requestedStyle === 'ranged' && !ammoKey) return fail(state, 'No llevas un arma de fuego equipada. Elige combate cuerpo a cuerpo o equipa un arma compatible.');
  if (requestedStyle === 'ranged' && !hasAmmo) return fail(state, `El arma ${weapon?.name ?? ''} está descargada. Elige combate cuerpo a cuerpo o consigue munición compatible.`);
  const rng = createRng(actionSeed(state, companion ? `pet-assist:${companion.id}:${creature.id}` : `combat:${creature.id}`));
  const rangedWeapon = requestedStyle === 'ranged' || (requestedStyle === 'auto' && Boolean(ammoKey && hasAmmo));
  if (rangedWeapon && ammoKey) state.player.inventory = consumeByKey(state.player.inventory, ammoKey, 1);
  const combatWeapon = rangedWeapon || (weapon && !ammoKey) ? weapon : undefined;
  const excludedRangedWeapon = !rangedWeapon && ammoKey ? weapon?.id : undefined;
  const combatTerms = rangedWeapon ? ['armas de fuego', 'precisión', 'táctica', 'interfaz neuronal'] : ['pelea', 'combate cuerpo a cuerpo', 'precisión', 'táctica', 'mejoras físicas', 'interfaz neuronal'];
  const weaponSkill = getSkill(state, combatTerms);
  const fatiguePenalty = state.player.stamina < 4 ? 3 : state.player.stamina < 10 ? 1 : 0;
  const weaponPrecision = Math.max(0, Math.floor(equippedStat(state, 'precision', excludedRangedWeapon)));
  const companionFlankBonus = companion ? 2 : 0;
  const attackTarget = Math.max(1, 10 + creature.threat * 2 + fatiguePenalty - weaponPrecision - companionFlankBonus);
  const attack = rollCheck(state, `combat-${creature.id}-${rangedWeapon ? 'ranged' : 'melee'}${companion ? `-assist-${companion.id}` : ''}`, rangedWeapon ? 'reflejos' : 'fuerza', combatTerms, attackTarget);
  let narrative = companion ? `${companion.name} flanquea a ${creature.name} mientras tú abres el ataque. ` : '';
  let consequence: string | undefined;
  const equipmentDamage = equippedStat(state, 'damage', excludedRangedWeapon);
  const affinityMultiplier = weaponAffinityMultiplier(combatWeapon, creature);
  const exploitsWeakness = affinityMultiplier > 1;
  const meetsResistance = affinityMultiplier < 1;
  const companionDamage = companion ? Math.min(4, 1 + Math.floor(companion.intelligence / 3) + Math.floor((companion.bond?.loyalty ?? 0) / 40)) : 0;
  state.player.stamina = Math.max(0, state.player.stamina - (rangedWeapon ? 2 : 3));
  if (attack.success) {
    const damage = Math.max(1, Math.floor((state.player.attributes.fuerza + weaponSkill + equipmentDamage + companionDamage + intBetween(rng, 2, 6)) * affinityMultiplier));
    creature.health = Math.max(0, creature.health - damage);
    const affinityNote = exploitsWeakness ? 'La afinidad del equipo explota una debilidad conocida.' : meetsResistance ? 'La criatura resiste la afinidad de tu equipo.' : '';
    const assistNote = companion ? ` ${companion.name} suma +${companionDamage} de daño y +${companionFlankBonus} de ventaja táctica.` : '';
    narrative += `${rangedWeapon ? 'Disparas' : 'Golpeas cuerpo a cuerpo'} a ${creature.name}; pierde ${damage} de integridad y queda con ${creature.health}. ${affinityNote}${assistNote}`.trim();
    if (creature.health <= 0) {
      creature.population = Math.max(0, creature.population - 1);
      const levels = awardCharacterExperience(state, 18 + creature.threat * 3);
      const completed = recordMissionProgress(state, 'hunt', creature.locationId);
      const corpse = recordBeastCorpse(state, creature, `corpse:${creature.id}`, location?.name);
      narrative += ` La criatura cae; su cuerpo («${corpse.name}») queda en ${location?.name ?? 'el sector'} para recogerlo y desmantelarlo.`;
      if (completed.length) narrative += ` Evidencia de caza registrada para: ${completed.map((mission) => mission.title).join(', ')}.`;
      if (levels) narrative += ` Alcanzas el nivel ${state.player.level}.`;
      consequence = `Población local: ${creature.population}. Cuerpos en el sector: ${corpsesInSector(state, creature.locationId).length}.`;
    } else {
      const response = resolveCreatureResponse(state, creature, rng);
      state.player.health = Math.max(0, state.player.health - response.damage);
      state.player.stamina = Math.max(0, state.player.stamina - response.staminaLoss);
      narrative += ` ${response.narrative} Integridad propia ${state.player.health}/${state.player.maxHealth}.`;
    }
  } else {
    const response = resolveCreatureResponse(state, creature, rng);
    state.player.health = Math.max(0, state.player.health - response.damage);
    state.player.stamina = Math.max(0, state.player.stamina - response.staminaLoss);
    narrative += `${response.narrative} El objetivo conserva ${creature.health} de integridad.`;
  }
  awardAttributeExperience(state, rangedWeapon ? 'reflejos' : 'fuerza', attack.success ? 6 : 3);
  const combatLabel = rangedWeapon ? 'Combate a distancia' : 'Combate cuerpo a cuerpo';
  const modifierParts = weaponPrecision > 0 ? [`precisión del equipo −${weaponPrecision} al umbral`] : [];
  if (companion) modifierParts.push(`apoyo de ${companion.name} −${companionFlankBonus} al umbral`);
  const rollLabel = modifierParts.length ? `${combatLabel} · ${modifierParts.join(' · ')}` : combatLabel;
  return advance(state, `${combatLabel} · ${creature.name}`, narrative.trim(), withRoll(rollLabel, attack), 'combate', [], consequence);
}

export function performAction(initial: GameState, requested: GameAction, fieldPorts?: FieldActionPorts): ActionOutcome {
  return resolveAction(initial, requested, fieldPorts, false);
}

function resolveAction(initial: GameState, requested: GameAction, fieldPorts: FieldActionPorts | undefined, ownsState: boolean): ActionOutcome {
  const stateBase = ownsState ? initial : structuredClone(initial);
  if (requested.type === 'command') {
    const repeated = parseRepeatCommand(requested.text);
    if (repeated) {
      if (repeated.quantity < 1) return fail(stateBase, `La repetición debe ser al menos ×1.`);
      const initialAction = resolveCommand(stateBase, repeated.cleanText);
      if (initialAction.type === 'invalidCommand') return fail(stateBase, `No entiendo la orden "${requested.text}".`);
      const commandKey = getRepeatCommandKey(repeated.cleanText);
      const now = fieldPorts?.now?.() ?? Date.now();
      const remaining = getRepeatCooldownRemaining(stateBase.repeatCooldowns?.[commandKey], now);
      if (remaining > 0) return fail(stateBase, `Temporizador de repetición activo para «${repeated.cleanText.trim()}»: espera ${formatRepeatDuration(remaining)} antes de volver a usar ese comando ×N.`);
      let state = stateBase;
      const startTick = state.tick;
      const events: WorldEvent[] = [];
      let outcome: ActionOutcome | undefined;
      let executed = 0;
      for (let index = 0; index < repeated.quantity; index += 1) {
        const baseAction = resolveCommand(state, repeated.cleanText);
        if (baseAction.type === 'invalidCommand') {
          outcome = fail(state, `No entiendo la orden "${requested.text}".`);
          return applyRepeatCooldown({ ...outcome, events }, commandKey, repeated.cleanText, Math.max(0, state.tick - startTick), now, repeated.clamped);
        }
        outcome = resolveAction(state, baseAction, fieldPorts, true);
        state = outcome.state;
        events.push(...outcome.events);
        executed += 1;
        if (shouldStopRepeat(outcome) || outcome.state.player.health <= 0) {
          return applyRepeatCooldown({ ...outcome, events }, commandKey, repeated.cleanText, Math.max(0, state.tick - startTick), now, repeated.clamped);
        }
      }
      return applyRepeatCooldown({
        state,
        heading: `Repetición ×${executed}`,
        narrative: outcome?.narrative ?? `Se ejecutó la orden ${executed} veces.`,
        roll: outcome?.roll,
        events,
        consequence: outcome?.consequence,
      }, commandKey, repeated.cleanText, Math.max(0, state.tick - startTick), now, repeated.clamped);
    }
  }
  if (requested.type === 'repeat') {
    const requestedQuantity = Number.isFinite(requested.quantity) ? Math.floor(requested.quantity) : 1;
    const quantity = Math.max(1, Math.min(requestedQuantity, MAX_REPEAT_QUANTITY));
    const clamped = requestedQuantity > MAX_REPEAT_QUANTITY;
    const actionKey = getRepeatActionKey(requested.action);
    const actionLabel = `acción repetida (${requested.action.type})`;
    const now = fieldPorts?.now?.() ?? Date.now();
    const remaining = getRepeatCooldownRemaining(stateBase.repeatCooldowns?.[actionKey], now);
    if (remaining > 0) return fail(stateBase, `Temporizador de repetición activo para la ${actionLabel}: espera ${formatRepeatDuration(remaining)} antes de volver a usarla.`);
    let state = stateBase;
    const startTick = state.tick;
    const events: WorldEvent[] = [];
    let outcome: ActionOutcome | undefined;
    let executed = 0;
    for (let index = 0; index < quantity; index += 1) {
      outcome = resolveAction(state, requested.action, fieldPorts, true);
      state = outcome.state;
      events.push(...outcome.events);
      executed += 1;
      if (shouldStopRepeat(outcome) || outcome.state.player.health <= 0) {
        return applyRepeatCooldown({ ...outcome, events }, actionKey, actionLabel, Math.max(0, state.tick - startTick), now, clamped);
      }
    }
    return applyRepeatCooldown({
      state,
      heading: `Repetición ×${executed}`,
      narrative: outcome?.narrative ?? `Se ejecutó la orden ${executed} veces.`,
      roll: outcome?.roll,
      events,
      consequence: outcome?.consequence,
    }, actionKey, actionLabel, Math.max(0, state.tick - startTick), now, clamped);
  }
  let state = stateBase;
  const action = requested.type === 'command' ? resolveCommand(state, requested.text) : requested;
  if (state.player.health <= 0) return fail(state, 'La señal biométrica se extinguió. Esta partida terminó; inicia una nueva para volver al campo.');
  const env = currentEnvironment(state);
  const location = state.locations.find((candidate) => candidate.id === state.currentLocationId);
  const rng = createRng(actionSeed(state, action.type));

  switch (action.type) {
    case 'wait': {
      if (state.expedition) {
        state.player.stamina = Math.max(0, state.player.stamina - 2);
        return advance(state, 'Pausa táctica', 'El umbral no ofrece descanso. Pierdes 2 de energía mientras la presión dimensional sigue avanzando.', undefined, 'combate');
      }
      const restful = locationHasService(location, ['descanso', 'refugio']);
      const storage = locationHasService(location, 'almacenamiento');
      const filtered = toolHas(state, 'filtrado');
      const staminaGain = 6 + (restful ? 2 : 0) + (storage ? 2 : 0);
      const healthGain = (location?.settlementId ? 4 : 2) + (restful ? 4 : 0);
      state.player.stamina = Math.min(state.player.maxStamina, state.player.stamina + staminaGain);
      state.player.health = Math.min(state.player.maxHealth, state.player.health + healthGain);
      const restingCompanions = state.creatures.filter((creature) => creature.bond?.ownerId === state.player.id && creature.locationId === state.currentLocationId && creature.health > 0 && creature.health < creature.maxHealth);
      const companionHeal = (location?.settlementId ? 3 : 2) + (restful ? 4 : 0);
      for (const companion of restingCompanions) companion.health = Math.min(companion.maxHealth, companion.health + companionHeal);
      if (filtered) state.player.radiation = Math.max(0, state.player.radiation - 3);
      awardAttributeExperience(state, 'temple', 2);
      const serviceNotes = [
        restful ? 'El refugio acelera la recuperación' : '',
        storage ? 'El almacenamiento seguro repone suministros' : '',
        filtered ? 'El filtro portátil limpia el agua y reduce la radiación' : '',
        restingCompanions.length ? `${restingCompanions.length} criatura(s) vinculada(s) recuperan hasta ${companionHeal} de integridad` : '',
      ].filter(Boolean);
      const serviceNote = serviceNotes.length ? ` ${serviceNotes.join('; ')}.` : '';
      return advance(state, 'Pausa táctica', `El tiempo pasa mientras recuperas fuerzas. Las rutas y los mercados no esperan.${serviceNote}`, undefined, 'accion');
    }
    case 'travel': {
      if (state.expedition) return fail(state, 'No puedes salir de una Cicatriz cambiando de sector. Usa la acción de extracción; mientras sigas dentro, el umbral conserva su presión.');
      const destination = findKnownLocation(state, action.locationId);
      if (!destination) return fail(state, 'No hay coordenadas válidas para ese destino.');
      if (destination.id === state.currentLocationId) return fail(state, 'Ya estás en ese sector.');
      if (location && location.connections.length && !location.connections.includes(destination.id)) return fail(state, 'No existe una ruta conocida hasta ese sector. Explora un enlace o elige una conexión del mapa.');
      const changesChunk = chunkIdForLocation(destination) !== getActiveChunkId(state);
      if (changesChunk) {
        if (!activateKnownChunk(state, destination.id)) return fail(state, 'No hay coordenadas válidas para ese destino.');
      } else {
        state.currentLocationId = destination.id;
        for (const creature of state.creatures) {
          if (creature.bond?.ownerId === state.player.id) {
            creature.locationId = destination.id;
            creature.territory = destination.id;
          }
        }
      }
      const arrived = state.locations.find((candidate) => candidate.id === destination.id) ?? destination;
      arrived.discovered = true;
      state.discoveries = Array.from(new Set([...state.discoveries, arrived.id]));
      const cost = Math.max(1, Math.ceil(arrived.danger / 2));
      state.player.stamina = Math.max(0, state.player.stamina - cost);
      if (arrived.environment === 'paramo' || arrived.environment === 'marisma') {
        const contamination = Math.max(0, intBetween(rng, 0, arrived.danger) - (toolHas(state, 'filtrado') ? 1 : 0));
        state.player.radiation = Math.min(100, state.player.radiation + contamination);
      }
      const completed = recordMissionProgress(state, 'visit', arrived.id);
      awardAttributeExperience(state, 'reflejos', 3);
      const evidence = completed.length ? ` Evidencia de visita registrada para: ${completed.map((mission) => mission.title).join(', ')}.` : '';
      return advance(state, `Tránsito · ${arrived.name}`, `Cruzas hasta ${arrived.name}, en ${arrived.region}. El riesgo local figura en ${arrived.danger}/10.${evidence}`, undefined, 'accion');
    }
    case 'scout': {
      if (!fieldPorts) return fail(state, 'La exploración requiere los servicios de generación de frontera.');
      if (state.expedition) return fail(state, 'La expedición bloquea la exploración de frontera; extrae primero.');
      if (!location) return fail(state, 'No hay una posición registrada desde la que abrir una ruta.');
      const seed = actionSeed(state, `scout:${location.id}`);
      const originCoordinate = getChunkCoordinates(chunkIdForLocation(location));
      const coordinate = findFrontierCoordinate(originCoordinate, getOccupiedChunkIds(state), rng);
      if (!coordinate) return fail(state, 'No hay espacio en la frontera de este sector. Cruza a una ruta exterior antes de seguir explorando.');
      const chunk = fieldPorts.generateWorldChunk(state.seed, coordinate, { themeId: state.themeId, factions: state.factions, tick: state.worldTick });
      const newLocation = chunk.locations[0];
      if (!newLocation) return fail(state, 'La coordenada explorada no contiene un sector válido.');
      if (getKnownLocations(state).some((candidate) => candidate.id === newLocation.id)) return fail(state, 'Esta semilla ya produjo una coordenada idéntica; avanza el tiempo y vuelve a explorar.');
      if (getKnownLocations(state).some((candidate) => candidate.name === newLocation.name)) newLocation.name = `${newLocation.name} · ${coordinate.x},${coordinate.y}`;
      newLocation.chunkId = chunk.id;
      newLocation.chunkX = chunk.x;
      newLocation.chunkY = chunk.y;
      newLocation.discovered = true;
      newLocation.connections = Array.from(new Set([...(newLocation.connections ?? []), location.id]));
      location.connections = Array.from(new Set([...location.connections, newLocation.id]));

      if (rng() < 0.34) {
        const faction = fieldPorts.generateFaction(forkSeed(seed, 'emergent-faction'), undefined, [newLocation.id]);
        faction.relations = Object.fromEntries(state.factions.map((existing) => [existing.id, -5]));
        for (const existing of state.factions) existing.relations[faction.id] = -5;
        state.factions.push(faction);
        newLocation.factionControl = faction.name;
      }
      setArchivedChunk(state, chunk);
      state.discoveries = Array.from(new Set([
        ...state.discoveries,
        newLocation.id,
        ...chunk.creatures.map((creature) => creature.id),
        ...chunk.scars.map((scar) => scar.id),
      ]));
      if (state.missions.length < 12) state.missions.push(fieldPorts.generateMission(forkSeed(seed, 'new-contract'), getKnownLocations(state), state.factions));
      awardAttributeExperience(state, 'ingenio', 4);
      // Caja de exploración: probabilidad baja, nunca garantizada.
      const scoutSource: BoxSource = 'exploracion';
      const scoutOrigin = { name: newLocation.name, category: 'region', material: newLocation.environment, properties: [...newLocation.tags, ...newLocation.resources], environment: newLocation.environment };
      let scoutBoxNote = '';
      if (shouldBoxDropFrom(scoutSource, createRng(actionSeed(state, `scout-box:${newLocation.id}`)), state.player.inventory)) {
        const scoutBox = createRandomBox(actionSeed(state, `scout-box:${newLocation.id}`), scoutSource, scoutOrigin, newLocation.environment, state.player.level, newLocation.biomeId);
        scoutBox.quantity = 1;
        state.player.inventory = addItem(state.player.inventory, scoutBox);
        scoutBoxNote = ` También hallas una caja precintada: ${scoutBox.name}.`;
      }
      const event: WorldEvent = { id: makeId(state, 'evt-frontier'), tick: state.worldTick, title: 'Nueva ruta cartografiada', description: `Se registra ${newLocation.name} en ${newLocation.region}. ${chunk.creatures.length} individuos de fauna local y ${chunk.npcs.length} contacto(s) quedan en el registro; el sector entra a la red de rutas.`, kind: 'jugador', locationId: newLocation.id };
      return advance(state, `Frontera · ${newLocation.name}`, `${newLocation.description} Marcas una conexión de regreso a ${location.name}; la ruta queda abierta para exploración futura.${scoutBoxNote}`, undefined, 'descubrimiento', [event]);
    }
    case 'scan': {
      if (!fieldPorts) return fail(state, 'La lectura requiere los servicios de generación de Cicatrices.');
      if (state.expedition) return fail(state, 'El lector externo no puede rastrear otro umbral mientras sigues dentro de una Cicatriz. Extrae primero.');
      const theme = getWorldTheme(state.themeId);
      const scar = fieldPorts.generateScar(actionSeed(state, 'scan'), env, location?.biomeId, state.worldTick);
      if (theme.id !== DEFAULT_WORLD_THEME_ID) {
        const index = parseInt(scar.id.slice(-8), 16) || 0;
        scar.name = theme.scarNames[index % theme.scarNames.length]!;
        scar.dimension = theme.dimensionNames[index % theme.dimensionNames.length]!;
        const localize = (value: string) => localizeWorldText(value, theme);
        scar.biomeName = scar.biomeName ? localize(scar.biomeName) : scar.biomeName;
        scar.anomaly = localize(scar.anomaly);
        scar.ecosystem = localize(scar.ecosystem);
        scar.extraction = localize(scar.extraction);
        scar.resources = scar.resources.map(localize);
        scar.technology = scar.technology.map(localize);
        scar.hazards = scar.hazards.map(localize);
        scar.events = scar.events.map(localize);
      }
      scar.originLocationId = state.currentLocationId;
      const residents = fieldPorts.generateLocalFauna(forkSeed(state.seed, `scan-ecosystem:${scar.id}`), scar.environment, scar.id, scar.instability, scar.biomeId)
        .map((creature) => {
          if (theme.id === DEFAULT_WORLD_THEME_ID) return { ...creature, discovered: false };
          const localize = (value: string) => localizeWorldText(value, theme);
          return {
            ...creature,
            discovered: false,
            name: localize(creature.name),
            species: localize(creature.species),
            category: localize(creature.category),
            variant: localize(creature.variant),
            lineage: localize(creature.lineage),
            behavior: localize(creature.behavior),
            ecology: localize(creature.ecology),
            territory: localize(creature.territory),
            biomeName: creature.biomeName ? localize(creature.biomeName) : creature.biomeName,
            traits: creature.traits.map(localize),
            abilities: creature.abilities.map(localize),
            resistances: creature.resistances.map(localize),
            weaknesses: creature.weaknesses.map(localize),
            resources: creature.resources.map(localize),
          };
        });
      scar.residentCreatureIds = residents.map((creature) => creature.id);
      scar.creatures = Array.from(new Set(residents.map((creature) => creature.species)));
      state.creatures.push(...residents.map((resident) => inheritLineageProgress(state, resident)));
      state.scars.unshift({ ...scar, discovered: true });
      state.discoveries = Array.from(new Set([...state.discoveries, scar.id]));
      const completed = recordMissionProgress(state, 'scan', state.currentLocationId);
      awardAttributeExperience(state, 'ingenio', 4);
      const event: WorldEvent = { id: makeId(state, 'evt-scan'), tick: state.worldTick, title: 'Lectura de Cicatriz', description: `${scar.name}: ${scar.anomaly}. Inestabilidad inicial ${scar.instability}%. Extracción: ${scar.extraction}.`, kind: 'cicatriz', locationId: state.currentLocationId };
      const evidence = completed.length ? ` Evidencia de escaneo registrada para: ${completed.map((mission) => mission.title).join(', ')}.` : '';
      return advance(state, `Lectura dimensional · ${scar.name}`, `El lector encuentra una Cicatriz en ${scar.dimension}. ${scar.anomaly} Condición de extracción: ${scar.extraction}.${evidence}`, undefined, 'descubrimiento', [event]);
    }
    case 'enterScar': {
      const scar = state.scars.find((candidate) => candidate.id === action.scarId);
      if (!scar || !isScarAccessible(scar)) return fail(state, 'Ese fenómeno ya no conserva un umbral cruzable; su lectura permanece en el registro histórico.');
      if (state.expedition) return fail(state, 'Ya estás dentro de otra Cicatriz; extrae antes de cruzar un segundo umbral.');
      const stealthBonus = Math.min(3, Math.floor(getSkill(state, ['sigilo', 'espionaje']) / 2));
      state.expedition = { scarId: scar.id, turns: 0, collected: [], discovered: [], extractionWindow: Math.max(2, Math.floor((100 - scar.instability) / 15)) + stealthBonus, apexAwakened: Boolean(scar.apexId || scar.apexDefeated) };
      const quietEntry = stealthBonus ? ` La aproximación silenciosa amplía la ventana de extracción en ${stealthBonus} movimiento(s).` : '';
      return advance(state, `Cruce · ${scar.name}`, `Cruzas el umbral. El terreno interno responde a otra geometría; la señal de retorno conserva una ventana de ${state.expedition.extractionWindow} movimientos.${quietEntry}`, undefined, 'accion');
    }
    case 'exploreScar': {
      if (!state.expedition) return fail(state, 'No estás dentro de una Cicatriz. Usa el lector para localizar una y decide si cruzas.');
      const scar = state.scars.find((candidate) => candidate.id === state.expedition?.scarId);
      if (!scar || !isScarAccessible(scar)) return fail(state, 'El enlace ya no está activo; la extracción inmediata es la única opción.');
      const huntWeapon = action.mode === 'hunt' ? state.player.inventory.find((item) => item.id === state.player.equipped.arma) : undefined;
      const huntAmmoKey = action.mode === 'hunt' ? weaponAmmoKey(huntWeapon) : undefined;
      const requestedHuntStyle = action.combatStyle ?? 'auto';
      const hasHuntAmmo = Boolean(huntAmmoKey && itemCount(state.player.inventory, huntAmmoKey) > 0);
      if (action.mode === 'hunt' && requestedHuntStyle === 'ranged' && !huntAmmoKey) return fail(state, 'No llevas un arma de fuego equipada; usa caza automática o cuerpo a cuerpo.');
      if (action.mode === 'hunt' && requestedHuntStyle === 'ranged' && !hasHuntAmmo) return fail(state, `El arma ${huntWeapon?.name ?? ''} está descargada. Cambia a combate cuerpo a cuerpo o consigue munición compatible.`);
      const huntRanged = action.mode === 'hunt' && (requestedHuntStyle === 'ranged' || (requestedHuntStyle === 'auto' && Boolean(huntAmmoKey && hasHuntAmmo)));
      const huntCombatWeapon = action.mode === 'hunt' && huntRanged ? huntWeapon
        : huntWeapon && !weaponAmmoKey(huntWeapon) ? huntWeapon : undefined;
      const instabilityCost = action.mode === 'survey' ? 5 : action.mode === 'salvage' ? 12 : 18;
      scar.instability = Math.min(100, scar.instability + instabilityCost + Math.floor(rng() * 5));
      scar.state = scar.instability >= 88 ? 'colapsando' : scar.instability >= 60 ? 'volatil' : scar.instability >= 25 ? 'estable' : 'latente';
      state.expedition.turns += 1;
      state.expedition.extractionWindow = Math.max(0, state.expedition.extractionWindow - 1);
      const huntTerms = huntRanged ? ['armas de fuego', 'precisión', 'táctica', 'interfaz neuronal'] : ['pelea', 'combate cuerpo a cuerpo', 'precisión', 'táctica', 'mejoras físicas', 'interfaz neuronal'];
      const actionTerms = action.mode === 'survey' ? ['cicatriz', 'dimensional', 'análisis de cicatrices', 'xenobiología', 'percepción aumentada', 'espionaje'] : action.mode === 'salvage' ? ['electrónica', 'tecnología', 'tecnología dimensional', 'intrusión informática', 'acceso a sistemas'] : huntTerms;
      const roll = rollCheck(state, `scar-${action.mode}`, action.mode === 'hunt' && !huntRanged ? 'fuerza' : action.mode === 'hunt' ? 'reflejos' : 'ingenio', actionTerms, Math.max(10, 14 + scar.instability / 8));
      state.player.stamina = Math.max(0, state.player.stamina - (action.mode === 'hunt' ? 2 : 1));
      awardAttributeExperience(state, action.mode === 'hunt' ? (huntRanged ? 'reflejos' : 'fuerza') : 'ingenio', 4);
      if (action.mode !== 'hunt') awardAttributeExperience(state, 'temple', 2);
      let narrative = '';
      let missionEvidence = '';
      let kind: JournalEntry['kind'] = action.mode === 'hunt' ? 'combate' : 'accion';
      let specific: WorldEvent[] = [];
      if (action.mode === 'survey') {
        const discovery = scar.hazards[Math.floor(rng() * Math.max(1, scar.hazards.length))] ?? scar.ecosystem;
        if (roll.success) {
          if (!state.expedition.discovered.includes(discovery)) state.expedition.discovered.push(discovery);
          const completed = recordMissionProgress(state, 'survey', scar.originLocationId ?? state.currentLocationId);
          missionEvidence = completed.length ? ` Evidencia de análisis registrada para: ${completed.map((mission) => mission.title).join(', ')}.` : '';
          awardCharacterExperience(state, 6);
          narrative = `La lectura confirma ${discovery}. La presión dimensional sube a ${scar.instability}%.${missionEvidence}`;
        } else {
          narrative = `La geometría corta la lectura a mitad de línea. Queda sin confirmar ${discovery}; la presión sube a ${scar.instability}%.`;
        }
      } else if (action.mode === 'salvage') {
        if (roll.success) {
          const loot = salvageScarContent(state, scar);
          if (loot) {
            state.expedition.collected.push(loot);
            awardCharacterExperience(state, 4);
            narrative = `Recuperas ${loot.name} (${loot.rarity.replace('_', ' ')}). El registro de recursos del sitio se reduce; el hallazgo debe llegar a extracción. Inestabilidad: ${scar.instability}%.`;
          } else {
            narrative = `Los depósitos registrados de ${scar.name} están agotados. La maniobra aún eleva la inestabilidad a ${scar.instability}%.`;
          }
          // Caja de exploración: probabilidad baja, nunca garantizada.
          const explorationSource: BoxSource = 'exploracion';
          const scarOrigin = {
            name: scar.name,
            category: scar.environment,
            material: scar.resources?.[0] ?? '',
            properties: [...scar.hazards, ...scar.technology],
            environment: scar.environment,
          };
          if (shouldBoxDropFrom(explorationSource, createRng(actionSeed(state, `scar-box:${scar.id}`)), state.expedition.collected)) {
            const scarBox = createRandomBox(actionSeed(state, `scar-box:${scar.id}`), explorationSource, scarOrigin, scar.environment, state.player.level, scar.biomeId);
            scarBox.quantity = 1;
            state.expedition.collected.push(scarBox);
            narrative += ` También hallas una caja precintada: ${scarBox.name}.`;
          }
        } else {
          state.player.health = Math.max(0, state.player.health - 3);
          narrative = `Un pliegue corta el acceso. Pierdes 3 de integridad y el intento no libera material; la señal marca ${scar.instability}%.`;
        }
      } else {
        const threat = scar.apexId ? 10 : 5;
        const encounterRoll = rng();
        let creature = state.creatures.find((candidate) => candidate.locationId === scar.id && candidate.health > 0 && (scar.apexId ? candidate.id === scar.apexId : candidate.foodChain !== 'apex'));
        if (!creature && scar.apexId) {
          creature = inheritLineageProgress(state, createApex(state, scar));
          scar.residentCreatureIds = Array.from(new Set([...(scar.residentCreatureIds ?? []), creature.id]));
          scar.creatures = Array.from(new Set([...scar.creatures, creature.species]));
          state.creatures.unshift(creature);
          state.knownCreatureIds = Array.from(new Set([...state.knownCreatureIds, creature.id]));
        } else if (!creature && encounterRoll > 0.38) {
          const encounter = generateEncounter(actionSeed(state, `scar-beast:${scar.id}`), scar.environment, scar.id, scar.instability, scar.biomeId)
            .map((member) => inheritLineageProgress(state, member));
          creature = encounter[0];
          if (creature) {
            creature.threat = Math.max(creature.threat, threat);
            scar.residentCreatureIds = Array.from(new Set([...(scar.residentCreatureIds ?? []), ...encounter.map((member) => member.id)]));
            scar.creatures = Array.from(new Set([...scar.creatures, ...encounter.map((member) => member.species)]));
            state.creatures.unshift(...encounter);
            state.knownCreatureIds = Array.from(new Set([...state.knownCreatureIds, ...encounter.map((member) => member.id)]));
          }
        }
        if (creature) {
          creature.discovered = true;
          state.knownCreatureIds = Array.from(new Set([...state.knownCreatureIds, creature.id]));
          if (huntRanged && huntAmmoKey) state.player.inventory = consumeByKey(state.player.inventory, huntAmmoKey, 1);
          if (roll.success) {
            const excludedRangedWeapon = !huntRanged && huntWeapon && weaponAmmoKey(huntWeapon) ? huntWeapon.id : undefined;
            const damage = Math.max(2, Math.floor((state.player.attributes.fuerza + getSkill(state, actionTerms) + equippedStat(state, 'damage', excludedRangedWeapon) + intBetween(rng, 1, 5)) * weaponAffinityMultiplier(huntCombatWeapon, creature)));
            creature.health = Math.max(0, creature.health - damage);
            const affinityNote = weaponAffinityMultiplier(huntCombatWeapon, creature) > 1 ? ' La afinidad del equipo explota una debilidad conocida.' : weaponAffinityMultiplier(huntCombatWeapon, creature) < 1 ? ' La criatura resiste la afinidad de tu equipo.' : '';
            if (creature.health <= 0) {
              creature.population = Math.max(0, creature.population - 1);
              const corpse = recordBeastCorpse(state, creature, `scar-corpse:${creature.id}`, scar.name);
              let relicNote = '';
              if (creature.foodChain === 'apex') {
                const trophy = generateItem(actionSeed(state, `scar-trophy:${creature.id}`), 'reliquia', scar.environment, state.player.level, scar.biomeId);
                trophy.name = creature.resources[0] ?? trophy.name;
                trophy.quantity = 1;
                state.expedition.collected.push(trophy);
                relicNote = ` Recuperas también la reliquia ${trophy.name}.`;
                scar.apexId = undefined;
                scar.apexDefeated = true;
              }
              const completed = recordMissionProgress(state, 'hunt', scar.originLocationId ?? state.currentLocationId);
              const levels = awardCharacterExperience(state, 18 + creature.threat * 3);
              const missionNote = completed.length ? ` Evidencia de caza registrada para: ${completed.map((mission) => mission.title).join(', ')}.` : '';
              const levelNote = levels ? ` Alcanzas el nivel ${state.player.level}.` : '';
              narrative = `Derribas a ${creature.name} con ${damage} de daño. Su cuerpo («${corpse.name}») queda registrado como botín en campo para desmantelarlo tras la extracción.${relicNote}${affinityNote}${missionNote}${levelNote}`;
            } else {
              const response = resolveCreatureResponse(state, creature, rng, 2);
              state.player.health = Math.max(0, state.player.health - response.damage);
              state.player.stamina = Math.max(0, state.player.stamina - response.staminaLoss);
              narrative = `Impactas a ${creature.name} por ${damage}. ${response.narrative} Integridad: ${state.player.health}/${state.player.maxHealth}.${affinityNote}`;
            }
          } else {
            const response = resolveCreatureResponse(state, creature, rng, 2);
            state.player.health = Math.max(0, state.player.health - response.damage);
            state.player.stamina = Math.max(0, state.player.stamina - response.staminaLoss);
            narrative = `${response.narrative} La salida queda a contraluz de la señal.`;
          }
          kind = 'combate';
        } else {
          narrative = `Sigues el rastro sin forzar contacto. La inestabilidad llega a ${scar.instability}%.`;
        }
      }
      if (scar.instability >= 100) {
        scar.collapsed = true;
        scar.state = 'sellada';
        specific.push({ id: makeId(state, 'evt-collapse'), tick: state.worldTick, title: 'Cicatriz colapsada', description: `${scar.name} pierde la ventana estable; todo botín aún no extraído queda en riesgo.`, kind: 'cicatriz' });
      }
      if (!state.expedition.apexAwakened && !scar.apexDefeated && !scar.collapsed && scar.instability >= 70 && rng() > 0.82) {
        state.expedition.apexAwakened = true;
        const apex = inheritLineageProgress(state, createApex(state, scar));
        scar.apexId = apex.id;
        scar.residentCreatureIds = Array.from(new Set([...(scar.residentCreatureIds ?? []), apex.id]));
        scar.creatures = Array.from(new Set([...scar.creatures, apex.species]));
        state.creatures.unshift(apex);
        state.knownCreatureIds = Array.from(new Set([...state.knownCreatureIds, apex.id]));
        specific.push({ id: makeId(state, 'evt-apex'), tick: state.worldTick, title: 'Firma Apex', description: `Una entidad Apex responde desde el interior de ${scar.name}. La extracción recomendada es inmediata.`, kind: 'cicatriz' });
        narrative += ' Una firma Apex entra en el lector; no corresponde a fauna común.';
      }
      if (scar.events.length && rng() < 0.32) {
        const anomalyEvent = scar.events[intBetween(rng, 0, scar.events.length - 1)];
        if (anomalyEvent && !state.expedition.discovered.includes(anomalyEvent)) {
          state.expedition.discovered.push(anomalyEvent);
          narrative += ` La geometría cambia: ${anomalyEvent}.`;
          specific.push({ id: makeId(state, 'evt-scar-event'), tick: state.worldTick, title: 'Evento dimensional', description: `${scar.name}: ${anomalyEvent}.`, kind: 'cicatriz', locationId: state.currentLocationId });
        }
      }
      const rollLabel = action.mode === 'survey' ? 'Análisis de Cicatrices' : action.mode === 'salvage' ? 'Tecnología / Intrusión' : huntRanged ? 'Combate a distancia' : 'Combate cuerpo a cuerpo';
      return advance(state, action.mode === 'survey' ? 'Lectura de campo' : action.mode === 'salvage' ? 'Recuperación' : 'Contacto hostil', narrative, withRoll(rollLabel, roll), kind, specific, `Inestabilidad ${scar.instability}% · ventana de extracción ${state.expedition.extractionWindow} movimientos.`);
    }
    case 'extract': {
      if (!state.expedition) return fail(state, 'No hay una expedición activa que extraer.');
      const expedition = state.expedition;
      const scar = state.scars.find((candidate) => candidate.id === expedition.scarId);
      if (!scar) return fail(state, 'No se localiza el registro del umbral.');
      const routePenalty = extractionConditionPenalty(scar.extraction);
      const extractionTarget = Math.max(8, Math.floor(scar.instability * 0.62) + 8 + routePenalty + (expedition.extractionWindow <= 0 ? 15 : 0));
      const roll = rollCheck(state, 'extraction', 'sintonia', ['cicatriz', 'sintonia', 'dimensional'], extractionTarget);
      const success = roll.success && isScarAccessible(scar);
      let narrative: string;
      let actualRecovered: Item[] = [];
      let collapseEvent: WorldEvent | undefined;
      if (success) {
        const multiplier = scar.instability >= 80 ? 0.65 : 1;
        const recovered = expedition.collected.filter(() => rng() <= multiplier);
        actualRecovered = recovered;
        state.player.inventory = recovered.reduce(addItem, state.player.inventory);
        const levels = awardCharacterExperience(state, 20 + recovered.length * 8);
        narrative = `La salida aguanta. Recuperas ${recovered.length} pieza(s) y vuelves con ${state.player.health} de integridad.`;
        if (levels) narrative += ` Alcanzas el nivel ${state.player.level}.`;
        scar.state = scar.instability > 55 ? 'volatil' : 'estable';
      } else {
        const loss = Math.min(state.player.health, intBetween(rng, 4, 11));
        state.player.health = Math.max(0, state.player.health - loss);
        const retained = expedition.collected.filter(() => rng() > 0.6);
        actualRecovered = retained;
        state.player.inventory = retained.reduce(addItem, state.player.inventory);
        narrative = `La ruta se pliega antes del punto de anclaje. Pierdes ${loss} de integridad; ${expedition.collected.length - retained.length} hallazgo(s) quedan dentro.`;
        scar.instability = Math.min(100, scar.instability + 10);
        if (scar.instability >= 100) {
          const newlyCollapsed = !scar.collapsed;
          scar.collapsed = true;
          scar.state = 'sellada';
          if (newlyCollapsed) collapseEvent = { id: makeId(state, 'evt-extract-collapse'), tick: state.worldTick, title: 'Cicatriz sellada tras extracción fallida', description: `${scar.name} alcanza inestabilidad crítica; el umbral queda sellado y no admite otra incursión.`, kind: 'cicatriz', locationId: state.currentLocationId };
        }
      }
      const recoveredMissions = recordRecoveredMissionProgress(state, scar.originLocationId ?? state.currentLocationId, actualRecovered);
      if (recoveredMissions.length) narrative += ` Evidencia de recuperación registrada para: ${recoveredMissions.map((mission) => mission.title).join(', ')}.`;
      if (routePenalty > 0) narrative += ` La condición «${scar.extraction}» añade +${routePenalty} al umbral de extracción.`;
      state.expedition = undefined;
      const event: WorldEvent = { id: makeId(state, 'evt-extract'), tick: state.worldTick, title: success ? 'Extracción confirmada' : 'Extracción comprometida', description: success ? `${state.player.name} regresa de ${scar.name} con ${expedition.collected.length} hallazgo(s) registrado(s).` : `Una expedición sale de ${scar.name} con pérdida de integridad y botín.`, kind: 'cicatriz', locationId: state.currentLocationId };
      awardAttributeExperience(state, 'sintonia', success ? 6 : 3);
      const rollLabel = routePenalty > 0 ? `Sintonía dimensional · condición de ruta +${routePenalty}` : 'Sintonía dimensional';
      return advance(state, success ? 'Extracción' : 'Extracción fallida', narrative, withRoll(rollLabel, roll), success ? 'descubrimiento' : 'combate', collapseEvent ? [event, collapseEvent] : [event], success ? 'El botín extraído pasa al inventario.' : 'El motor conserva únicamente el botín que el chequeo permitió recuperar.');
    }
    case 'attack':
      return performBeastAttack(state, action.targetId, action.style ?? 'auto');
    case 'bondCreature': {
      if (state.expedition) return fail(state, 'Los vínculos de fauna se gestionan fuera de una Cicatriz.');
      const creature = state.creatures.find((candidate) => candidate.id === action.targetId && candidate.health > 0);
      if (!creature) return fail(state, 'No hay una criatura activa con esa identificación.');
      if (creature.locationId !== state.currentLocationId) return fail(state, 'La criatura debe estar en el sector actual para establecer un vínculo.');
      if (creature.bond) return fail(state, 'La criatura ya está vinculada.');
      const bondCapacity = getBondedCreatureCapacity(state.player.attributes);
      if (state.creatures.filter((candidate) => candidate.bond?.ownerId === state.player.id).length >= bondCapacity) return fail(state, `Solo puedes mantener ${bondCapacity} vínculos de criatura a la vez. Aumenta tu estadística Nexo para ampliar la capacidad.`);
      const taming = action.method === 'domar';
      const healthLimit = taming ? 0.65 : 0.25;
      if (creature.health / creature.maxHealth > healthLimit) {
        return fail(state, taming ? 'Debilita a la criatura hasta dejarla con 65% de integridad o menos antes de intentar domarla.' : 'Para someterla debe estar reducida a 25% de integridad o menos.');
      }
      const attribute = taming ? 'sintonia' : 'fuerza';
      const skills = taming ? ['supervivencia', 'medicina', 'saber de portales'] : ['pelea', 'resistencia', 'táctica'];
      const difficulty = 10 + creature.threat * 2 + Math.floor(creature.aggression / 2) + (taming ? 0 : 4);
      const check = rollCheck(state, `${action.method}:${creature.id}`, attribute, skills, difficulty);
      let narrative: string;
      if (check.success) {
        creature.bond = { kind: action.method === 'domar' ? 'domada' : 'esclavizada', ownerId: state.player.id, loyalty: taming ? 75 : 25, bondedAtTick: state.worldTick };
        creature.population = Math.max(0, creature.population - 1);
        const lineage = creature.lineageBondRewarded
          ? 'Este individuo ya integró la experiencia de su primer vínculo.'
          : gainLineageExperience(state, creature, 1);
        creature.lineageBondRewarded = true;
        awardAttributeExperience(state, taming ? 'sintonia' : 'fuerza', 8);
        awardAttributeExperience(state, 'nexo', 4);
        narrative = taming
          ? `${creature.name} acepta tu presencia y queda domada con lealtad ${creature.bond.loyalty}/100. ${lineage}`
          : `Sometes a ${creature.name}; queda esclavizada con lealtad ${creature.bond.loyalty}/100 y puede rebelarse si el vínculo se deteriora. ${lineage}`;
      } else {
        const response = resolveCreatureResponse(state, creature, rng);
        state.player.health = Math.max(0, state.player.health - response.damage);
        state.player.stamina = Math.max(0, state.player.stamina - response.staminaLoss);
        narrative = `El vínculo falla. ${response.narrative}`;
      }
      return advance(state, `${taming ? 'Vínculo de confianza' : 'Sometimiento'} · ${creature.name}`, narrative, withRoll(taming ? 'Sintonía / supervivencia' : 'Fuerza / combate', check), check.success ? 'descubrimiento' : 'combate');
    }
    case 'extractCreaturePower': {
      if (state.expedition) return fail(state, 'La extracción de capacidades requiere una instalación estable fuera de una Cicatriz.');
      const creature = state.creatures.find((candidate) => candidate.id === action.targetId && candidate.health > 0);
      if (!creature || creature.locationId !== state.currentLocationId || creature.bond?.ownerId !== state.player.id) return fail(state, 'Solo puedes extraer capacidades de una criatura viva y vinculada en este sector.');
      if (creature.powerExtracted) return fail(state, 'Ya extrajiste una capacidad de esta criatura.');
      if (state.player.beastPowers.length >= MAX_BEAST_POWERS) return fail(state, `El límite de ${MAX_BEAST_POWERS} poderes de criatura está completo.`);
      const ability = creature.abilities[0] ?? creature.traits[0] ?? creature.species;
      const bonus = creature.lineageTier === 'superior' ? 3 : creature.lineageTier === 'intermedio' ? 2 : 1;
      state.player.beastPowers.push({
        id: makeId(state, `beast-power-${creature.id}`),
        name: ability,
        sourceCreatureId: creature.id,
        sourceSpecies: creature.species,
        lineage: creature.lineage,
        lineageTier: creature.lineageTier,
        attribute: getCreatureAffinityAttribute(creature),
        bonus,
        acquiredTick: state.worldTick,
      });
      creature.powerExtracted = true;
      creature.health = Math.max(1, creature.health - Math.ceil(creature.maxHealth * 0.15));
      creature.bond.loyalty = Math.max(0, creature.bond.loyalty - (creature.bond.kind === 'domada' ? 20 : 10));
      if (creature.bond.loyalty === 0) creature.bond = undefined;
      const lineage = gainLineageExperience(state, creature, 1);
      awardAttributeExperience(state, 'sintonia', 5);
      return advance(state, `Eco de linaje · ${creature.species}`, `Integras «${ability}» de linaje ${creature.lineageTier}. Aporta +${bonus} ${state.player.beastPowers[state.player.beastPowers.length - 1]!.attribute} a tus tiradas compatibles, hasta +3 por atributo. ${lineage}`, undefined, 'descubrimiento');
    }
    case 'trainBloodline': {
      if (state.expedition) return fail(state, 'El entrenamiento de linajes no es seguro dentro de una Cicatriz.');
      const creature = state.creatures.find((candidate) => candidate.id === action.targetId && candidate.bond?.ownerId === state.player.id);
      if (!creature) return fail(state, 'Necesitas una criatura vinculada para entrenar su linaje.');
      if (creature.locationId !== state.currentLocationId) return fail(state, 'La criatura vinculada debe acompañarte en el sector actual para entrenar su linaje.');
      if (!creature.lineageEvolvable || creature.lineageTier === 'superior') return fail(state, 'Este linaje no puede ascender más.');
      if (state.player.credits < 25) return fail(state, 'El entrenamiento especializado requiere 25 créditos.');
      state.player.credits -= 25;
      const lineage = gainLineageExperience(state, creature, 1);
      awardAttributeExperience(state, 'sintonia', 4);
      return advance(state, `Entrenamiento de linaje · ${creature.lineage}`, `${lineage} Pagas 25 créditos por el equipo de adaptación.`, undefined, 'accion');
    }
    case 'releaseCreature': {
      if (state.expedition) return fail(state, 'Los vínculos se gestionan fuera de una Cicatriz.');
      const creature = state.creatures.find((candidate) => candidate.id === action.targetId && candidate.bond?.ownerId === state.player.id);
      const bond = creature?.bond;
      if (!creature || !bond) return fail(state, 'No tienes un vínculo activo con esa criatura.');
      const kind = bond.kind;
      creature.bond = undefined;
      return advance(state, 'Vínculo disuelto', `${creature.name} queda libre; ${kind === 'esclavizada' ? 'rompes el control por la fuerza' : 'la dejas volver a su territorio'}.`);
    }
    case 'forage': {
      if (state.expedition) return fail(state, 'No hay terreno exterior que forrajear desde el interior dimensional. Recupera los recursos registrados del umbral.');
      const risk = location?.danger ?? 2;
      const roll = rollCheck(state, 'forage', 'ingenio', ['supervivencia'], 8 + risk * 2);
      if (!roll.success) {
        state.player.stamina = Math.max(0, state.player.stamina - 3);
        return advance(state, 'Búsqueda de recursos', 'El terreno no entrega material aprovechable. Pierdes tiempo y energía; el mercado local mantiene sus precios.', withRoll('Supervivencia', roll), 'accion');
      }
      const material = generateResource(actionSeed(state, 'forage'), env, state.player.level, location?.biomeId, location?.resources);
      const surveyBonus = toolHas(state, 'prospeccion') ? 1 : 0;
      material.quantity = intBetween(rng, 1, 3) + surveyBonus;
      state.player.inventory = addItem(state.player.inventory, material);
      awardAttributeExperience(state, 'ingenio', 3);
      const surveyNote = surveyBonus ? ' El kit de prospección permite conservar una unidad adicional.' : '';
      // Caja de exploración: probabilidad baja, nunca garantizada.
      const forageSource: BoxSource = 'exploracion';
      const forageOrigin = { name: location?.name ?? 'sector', category: 'exploracion', material: env, properties: location?.resources ?? [], environment: env };
      let forageBoxNote = '';
      if (shouldBoxDropFrom(forageSource, createRng(actionSeed(state, 'forage-box')), state.player.inventory)) {
        const forageBox = createRandomBox(actionSeed(state, 'forage-box'), forageSource, forageOrigin, env, state.player.level, location?.biomeId);
        forageBox.quantity = 1;
        state.player.inventory = addItem(state.player.inventory, forageBox);
        forageBoxNote = ` También hallas una caja precintada: ${forageBox.name}.`;
      }
      return advance(state, 'Búsqueda de recursos', `Recuperas ${material.quantity} unidad(es) de ${material.name} en ${location?.name ?? 'el sector'}.${surveyNote}${forageBoxNote}`, withRoll('Supervivencia', roll), 'descubrimiento');
    }
    case 'searchFauna': {
      if (state.expedition) return fail(state, 'Dentro de una Cicatriz no rastreas fauna exterior; usa el reconocimiento del umbral.');
      if (!location) return fail(state, 'No hay un sector activo desde el que buscar fauna.');
      const roll = rollCheck(state, 'search-fauna', 'ingenio', ['supervivencia', 'rastreo', 'caza', 'percepcion aumentada'], 8 + Math.floor(location.danger / 2));
      const candidates = state.creatures.filter((creature) =>
        creature.locationId === state.currentLocationId && creature.health > 0 && !creature.bond?.ownerId
      );
      if (!roll.success) {
        state.player.stamina = Math.max(0, state.player.stamina - 1);
        return advance(state, 'Búsqueda de fauna', `Rastreas huellas y señales en ${location.name}, pero no confirmas una presa clara.`, withRoll('Rastreo', roll), 'descubrimiento');
      }
      awardAttributeExperience(state, 'ingenio', 4);
      const newlyDiscovered = candidates.filter((creature) => !creature.discovered);
      const revealed = newlyDiscovered.slice(0, Math.max(1, Math.min(3, 1 + Math.floor(roll.total / 8))));
      for (const creature of revealed) {
        creature.discovered = true;
        state.discoveries = Array.from(new Set([...state.discoveries, creature.id]));
        state.knownCreatureIds = Array.from(new Set([...state.knownCreatureIds, creature.id]));
      }
      const listed = (revealed.length ? revealed : candidates.slice(0, 3)).map((creature) => creature.name);
      const evidence = listed.length ? ` Rastros confirmados: ${listed.join(', ')}.` : ` No hay fauna viva registrada en ${location.name}; explora una ruta para encontrar nuevos territorios.`;
      const discoveredNote = !candidates.length
        ? ' No hay rastros frescos que añadir al registro.'
        : revealed.length
          ? ` Identificas ${revealed.length} presencia(s) local(es).`
          : ' Las señales coinciden con fauna ya registrada.';
      return advance(state, 'Búsqueda de fauna', `Exploras el entorno buscando bestias sin iniciar combate.${discoveredNote}${evidence}`, withRoll('Rastreo', roll), 'descubrimiento');
    }
    case 'petForage':
    case 'petTrack': {
      if (state.expedition) return fail(state, 'Tu mascota no puede salir a explorar el terreno exterior mientras estás dentro de una Cicatriz.');
      if (!location) return fail(state, 'No hay un sector activo desde el que enviar a tu criatura.');
      const companions = state.creatures.filter((creature) => creature.bond?.ownerId === state.player.id && creature.health > 0 && creature.locationId === state.currentLocationId);
      const companion = action.creatureId
        ? companions.find((candidate) => candidate.id === action.creatureId)
        : companions.sort((left, right) => (right.bond?.loyalty ?? 0) - (left.bond?.loyalty ?? 0))[0];
      if (!companion) return fail(state, 'No tienes una criatura vinculada, viva y acompañándote en este sector para ayudarte.');
      const isForaging = action.type === 'petForage';
      const roll = rollCheck(state, `pet-${isForaging ? 'forage' : 'track'}:${companion.id}`, 'ingenio', isForaging ? ['supervivencia', 'rastreo'] : ['rastreo', 'caza', 'supervivencia'], 7 + Math.floor(location.danger / 2));
      if (!roll.success) {
        state.player.stamina = Math.max(0, state.player.stamina - 1);
        const reason = isForaging
          ? `${companion.name} explora los alrededores sin encontrar material aprovechable.`
          : `${companion.name} sigue rastros, pero no confirma ninguna presa nueva.`;
        return advance(state, isForaging ? 'Mascota · búsqueda de recursos' : 'Mascota · rastreo', `${reason} Pierdes 1 de energía por la espera.`, withRoll('Apoyo de fauna', roll), 'descubrimiento');
      }
      if (isForaging) {
        const material = generateResource(actionSeed(state, `pet-forage:${companion.id}`), env, state.player.level, location.biomeId, location.resources);
        const loyalBonus = (companion.bond?.loyalty ?? 0) >= 60 ? 1 : 0;
        material.quantity = 1 + loyalBonus + (toolHas(state, 'prospeccion') ? 1 : 0);
        state.player.inventory = addItem(state.player.inventory, material);
        const bonusNote = [loyalBonus ? 'su lealtad alta aporta una unidad extra' : '', toolHas(state, 'prospeccion') ? 'el kit de prospección suma otra' : ''].filter(Boolean).join('; ');
        // Caja de exploración: probabilidad baja, nunca garantizada.
        const petForageSource: BoxSource = 'exploracion';
        const petForageOrigin = { name: companion.name, category: 'criatura', material: env, properties: companion.traits, environment: env };
        let petBoxNote = '';
        if (shouldBoxDropFrom(petForageSource, createRng(actionSeed(state, `pet-forage-box:${companion.id}`)), state.player.inventory)) {
          const petBox = createRandomBox(actionSeed(state, `pet-forage-box:${companion.id}`), petForageSource, petForageOrigin, env, state.player.level, location.biomeId);
          petBox.quantity = 1;
          state.player.inventory = addItem(state.player.inventory, petBox);
          petBoxNote = ` También encuentra una caja precintada: ${petBox.name}.`;
        }
        return advance(state, 'Mascota · búsqueda de recursos', `${companion.name} recorre ${location.name} y recupera ${material.quantity} unidad(es) de ${material.name} sin exponerte.${bonusNote ? ` ${bonusNote}.` : ''}${petBoxNote}`, withRoll('Apoyo de fauna', roll), 'descubrimiento');
      }
      const candidates = state.creatures.filter((creature) => creature.locationId === state.currentLocationId && creature.health > 0 && !creature.bond?.ownerId);
      const revealed = candidates.filter((creature) => !creature.discovered).slice(0, 3);
      for (const creature of revealed) {
        creature.discovered = true;
        state.discoveries = Array.from(new Set([...state.discoveries, creature.id]));
        state.knownCreatureIds = Array.from(new Set([...state.knownCreatureIds, creature.id]));
      }
      const names = (revealed.length ? revealed : candidates.slice(0, 3)).map((creature) => creature.name);
      const detail = names.length ? ` Rastros confirmados: ${names.join(', ')}.` : ' No hay bestias libres en este sector.';
      return advance(state, 'Mascota · rastreo', `${companion.name} recorre el terreno y vuelve con señales frescas sin entablar combate.${revealed.length ? ` Añade ${revealed.length} firma(s) al bestiario.` : ''}${detail}`, withRoll('Apoyo de fauna', roll), 'descubrimiento');
    }
    case 'petAssistHunt': {
      if (state.expedition) return fail(state, 'Tu mascota no puede intervenir en la caza dentro de una Cicatriz.');
      const companions = state.creatures.filter((creature) => creature.bond?.ownerId === state.player.id && creature.health > 0 && creature.locationId === state.currentLocationId);
      const companion = action.creatureId
        ? companions.find((candidate) => candidate.id === action.creatureId)
        : companions.sort((left, right) => (right.bond?.loyalty ?? 0) - (left.bond?.loyalty ?? 0))[0];
      if (!companion) return fail(state, 'No tienes una criatura vinculada, viva y en este sector para que te ayude a cazar.');
      const target = state.creatures.find((creature) => creature.id === action.targetId && creature.health > 0 && creature.locationId === state.currentLocationId);
      if (!target) return fail(state, 'No hay una criatura activa en este sector para cazar con ayuda de tu mascota.');
      return performBeastAttack(state, target.id, 'auto', companion);
    }
    case 'collectCorpses': {
      if (state.expedition) return fail(state, 'Los restos en campo solo se recogen fuera de una Cicatriz; extrae primero el botín de la incursión.');
      const corpses = corpsesInSector(state, state.currentLocationId);
      if (!corpses.length) return fail(state, 'No hay cuerpos de bestias sin recoger en este sector.');
      const collected = corpses.map((corpse) => ({ ...corpse, properties: corpse.properties.filter((property) => !property.startsWith('sector:')) }));
      state.player.inventory = collected.reduce(addItem, state.player.inventory);
      const remaining = (state.fieldCache?.corpses ?? []).filter((corpse) => !corpses.some((entry) => entry.id === corpse.id));
      state.fieldCache = { ...state.fieldCache, corpses: remaining };
      const names = collected.map((corpse) => corpse.name).join(', ');
      return advance(state, `Recolección de restos ×${collected.length}`, `Recoges ${collected.length} cuerpo(s): ${names}. Llévalos al inventario y desmóntalos para extraer muestras y piezas anatómicas.`, undefined, 'descubrimiento');
    }
    case 'buy': {
      if (state.expedition) return fail(state, 'El mercado exterior no ejecuta compras mientras sigues dentro de una Cicatriz.');
      const settlement = state.settlements.find((candidate) => candidate.locationId === state.currentLocationId);
      if (!settlement) return fail(state, 'No hay un mercado estable en este sector.');
      const listing = settlement.market.find((candidate) => candidate.itemKey === action.itemKey);
      if (!listing || listing.stock <= 0) return fail(state, 'El puesto no tiene existencias de esa referencia.');
      const quantity = Math.max(1, Math.min(action.quantity ?? 1, listing.stock));
      const marketLocation = location ?? state.locations[0];
      const relationship = getPlayerMarketRelationship(state, marketLocation);
      const priceEach = getMarketPrice(listing, marketLocation, undefined, relationship);
      const total = priceEach * quantity;
      if (state.player.credits < total) return fail(state, `Saldo insuficiente: necesitas ${total} créditos y llevas ${state.player.credits}.`);
      state.player.credits -= total;
      listing.stock -= quantity;
      listing.demand += quantity;
      if (listing.category === 'caja') {
        const boxOrigin = { name: listing.label, category: listing.category, material: listing.label, properties: ['caja'], environment: env };
        const box = createRandomBox(actionSeed(state, `buy:${listing.itemKey}`), 'mercado', boxOrigin, env, state.player.level, location?.biomeId);
        box.name = listing.label;
        box.description = `${listing.label}: ${box.description}`;
        box.quantity = quantity;
        state.player.inventory = addItem(state.player.inventory, box);
        return advance(state, `Compra · ${listing.label}`, `Pagas ${total} créditos por ${quantity} unidad(es) de caja precintada. El stock local cae a ${listing.stock}.`, undefined, 'accion');
      }
      const category = listing.category === 'recurso' ? 'material' : listing.category;
      const item = applyMarketListingIdentity(
        generateItem(actionSeed(state, `buy:${listing.itemKey}`), category, env, state.player.level, location?.biomeId),
        listing,
      );
      item.quantity = quantity;
      state.player.inventory = addItem(state.player.inventory, item);
      return advance(state, `Compra · ${listing.label}`, `Pagas ${total} créditos por ${quantity} unidad(es). El stock local cae a ${listing.stock}.`, undefined, 'accion');
    }
    case 'sell': {
      if (state.expedition) return fail(state, 'No puedes entregar bienes a un comprador exterior desde dentro de una Cicatriz.');
      const settlement = state.settlements.find((candidate) => candidate.locationId === state.currentLocationId);
      if (!settlement) return fail(state, 'No hay un comprador registrado en este sector.');
      const item = state.player.inventory.find((candidate) => candidate.id === action.itemId);
      if (!item) return fail(state, 'El objeto ya no figura en el inventario.');
      const quantity = Math.max(1, Math.min(action.quantity ?? 1, item.quantity));
      const total = sellItemInPlace(state, item, quantity, settlement, location ?? state.locations[0]);
      return advance(state, `Venta · ${item.name}`, `Entregas ${quantity} unidad(es) por ${total} créditos. La oferta local del objeto aumenta.`, undefined, 'accion');
    }
    case 'sellBatch': {
      if (state.expedition) return fail(state, 'No puedes entregar bienes a un comprador exterior desde dentro de una Cicatriz.');
      const settlement = state.settlements.find((candidate) => candidate.locationId === state.currentLocationId);
      if (!settlement) return fail(state, 'No hay un comprador registrado en este sector.');
      const scope = action.scope ?? 'material';
      const equippedIds = new Set(Object.values(state.player.equipped));
      const equipmentCategories: ReadonlySet<Item['category']> = new Set(['arma', 'armadura', 'ciberware', 'herramienta', 'dispositivo', 'reliquia']);
      const candidates = state.player.inventory.filter((item) => {
        if (equippedIds.has(item.id)) return false;
        // Las cajas se abren o se venden de forma individual; nunca en una venta en lote.
        if (item.category === 'caja') return false;
        if (scope === 'material') {
          const isResource = item.category === 'material' || item.category === 'carcasa';
          return isResource && (!action.resourceCategory || resourceSubcategoryOf(item) === action.resourceCategory);
        }
        if (scope === 'equipment') return equipmentCategories.has(item.category);
        return true;
      });
      if (!candidates.length) return fail(state, 'No hay objetos vendibles para ese alcance en el inventario.');
      const marketLocation = location ?? state.locations[0];
      const requestedUnits = action.maxUnits ?? 20;
      const maxUnits = Math.max(1, Math.min(MAX_RESOURCE_BATCH_UNITS, Math.floor(Number.isFinite(requestedUnits) ? requestedUnits : 20)));
      let soldStacks = 0;
      let soldUnits = 0;
      let total = 0;
      const soldNames: string[] = [];
      for (const item of candidates) {
        if (soldUnits >= maxUnits) break;
        const current = state.player.inventory.find((candidate) => candidate.id === item.id);
        if (!current) continue;
        const quantity = Math.min(current.quantity, maxUnits - soldUnits);
        total += sellItemInPlace(state, current, quantity, settlement, marketLocation);
        soldStacks += 1;
        soldUnits += quantity;
        soldNames.push(`${current.name} ×${quantity}`);
      }
      return advance(state, `Venta en lote · ${soldUnits} unidades`, `Entregas ${soldStacks} referencia(s) (${soldNames.join(', ')}) por ${total} créditos. La oferta local aumenta en consecuencia.`, undefined, 'accion');
    }
    case 'craft': {
      const recipe = getRecipeById(action.recipeId);
      if (!recipe) return fail(state, 'No existe ese plano de fabricación.');
      if (!isRecipeUnlocked(recipe, state.unlockedRecipeIds)) return fail(state, `El plano «${recipe.name}» sigue bloqueado. Investiga su disciplina antes de fabricarlo.`);
      const availability = getCraftingAvailability(recipe, state.player.inventory);
      if (!availability.available) return fail(state, `Fabricación detenida: faltan ${availability.missing.map((entry) => `${entry.amount} ${entry.key}`).join(', ')}.`);
      if (recipe.output.kind === 'building') {
        const buildingType = recipe.output.type;
        if (state.expedition) return fail(state, 'No se pueden desplegar estructuras permanentes dentro de una Cicatriz.');
        if (!location) return fail(state, 'No se encuentra el sector donde construir.');
        if (location.buildings.some((building) => building.type === buildingType)) return fail(state, `Este sector ya cuenta con un edificio de tipo «${buildingType}».`);
      }

      const consumedResult = consumeCraftingMaterialsDetailed(state.player.inventory, recipe.materials);
      state.player.inventory = consumedResult.items;
      const variation = getCraftingVariation(consumedResult.consumed);
      const usedMaterialNote = variation.usedLabels.length ? ` Usados: ${variation.usedLabels.slice(0, 3).join(', ')}${variation.usedLabels.length > 3 ? '…' : ''} (familia ${variation.dominantFamily}).` : '';
      if (recipe.output.kind === 'item') {
        const output = recipe.output;
        const crafted = generateItem(actionSeed(state, `craft:${recipe.id}`), output.category, env, state.player.level, location?.biomeId);
        crafted.name = output.name;
        crafted.subtype = output.subtype;
        crafted.description = `${output.description}${usedMaterialNote}`;
        crafted.quantity = output.quantity ?? 1;
        if (output.slot) crafted.slot = output.slot;
        if (output.stats) crafted.stats = { ...crafted.stats, ...output.stats };
        if (output.properties) crafted.properties = Array.from(new Set([...crafted.properties, ...output.properties]));
        crafted.properties = Array.from(new Set([...crafted.properties, 'fabricado']));
        if (recipe.procedural && variation.statBonus > 0) {
          const statKeys = Object.keys(crafted.stats);
          for (const key of statKeys) {
            if (typeof crafted.stats[key] === 'number' && !['usos', 'capacity', 'capacidad'].includes(key)) {
              crafted.stats[key] = crafted.stats[key]! + variation.statBonus;
            }
          }
        }
        if (variation.dominantFamily !== 'mixto') crafted.properties = Array.from(new Set([...crafted.properties, `material:${variation.dominantFamily}`]));
        const workshopFabrication = locationHasService(location, 'fabricación');
        if (workshopFabrication) crafted.condition = Math.min(100, crafted.condition + 10);
        crafted.condition = Math.min(100, crafted.condition + variation.conditionBonus);
        crafted.value = Math.max(1, Math.round(crafted.value * variation.valueMultiplier));
        state.player.inventory = addItem(state.player.inventory, crafted);
        awardSkillExperience(state, ['artesanía', 'ingeniería', 'mecánica', 'electrónica'], 4);
        const workshopNote = workshopFabrication ? ' El taller modular mejora el acabado (+10 de condición inicial).' : '';
        const variationNote = variation.statBonus > 0 ? ` La calidad de los materiales aporta +${variation.statBonus} a las estadísticas del resultado.` : '';
        return advance(state, `Fabricación · ${recipe.name}`, `Consumes ${recipe.materials.map((entry) => `${entry.amount} ${entry.key}`).join(', ')} y produces ${crafted.quantity} ${crafted.name}.${usedMaterialNote}${variationNote}${workshopNote}`, undefined, 'accion');
      }

      if (!location) return fail(state, 'No se encuentra el sector donde construir.');
      const output = recipe.output;
      const buildingSeed = actionSeed(state, `craft:${recipe.id}`);
      const building = buildCraftedBuilding(buildingSeed, output);
      building.condition = Math.min(100, building.condition + variation.conditionBonus);
      location.buildings.push(building);
      awardSkillExperience(state, ['arquitectura', 'ingeniería', 'mecánica'], 4);
      return advance(state, `Construcción · ${building.name}`, `Consumes ${recipe.materials.map((entry) => `${entry.amount} ${entry.key}`).join(', ')} y construyes ${building.name} en ${location.name}. Servicios: ${building.services.join(', ')}.${usedMaterialNote}`, undefined, 'descubrimiento');
    }
    case 'research': {
      const exteriorMessage = (method: ResearchMethod) => method === 'information_theft'
        ? 'La extracción de archivos requiere acceso a una red exterior; no puedes hacerlo dentro de una Cicatriz.'
        : 'La ingeniería inversa requiere un banco de estudio exterior; no puedes hacerlo dentro de una Cicatriz.';
      if (action.projectId) {
        const existing = state.researchProjects.find((candidate) => candidate.id === action.projectId);
        if (!existing) return fail(state, 'El proyecto de investigación ya no está disponible.');
        if (existing.status === 'completed') return fail(state, 'Ese proyecto ya concluyó; sus planos están disponibles en Fabricación.');
        if (state.expedition && methodRequiresExterior(existing.method)) return fail(state, exteriorMessage(existing.method));
        const remaining = Math.max(0, existing.requiredHours - existing.elapsedHours);
        return fail(state, `El proyecto «${existing.title}» avanza automáticamente con las horas del mundo (${existing.elapsedHours}/${existing.requiredHours} h; faltan ${remaining} h). No hace falta repetir la acción.`);
      }

      const method = action.method;
      if (!isResearchMethod(method)) return fail(state, 'Ese método de investigación no existe.');
      if (action.domain !== undefined && !isResearchDomain(action.domain)) return fail(state, 'Esa disciplina de investigación no existe.');
      if (state.expedition && methodRequiresExterior(method)) return fail(state, exteriorMessage(method));
      let targetId = action.targetId;
      let reverseSource: Item | undefined;
      let fieldSource: ReturnType<typeof resolveFieldResearchSource> = undefined;
      if (method === 'reverse_engineering') {
        const item = state.player.inventory.find((candidate) => candidate.id === action.targetId);
        if (!item) return fail(state, 'La ingeniería inversa requiere un objeto que esté en tu inventario.');
        if (!getResearchDomainForItem(item.category)) return fail(state, `No puedes inferir un plano útil a partir de materiales como «${item.name}».`);
        targetId = item.id;
        reverseSource = item;
      } else if (method === 'information_theft') {
        const faction = state.factions.find((candidate) => candidate.id === action.targetId);
        if (!faction) return fail(state, 'No hay una facción identificable para extraer información.');
        targetId = faction.id;
      } else if (method === 'procedural' && action.targetId) {
        fieldSource = resolveFieldResearchSource(state, action.targetId);
        if (!fieldSource) return fail(state, 'Esa fuente de estudio no está presente en el sector actual.');
        if (state.expedition) return fail(state, 'No puedes estudiar el sector desde dentro de una Cicatriz. Extrae primero.');
        targetId = fieldSource.targetId;
        if (action.domain && action.domain !== fieldSource.domain) {
          return fail(state, `Esa fuente solo permite estudiar la disciplina ${fieldSource.domain}.`);
        }
      }

      let recipeId: string | undefined;
      if (action.blueprintId) {
        recipeId = getResearchRecipeIdFromBlueprint(action.blueprintId);
        const recipeDomain = recipeId ? getResearchDomainForRecipe(recipeId) : undefined;
        if (!recipeId || !recipeDomain) return fail(state, 'Ese plano de investigación no existe en el catálogo.');
        if (action.domain && action.domain !== recipeDomain) return fail(state, 'El plano indicado no pertenece a esa disciplina.');
        if (method === 'reverse_engineering') {
          const sourceDomain = reverseSource ? getResearchDomainForItem(reverseSource.category) : undefined;
          if (sourceDomain !== recipeDomain) return fail(state, `Ese plano no se puede reconstruir a partir de «${reverseSource?.name ?? 'la fuente'}».`);
        } else if (method === 'information_theft') {
          const faction = state.factions.find((candidate) => candidate.id === targetId);
          if (!faction || getResearchDomainForFaction(faction.kind) !== recipeDomain) return fail(state, 'Ese archivo no corresponde a la facción seleccionada.');
        } else if (fieldSource && fieldSource.domain !== recipeDomain) {
          return fail(state, `Ese plano no corresponde a la fuente «${fieldSource.name}».`);
        }
      } else if (method === 'procedural') {
        const domain = fieldSource?.domain ?? action.domain;
        if (!domain) return fail(state, 'Elige una disciplina para iniciar el análisis procedural.');
        recipeId = selectResearchRecipeForAction(state, method, domain, targetId, fieldSource?.preferredRecipeIds);
        if (!recipeId) {
          const activeInDomain = state.researchProjects.some((project) => project.status === 'active' && project.domain === domain);
          return fail(state, activeInDomain
            ? 'Ya hay un proyecto activo en esa disciplina; avanza con las horas del mundo.'
            : fieldSource
              ? 'No quedan planos pendientes para esa fuente.'
              : 'No quedan planos pendientes en esa disciplina.');
        }
      } else {
        const theftFaction = method === 'information_theft' ? state.factions.find((candidate) => candidate.id === targetId) : undefined;
        const domain = method === 'reverse_engineering'
          ? (reverseSource ? getResearchDomainForItem(reverseSource.category) : undefined)
          : theftFaction ? getResearchDomainForFaction(theftFaction.kind) : undefined;
        if (!domain) return fail(state, 'No hay un campo de investigación compatible con esa fuente.');
        recipeId = selectResearchRecipeForAction(state, method, domain, targetId);
        if (!recipeId) {
          const activeInDomain = state.researchProjects.some((project) => project.status === 'active' && project.domain === domain);
          return fail(state, activeInDomain
            ? 'Ya hay un proyecto activo para esa fuente; avanza con las horas del mundo.'
            : 'No quedan planos compatibles con esa fuente por investigar.');
        }
      }

      const blueprint = recipeId ? buildResearchBlueprint(state, { recipeId, method, targetId }) : undefined;
      if (!blueprint || !recipeId) return fail(state, 'No hay un campo de investigación compatible con esa fuente.');
      if (isBlueprintCompleted(blueprint.id, state.unlockedRecipeIds)) {
        return fail(state, `Ya conoces el plano «${getRecipeById(recipeId)?.name ?? blueprint.title}».`);
      }
      if (state.researchProjects.some((candidate) => candidate.status === 'active' && candidate.blueprintId === blueprint.id)) {
        return fail(state, `Ya hay un proyecto activo para «${blueprint.title}». Avanza con las horas del mundo.`);
      }

      const projectSeed = actionSeed(state, `research:${blueprint.id}:${method}:${targetId ?? state.currentLocationId}`);
      const roll = rollCheck(state, `research:${blueprint.id}:${method}`, getResearchMethodAttribute(method), getResearchMethodSkillTerms(method), 10 + blueprint.difficulty);
      const exceptional = roll.success && roll.total - roll.target >= 8;
      const requiredHours = Math.max(1, blueprint.requiredHours + (exceptional ? -1 : roll.success ? 0 : 1));
      const compromised = method === 'information_theft' && !roll.success;
      if (reverseSource) consumeOneItem(state, reverseSource.id);
      state.player.stamina = Math.max(0, state.player.stamina - 1);
      const project: ResearchProject = {
        id: makeId(state, `research-${recipeId}`),
        seed: projectSeed,
        method,
        domain: blueprint.domain,
        blueprintId: blueprint.id,
        title: blueprint.title,
        description: blueprint.description,
        ...(targetId ? { targetId } : {}),
        elapsedHours: 0,
        requiredHours,
        status: 'active',
        createdAtTick: state.worldTick,
        ...(compromised ? { compromised: true } : {}),
      };
      state.researchProjects.push(project);
      const recipeNames = getBlueprintRecipeNames(blueprint.id);
      const rollLabel = `${getMethodName(method)} · ${blueprint.title}`;
      const timingNote = roll.success
        ? (exceptional ? 'La preparación fue excepcional y recorta una hora del estudio.' : 'La preparación fue sólida.')
        : 'La preparación encontró fricción y añade una hora al estudio.';
      const extractionNote = compromised
        ? ' La extracción dejó rastro: al concluir, la facción podría detectarlo y restar 2 puntos de reputación.'
        : '';
      const narrative = `Inicias «${blueprint.title}» (${blueprint.domain}, dificultad ${blueprint.difficulty}). ${blueprint.description} ${timingNote} El proyecto requiere ${requiredHours} hora(s) de mundo, avanza automáticamente con el reloj y al concluir desbloquea ${recipeNames.join(', ')}.${extractionNote}`;
      return advance(state, `Investigación iniciada · ${blueprint.title}`, narrative, withRoll(rollLabel, roll), 'descubrimiento');
    }
    case 'repair': {
      const item = state.player.inventory.find((candidate) => candidate.id === action.itemId);
      if (!item) return fail(state, 'El objeto que intentas reparar no está en el inventario.');
      if (item.condition >= 100) return fail(state, `${item.name} no necesita reparación.`);
      if (itemCount(state.player.inventory.filter((candidate) => candidate.id !== item.id), 'metal') < 1) return fail(state, 'Reparación bloqueada: falta una unidad de chatarra metálica.');
      const toolkitBonus = toolHas(state, 'mantenimiento') ? 15 : 0;
      const workshopBonus = locationHasService(location, 'reparación') ? 15 : 0;
      const repairAmount = 35 + Math.min(15, getSkill(state, ['electrónica']) * 2) + toolkitBonus + workshopBonus;
      state.player.inventory = consumeByKey(state.player.inventory, 'metal', 1, item.id).map((candidate) => candidate.id === item.id ? { ...candidate, condition: Math.min(100, candidate.condition + repairAmount) } : candidate);
      const bonusNote = [toolkitBonus ? 'kit de herramientas +15' : '', workshopBonus ? 'taller de reparación +15' : ''].filter(Boolean).join(' · ');
      return advance(state, `Reparación · ${item.name}`, `Usas una unidad de chatarra metálica y recuperas hasta ${repairAmount} puntos de condición gracias a calibración electrónica${bonusNote ? ` (${bonusNote})` : ''}.`);
    }
    case 'modify': {
      const item = state.player.inventory.find((candidate) => candidate.id === action.itemId);
      if (!item) return fail(state, 'El objeto que intentas modificar no está en el inventario.');
      if (item.category === 'caja') return fail(state, 'Las cajas no se modifican: ábrelas para descubrir su contenido.');
      const hasModule = state.player.inventory.some((candidate) => candidate.id !== item.id && candidate.quantity > 0 && (candidate.subtype.includes('modulo_arma') || candidate.name.toLowerCase().includes('modulo_arma')));
      const hasCircuit = state.player.inventory.some((candidate) => candidate.id !== item.id && candidate.quantity > 0 && (candidate.subtype.includes('circuito') || candidate.name.toLowerCase().includes('circuito')));
      if (!hasModule && !hasCircuit) return fail(state, 'Modificación bloqueada: falta un módulo de arma o un circuito recuperable.');
      const improvement = 1 + Math.floor(getSkill(state, ['electrónica', 'acceso a sistemas']) / 3) + (hasModule ? 1 : 0);
      const materialKey = hasModule ? 'modulo_arma' : 'circuito';
      state.player.inventory = consumeByKey(state.player.inventory, materialKey, 1, item.id).map((candidate) => {
        if (candidate.id !== item.id) return candidate;
        const statKey = candidate.category === 'arma' ? (candidate.stats.daño !== undefined ? 'daño' : 'damage') : candidate.category === 'armadura' ? (candidate.stats.proteccion !== undefined ? 'proteccion' : 'defense') : 'utilidad';
        return { ...candidate, condition: Math.max(1, candidate.condition - 8), stats: { ...candidate.stats, [statKey]: (candidate.stats[statKey] ?? 0) + improvement }, properties: [...candidate.properties, 'modificación de campo'] };
      });
      return advance(state, `Modificación · ${item.name}`, `${hasModule ? 'Consumes un módulo de arma' : 'Instalas un circuito de ajuste'}: gana +${improvement} a su atributo principal gracias a tus aptitudes técnicas y pierde 8 puntos de condición.`);
    }
    case 'dismantle': {
      const item = state.player.inventory.find((candidate) => candidate.id === action.itemId);
      if (!item) return fail(state, 'El objeto ya no está disponible para desmontar.');
      if (Object.values(state.player.equipped).includes(item.id)) return fail(state, 'No puedes desmontar una pieza que llevas equipada.');
      if (item.category === 'caja') return fail(state, 'Las cajas deben abrirse; desmantelar una caja consumiría su premio sin resolverlo.');
      const quantity = Math.min(item.quantity, Math.max(1, Math.floor(action.quantity ?? 1)));
      const detail = dismantleItemInPlace(state, item, env, location, item.category === 'carcasa' ? Math.floor(getSkill(state, ['electrónica', 'ingeniería', 'medicina']) / 4) : 0, quantity);
      return advance(state, `Desmantelamiento · ${item.name}`, detail);
    }
    case 'repairBatch': {
      const candidates = state.player.inventory.filter((item) => item.condition < 100 && Object.keys(item.stats).length > 0);
      if (!candidates.length) return fail(state, 'No hay piezas dañadas que requieran reparación.');
      if (itemCount(state.player.inventory, 'metal') < 1) return fail(state, 'Reparación en lote bloqueada: falta una unidad de chatarra metálica.');
      const toolkitBonus = toolHas(state, 'mantenimiento') ? 15 : 0;
      const workshopBonus = locationHasService(location, 'reparación') ? 15 : 0;
      const repairAmount = 35 + Math.min(15, getSkill(state, ['electrónica']) * 2) + toolkitBonus + workshopBonus;
      let repaired = 0;
      for (const item of candidates.slice(0, 8)) {
        if (itemCount(state.player.inventory, 'metal') < 1) break;
        state.player.inventory = consumeByKey(state.player.inventory, 'metal', 1, item.id).map((candidate) => candidate.id === item.id ? { ...candidate, condition: Math.min(100, candidate.condition + repairAmount) } : candidate);
        repaired += 1;
      }
      return advance(state, `Reparación en lote · ${repaired} piezas`, `Reparas ${repaired} pieza(s) con una unidad de chatarra metálica cada una y recuperas hasta ${repairAmount} puntos de condición por pieza.`);
    }
    case 'dismantleBatch': {
      const scope = action.scope ?? (action.resourceCategory ? 'material' : 'unequipped');
      const equippedIds = new Set(Object.values(state.player.equipped));
      const candidates = state.player.inventory.filter((item) => {
        if (equippedIds.has(item.id)) return false;
        if (scope === 'material') {
          const isResource = item.category === 'material' || item.category === 'carcasa';
          return isResource && (!action.resourceCategory || resourceSubcategoryOf(item) === action.resourceCategory);
        }
        if (action.resourceCategory) return false;
        if (scope === 'unequipped') return item.category !== 'material' && item.category !== 'caja';
        return item.category !== 'caja';
      });
      if (!candidates.length) return fail(state, 'No hay objetos desmantelables para ese alcance o categoría.');
      const notes: string[] = [];
      const requestedUnits = action.maxUnits ?? 8;
      const maxUnits = Math.max(1, Math.min(MAX_RESOURCE_BATCH_UNITS, Math.floor(Number.isFinite(requestedUnits) ? requestedUnits : 8)));
      let dismantledUnits = 0;
      for (const item of candidates) {
        if (dismantledUnits >= maxUnits) break;
        const units = Math.min(item.quantity, maxUnits - dismantledUnits);
        notes.push(dismantleItemInPlace(state, item, env, location, item.category === 'carcasa' ? Math.floor(getSkill(state, ['electrónica', 'ingeniería', 'medicina']) / 4) : 0, units));
        dismantledUnits += units;
      }
      return advance(state, `Desmantelamiento en lote · ${dismantledUnits} unidades`, `Desmantelas ${dismantledUnits} unidad(es) en ${notes.length} referencia(s): ${notes.join(' ')}`);
    }
    case 'installCyberware': {
      const implant = state.player.inventory.find((candidate) => candidate.category === 'ciberware' && (!action.itemId || candidate.id === action.itemId));
      if (!implant) return fail(state, 'No hay un implante en inventario para instalar.');
      const loadCost = Math.max(1, Math.ceil(implant.stats.carga_cibernetica ?? 1));
      if (state.player.cyberwareLoad + loadCost > state.player.cyberwareLimit) return fail(state, `Capacidad cibernética insuficiente: este implante ocupa ${loadCost} unidades.`);
      state.player.inventory = state.player.inventory.filter((candidate) => candidate.id !== implant.id);
      state.player.installedCyberware = [...state.player.installedCyberware, implant];
      state.player.cyberwareLoad += loadCost;
      state.player.equipped.implante = implant.id;
      state.player.attributes.ingenio += implant.stats.ingenio ?? implant.stats.neural ?? 0;
      state.player.attributes.reflejos += implant.stats.reflejos ?? implant.stats.reflex ?? 0;
      state.player.attributes.fuerza += implant.stats.fuerza ?? 0;
      state.player.attributes.temple += implant.stats.temple ?? 0;
      state.player.attributes.sintonia += implant.stats.sintonia ?? 0;
      if (implant.stats.radiation) state.player.radiation = Math.max(0, state.player.radiation - implant.stats.radiation);
      return advance(state, `Implante instalado · ${implant.name}`, `Una técnica integra el módulo. El implante ocupa ${loadCost} unidades de capacidad; las mejoras quedan en la ficha.`);
    }
    case 'equip': {
      const item = state.player.inventory.find((candidate) => candidate.id === action.itemId);
      if (!item) return fail(state, 'El objeto no figura en el inventario.');
      if (!item.slot || item.slot === 'implante') return fail(state, 'Esta pieza no ocupa una ranura de equipo válida. Los implantes requieren instalación.');
      state.player.equipped[item.slot] = item.id;
      const effectNote = item.slot === 'herramienta'
        ? 'Su efecto pasivo de herramienta depende de su condición.'
        : 'Su condición modifica las resoluciones de combate.';
      return advance(state, `Equipo · ${item.name}`, `Equipas ${item.name} en la ranura ${item.slot}. ${effectNote}`);
    }
    case 'useItem': {
      const item = state.player.inventory.find((candidate) => candidate.id === action.itemId);
      if (!item || item.category !== 'consumible') return fail(state, 'No hay un consumible válido con esa identificación.');
      if (item.subtype.includes('municion') || item.subtype.includes('celda')) return fail(state, 'La munición y las celdas se consumen al disparar; no son suministros médicos.');
      const medical = (item.stats.heal ?? 0) > 0 || item.properties.some((property) => /primeros auxilios|medicina|biofibras|curativ/i.test(property)) || /parche|botiqu|medic|sellador|field_patch/i.test(`${item.name} ${item.subtype}`);
      const rawHealing = item.stats.heal ?? (item.subtype.includes('field_patch') ? 12 : medical ? 5 : action.targetId ? 0 : 5);
      const healing = Math.max(0, Math.floor(Number.isFinite(rawHealing) ? rawHealing : 0)) + Math.floor(getSkill(state, ['primeros auxilios']) / 2);
      const staminaGain = Math.max(0, Math.floor(Number.isFinite(item.stats.stamina ?? 0) ? item.stats.stamina ?? 0 : 0));
      const radiationReduction = Math.max(0, Math.floor(Number.isFinite(item.stats.radiation ?? 0) ? item.stats.radiation ?? 0 : 0));
      const target = action.targetId
        ? state.creatures.find((creature) => creature.id === action.targetId)
        : undefined;
      if (action.targetId) {
        if (state.expedition) return fail(state, 'No puedes atender criaturas durante una incursión dimensional.');
        if (!target || target.health <= 0) return fail(state, 'La criatura objetivo no está viva o ya no existe.');
        if (target.bond?.ownerId !== state.player.id) return fail(state, 'Solo puedes administrar medicina a una criatura vinculada contigo.');
        if (target.locationId !== state.currentLocationId) return fail(state, 'La criatura debe estar en el sector actual para recibir atención.');
        if (!medical || healing <= 0) return fail(state, 'Ese consumible no tiene propiedades médicas para tratar a una bestia.');
        if (target.health >= target.maxHealth) return fail(state, `${target.name} ya tiene la integridad completa.`);
        target.health = Math.min(target.maxHealth, target.health + healing);
      } else {
        const canHeal = healing > 0 && state.player.health < state.player.maxHealth;
        const canRestoreStamina = staminaGain > 0 && state.player.stamina < state.player.maxStamina;
        const canReduceRadiation = radiationReduction > 0 && state.player.radiation > 0;
        if (!canHeal && !canRestoreStamina && !canReduceRadiation) return fail(state, 'No necesitas ese consumible ahora; no produciría ningún efecto.');
        if (healing > 0) state.player.health = Math.min(state.player.maxHealth, state.player.health + healing);
        state.player.stamina = Math.min(state.player.maxStamina, state.player.stamina + staminaGain);
        state.player.radiation = Math.max(0, state.player.radiation - radiationReduction);
      }
      state.player.inventory = state.player.inventory.flatMap((candidate) => candidate.id !== item.id ? [candidate] : candidate.quantity > 1 ? [{ ...candidate, quantity: candidate.quantity - 1 }] : []);
      const treatment = target
        ? `Administras una unidad a ${target.name}; integridad ${target.health}/${target.maxHealth}.`
        : `Consumes una unidad. Integridad ${state.player.health}/${state.player.maxHealth}; energía ${state.player.stamina}/${state.player.maxStamina}; radiación ${state.player.radiation}%.`;
      return advance(state, `${target ? 'Tratamiento' : 'Uso'} · ${item.name}`, treatment);
    }
    case 'joinFaction': {
      if (state.expedition) return fail(state, 'No puedes formalizar una afiliación durante una incursión.');
      const faction = state.factions.find((candidate) => candidate.id === action.factionId);
      if (!faction) return fail(state, 'No hay un registro de esa facción.');
      if (state.player.memberFactionIds.includes(faction.id)) return fail(state, `Ya formas parte de ${faction.name}.`);
      state.player.memberFactionIds = [...state.player.memberFactionIds, faction.id];
      state.player.factionStanding[faction.id] = Math.max(20, state.player.factionStanding[faction.id] ?? 0);
      faction.members += 1;
      return advance(state, `Afiliación · ${faction.name}`, `Tu registro pasa a la red de ${faction.name}. La afiliación es una decisión del personaje, no un contrato impuesto.`);
    }
    case 'foundOrganization': {
      if (state.expedition) return fail(state, 'La inscripción de una organización requiere acceso a un asentamiento fuera de la Cicatriz.');
      if (!location?.settlementId || !state.settlements.some((settlement) => settlement.id === location.settlementId)) return fail(state, 'Para inscribir una organización necesitas estar en un asentamiento registrado.');
      const name = action.name.trim().slice(0, 40);
      if (name.length < 3) return fail(state, 'La organización necesita un nombre de al menos tres caracteres.');
      if (state.player.credits < 80) return fail(state, 'Registrar un refugio y asegurar suministros iniciales cuesta 80 créditos.');
      const faction = generateFaction(actionSeed(state, `organization:${name}`), 'comunidad', [state.currentLocationId]);
      faction.name = name;
      faction.objective = `Proteger una red independiente desde ${location?.name ?? 'el sector actual'}.`;
      faction.members = 1;
      faction.resources = 12;
      state.player.credits -= 80;
      state.player.memberFactionIds = [...state.player.memberFactionIds, faction.id];
      state.player.factionStanding[faction.id] = 25;
      state.factions = [...state.factions, faction];
      return advance(state, `Organización fundada · ${name}`, `Aportas 80 créditos, inscribes una red de refugio y asumes su primer asiento. La nueva facción entra al mapa político.`, undefined, 'descubrimiento');
    }
    case 'interactNpc': {
      if (state.expedition) return fail(state, 'No hay un contacto físico en la geometría interior. La conversación tendrá que esperar a la extracción.');
      const npc = state.npcs.find((candidate) => candidate.id === action.npcId && candidate.locationId === state.currentLocationId && candidate.alive);
      if (!npc) return fail(state, 'Ese contacto no está disponible en este sector.');
      const approachSkill = action.approach === 'negociar' ? ['comercio', 'manipulación'] : ['manipulación', 'sigilo'];
      const check = rollCheck(state, `social:${npc.id}:${action.approach}`, 'ingenio', approachSkill, 12 + Math.max(0, Math.floor((50 - npc.disposition) / 10)));
      if (check.success) npc.disposition = Math.min(100, npc.disposition + (action.approach === 'presionar' ? 1 : 5));
      else if (action.approach === 'presionar') npc.disposition = Math.max(-100, npc.disposition - 4);
      awardAttributeExperience(state, 'temple', 3);
      awardAttributeExperience(state, 'ingenio', 2);
      const publicDetail = npc.basicInfo ?? `${npc.role}: ${npc.behavior}.`;
      const secret = check.success && npc.hiddenInfo && npc.disposition >= 60 ? ` Al ganar confianza, deja caer: «${npc.hiddenInfo}».` : '';
      const result = check.success
        ? `${npc.name} acepta continuar el intercambio. Te cuenta: «${publicDetail}» Su disposición queda en ${npc.disposition}.${secret}`
        : `${npc.name} corta la conversación sin confirmar su versión. Su disposición queda en ${npc.disposition}.`;
      return advance(state, `${action.approach === 'negociar' ? 'Negociación' : action.approach === 'presionar' ? 'Presión' : 'Contacto'} · ${npc.name}`, result, withRoll('Manipulación / Comercio', check), 'accion');
    }
    case 'learnSkill': {
      if (state.expedition) return fail(state, 'No se pueden incorporar módulos de aprendizaje en una incursión dimensional.');
      const staticOffer = learnableSkills.find((candidate) => candidate.name === action.name);
      const mentalOffer = staticOffer ? undefined : findWorldMentalSkillOffer(state.themeId, state.seed, action.name);
      if (!staticOffer && !mentalOffer) return fail(state, 'No existe esa especialización en el catálogo de aprendizaje de este mundo.');
      if (state.player.skills.some((skill) => skill.name === action.name)) return fail(state, `${action.name} ya figura en tu ficha.`);
      const cost = mentalOffer && !staticOffer ? mentalOffer.cost : SKILL_UNLOCK_COST;
      if (mentalOffer && !staticOffer && state.player.attributes.nexo < mentalOffer.requiredNexo) {
        return fail(state, `Esta aptitud mental requiere Nexo ${mentalOffer.requiredNexo}; tu estadística actual es ${state.player.attributes.nexo}.`);
      }
      if (state.player.credits < cost) return fail(state, `El módulo requiere ${cost} créditos.`);
      state.player.credits -= cost;
      const branch = staticOffer ? staticOffer.branch : 'mente' as const;
      const description = staticOffer ? staticOffer.description : mentalOffer!.description;
      const learned = { id: makeId(state, `skill-${action.name}`), name: action.name, branch, rank: 1, xp: 0, description };
      state.player.skills.push(learned);
      if (branch === 'mente') awardAttributeExperience(state, 'nexo', 12);
      return advance(state, `Especialización · ${action.name}`, `Incorporas ${action.name} a la rama ${branch}. La nueva aptitud ya participa en las tiradas compatibles. Pagas ${cost} créditos.`, undefined, 'descubrimiento');
    }
    case 'train': {
      if (state.expedition) return fail(state, 'No puedes reservar un módulo de instrucción durante una incursión.');
      const skill = state.player.skills.find((candidate) => candidate.id === action.skillId);
      if (!skill) return fail(state, 'Esa habilidad no está registrada.');
      if (state.player.credits < 25) return fail(state, 'Hace falta pagar 25 créditos por acceso a equipo y tiempo de instrucción.');
      state.player.credits -= 25;
      const rankUps = awardSkillExperience(state, [skill.name.toLowerCase()], 15);
      awardAttributeExperience(state, branchAttribute(skill.branch), skill.branch === 'mente' ? 8 : 6);
      state.player.stamina = Math.max(0, state.player.stamina - 4);
      return advance(state, `Entrenamiento · ${skill.name}`, `Practicas ${skill.name}; el registro de experiencia queda en ${skill.xp} y rango ${skill.rank}. ${rankUps ? 'El rango sube por la práctica acumulada. ' : ''}Pagas 25 créditos.`, undefined, 'accion');
    }
    case 'trainAttribute': {
      if (state.expedition) return fail(state, 'No puedes entrenar atributos durante una incursión dimensional.');
      if (!isAttributeKey(action.attribute) || !isAttributeTrainingMethod(action.method)) return fail(state, 'El atributo o el método de entrenamiento no son válidos.');
      const attribute = action.attribute;
      const label = ATTRIBUTE_LABELS[attribute];
      const currentValue = state.player.attributes[attribute];
      if (currentValue >= MAX_ATTRIBUTE_VALUE) return fail(state, `${label} ya está en su límite máximo.`);
      const cost = getAttributeTrainingCost(attribute, currentValue, action.method);
      if (state.player.credits < cost.credits) return fail(state, `El método requiere ${cost.credits} créditos; llevas ${state.player.credits}.`);
      if (state.player.stamina < cost.stamina) return fail(state, `El método requiere ${cost.stamina} de energía; llevas ${state.player.stamina}.`);
      state.player.credits -= cost.credits;
      state.player.stamina = Math.max(0, state.player.stamina - cost.stamina);
      let check: ReturnType<typeof rollCheck> | undefined;
      if (action.method === 'nexo') {
        const mentalTerms = state.player.skills.filter((skill) => skill.branch === 'mente').map((skill) => skill.name.toLowerCase());
        check = rollCheck(state, `train-attribute:${attribute}:nexo`, 'nexo', ['nexo', ...mentalTerms], cost.difficulty);
        if (!check.success) {
          awardAttributeExperience(state, attribute, 5);
          return advance(state, `Práctica de ${label} · Nexo`, `La resonancia con el Nexo se dispersa antes de fijarse. Aun así conservas algo de práctica. Energía restante: ${state.player.stamina}/${state.player.maxStamina}.`, withRoll('Nexo', check), 'accion');
        }
        const mentalSkill = state.player.skills.filter((skill) => skill.branch === 'mente').sort((left, right) => right.rank - left.rank)[0];
        if (mentalSkill) awardSkillExperience(state, [mentalSkill.name.toLowerCase()], 8 + Math.floor(getMentalSkillRollBonus(state) * 2));
      }
      const methodBase = action.method === 'academia' ? 40 : action.method === 'campo' ? 28 : 32;
      const xpGain = methodBase + (action.method === 'nexo' ? Math.floor(getMentalSkillRollBonus(state) * 4) : 0);
      const gained = awardAttributeExperience(state, attribute, xpGain);
      const methodLabel = action.method === 'academia' ? 'Academia' : action.method === 'campo' ? 'Campo' : 'Nexo';
      const costNote = cost.credits > 0 ? `Pagas ${cost.credits} créditos y consumes ${cost.stamina} de energía.` : `Consumes ${cost.stamina} de energía.`;
      return advance(
        state,
        `Atributo · ${label} (${methodLabel})`,
        `${action.method === 'academia' ? 'Una sesión reglada' : action.method === 'campo' ? 'La práctica directa en el terreno' : 'La resonancia neutral con el Nexo'} impulsa ${label}: +${xpGain} de práctica${gained ? ` y el atributo sube a ${state.player.attributes[attribute]}` : ` (experiencia ${state.player.attributeXp[attribute]}).`} ${costNote}`,
        check ? withRoll('Nexo', check) : undefined,
        gained ? 'descubrimiento' : 'accion',
      );
    }
    case 'trainBatch': {
      if (state.expedition) return fail(state, 'No puedes reservar módulos de instrucción durante una incursión.');
      if (state.player.credits < 25) return fail(state, 'Hace falta pagar 25 créditos por cada sesión de instrucción.');
      const ordered = state.player.skills.slice().sort((left, right) => left.rank - right.rank);
      if (!ordered.length) return fail(state, 'No tienes habilidades registradas para entrenar.');
      const trained: string[] = [];
      let rankUps = 0;
      for (const skill of ordered.slice(0, 6)) {
        if (state.player.credits < 25) break;
        state.player.credits -= 25;
        rankUps += awardSkillExperience(state, [skill.name.toLowerCase()], 15);
        awardAttributeExperience(state, branchAttribute(skill.branch), skill.branch === 'mente' ? 8 : 6);
        state.player.stamina = Math.max(0, state.player.stamina - 4);
        trained.push(`${skill.name} (rango ${skill.rank})`);
      }
      return advance(state, `Instrucción en lote · ${trained.length} habilidades`, `Practicas ${trained.join(', ')} por 25 créditos cada una. ${rankUps ? `${rankUps} rango(s) suben por la práctica acumulada. ` : ''}Energía restante: ${state.player.stamina}/${state.player.maxStamina}.`, undefined, 'accion');
    }
    case 'acceptMission': {
      if (state.expedition) return fail(state, 'El tablón de contratos no está disponible en geometría interior; extrae y acepta el encargo en superficie.');
      const mission = state.missions.find((candidate) => candidate.id === action.missionId && candidate.status === 'disponible');
      if (!mission) return fail(state, 'Ese encargo ya no está disponible.');
      mission.objectiveType ??= 'visit';
      mission.progress ??= 0;
      mission.required ??= 1;
      mission.status = 'activa';
      const completed = mission.objectiveType === 'visit' && mission.targetLocationId === state.currentLocationId
        ? recordMissionProgress(state, 'visit', state.currentLocationId) : [];
      const evidence = completed.includes(mission) ? ' La evidencia de visita ya está registrada.' : '';
      return advance(state, `Contrato aceptado · ${mission.title}`, `${mission.source} registra el acuerdo. Objetivo verificable: ${mission.objective}${evidence}`);
    }
    case 'completeMission': {
      if (state.expedition) return fail(state, 'La evidencia del botín debe salir de la Cicatriz antes de poder cobrar un contrato.');
      const mission = state.missions.find((candidate) => candidate.id === action.missionId && candidate.status === 'activa');
      if (!mission) return fail(state, 'No hay un contrato activo con ese identificador.');
      if (!missionIsReady(mission)) return fail(state, `Objetivo pendiente: evidencia ${Math.min(mission.progress ?? 0, mission.required ?? 1)}/${mission.required ?? 1}. El contrato no paga por estar en un sitio; realiza la acción indicada.`);
      mission.status = 'completada';
      state.player.credits += mission.rewardCredits;
      const faction = state.factions.find((candidate) => candidate.name === mission.source);
      if (faction) state.player.factionStanding[faction.id] = (state.player.factionStanding[faction.id] ?? 0) + mission.rewardRep;
      const levels = awardCharacterExperience(state, 24 + mission.rewardRep * 2);
      const reputation = faction ? `La reputación mejora en ${mission.rewardRep} con ${mission.source}.` : `${mission.source} no es una facción; la recompensa queda en créditos y experiencia.`;
      let boxNote = '';
      const missionSource: BoxSource = 'tarea';
      const env = currentEnvironment(state);
      const locationForBox = state.locations.find((entry) => entry.id === state.currentLocationId);
      if (shouldBoxDropFrom(missionSource, createRng(actionSeed(state, `mission-box:${mission.id}`)), state.player.inventory)) {
        const missionOrigin = {
          name: mission.title,
          category: mission.objectiveType ?? 'visit',
          material: mission.targetKey ?? '',
          properties: [mission.risk, mission.source],
          environment: env,
        };
        const missionBox = createRandomBox(actionSeed(state, `mission-box:${mission.id}`), missionSource, missionOrigin, env, state.player.level + mission.rewardRep / 10, locationForBox?.biomeId);
        missionBox.quantity = 1;
        state.player.inventory = addItem(state.player.inventory, missionBox);
        boxNote = ` Además obtienes una caja de recompensa: ${missionBox.name}.`;
      }
      return advance(state, `Contrato cerrado · ${mission.title}`, `Objetivo verificado. Cobras ${mission.rewardCredits} créditos. ${reputation}${levels ? ` Alcanzas el nivel ${state.player.level}.` : ''}${boxNote}`, undefined, 'descubrimiento');
    }
    case 'setHomeBase': {
      if (state.expedition) return fail(state, 'No puedes establecer una base principal desde dentro de una Cicatriz. Extrae primero.');
      const location = state.locations.find((entry) => entry.id === action.locationId);
      if (!location) return fail(state, 'Esa ubicación no existe en el sector actual.');
      if (location.id !== state.currentLocationId) return fail(state, 'Solo puedes establecer tu base en la ubicación donde te encuentras.');
      state.homeBaseId = location.id;
      if (!state.outposts?.includes(location.id)) {
        state.outposts = [...(state.outposts ?? []), location.id];
      }
      return advance(state, `Base principal · ${location.name}`, `Estableces ${location.name} como tu base principal. Puedes viajar rápidamente a ella desde el mapa local o el menú de Base.`, undefined, 'accion');
    }
    case 'travelToHomeBase': {
      if (!state.homeBaseId) return fail(state, 'No tienes una base principal establecida. Usa el mapa local o el menú de Base para establecer una.');
      const location = findKnownLocation(state, state.homeBaseId);
      if (!location) return fail(state, 'Tu base principal ya no existe en el mundo.');
      if (state.currentLocationId === state.homeBaseId) return fail(state, 'Ya estás en tu base principal.');
      if (chunkIdForLocation(location) !== getActiveChunkId(state)) {
        if (!activateKnownChunk(state, location.id)) return fail(state, 'Tu base principal ya no existe en el mundo.');
      } else {
        state.currentLocationId = location.id;
        for (const creature of state.creatures) {
          if (creature.bond?.ownerId === state.player.id) {
            creature.locationId = location.id;
            creature.territory = location.id;
          }
        }
      }
      const arrived = state.locations.find((entry) => entry.id === location.id) ?? location;
      return advance(state, `Viaje rápido a base · ${arrived.name}`, `Viajas rápidamente a tu base principal en ${arrived.name}.`, undefined, 'accion');
    }
    case 'claimOutpost': {
      if (state.expedition) return fail(state, 'No puedes reclamar puestos desde dentro de una Cicatriz. Extrae primero.');
      const location = state.locations.find((entry) => entry.id === action.locationId);
      if (!location) return fail(state, 'Esa ubicación no existe en el sector actual.');
      if (location.id !== state.currentLocationId) return fail(state, 'Solo puedes reclamar un puesto en la ubicación donde te encuentras.');
      if (state.outposts?.includes(location.id)) return fail(state, 'Esta ubicación ya es un puesto avanzado.');
      if (state.homeBaseId === location.id) return fail(state, 'Esta ubicación ya es tu base principal.');
      state.outposts = [...(state.outposts ?? []), location.id];
      return advance(state, `Puesto avanzado · ${location.name}`, `Reclamas ${location.name} como puesto avanzado. Ahora aparece en el menú de Base como destino secundario.`, undefined, 'accion');
    }
    case 'manageOutpost': {
      if (state.expedition) return fail(state, 'No puedes gestionar puestos desde dentro de una Cicatriz. Extrae primero.');
      const location = findKnownLocation(state, action.locationId);
      if (!location) return fail(state, 'Esa ubicación no existe.');
      if (!state.outposts?.includes(location.id) && state.homeBaseId !== location.id) return fail(state, 'Esta ubicación no es un puesto ni tu base principal.');
      const isHome = state.homeBaseId === location.id;
      return advance(state, `Gestión de ${isHome ? 'base' : 'puesto'} · ${location.name}`, `${isHome ? 'Tu base principal' : 'Puesto avanzado'}: ${location.name}. ${location.description} Riesgo ${location.danger}/10 · ${location.population} habitantes.`, undefined, 'accion');
    }
    case 'useVehicle': {
      if (state.expedition) return fail(state, 'No puedes usar vehículos desde dentro de una Cicatriz. Extrae primero.');
      const found = findBuildingInLocation(state, action.targetId);
      if (!found) return fail(state, 'No hay un vehículo o nave con ese identificador en este sector.');
      const { building } = found;
      return advance(state, `Usar vehículo · ${building.name}`, `Activas la nave ${building.name}. Sus sistemas se inicializan y queda lista para operar dentro del sector actual.`, undefined, 'accion');
    }
    case 'repairVehicle': {
      if (state.expedition) return fail(state, 'No puedes reparar vehículos desde dentro de una Cicatriz. Extrae primero.');
      const found = findBuildingInLocation(state, action.targetId);
      if (!found) return fail(state, 'No hay un vehículo o nave con ese identificador en este sector.');
      const { building } = found;
      if (building.condition >= 100) return fail(state, `${building.name} ya está en condiciones óptimas.`);
      const metal = itemCount(state.player.inventory, 'metal');
      if (metal < 2) return fail(state, 'Faltan unidades de chatarra metálica para reparar el vehículo (se requieren 2).');
      state.player.inventory = consumeByKey(state.player.inventory, 'metal', 2);
      const location = state.locations.find((entry) => entry.id === state.currentLocationId)!;
      const targetIndex = location.buildings.findIndex((b) => b.id === building.id);
      if (targetIndex >= 0) {
        location.buildings[targetIndex] = { ...location.buildings[targetIndex], condition: Math.min(100, building.condition + 40) };
      }
      return advance(state, `Reparar vehículo · ${building.name}`, `Reparas ${building.name} con 2 unidades de chatarra metálica. Condición restaurada a ${Math.min(100, building.condition + 40)}%.`, undefined, 'accion');
    }
    case 'appropriateVehicle': {
      if (state.expedition) return fail(state, 'No puedes apropiarte de vehículos desde dentro de una Cicatriz. Extrae primero.');
      const found = findBuildingInLocation(state, action.targetId);
      if (!found) return fail(state, 'No hay un vehículo o nave con ese identificador en este sector.');
      const { building } = found;
      if (building.ownerId) return fail(state, `${building.name} ya está apropiado por otro operador.`);
      const roll = rollCheck(state, `appropriate:${action.targetId}`, 'fuerza', ['pelea', 'combate cuerpo a cuerpo', 'táctica'], 11);
      if (!roll.success) {
        state.player.stamina = Math.max(0, state.player.stamina - 2);
        return advance(state, `Apropiación fallida · ${building.name}`, `Intentas apropiarte de ${building.name} pero fallas. Pierdes 2 de energía.`, withRoll('Apropiación', roll), 'accion');
      }
      const location = state.locations.find((entry) => entry.id === state.currentLocationId)!;
      const targetIndex = location.buildings.findIndex((b) => b.id === building.id);
      if (targetIndex >= 0) {
        location.buildings[targetIndex] = { ...location.buildings[targetIndex], ownerId: state.player.id };
      }
      return advance(state, `Vehículo apropiado · ${building.name}`, `Te apropias de ${building.name}. Ahora es tuya para usar, reparar, investigar o reciclar.`, withRoll('Apropiación', roll), 'descubrimiento');
    }
    case 'investigatePlace': {
      if (state.expedition) return fail(state, 'No puedes investigar desde dentro de una Cicatriz. Extrae primero.');
      const source = resolveFieldResearchSource(state, action.targetId);
      if (!source) return fail(state, 'No hay un lugar o nave con ese identificador en este sector.');
      const roll = rollCheck(state, `investigate:${action.targetId}`, 'ingenio', ['saber de portales', 'investigación', 'análisis', 'tecnología'], 9);
      if (!roll.success) {
        state.player.stamina = Math.max(0, state.player.stamina - 1);
        return advance(state, `Investigación inconclusa · ${source.name}`, `Investigas ${source.name} pero no encuentras datos concluyentes. Pierdes 1 de energía.`, withRoll('Investigación', roll), 'descubrimiento');
      }
      const recipeId = selectResearchRecipeForAction(state, 'procedural', source.domain, source.targetId, source.preferredRecipeIds);
      const blueprint = recipeId ? buildResearchBlueprint(state, { recipeId, method: 'procedural', targetId: source.targetId }) : undefined;
      let projectNote = '';
      if (recipeId && blueprint && !isBlueprintCompleted(blueprint.id, state.unlockedRecipeIds) && !state.researchProjects.some((project) => project.status === 'active' && project.blueprintId === blueprint.id)) {
        const exceptional = roll.total - roll.target >= 8;
        const requiredHours = Math.max(1, blueprint.requiredHours + (exceptional ? -1 : 0));
        state.player.stamina = Math.max(0, state.player.stamina - 1);
        state.researchProjects.push({
          id: makeId(state, `research-${recipeId}`),
          seed: actionSeed(state, `research:${blueprint.id}:procedural:${source.targetId}`),
          method: 'procedural',
          domain: blueprint.domain,
          blueprintId: blueprint.id,
          title: blueprint.title,
          description: blueprint.description,
          targetId: source.targetId,
          elapsedHours: 0,
          requiredHours,
          status: 'active',
          createdAtTick: state.worldTick,
        });
        const recipeNames = getBlueprintRecipeNames(blueprint.id);
        projectNote = ` Inicias «${blueprint.title}» (${blueprint.domain}, ${requiredHours} h de mundo); al concluir desbloqueas ${recipeNames.join(', ')}.`;
      }
      const levels = awardCharacterExperience(state, 8);
      const heading = projectNote ? `Investigación de campo · ${source.name}` : `Investigación · ${source.name}`;
      return advance(state, heading, `Analizas ${source.name} (${source.detail}) y descubres detalles de su tecnología y origen.${projectNote}${levels ? ` Alcanzas el nivel ${state.player.level}.` : ''}`, withRoll('Investigación', roll), 'descubrimiento');
    }
    case 'recyclePlace': {
      if (state.expedition) return fail(state, 'No puedes reciclar desde dentro de una Cicatriz. Extrae primero.');
      const found = findBuildingInLocation(state, action.targetId);
      if (!found) return fail(state, 'No hay un lugar o nave con ese identificador en este sector.');
      const { building } = found;
      const rng = createRng(actionSeed(state, `recycle:${action.targetId}`));
      const metal = intBetween(rng, 1, 3);
      const component = intBetween(rng, 0, 2);
      const gained: string[] = [];
      if (metal > 0) {
        state.player.inventory = addItem(state.player.inventory, { ...generateItem(actionSeed(state, `recycle-metal:${action.targetId}`), 'material', 'paramo', state.player.level, 'paramo'), name: 'Chatarra metálica', subtype: 'chatarra_metalica', quantity: metal, value: 5 * metal, weight: 1 * metal });
        gained.push(`${metal} unidad(es) de chatarra metálica`);
      }
      if (component > 0) {
        state.player.inventory = addItem(state.player.inventory, { ...generateItem(actionSeed(state, `recycle-comp:${action.targetId}`), 'material', 'ruinas', state.player.level, 'ruinas'), name: 'Componente recuperado', subtype: 'componente_recuperado', quantity: component, value: 12 * component, weight: 0.5 * component });
        gained.push(`${component} componente(s) recuperado(s)`);
      }
      const location = state.locations.find((entry) => entry.id === state.currentLocationId)!;
      location.buildings = location.buildings.filter((b) => b.id !== building.id);
      return advance(state, `Reciclar · ${building.name}`, `Reciclas ${building.name} y obtienes ${gained.join(' y ')}. La estructura queda desmontada y no puede reciclarse de nuevo.`, undefined, 'descubrimiento');
    }
    case 'openBox': {
      const box = state.player.inventory.find((candidate) => candidate.id === action.itemId);
      if (!box) return fail(state, 'La caja ya no figura en el inventario.');
      if (box.category !== 'caja') return fail(state, 'Ese objeto no es una caja aleatoria.');
      const quantity = Math.min(box.quantity, 1);
      state.player.inventory = state.player.inventory.flatMap((candidate) =>
        candidate.id !== box.id ? [candidate] : candidate.quantity > quantity ? [{ ...candidate, quantity: candidate.quantity - quantity }] : []
      );
      const env = currentEnvironment(state);
      const location = state.locations.find((entry) => entry.id === state.currentLocationId);
      const { items, summary } = openRandomBox(box, env, state.player.level, location?.biomeId, box.quantity > 1 ? box.quantity : 0);
      const added = items.reduce(addItem, state.player.inventory);
      state.player.inventory = added;
      return advance(state, `Abrir caja · ${box.name}`, summary, undefined, 'descubrimiento');
    }
    case 'invalidCommand':
      return fail(state, `No se reconoce «${action.text}». El tiempo no avanza. Prueba una acción contextual como «buscar recursos», «explorar ruta» o «rastrear Cicatriz».`);
    case 'command':
      return performAction(state, resolveCommand(state, action.text), fieldPorts);
  }
}
