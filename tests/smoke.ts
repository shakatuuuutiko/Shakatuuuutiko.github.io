import { createCharacter, learnableSkills, SKILL_UNLOCK_COST } from '../src/engine/character';
import { performAction, resolveCommand } from '../src/engine/actions';
import { getLocalPlaces } from '../src/engine/localMap';
import { getCreatureAffinityAttribute, getCreatureBondSupportBonus } from '../src/engine/creatureSupport';
import type { FieldActionPorts } from '../src/engine/fieldActionPorts';
import { performGameAction, productionFieldActionPorts } from '../src/application/actions';
import { advanceProductionWorld, productionWorldSimulationPorts } from '../src/application/world';
import { extractionConditionPenalty, isScarAccessible } from '../src/engine/scars';
import { applyMarketListingIdentity, createInitialWorld, generateCreature, generateCreatureVariant, generateEncounter, generateItem, generateLocalFauna, generateLocation, generateNpc, generateResource, generateSettlement, generateTechnology, generateWorldChunk, generateWorldEvent } from '../src/generation/generators';
import { catalogIntegrityIssues, itemIdentityIssues } from '../src/generation/catalogIntegrity';
import { ALL_CREATURE_ARCHETYPES, BIOME_CATALOG, CATALOG_COUNTS, TOTAL_CATALOG_RECORDS, getBiomeById, getScarBiome, selectBiome } from '../src/generation/catalogs';
import { getBiomeEnvironmentById, getBiomeIndexIds } from '../src/generation/biome-index';
import { ANATOMY_PART_CATALOG, ANATOMY_SUBPART_CATALOG } from '../src/generation/catalog-fragments/anatomy';
import { ITEM_COMPONENT_CATALOG, MATERIAL_CATALOG } from '../src/generation/catalog-fragments/items';
import { LOCATION_VARIANTS, MISSION_CONTRACTS, NPC_BEHAVIOR_CATALOG, NPC_ROLE_CATALOG, NPC_TRAIT_CATALOG, WORLD_EVENT_CATALOG } from '../src/generation/catalog-fragments/worldContent';
import { ANOMALY_CATALOG, DIMENSIONAL_SCAR_TEMPLATES, FACTION_PROFILE_CATALOG } from '../src/generation/catalog-fragments/scarsAndFactions';
import { advanceWorld, calculateScarDissipationChance, getMarketPrice, getPlayerMarketRelationship } from '../src/world/simulation';
import type { MarketItemFactory, MarketItemRequest } from '../src/world/ports';
import { createRandomBox, openRandomBox, shouldBoxDropFrom } from '../src/generation/randomBoxes';
import { RARITY_WEIGHTS_BY_SOURCE, QUALITY_WEIGHTS_BY_SOURCE, BOX_INVENTORY_CAPS } from '../src/generation/randomBoxConfig';
import { advanceInactiveWorldChunk, createWorldChunkState } from '../src/world/chunkState';
import { getAdjacentChunkCoordinates, getChunkId, getChunkNeighborhoodIds, LEGACY_CHUNK_ID } from '../src/world/chunkCoordinates';
import { getElapsedGameHours, REAL_MILLISECONDS_PER_GAME_HOUR } from '../src/world/clock';
import { canonicalEconomyKey } from '../src/generation/datasets';
import { isGroundedNarrativeExcerpt, isSafeNarrativeFlavor } from '../src/narrative/lmstudio';
import { migrateGameState } from '../src/persistence/save';
import { parsePanelNavigation } from '../src/ui/commands';
import { clampTextScale, createDefaultPresentationState, restoreLegacyPresentation } from '../src/ui/preferences';
import { CRAFTING_RECIPES, getCraftingAvailability, getCraftingMaterialCount, getProceduralRecipe, getRecipeById, isProceduralRecipeId } from '../src/engine/crafting';
import { createBeastCorpse, dismantleCorpseItem } from '../src/engine/fieldObjects';
import { RESEARCH_DOMAINS, RESEARCH_METHODS, getBlueprintIdForRecipe, getBlueprintRecipeIds, getFieldResearchSources, getLegacyResearchRecipeIds, getResearchDomainForCreature, getResearchDomainForFaction, getResearchDomainForPlace, getResearchDomainForRecipe, getResearchOpportunities, getResearchPreview, getResearchRecipeIdFromBlueprint, getResearchRecipeIds, isBlueprintCompleted, resolveFieldResearchSource } from '../src/engine/research';
import { filterAndSortInventory, resourceSubcategoryOf } from '../src/ui/inventoryFilters';
import { GAME_SCHEMA_VERSION } from '../src/engine/types';
import { DEFAULT_WORLD_THEME_ID, WORLD_THEMES, formatWorldMoney, getWorldTheme, isWorldThemeId, localizeWorldText, worldProfessionLabel } from '../src/engine/multiverse';
import { professions } from '../src/engine/character';
import { splitGameState, composeGameState, newCharacterState } from '../supabase/functions/shared/state';
import { chunkMapPosition, getChunkCoordinateBounds, getChunkMapEntries, getFrontierMapCoordinates } from '../src/world/chunkMap';
import { activateKnownChunk, collectActiveChunk } from '../src/world/chunkLifecycle';
import { ActionRequestError, parseAction } from '../supabase/functions/shared/actionValidation';
import { getRepeatCommandKey, getRepeatCooldownMs } from '../src/engine/repeat';
import { ATTRIBUTE_KEYS, getAttributeXpThreshold, getBondedCreatureCapacity } from '../src/engine/attributes';
import { findWorldMentalSkillOffer, getMentalSkillRollBonus, getMentalSkillXpThreshold, getWorldMentalSkillOffers } from '../src/engine/mentalSkills';
import type { GameState, Item, MarketListing } from '../src/engine/types';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Smoke test failed: ${message}`);
}

const advanceTestWorld = (current: GameState, protectedScarIds?: ReadonlySet<string>) =>
  advanceWorld(current, protectedScarIds, productionWorldSimulationPorts);

function scoutFrontier(current: GameState): GameState {
  const outcome = performGameAction(current, { type: 'scout' });
  if (outcome.heading === 'Acción bloqueada' || outcome.heading === 'Orden inválida') {
    throw new Error(`Scout fixture failed: ${outcome.narrative}`);
  }
  return outcome.state;
}

function assertArchivedActiveInvariant(game: GameState, label: string): void {
  const activeLocation = game.locations.find((location) => location.id === game.currentLocationId);
  assert(Boolean(activeLocation), `${label}: current location must be materialized`);
  assert(game.loadedChunkIds?.length === 1 && game.loadedChunkIds[0] === activeLocation!.chunkId, `${label}: loadedChunkIds must contain only the active chunk`);
  assert(game.locations.every((location) => location.chunkId === activeLocation!.chunkId), `${label}: top-level locations must belong to the active chunk`);
  const archivedChunkIds = new Set((game.chunkStates ?? []).map((chunk) => chunk.id));
  assert(!archivedChunkIds.has(activeLocation!.chunkId), `${label}: active chunk must not also be archived`);
  const activeLocationIds = new Set(game.locations.map((location) => location.id));
  const archivedLocationIds = new Set((game.chunkStates ?? []).flatMap((chunk) => chunk.locations.map((location) => location.id)));
  for (const id of activeLocationIds) assert(!archivedLocationIds.has(id), `${label}: active location ${id} duplicated in archive`);
  assert(game.creatures.every((creature) => activeLocationIds.has(creature.locationId) || game.scars.some((scar) => scar.id === creature.locationId)), `${label}: top-level creatures must reference the active chunk`);
  assert(game.npcs.every((npc) => activeLocationIds.has(npc.locationId)), `${label}: top-level contacts must reference the active chunk`);
  assert(game.settlements.every((settlement) => activeLocationIds.has(settlement.locationId)), `${label}: top-level settlements must reference the active chunk`);
}

function setCraftingMaterials(game: GameState, amounts: Record<string, number>): void {
  const location = game.locations.find((entry) => entry.id === game.currentLocationId);
  if (!location) throw new Error('Crafting fixture requires a current location.');
  game.player.inventory = game.player.inventory.filter((item) => item.category !== 'material');
  for (const [key, quantity] of Object.entries(amounts)) {
    const material = generateResource(`test-crafting-${key}`, location.environment, location.biomeId);
    material.name = key;
    material.subtype = key;
    material.material = key;
    material.properties = [key];
    material.quantity = quantity;
    game.player.inventory.push(material);
  }
}

function maximizeResearchChecks(game: GameState): void {
  game.player.attributes.ingenio = 1_000;
  game.player.attributes.reflejos = 1_000;
  for (const skill of game.player.skills) skill.rank = 20;
}

function advanceTestHours(current: GameState, hours: number): GameState {
  let next = current;
  for (let hour = 0; hour < hours; hour += 1) next = advanceProductionWorld(next).state;
  return next;
}

function advanceResearchToCompletion(current: GameState, projectId: string): GameState {
  let next = current;
  for (let hour = 0; hour < 240; hour += 1) {
    const project = next.researchProjects.find((entry) => entry.id === projectId);
    if (!project || project.status === 'completed') return next;
    next = advanceProductionWorld(next).state;
  }
  return next;
}

const seed = 'smoke-2184-773';
const state = createInitialWorld(seed, createCharacter('Nara Voss', 'Cazador de Cicatrices', seed));
const repeated = createInitialWorld(seed, createCharacter('Nara Voss', 'Cazador de Cicatrices', seed));
assert(state.schemaVersion === GAME_SCHEMA_VERSION && state.worldTick === 0 && state.actionCount === 0, 'new saves must separate world time from player actions');
assert(state.researchProjects.length === 0 && state.unlockedRecipeIds.length === 0, 'new characters must start with empty personal research progress');
assert(REAL_MILLISECONDS_PER_GAME_HOUR === 5 * 60 * 1000 && getElapsedGameHours(1_000, 301_000) === 1 && getElapsedGameHours(1_000, 300_999) === 0, 'the proposed world cadence must be one game hour per five real minutes');
assert(!('selectedPanel' in state) && !('narratorSettings' in state), 'new mechanical game states must not contain presentation settings');
const legacy = JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
legacy.schemaVersion = 1;
legacy.tick = 7;
legacy.selectedPanel = 'cicatrices';
legacy.narratorSettings = { mode: 'lmstudio', baseUrl: 'http://127.0.0.1:1234/v1', model: 'local-model', enabled: true };
const legacyPlayer = legacy.player as Record<string, unknown>;
delete legacyPlayer.installedCyberware;
delete legacyPlayer.memberFactionIds;
delete legacyPlayer.injuries;
delete legacyPlayer.factionStanding;
delete legacyPlayer.equipped;
delete legacyPlayer.cyberwareLoad;
delete legacyPlayer.cyberwareLimit;
const legacyScars = legacy.scars as Array<Record<string, unknown>>;
const legacyScar = legacyScars[0];
assert(legacyScar, 'the legacy fixture must include a Scar');
delete legacyScar.originLocationId;
delete legacyScar.residentCreatureIds;
delete legacyScar.apexDefeated;
delete legacyScar.createdAtTick;
delete legacyScar.dissipatedAtTick;
const legacyMissions = legacy.missions as Array<Record<string, unknown>>;
const legacyMission = legacyMissions[0];
assert(legacyMission, 'the legacy fixture must include a mission');
delete legacyMission.objectiveType;
delete legacyMission.progress;
delete legacyMission.required;
const migrated = migrateGameState(legacy);
assert(migrated.schemaVersion === GAME_SCHEMA_VERSION && migrated.worldTick === 7 && migrated.actionCount === 7 && migrated.tick === 14 && migrated.scars[0]?.residentCreatureIds?.length && migrated.scars[0]?.createdAtTick === 7, 'legacy saves must preserve elapsed world time and action history while migrating Scar lifetime metadata');
assert(migrated.loadedChunkIds?.length === 1 && migrated.loadedChunkIds[0] === migrated.locations[0]?.chunkId && migrated.chunkStates?.length === 0, 'legacy saves must migrate into a single active chunk with an empty archive');
assert(migrated.missions[0]?.objectiveType === 'visit' && migrated.player.installedCyberware.length === 0, 'legacy saves must receive compatible defaults');
assert(!('selectedPanel' in migrated) && !('narratorSettings' in migrated), 'migrated mechanical saves must exclude presentation settings');
const legacyChunkSave = structuredClone(state) as unknown as Record<string, unknown>;
legacyChunkSave.schemaVersion = 5;
for (const location of legacyChunkSave.locations as Array<Record<string, unknown>>) {
  delete location.chunkId;
  delete location.chunkX;
  delete location.chunkY;
}
delete legacyChunkSave.loadedChunkIds;
const migratedChunkSave = migrateGameState(legacyChunkSave);
assert(migratedChunkSave.loadedChunkIds?.[0] === 'legacy' && migratedChunkSave.locations.every((location) => location.chunkId === 'legacy'), 'v5 maps must migrate intact into the legacy chunk');
assert(getChunkNeighborhoodIds(LEGACY_CHUNK_ID).includes(getChunkId(1, 0)), 'legacy maps must load adjacent procedural chunks as they expand');
const invalidChunkCoordinateSave = structuredClone(state);
invalidChunkCoordinateSave.locations[0]!.chunkX! += 1;
let invalidChunkCoordinatesRejected = false;
try { migrateGameState(invalidChunkCoordinateSave); } catch { invalidChunkCoordinatesRejected = true; }
assert(invalidChunkCoordinatesRejected, 'imported chunk IDs must match their safe integer coordinates');
const migratedPresentation = restoreLegacyPresentation(legacy);
assert(migratedPresentation.selectedPanel === 'cicatrices' && migratedPresentation.narratorSettings.enabled && migratedPresentation.narratorSettings.model === 'local-model', 'legacy presentation preferences must remain recoverable outside the migrated save');
const v3Save = JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
v3Save.schemaVersion = 3;
v3Save.selectedPanel = 'mercado';
v3Save.narratorSettings = { mode: 'lmstudio', baseUrl: 'http://localhost:1234/v1', model: 'v3-model', enabled: true };
const migratedV3 = migrateGameState(v3Save);
const v3Presentation = restoreLegacyPresentation(v3Save);
assert(migratedV3.schemaVersion === GAME_SCHEMA_VERSION && !('selectedPanel' in migratedV3) && !('narratorSettings' in migratedV3), 'v3 saves must migrate to a mechanical-only current state');
assert(v3Presentation.selectedPanel === 'mercado' && v3Presentation.narratorSettings.model === 'v3-model', 'v3 panel and narrator preferences must be transferable to local presentation settings');
assert(parsePanelNavigation('Abrir el mapa') === 'mapa', 'panel navigation text must resolve in the presentation layer');
assert(parsePanelNavigation('Abrir Fabricación') === 'fabricacion' && parsePanelNavigation('Ir a investigación') === 'investigacion', 'crafting and research must be reachable through panel commands');
const navigationIntent = resolveCommand(state, 'Abrir el mapa');
assert(navigationIntent.type === 'invalidCommand', 'the mechanical action resolver must not return presentation navigation actions');
const navigationOutcome = performAction(state, navigationIntent);
assert(navigationOutcome.state.tick === state.tick && JSON.stringify(navigationOutcome.state) === JSON.stringify(state), 'a navigation phrase submitted to the domain must neither mutate the world nor consume a tick');
const lockedCraftingState = createInitialWorld('crafting-lock-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'crafting-lock-seed'));
setCraftingMaterials(lockedCraftingState, { metal: 4, fibra: 3, circuito: 1 });
const lockedCraft = performAction(lockedCraftingState, { type: 'craft', recipeId: 'melee_knife' });
assert(lockedCraft.state.tick === lockedCraftingState.tick && lockedCraft.narrative.includes('bloqueado'), 'researched recipes must not be crafted before their blueprint is unlocked');
const toolkitCraft = performAction(lockedCraftingState, { type: 'craft', recipeId: 'field_toolkit' });
assert(toolkitCraft.state.player.inventory.some((item) => item.subtype === 'herramienta_mantenimiento') && getCraftingMaterialCount(toolkitCraft.state.player.inventory, 'metal') === 2 && getCraftingMaterialCount(toolkitCraft.state.player.inventory, 'circuito') === 0, 'tool crafting must consume only its listed materials and add the recipe output');
const fabricationState = createInitialWorld('armament-fabrication-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'armament-fabrication-seed'));
setCraftingMaterials(fabricationState, { metal: 12, fibra: 8, circuito: 8, reactivo: 4 });
const partsCraft = performAction(fabricationState, { type: 'craft', recipeId: 'weapon_parts' });
const partsItem = partsCraft.state.player.inventory.find((item) => item.subtype === 'pieza_arma');
assert(partsItem?.category === 'material' && partsItem.quantity === 2 && partsItem.properties.includes('fabricado') && getCraftingMaterialCount(partsCraft.state.player.inventory, 'pieza_arma') === 2, 'weapon parts fabrication must produce identifiable fabricated components');
const plateCraft = performAction(partsCraft.state, { type: 'craft', recipeId: 'armor_plate' });
assert(plateCraft.state.player.inventory.some((item) => item.subtype === 'placa_blindaje' && item.properties.includes('fabricado')), 'armor plate fabrication must produce a modular component');
assert(resourceSubcategoryOf(partsItem!) === 'piezas' && resourceSubcategoryOf(plateCraft.state.player.inventory.find((item) => item.subtype === 'placa_blindaje')!) === 'piezas', 'fabricated parts must be grouped under their own resource subcategory');
const lockedWeaponCraft = performAction(plateCraft.state, { type: 'craft', recipeId: 'salvage_pistol' });
assert(lockedWeaponCraft.state.tick === plateCraft.state.tick && lockedWeaponCraft.narrative.includes('bloqueado'), 'armament blueprints must remain locked until their research is completed');
const armedState = structuredClone(plateCraft.state);
armedState.unlockedRecipeIds = getLegacyResearchRecipeIds('research-armament');
const pistolCraft = performAction(armedState, { type: 'craft', recipeId: 'salvage_pistol' });
assert(pistolCraft.state.player.inventory.some((item) => item.subtype === 'pistola_recuperada' && item.properties.includes('fabricado') && item.slot === 'arma') && getCraftingMaterialCount(pistolCraft.state.player.inventory, 'pieza_arma') === 1, 'pistol fabrication must consume weapon parts and produce an equippable fabricated weapon');
const extraPartsCraft = performAction(pistolCraft.state, { type: 'craft', recipeId: 'weapon_parts' });
const rifleCraft = performAction(extraPartsCraft.state, { type: 'craft', recipeId: 'assault_rifle' });
assert(rifleCraft.state.player.inventory.some((item) => item.subtype === 'fusil_asalto' && (item.stats.damage ?? 0) >= 4), 'assault rifle fabrication must produce a high-damage armament');
armedState.unlockedRecipeIds = ['research-armament', 'research-protection', 'research-tools', 'research-cybernetics'].flatMap((researchId) => getLegacyResearchRecipeIds(researchId));
const militaryCraftState = structuredClone(armedState);
for (const recipeId of ['tactical_armor', 'reinforced_helmet', 'military_field_kit', 'combat_implant']) {
  const recipe = getRecipeById(recipeId);
  assert(recipe && recipe.output.kind === 'item' && recipe.output.subtype, `fabrication recipe ${recipeId} must be catalogued`);
}
const militaryKitCraft = performAction(militaryCraftState, { type: 'craft', recipeId: 'military_field_kit' });
assert(militaryKitCraft.state.player.inventory.some((item) => item.subtype === 'herramienta_militar' && item.properties.includes('militar')), 'military field kit fabrication must produce military equipment');
const inventorySamples = [partsItem!, militaryKitCraft.state.player.inventory.find((item) => item.subtype === 'herramienta_militar')!];
assert(filterAndSortInventory(inventorySamples, { query: 'pieza_arma' }).length === 1, 'inventory search must match procedural subtypes');
assert(filterAndSortInventory(inventorySamples, { category: 'material', resourceSubcategory: 'piezas' }).length === 1, 'resource subcategory filter must narrow fabricated parts');
assert(filterAndSortInventory(inventorySamples, { equippedIds: new Set([inventorySamples[1]!.id]), equippedOnly: true }).length === 1, 'equipped-only filter must match equipped items');
assert(CRAFTING_RECIPES.every((recipe) => recipe.output.kind === 'building' || !recipe.output.subtype.includes(' ')), 'crafted item subtypes must use stable identifiers');
const buildingCraftState = createInitialWorld('building-crafting-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'building-crafting-seed'));
setCraftingMaterials(buildingCraftState, { metal: 4, fibra: 3, circuito: 1 });
buildingCraftState.unlockedRecipeIds = ['field_shelter'];
const buildingLocation = buildingCraftState.locations.find((entry) => entry.id === buildingCraftState.currentLocationId);
assert(buildingLocation, 'building crafting needs a current location');
buildingLocation.buildings = buildingLocation.buildings.filter((building) => building.type !== 'refugio');
const shelterCraft = performAction(buildingCraftState, { type: 'craft', recipeId: 'field_shelter' });
assert(shelterCraft.state.locations.find((entry) => entry.id === buildingLocation.id)?.buildings.some((building) => building.type === 'refugio') && getCraftingMaterialCount(shelterCraft.state.player.inventory, 'metal') === 0, 'building recipes must create structures in the current sector and consume their materials');

const proceduralResearchInitial = createInitialWorld('procedural-research-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'procedural-research-seed'));
maximizeResearchChecks(proceduralResearchInitial);
const proceduralStart = performAction(proceduralResearchInitial, { type: 'research', method: 'procedural', domain: 'herramientas' });
let proceduralResearch = proceduralStart.state;
const proceduralProject = proceduralResearch.researchProjects[0];
assert(proceduralProject && proceduralProject.status === 'active' && proceduralProject.method === 'procedural' && proceduralProject.domain === 'herramientas' && proceduralProject.elapsedHours === 0 && proceduralProject.requiredHours >= 1, 'procedural research must create a timed active project in its domain');
const proceduralRecipeId = getResearchRecipeIdFromBlueprint(proceduralProject.blueprintId);
assert(proceduralRecipeId && getResearchDomainForRecipe(proceduralRecipeId) === 'herramientas' && Boolean(getRecipeById(proceduralRecipeId)?.researchId), 'procedural projects must bind a single generated blueprint to a gated catalog recipe');
const proceduralProjectId = proceduralProject.id;
assert(getBlueprintRecipeIds(proceduralProject.blueprintId).length === 1 && getBlueprintRecipeIds(proceduralProject.blueprintId)[0] === proceduralRecipeId, 'each procedural blueprint must unlock exactly its target recipe');
assert(proceduralProject.title.includes(getRecipeById(proceduralRecipeId)?.name ?? '') && proceduralProject.description.length > 0, 'procedural projects must carry generated titles and descriptions');
const manualAdvanceAttempt = performAction(proceduralResearch, { type: 'research', method: proceduralProject.method, projectId: proceduralProjectId });
assert(manualAdvanceAttempt.state.worldTick === proceduralResearch.worldTick && manualAdvanceAttempt.state.tick === proceduralResearch.tick && JSON.stringify(manualAdvanceAttempt.state) === JSON.stringify(proceduralResearch), 'manual research attempts must not mutate state, ticks or elapsed hours');
assert(manualAdvanceAttempt.narrative.includes('avanza automáticamente') && manualAdvanceAttempt.state.researchProjects.find((project) => project.id === proceduralProjectId)?.elapsedHours === 0, 'research must advance only through elapsed world hours');
const proceduralReplay = performAction(proceduralResearchInitial, { type: 'research', method: 'procedural', domain: 'herramientas' }).state;
assert(JSON.stringify(proceduralReplay.researchProjects) === JSON.stringify(proceduralResearch.researchProjects) && proceduralReplay.unlockedRecipeIds.length === 0, 'procedural research generation and starting rolls must be deterministic for a fixed seed and context');
const proceduralRequiredHours = proceduralProject.requiredHours;
let proceduralExpectedHour = 0;
while (proceduralResearch.researchProjects.find((project) => project.id === proceduralProjectId)?.status === 'active' && proceduralExpectedHour <= proceduralRequiredHours + 1) {
  proceduralExpectedHour += 1;
  const beforeTick = proceduralResearch.worldTick;
  const tickOutcome = advanceProductionWorld(proceduralResearch);
  proceduralResearch = tickOutcome.state;
  const project = proceduralResearch.researchProjects.find((entry) => entry.id === proceduralProjectId);
  assert(project && proceduralResearch.worldTick === beforeTick + 1 && project.elapsedHours === Math.min(proceduralExpectedHour, proceduralRequiredHours), 'each world hour must advance active research automatically');
  if (project.status === 'completed') {
    assert(proceduralExpectedHour === proceduralRequiredHours && project.completedAtTick === proceduralResearch.worldTick, 'research must complete exactly when its required world hours elapse');
    assert(isBlueprintCompleted(project.blueprintId, proceduralResearch.unlockedRecipeIds) && proceduralResearch.unlockedRecipeIds.includes(proceduralRecipeId), 'completed research must unlock its recipe automatically');
    assert(tickOutcome.events.some((event) => event.title === `Planos desbloqueados · ${project.title}` && event.description.includes('Desbloqueas')), 'research completion must emit a world event naming the unlocked plans');
  }
}
assert(proceduralResearch.researchProjects.some((project) => project.id === proceduralProjectId && project.status === 'completed') && proceduralExpectedHour === proceduralRequiredHours, 'procedural research must complete without repeated manual actions');
const splitResearch = splitGameState(proceduralResearch, proceduralResearch.currentLocationId);
const restoredResearch = composeGameState(splitResearch.world, splitResearch.character, splitResearch.chunks);
const freshCharacter = newCharacterState(createCharacter('Ivo Rook', 'Cazador de Cicatrices', 'fresh-research-character'), proceduralResearch.currentLocationId, splitResearch.world);
const freshCharacterGame = composeGameState(splitResearch.world, freshCharacter, splitResearch.chunks);
assert(!('researchProjects' in splitResearch.world) && restoredResearch.unlockedRecipeIds.includes(proceduralRecipeId) && freshCharacterGame.unlockedRecipeIds.length === 0, 'multiplayer research and learned plans must persist per character rather than leak through shared world state');
assert(!('chunkStates' in splitResearch.world) && !('locations' in splitResearch.world) && splitResearch.chunks.length === 1, 'shared world state must not contain materialized or archived chunk entities');
const scoutedShared = scoutFrontier(structuredClone(state));
const scoutedSharedLocation = scoutedShared.chunkStates![0]!.locations[0]!;
const sharedSplit = splitGameState(scoutedShared, scoutedShared.currentLocationId);
assert(sharedSplit.chunks.length === 2 && sharedSplit.chunks.some((chunk) => chunk.id === scoutedSharedLocation.chunkId) && sharedSplit.chunks.some((chunk) => chunk.id === scoutedShared.loadedChunkIds![0]), 'splitting a scouted world must emit both active and archived chunks');
const restoredScouted = composeGameState(sharedSplit.world, sharedSplit.character, sharedSplit.chunks);
assertArchivedActiveInvariant(restoredScouted, 'composed active chunk');
assert(restoredScouted.loadedChunkIds?.[0] === scoutedShared.loadedChunkIds?.[0] && restoredScouted.locations.length === 1 && restoredScouted.locations[0]?.id === state.currentLocationId && restoredScouted.chunkStates?.length === 1 && restoredScouted.chunkStates[0]?.id === scoutedSharedLocation.chunkId, 'composing shared state must materialize only the active chunk and keep the rest archived');
const otherCharacterInScoutedChunk = { ...sharedSplit.character, currentLocationId: scoutedSharedLocation.id, currentChunkId: scoutedSharedLocation.chunkId! };
const composedElsewhere = composeGameState(sharedSplit.world, otherCharacterInScoutedChunk, sharedSplit.chunks);
assertArchivedActiveInvariant(composedElsewhere, 'composed character destination');
assert(composedElsewhere.loadedChunkIds?.[0] === scoutedSharedLocation.chunkId && composedElsewhere.locations.length === 1 && composedElsewhere.locations[0]?.id === scoutedSharedLocation.id && composedElsewhere.chunkStates?.length === 1 && composedElsewhere.chunkStates[0]?.id === state.loadedChunkIds![0], 'composing a character in another chunk must materialize only that character chunk');
const archivedSourceChunk = sharedSplit.chunks.find((chunk) => chunk.id === scoutedSharedLocation.chunkId)!;
const advancedArchivedSource = { ...archivedSourceChunk, lastSimulatedWorldTick: scoutedShared.worldTick + 7 };
const splitWithAdvancedArchive = splitGameState(scoutedShared, scoutedShared.currentLocationId, [advancedArchivedSource]);
assert(splitWithAdvancedArchive.chunks.find((chunk) => chunk.id === scoutedSharedLocation.chunkId)?.lastSimulatedWorldTick === scoutedShared.worldTick + 7, 'advanced source chunks must take priority over stale chunkStates when splitting');

const legacySource = createInitialWorld('legacy-compose-seed', createCharacter('Nara Voss', 'Cazador de Cicatrices', 'legacy-compose-seed'));
const legacySplit = splitGameState(legacySource, legacySource.currentLocationId);
const legacyInlineLocations = legacySource.locations.map((location) => {
  const inline = { ...location } as Partial<typeof location>;
  delete inline.chunkId;
  delete inline.chunkX;
  delete inline.chunkY;
  return inline as typeof location;
});
const legacyInlineWorld = {
  ...legacySplit.world,
  locations: legacyInlineLocations,
  creatures: legacySource.creatures,
  npcs: legacySource.npcs,
  settlements: legacySource.settlements,
  scars: legacySource.scars,
} as typeof legacySplit.world;
const legacyCharacterWithoutChunk = { ...legacySplit.character } as Partial<typeof legacySplit.character>;
delete legacyCharacterWithoutChunk.currentChunkId;
const legacyCharacter = legacyCharacterWithoutChunk as typeof legacySplit.character;
const legacyComposed = composeGameState(legacyInlineWorld, legacyCharacter);
assert(legacyComposed.loadedChunkIds?.length === 1 && legacyComposed.loadedChunkIds[0] === LEGACY_CHUNK_ID && legacyComposed.locations.some((location) => location.id === legacySource.currentLocationId) && legacyComposed.locations.length === legacySource.locations.length && legacyComposed.creatures.length === legacySource.creatures.length && legacyComposed.scars.length === legacySource.scars.length && legacyComposed.chunkStates?.length === 0, 'legacy worlds without chunk rows must compose from inline shared entities');
assert((legacyComposed as unknown as { currentChunkId?: string }).currentChunkId === LEGACY_CHUNK_ID, 'legacy composition must normalize the character chunk to the resolved active chunk');
const legacyComposedFromEmpty = composeGameState(legacyInlineWorld, legacyCharacter, []);
assert(JSON.stringify(legacyComposedFromEmpty) === JSON.stringify(legacyComposed), 'empty source chunk arrays must fall back to legacy inline state');
const legacyResplit = splitGameState(legacyComposed, legacyComposed.currentLocationId);
assert(legacyResplit.chunks.length === 1 && legacyResplit.chunks[0]?.id === LEGACY_CHUNK_ID && legacyResplit.chunks[0]?.locations.length === legacySource.locations.length && legacyResplit.chunks[0]?.creatures.length === legacySource.creatures.length, 're-splitting a legacy world must persist its inline entities in the legacy chunk');
const legacyComposedFromChunks = composeGameState(legacyInlineWorld, legacyCharacter, legacyResplit.chunks);
assert(legacyComposedFromChunks.loadedChunkIds?.[0] === LEGACY_CHUNK_ID && legacyComposedFromChunks.locations.length === legacySource.locations.length && legacyComposedFromChunks.creatures.length === legacySource.creatures.length, 'persisted legacy chunks must compose after migration');
let emptyWorldComposeRejected = false;
try { composeGameState(legacySplit.world, legacyCharacter, []); } catch { emptyWorldComposeRejected = true; }
assert(emptyWorldComposeRejected, 'composing a world without chunks or legacy entities must fail explicitly');

const opportunityState = createInitialWorld('research-opportunity-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'research-opportunity-seed'));
const gatedRecipes = CRAFTING_RECIPES.filter((recipe) => recipe.researchId !== undefined);
const researchOpportunities = getResearchOpportunities(opportunityState, 'procedural');
assert(
  researchOpportunities.length > gatedRecipes.length
  && gatedRecipes.every((recipe) => researchOpportunities.some((blueprint) => blueprint.recipeIds.includes(recipe.id)))
  && new Set(researchOpportunities.map((blueprint) => blueprint.id)).size === researchOpportunities.length,
  'procedural research must offer a unique blueprint for every gated recipe plus fresh procedural blueprints',
);
assert(researchOpportunities.every((blueprint) => {
  const recipeId = blueprint.recipeIds[0];
  const recipe = recipeId ? getRecipeById(recipeId) : undefined;
  return Boolean(recipe?.researchId && recipeId === getResearchRecipeIdFromBlueprint(blueprint.id) && getResearchDomainForRecipe(recipeId) === blueprint.domain && blueprint.title.trim() && blueprint.description.trim() && blueprint.proceduralTopics.length >= 2 && blueprint.requiredHours >= 1 && blueprint.difficulty >= 1);
}), 'generated research blueprints must stay tied to their recipe, domain, topics and time estimate');
const otherOpportunityState = createInitialWorld('research-opportunity-other-seed', createCharacter('Ivo Rook', 'Técnico de ruinas', 'research-opportunity-other-seed'));
const otherResearchOpportunities = getResearchOpportunities(otherOpportunityState, 'procedural');
assert(JSON.stringify(researchOpportunities.map((blueprint) => [blueprint.id, blueprint.title, blueprint.description])) !== JSON.stringify(otherResearchOpportunities.map((blueprint) => [blueprint.id, blueprint.title, blueprint.description])), 'procedural research blueprints must vary with world seed and context while keeping recipe identity stable');
assert(RESEARCH_DOMAINS.length === 6 && RESEARCH_METHODS.length === 3 && RESEARCH_DOMAINS.every((domain) => researchOpportunities.some((blueprint) => blueprint.domain === domain.id)), 'procedural research must cover every domain and method');

const cursorChunkId = proceduralResearch.loadedChunkIds[0]!;
const cursorSource = createWorldChunkState({
  id: cursorChunkId,
  x: 0,
  y: 0,
  lastSimulatedWorldTick: proceduralResearch.worldTick - 5,
  locations: [],
  creatures: [],
  npcs: [],
  settlements: [],
  scars: [],
});
const splitWithCursor = splitGameState(proceduralResearch, proceduralResearch.currentLocationId, [cursorSource]);
assert(splitWithCursor.chunks.find((chunk) => chunk.id === cursorChunkId)?.lastSimulatedWorldTick === proceduralResearch.worldTick - 5, 'splitting state must preserve the original per-chunk simulation cursor');

const reverseResearchState = createInitialWorld('reverse-research-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'reverse-research-seed'));
maximizeResearchChecks(reverseResearchState);
const reverseTarget = reverseResearchState.player.inventory.find((item) => item.category === 'arma');
assert(reverseTarget, 'reverse engineering requires an ownable equipment target');
const reverseTargetQuantity = reverseTarget.quantity;
const reverseStartOutcome = performAction(reverseResearchState, { type: 'research', method: 'reverse_engineering', targetId: reverseTarget.id });
let reverseResearch = reverseStartOutcome.state;
const reverseTargetRemaining = reverseResearch.player.inventory.find((item) => item.id === reverseTarget.id);
assert(
  reverseTargetQuantity > 1 ? reverseTargetRemaining?.quantity === reverseTargetQuantity - 1 : !reverseTargetRemaining,
  'reverse engineering must consume one unit of the studied item when the project starts',
);
assert(reverseResearch.player.stamina === Math.max(0, reverseResearchState.player.stamina - 1), 'starting research must spend one stamina');
if (!reverseTargetRemaining) {
  assert(reverseResearch.player.equipped.arma !== reverseTarget.id, 'consuming the last unit of an equipped item must clear its equipment slot');
}
const reverseProject = reverseResearch.researchProjects.find((project) => project.method === 'reverse_engineering' && project.targetId === reverseTarget.id);
assert(reverseProject && reverseProject.status === 'active' && reverseProject.domain === 'armamento', 'reverse engineering must create a timed project tied to its source item category');
const reverseRecipeId = getResearchRecipeIdFromBlueprint(reverseProject.blueprintId);
assert(reverseRecipeId && getResearchDomainForRecipe(reverseRecipeId) === 'armamento', 'reverse-engineering blueprints must belong to the source item domain');
const reverseProjectId = reverseProject.id;
reverseResearch = advanceResearchToCompletion(reverseResearch, reverseProjectId);
assert(reverseResearch.researchProjects.some((project) => project.id === reverseProjectId && project.status === 'completed') && reverseResearch.unlockedRecipeIds.includes(reverseRecipeId) && isBlueprintCompleted(reverseProject.blueprintId, reverseResearch.unlockedRecipeIds), 'reverse engineering must complete with world time and unlock its generated recipe plan');

const theftResearchState = createInitialWorld('information-theft-research-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'information-theft-research-seed'));
maximizeResearchChecks(theftResearchState);
const theftFaction = theftResearchState.factions[0];
assert(theftFaction, 'information theft requires a generated faction target');
theftResearchState.player.factionStanding[theftFaction.id] = 10;
const theftStartOutcome = performAction(theftResearchState, { type: 'research', method: 'information_theft', targetId: theftFaction.id });
let theftResearch = theftStartOutcome.state;
const theftProject = theftResearch.researchProjects.find((project) => project.method === 'information_theft' && project.targetId === theftFaction.id);
assert(theftProject && theftProject.status === 'active' && !theftProject.compromised, 'information theft must create a timed project tied to its faction source');
const theftRecipeId = getResearchRecipeIdFromBlueprint(theftProject.blueprintId);
assert(theftRecipeId && getResearchDomainForRecipe(theftRecipeId) === getResearchDomainForFaction(theftFaction.kind), 'information-theft blueprints must match the faction research domain');
const theftProjectId = theftProject.id;
theftResearch = advanceResearchToCompletion(theftResearch, theftProjectId);
assert(theftResearch.researchProjects.some((project) => project.id === theftProjectId && project.status === 'completed') && theftResearch.unlockedRecipeIds.includes(theftRecipeId) && isBlueprintCompleted(theftProject.blueprintId, theftResearch.unlockedRecipeIds), 'information theft must complete with world time and unlock its generated recipe plan');
assert((theftResearch.player.factionStanding[theftFaction.id] ?? 0) === 10, 'a successful information-theft preparation must not penalize faction standing on completion');
const theftPreview = getResearchPreview(createInitialWorld('information-theft-research-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'information-theft-research-seed')), 'information_theft', theftFaction.id);
assert(theftPreview && theftPreview.domain === getResearchDomainForFaction(theftFaction.kind), 'information-theft previews must generate a valid faction blueprint');
const invalidResearchCases: Array<[unknown, string]> = [
  [{ type: 'research', method: 'procedural' }, 'procedural research without a domain'],
  [{ type: 'research', method: 'telepatia', domain: 'herramientas' }, 'unknown research methods'],
  [{ type: 'research', method: 'procedural', domain: 'alquimia' }, 'unknown research domains'],
  [{ type: 'research', method: 'procedural', domain: 'herramientas', blueprintId: 'research-unknown' }, 'unknown blueprint ids'],
  [{ type: 'research', method: 'procedural', domain: 'medicina', blueprintId: proceduralProject.blueprintId }, 'blueprints from another domain'],
  [{ type: 'research', method: 'reverse_engineering', targetId: 'missing-item' }, 'reverse engineering with a missing source'],
  [{ type: 'research', method: 'information_theft', targetId: 'missing-faction' }, 'information theft with a missing faction'],
  [{ type: 'research', method: 'procedural', projectId: 'missing-project' }, 'missing research projects'],
];
for (const [invalidAction, label] of invalidResearchCases) {
  const rejected = performAction(proceduralResearchInitial, invalidAction as Parameters<typeof performAction>[1]);
  assert(rejected.state.worldTick === proceduralResearchInitial.worldTick && rejected.state.tick === proceduralResearchInitial.tick && JSON.stringify(rejected.state) === JSON.stringify(proceduralResearchInitial), `invalid research must not mutate state or ticks: ${label}`);
}

// --- Investigación ligada al entorno: criaturas, lugares, edificios y objetos del mapa ---
const fieldWorld = createInitialWorld('research-field-test', createCharacter('Nara Voss', 'Técnico de ruinas', 'research-field-test'));
maximizeResearchChecks(fieldWorld);
const fieldLocation = fieldWorld.locations.find((entry) => entry.id === fieldWorld.currentLocationId)!;
const fieldCreature = fieldWorld.creatures.find((entry) => entry.locationId === fieldLocation.id && entry.health > 0)!;
const fieldBuilding = fieldLocation.buildings[0]!;
assert(fieldLocation && fieldCreature && fieldBuilding, 'field research fixture needs a current location, a live creature and a building');
const fieldSources = getFieldResearchSources(fieldWorld);
assert(fieldSources.some((source) => source.kind === 'creature' && source.targetId === fieldCreature.id && source.domain === getResearchDomainForCreature(fieldCreature)), 'field research must expose living creatures of the current sector with a coherent domain');
assert(fieldSources.some((source) => source.kind === 'place' && source.targetId === fieldBuilding.id && source.domain === getResearchDomainForPlace(fieldBuilding, fieldLocation.environment)), 'field research must expose current-sector buildings with a coherent domain');
assert(fieldSources.some((source) => source.kind === 'place' && source.targetId === fieldLocation.id), 'field research must expose the current location itself as a study source');
const fieldCreaturePreview = getResearchPreview(fieldWorld, 'procedural', fieldCreature.id);
assert(fieldCreaturePreview && fieldCreaturePreview.domain === getResearchDomainForCreature(fieldCreature) && fieldCreaturePreview.description.includes(fieldCreature.name), 'procedural previews must resolve field sources into a blueprint tied to the creature');
const fieldResearchStart = performAction(fieldWorld, { type: 'research', method: 'procedural', targetId: fieldCreature.id, blueprintId: fieldCreaturePreview.id });
const fieldResearchState = fieldResearchStart.state;
const fieldProject = fieldResearchState.researchProjects.find((project) => project.targetId === fieldCreature.id && project.method === 'procedural');
assert(fieldProject && fieldProject.status === 'active' && fieldProject.domain === fieldCreaturePreview.domain && getResearchRecipeIdFromBlueprint(fieldProject.blueprintId) === getResearchRecipeIdFromBlueprint(fieldCreaturePreview.id), 'field research must start a procedural project bound to the creature source and its blueprint');
assert(fieldProject?.description.includes(fieldCreature.name), 'field research projects must record their environment source in the description');
assert(fieldResearchState.player.inventory.length === fieldWorld.player.inventory.length, 'field research on creatures must not consume inventory items');
const fieldResearchReplay = performAction(fieldWorld, { type: 'research', method: 'procedural', targetId: fieldCreature.id, blueprintId: fieldCreaturePreview.id }).state;
assert(JSON.stringify(fieldResearchReplay.researchProjects) === JSON.stringify(fieldResearchState.researchProjects), 'field research generation and start must stay deterministic for a fixed seed and source');
const fieldWrongDomain = getResearchDomainForCreature(fieldCreature) === 'armamento' ? 'medicina' : 'armamento';
const fieldDomainMismatch = performAction(fieldWorld, { type: 'research', method: 'procedural', targetId: fieldCreature.id, domain: fieldWrongDomain });
assert(fieldDomainMismatch.state.tick === fieldWorld.tick && JSON.stringify(fieldDomainMismatch.state) === JSON.stringify(fieldWorld), 'field research must reject a domain incompatible with its source without mutating state');
const fieldMissingSource = performAction(fieldWorld, { type: 'research', method: 'procedural', targetId: 'missing-field-source' });
assert(fieldMissingSource.state.tick === fieldWorld.tick && JSON.stringify(fieldMissingSource.state) === JSON.stringify(fieldWorld), 'field research must reject sources outside the current sector without mutating state');
const fieldShipWorld = structuredClone(fieldWorld);
const fieldShipLocation = fieldShipWorld.locations.find((entry) => entry.id === fieldShipWorld.currentLocationId)!;
fieldShipLocation.buildings.push({ ...structuredClone(fieldBuilding), id: 'building-field-ship', name: 'Nave de prueba', type: 'nave de carga' });
const fieldShipSource = resolveFieldResearchSource(fieldShipWorld, 'building-field-ship');
assert(fieldShipSource?.kind === 'object' && fieldShipSource.domain === 'herramientas', 'map vehicles and ships must resolve as object sources in the tools domain');
const fieldExpeditionWorld = structuredClone(fieldWorld);
fieldExpeditionWorld.expedition = { scarId: fieldExpeditionWorld.scars[0]!.id, turns: 0, collected: [], discovered: [], extractionWindow: 8, apexAwakened: false };
const fieldExpeditionBlocked = performAction(fieldExpeditionWorld, { type: 'research', method: 'procedural', targetId: fieldCreature.id });
assert(fieldExpeditionBlocked.state.tick === fieldExpeditionWorld.tick && JSON.stringify(fieldExpeditionBlocked.state) === JSON.stringify(fieldExpeditionWorld) && fieldExpeditionBlocked.narrative.includes('Cicatriz'), 'field research must be blocked while inside an expedition');
const fieldExpeditionActive = structuredClone(fieldResearchState);
fieldExpeditionActive.expedition = { scarId: fieldExpeditionActive.scars[0]!.id, turns: 0, collected: [], discovered: [], extractionWindow: 8, apexAwakened: false };
const fieldPausedWorld = advanceTestHours(fieldExpeditionActive, 2);
const fieldPausedProject = fieldPausedWorld.researchProjects.find((project) => project.id === fieldProject!.id);
assert(fieldPausedProject?.status === 'active' && fieldPausedProject.elapsedHours === fieldProject!.elapsedHours, 'field research projects must pause while an expedition is active');
const fieldInvestigateWorld = createInitialWorld('research-field-test', createCharacter('Nara Voss', 'Técnico de ruinas', 'research-field-test'));
maximizeResearchChecks(fieldInvestigateWorld);
const fieldInvestigateOutcome = performAction(fieldInvestigateWorld, { type: 'investigatePlace', targetId: fieldBuilding.id });
const fieldInvestigateProject = fieldInvestigateOutcome.state.researchProjects.find((project) => project.targetId === fieldBuilding.id);
assert(fieldInvestigateOutcome.heading.startsWith('Investigación de campo · ') && fieldInvestigateProject?.status === 'active', 'investigatePlace on a building must start a field research project when a blueprint is available');
const civicInvestigatePlace = getLocalPlaces(fieldWorld).find((place) => place.id.includes(':spot:') && place.actions.some((action) => action.actionType === 'investigate'));
assert(civicInvestigatePlace, 'field research fixture needs a civic place with an investigate action');
const civicInvestigateAction = civicInvestigatePlace.actions.find((action) => action.actionType === 'investigate')!;
assert(!civicInvestigateAction.disabled && !civicInvestigateAction.targetId, 'civic investigate actions must be enabled without a building target');
const civicInvestigateOutcome = performAction(fieldWorld, { type: 'investigatePlace', targetId: civicInvestigatePlace.id });
assert(civicInvestigateOutcome.heading.startsWith('Investigación de campo · ') && civicInvestigateOutcome.state.researchProjects.some((project) => project.targetId === civicInvestigatePlace.id), 'investigatePlace on a civic place must start a field research project tied to that place');
const fieldCommand = resolveCommand(fieldWorld, `estudiar criatura ${fieldCreature.name}`);
assert(fieldCommand.type === 'research' && fieldCommand.method === 'procedural' && fieldCommand.targetId === fieldCreature.id, 'creature study commands must resolve to procedural field research with the creature target');
const parsedFieldAction = parseAction({ type: 'research', method: 'procedural', targetId: fieldCreature.id, blueprintId: fieldCreaturePreview.id });
assert(parsedFieldAction.type === 'research' && parsedFieldAction.targetId === fieldCreature.id, 'action validation must accept field research targeting an environment source');

const inconsistentCollapseSave = structuredClone(state);
inconsistentCollapseSave.scars[0]!.instability = 100;
inconsistentCollapseSave.scars[0]!.collapsed = false;
inconsistentCollapseSave.scars[0]!.state = 'colapsando';
const repairedCollapseSave = migrateGameState(inconsistentCollapseSave);
assert(repairedCollapseSave.scars[0]?.collapsed && repairedCollapseSave.scars[0]?.state === 'sellada', 'legacy saves at critical instability must migrate to an irreversible sealed state');
let malformedSaveRejected = false;
try { migrateGameState({ schemaVersion: 2, seed: 'broken' }); } catch { malformedSaveRejected = true; }
assert(malformedSaveRejected, 'malformed save structures must be rejected before storage');
const invalidGearSave = structuredClone(state);
const invalidGear = invalidGearSave.player.inventory[0];
assert(invalidGear, 'the save-validation fixture needs generated equipment');
invalidGear.condition = 101;
let invalidConditionRejected = false;
try { migrateGameState(invalidGearSave); } catch { invalidConditionRejected = true; }
assert(invalidConditionRejected, 'imported equipment condition must remain within 0–100');
const invalidEquipmentSave = structuredClone(state);
invalidEquipmentSave.player.equipped.arma = 'missing-item';
let invalidEquipmentReferenceRejected = false;
try { migrateGameState(invalidEquipmentSave); } catch { invalidEquipmentReferenceRejected = true; }
assert(invalidEquipmentReferenceRejected, 'equipped slots must reference compatible items that exist in the correct collection');
const invalidHealthSave = structuredClone(state);
invalidHealthSave.player.health = invalidHealthSave.player.maxHealth + 1;
let invalidHealthRejected = false;
try { migrateGameState(invalidHealthSave); } catch { invalidHealthRejected = true; }
assert(invalidHealthRejected, 'imported health may not exceed maximum health');
const authorizedNarrative = 'La salida aguanta. Recuperas 1 pieza(s) y vuelves con 26 de integridad.';
assert(isGroundedNarrativeExcerpt('Recuperas 1 pieza(s)', authorizedNarrative), 'a literal outcome excerpt may be narrated');
assert(!isGroundedNarrativeExcerpt('Recuperas dos piezas perdidas', authorizedNarrative), 'a paraphrase or invented result must be rejected');
assert(isSafeNarrativeFlavor('Una vibración de neón recorre el hormigón mojado mientras la ciudad mastica estática.'), 'LM Studio may add short atmosphere that does not claim mechanical facts');
assert(!isSafeNarrativeFlavor('Una patrulla corporativa te sigue por el corredor.'), 'LM Studio may not introduce an unobserved patrol or world event');
assert(!isSafeNarrativeFlavor('Recuperas 3 objetos y ganas 20 créditos.'), 'AI flavor must reject invented item counts and credits');
assert(!isSafeNarrativeFlavor('Pierdes 8 de integridad al caer.'), 'AI flavor must reject invented health changes');
assert(JSON.stringify(state.locations) === JSON.stringify(repeated.locations), 'a fixed seed must reproduce the map');
assert(state.locations.length === 1 && state.loadedChunkIds?.length === 1 && state.loadedChunkIds[0] === state.locations[0]?.chunkId && state.chunkStates?.length === 0, 'new worlds must materialize only the origin chunk with an empty archive');
assert(state.locations.every((location) => Number.isSafeInteger(location.chunkX) && Number.isSafeInteger(location.chunkY) && location.chunkId === getChunkId(location.chunkX!, location.chunkY!)), 'generated locations must carry canonical chunk coordinates');
assert(state.locations[0]?.chunkX === 0 && state.locations[0]?.chunkY === 0 && state.locations[0]?.chunkId === getChunkId(0, 0) && state.loadedChunkIds?.[0] === getChunkId(0, 0), 'new worlds must start at chunk [0, 0]');
assertArchivedActiveInvariant(state, 'initial world');
const otherSeedWorld = createInitialWorld('different-procedural-world', createCharacter('Nara Voss', 'Cazador de Cicatrices', 'different-procedural-world'));
assert(state.locations[0]?.id !== otherSeedWorld.locations[0]?.id || state.locations[0]?.biomeId !== otherSeedWorld.locations[0]?.biomeId || state.locations[0]?.name !== otherSeedWorld.locations[0]?.name, 'different seeds must generate distinct origin locations');
const startingLocation = state.locations.find((location) => location.id === state.currentLocationId)!;
const originChunkId = startingLocation.chunkId!;
const scoutWithChunk = scoutFrontier(structuredClone(state));
assertArchivedActiveInvariant(scoutWithChunk, 'scouted world');
const scoutedChunk = scoutWithChunk.chunkStates?.[0];
const scoutedLocation = scoutedChunk?.locations[0];
assert(Boolean(scoutedChunk && scoutedLocation?.chunkId === scoutedChunk.id && !scoutWithChunk.locations.some((location) => location.id === scoutedLocation.id)), 'scouting must archive the newly generated chunk instead of materializing it');
assert(scoutedLocation!.chunkId !== originChunkId && getAdjacentChunkCoordinates({ x: startingLocation.chunkX!, y: startingLocation.chunkY! }).some(({ x, y }) => x === scoutedLocation!.chunkX && y === scoutedLocation!.chunkY), 'scouting must allocate a connected, previously unused neighboring chunk');
assert(scoutWithChunk.locations.length === 1 && scoutWithChunk.locations[0]?.id === startingLocation.id && scoutWithChunk.loadedChunkIds?.[0] === originChunkId, 'scouting must not materialize extra chunks in active state');
const originConnections = scoutWithChunk.locations[0]?.connections ?? [];
const scoutedConnections = scoutedChunk?.locations[0]?.connections ?? [];
assert(originConnections.includes(scoutedLocation!.id) && scoutedConnections.includes(startingLocation.id), 'scouting must link the origin and frontier locations on both sides');
assert(scoutedChunk?.summary && scoutedChunk.creatures.length > 0 && scoutedChunk.lastSimulatedWorldTick === scoutWithChunk.worldTick, 'archived frontier chunks must keep entities and a summary');
const mapEntries = getChunkMapEntries(scoutWithChunk);
const activeMapEntry = mapEntries.find((entry) => entry.active);
const archivedMapEntry = mapEntries.find((entry) => !entry.active);
assert(mapEntries.length === 2 && activeMapEntry?.locationId === startingLocation.id && archivedMapEntry?.locationId === scoutedLocation!.id, 'chunk map must expose the active chunk and archived chunks with their locations');
assert(archivedMapEntry!.x === scoutedLocation!.chunkX && archivedMapEntry!.y === scoutedLocation!.chunkY && archivedMapEntry!.environment === scoutedLocation!.environment && archivedMapEntry!.summary.settlementCount === scoutedChunk!.summary.settlementCount, 'archived chunk map entries must carry real coordinates, environment and summary');
const mapBounds = getChunkCoordinateBounds(mapEntries, 0);
const activeMapPosition = chunkMapPosition(activeMapEntry!, mapBounds);
const archivedMapPosition = chunkMapPosition(archivedMapEntry!, mapBounds);
assert(mapBounds.width >= 2 && activeMapPosition.left >= 0 && activeMapPosition.left <= 100 && archivedMapPosition.left >= 0 && archivedMapPosition.left <= 100 && (activeMapPosition.left !== archivedMapPosition.left || activeMapPosition.top !== archivedMapPosition.top), 'chunk map positions must use computed bounds without capping or wrapping');
const frontierMapCells = getFrontierMapCoordinates(mapEntries, { x: startingLocation.chunkX!, y: startingLocation.chunkY! });
assert(frontierMapCells.length >= 3 && frontierMapCells.every((cell) => !mapEntries.some((entry) => entry.x === cell.x && entry.y === cell.y)), 'chunk map frontier must list unexplored neighboring coordinates');
const hydratedWorld = performGameAction(structuredClone(scoutWithChunk), { type: 'travel', locationId: scoutedLocation!.id }).state;
assertArchivedActiveInvariant(hydratedWorld, 'hydrated destination');
assert(hydratedWorld.currentLocationId === scoutedLocation!.id && hydratedWorld.loadedChunkIds?.[0] === scoutedLocation!.chunkId && hydratedWorld.locations.some((location) => location.id === scoutedLocation!.id), 'traveling to an archived chunk must materialize that destination chunk');
assert(hydratedWorld.chunkStates?.length === 1 && hydratedWorld.chunkStates[0]?.id === originChunkId && hydratedWorld.chunkStates[0]?.locations[0]?.id === startingLocation.id && !hydratedWorld.chunkStates.some((chunk) => chunk.id === scoutedLocation!.chunkId), 'traveling must archive the previous active chunk and remove the hydrated archive entry');
assert(hydratedWorld.creatures.some((creature) => creature.locationId === scoutedLocation!.id) && hydratedWorld.locations[0]?.id === scoutedLocation!.id, 'hydrated chunk entities must become the active top-level entities');
const returnedWorld = performGameAction(structuredClone(hydratedWorld), { type: 'travel', locationId: startingLocation.id }).state;
assertArchivedActiveInvariant(returnedWorld, 'restored origin');
assert(returnedWorld.currentLocationId === startingLocation.id && returnedWorld.loadedChunkIds?.[0] === originChunkId && returnedWorld.locations.some((location) => location.id === startingLocation.id) && returnedWorld.chunkStates?.some((chunk) => chunk.id === scoutedLocation!.chunkId), 'returning to an archived chunk must restore it deterministically');
const validatedHydratedWorld = migrateGameState(JSON.parse(JSON.stringify(hydratedWorld)));
assertArchivedActiveInvariant(validatedHydratedWorld, 'validated hydrated world');
assert(validatedHydratedWorld.currentLocationId === hydratedWorld.currentLocationId && validatedHydratedWorld.loadedChunkIds?.[0] === hydratedWorld.loadedChunkIds?.[0] && validatedHydratedWorld.chunkStates?.[0]?.id === hydratedWorld.chunkStates?.[0]?.id && JSON.stringify(migrateGameState(JSON.parse(JSON.stringify(validatedHydratedWorld)))) === JSON.stringify(validatedHydratedWorld), 'v15 states with active and archived chunks must survive strict save validation and remain stable');
const originScar = state.scars[0]!;
const originResidentIds = new Set(originScar.residentCreatureIds ?? []);
const originResidents = state.creatures.filter((creature) => creature.locationId === originScar.id);
assert(originResidentIds.size > 0 && originResidents.length === originResidentIds.size && originResidents.every((creature) => originResidentIds.has(creature.id)), 'initial fixture must include Scar-resident fauna');
const archivedOriginChunk = hydratedWorld.chunkStates?.find((chunk) => chunk.id === originChunkId);
assert(Boolean(archivedOriginChunk?.scars.some((scar) => scar.id === originScar.id)) && [...originResidentIds].every((id) => archivedOriginChunk!.creatures.some((creature) => creature.id === id)), 'archiving the active chunk must retain Scars and their resident fauna');
assert(returnedWorld.scars.some((scar) => scar.id === originScar.id) && [...originResidentIds].every((id) => returnedWorld.creatures.some((creature) => creature.id === id && creature.locationId === originScar.id)), 'restoring an archived chunk must rehydrate Scar-resident fauna');
const collectedOriginChunk = collectActiveChunk(state);
assert(collectedOriginChunk.scars.some((scar) => scar.id === originScar.id) && [...originResidentIds].every((id) => collectedOriginChunk.creatures.some((creature) => creature.id === id)), 'collectActiveChunk must include Scar-resident fauna in the active chunk');
const intraChunkState = structuredClone(state);
const intraChunkOrigin = intraChunkState.locations[0]!;
const intraChunkDestinationId = `${intraChunkOrigin.id}-intra`;
intraChunkState.locations.push({ ...structuredClone(intraChunkOrigin), id: intraChunkDestinationId, name: 'Anexo intra-chunk', connections: [] });
assert(activateKnownChunk(intraChunkState, intraChunkDestinationId) && intraChunkState.currentLocationId === intraChunkDestinationId && intraChunkState.locations.length === 2 && intraChunkState.loadedChunkIds?.[0] === intraChunkOrigin.chunkId, 'activateKnownChunk must switch between locations in the active chunk without archiving it');
const directChunkA = generateWorldChunk(state.seed, { x: 7, y: 0 }, { themeId: state.themeId, factions: state.factions, tick: state.worldTick });
const directChunkB = generateWorldChunk(state.seed, { x: 7, y: 0 }, { themeId: state.themeId, factions: state.factions, tick: state.worldTick });
assert(JSON.stringify(directChunkA) === JSON.stringify(directChunkB) && directChunkA.id === getChunkId(7, 0) && directChunkA.x === 7 && directChunkA.y === 0 && directChunkA.locations[0]?.chunkId === directChunkA.id, 'generateWorldChunk must deterministically materialize a chunk at its requested coordinates');
const v14Fixture = JSON.parse(JSON.stringify(scoutWithChunk)) as Record<string, unknown>;
const v14ArchivedChunk = (v14Fixture.chunkStates as NonNullable<GameState['chunkStates']>)[0]!;
const v14Locations = v14Fixture.locations as GameState['locations'];
const v14ActiveLocation = v14Locations[0]!;
v14Fixture.schemaVersion = 14;
delete v14Fixture.chunkStates;
v14Fixture.loadedChunkIds = [v14ActiveLocation.chunkId, v14ArchivedChunk.id];
for (const location of v14ArchivedChunk.locations) {
  if (!location.connections.includes(v14ActiveLocation.id)) location.connections.push(v14ActiveLocation.id);
  v14Locations.push(location);
}
if (!v14ActiveLocation.connections.includes(v14ArchivedChunk.locations[0]!.id)) v14ActiveLocation.connections.push(v14ArchivedChunk.locations[0]!.id);
(v14Fixture.creatures as GameState['creatures']).push(...v14ArchivedChunk.creatures);
(v14Fixture.npcs as GameState['npcs']).push(...v14ArchivedChunk.npcs);
(v14Fixture.settlements as GameState['settlements']).push(...v14ArchivedChunk.settlements);
(v14Fixture.scars as GameState['scars']).push(...v14ArchivedChunk.scars);
const migratedV14 = migrateGameState(v14Fixture);
assert(migratedV14.schemaVersion === GAME_SCHEMA_VERSION && migratedV14.locations.length === 1 && migratedV14.locations[0]?.id === v14ActiveLocation.id && migratedV14.loadedChunkIds?.length === 1 && migratedV14.loadedChunkIds[0] === v14ActiveLocation.chunkId, 'v14 multi-chunk saves must materialize only the current chunk on v15 migration');
assert(migratedV14.chunkStates?.length === 1 && migratedV14.chunkStates[0]?.id === v14ArchivedChunk.id && migratedV14.chunkStates[0]?.locations[0]?.id === v14ArchivedChunk.locations[0]?.id && migratedV14.chunkStates[0]?.creatures.length === v14ArchivedChunk.creatures.length && migratedV14.chunkStates[0]?.summary.population === v14ArchivedChunk.summary.population, 'v14 distant chunk entities must move intact into chunkStates with a matching summary');
assert(migratedV14.locations[0]?.connections.includes(v14ArchivedChunk.locations[0]!.id), 'v14 cross-chunk location connections must remain valid after archiving');
const tamperedArchiveSummary = structuredClone(migratedV14);
tamperedArchiveSummary.chunkStates![0]!.summary.population += 1;
let tamperedArchiveSummaryRejected = false;
try { migrateGameState(tamperedArchiveSummary); } catch { tamperedArchiveSummaryRejected = true; }
assert(tamperedArchiveSummaryRejected, 'archived chunk summaries must match their archived entities');
const foreignArchivedEntity = structuredClone(migratedV14);
foreignArchivedEntity.chunkStates![0]!.creatures[0]!.locationId = foreignArchivedEntity.locations[0]!.id;
let foreignArchivedEntityRejected = false;
try { migrateGameState(foreignArchivedEntity); } catch { foreignArchivedEntityRejected = true; }
assert(foreignArchivedEntityRejected, 'archived entities must stay within their archived chunk');
const leakedActiveEntity = structuredClone(migratedV14);
const archivedLeakSource = leakedActiveEntity.chunkStates![0]!.creatures[0]!;
leakedActiveEntity.creatures.push({ ...structuredClone(archivedLeakSource), id: `${archivedLeakSource.id}-leak` });
let leakedActiveEntityRejected = false;
try { migrateGameState(leakedActiveEntity); } catch { leakedActiveEntityRejected = true; }
assert(leakedActiveEntityRejected, 'top-level entities referencing archived chunks must be rejected');
let unboundedScoutWorld = structuredClone(state);
const scoutedChunkIds = new Set<string>([originChunkId]);
for (let index = 0; index < 10; index += 1) {
  unboundedScoutWorld = scoutFrontier(unboundedScoutWorld);
  const newestChunk = unboundedScoutWorld.chunkStates?.[unboundedScoutWorld.chunkStates.length - 1];
  assert(Boolean(newestChunk && !scoutedChunkIds.has(newestChunk.id)), 'each scouting action must discover a fresh chunk');
  scoutedChunkIds.add(newestChunk!.id);
}
assertArchivedActiveInvariant(unboundedScoutWorld, 'unbounded scouting');
assert(unboundedScoutWorld.chunkStates?.length === 10 && unboundedScoutWorld.chunkStates.every((chunk) => chunk.id !== originChunkId && chunk.summary && chunk.locations.length === 1), 'scouting must keep all distant chunks archived with summaries instead of a capped neighborhood');
assert(unboundedScoutWorld.chunkStates.some((chunk) => Math.max(Math.abs(chunk.x), Math.abs(chunk.y)) >= 2), 'scouting must expand beyond the first ring of chunks without an arbitrary visual cap');
const unboundedEntries = getChunkMapEntries(unboundedScoutWorld);
const unboundedBounds = getChunkCoordinateBounds(unboundedEntries, 0);
assert(unboundedEntries.length === 11 && unboundedBounds.width * unboundedBounds.height >= 11 && unboundedEntries.every((entry) => {
  const position = chunkMapPosition(entry, unboundedBounds);
  return position.left >= 0 && position.left <= 100 && position.top >= 0 && position.top <= 100;
}), 'chunk map must place every scouted chunk within computed bounds regardless of distance');
const chunkId = state.locations[0]!.chunkId!;
const testChunk = createWorldChunkState({
  id: chunkId,
  x: state.locations[0]!.chunkX!,
  y: state.locations[0]!.chunkY!,
  lastSimulatedWorldTick: state.worldTick,
  locations: state.locations.filter((location) => location.chunkId === chunkId),
  creatures: state.creatures.filter((creature) => state.locations.find((location) => location.id === creature.locationId)?.chunkId === chunkId),
  npcs: state.npcs.filter((npc) => state.locations.find((location) => location.id === npc.locationId)?.chunkId === chunkId),
  settlements: state.settlements.filter((settlement) => state.locations.find((location) => location.id === settlement.locationId)?.chunkId === chunkId),
  scars: [],
});
const caughtUpChunk = advanceInactiveWorldChunk(testChunk, state.seed, 8);
assert(caughtUpChunk.lastSimulatedWorldTick === 8 && JSON.stringify(caughtUpChunk) === JSON.stringify(advanceInactiveWorldChunk(testChunk, state.seed, 8)), 'inactive chunk catch-up must advance its cursor and reproduce the same result for a fixed seed and interval');
assert(JSON.stringify(advanceInactiveWorldChunk(caughtUpChunk, state.seed, 8)) === JSON.stringify(caughtUpChunk), 'inactive chunk catch-up must be idempotent at the same world tick');
assert(state.currentLocationId === repeated.currentLocationId, 'a fixed seed and profession must reproduce the opening location');
assert(state.locations.every((location) => location.buildings.length >= 2), 'generated locations must include buildings');
assert(state.npcs.some((npc) => npc.special), 'the world must generate notable NPCs');
const canonNames = new Set(['Iria Voss', 'Raúl Quilla', 'Sena Kade', 'Noem Ketz', 'Yara Marea']);
assert(state.npcs.every((npc) => !canonNames.has(npc.name)) && JSON.stringify(state.npcs.map((npc) => npc.name)) !== JSON.stringify(otherSeedWorld.npcs.map((npc) => npc.name)), 'worlds must use seed-specific generated NPC identities instead of fixed named characters');
assert(state.scars[0]?.residentCreatureIds?.length, 'the initial Scar must contain generated resident fauna');
assert(state.creatures.some((creature) => creature.locationId === state.scars[0]?.id), 'Scar fauna must exist in the world state');
assert(state.scars[0]?.creatures.length && state.creatures.filter((creature) => creature.locationId === state.scars[0]?.id).every((creature) => creature.environment === state.scars[0]?.environment), 'the initial Scar must record real resident species and its internal biome');
assert(Boolean(state.scars[0]?.anomaly), 'a Scar must carry a generated anomaly');
assert(TOTAL_CATALOG_RECORDS >= 2000 && Object.values(CATALOG_COUNTS).every((count) => count > 0), 'expanded procedural catalogs must contain thousands of records across populated categories');
const catalogRecords = [
  ...BIOME_CATALOG,
  ...ALL_CREATURE_ARCHETYPES,
  ...ANATOMY_PART_CATALOG,
  ...ANATOMY_SUBPART_CATALOG,
  ...Object.values(ITEM_COMPONENT_CATALOG).flat(),
  ...MATERIAL_CATALOG,
  ...LOCATION_VARIANTS,
  ...MISSION_CONTRACTS,
  ...NPC_ROLE_CATALOG.corporacion.map((name, index) => ({ id: `corporacion-${index}`, name })),
  ...NPC_TRAIT_CATALOG.map((name, index) => ({ id: `rasgo-${index}`, name })),
  ...NPC_BEHAVIOR_CATALOG.map((name, index) => ({ id: `conducta-${index}`, name })),
  ...WORLD_EVENT_CATALOG.map((event, index) => ({ id: `evento-${index}`, ...event })),
  ...DIMENSIONAL_SCAR_TEMPLATES,
  ...ANOMALY_CATALOG,
  ...Object.values(FACTION_PROFILE_CATALOG).flat(),
];
const catalogIds = catalogRecords.flatMap((entry) => typeof entry.id === 'string' ? [entry.id] : []);
assert(catalogIds.length > 2000 && new Set(catalogIds).size === catalogIds.length, 'all present procedural catalog record IDs must be unique');
assert(new Set(BIOME_CATALOG.map((biome) => biome.id)).size === BIOME_CATALOG.length, 'biome catalog IDs must be unique');
const catalogBiomeIds = new Set(BIOME_CATALOG.map((biome) => biome.id));
const indexedBiomeIds = [...getBiomeIndexIds()];
assert(indexedBiomeIds.length === catalogBiomeIds.size && indexedBiomeIds.every((id) => catalogBiomeIds.has(id)), 'the lightweight save-validation index must contain exactly the current biome IDs');
assert(BIOME_CATALOG.every((biome) => getBiomeEnvironmentById(biome.id) === biome.environment), 'the lightweight save-validation index must map every biome to its current environment');
const dimensionalParents = ['neon', 'paramo', 'marisma', 'ruinas', 'orbital', 'subterraneo'] as const;
for (const parentEnvironment of dimensionalParents) {
  const profile = getScarBiome(`scar-parent:${parentEnvironment}`, parentEnvironment);
  assert(profile.dimensional && profile.environment === 'cicatriz' && profile.parentEnvironment === parentEnvironment, `dimensional biome selection must preserve the ${parentEnvironment} parent`);
  assert(selectBiome(`select-parent:${parentEnvironment}`, { environment: 'cicatriz', dimensional: true, parentEnvironment }).parentEnvironment === parentEnvironment, `contextual biome selection must not fall back across ${parentEnvironment} parent profiles`);
}
assert(getBiomeById(state.locations.find((entry) => entry.id === state.currentLocationId)?.biomeId)?.id, 'generated locations must reference catalogued biomes');
for (const [label, entries] of Object.entries({ locations: state.locations, creatures: state.creatures, contacts: state.npcs, factions: state.factions, settlements: state.settlements, scars: state.scars, missions: state.missions })) {
  assert(new Set(entries.map((entry) => entry.id)).size === entries.length, `${label} must have unique generated identities`);
}
const anatomyDepth = (nodes: NonNullable<(typeof state.creatures)[number]['anatomy']>, depth = 1): number => nodes.reduce((maximum, node) => Math.max(maximum, node.children.length ? anatomyDepth(node.children, depth + 1) : depth), depth - 1);
assert(state.creatures.every((creature) => (creature.anatomy?.length ?? 0) >= 4), 'generated creatures must receive a compositional anatomy');
assert(state.creatures.some((creature) => anatomyDepth(creature.anatomy ?? []) >= 3), 'generated anatomy must include multiple nested subpart levels');
assert(state.creatures.every((creature) => creature.traits.length >= 3 && Boolean(creature.lineage) && creature.threat >= 1 && creature.threat <= 10), 'new creatures must carry traits, lineage and a bounded power scale');
assert(state.creatures.every((creature) => ['inferior', 'intermedio', 'superior'].includes(creature.lineageTier) && typeof creature.lineageEvolvable === 'boolean' && creature.lineageXp === 0 && !creature.lineageBondRewarded && !creature.powerExtracted), 'generated creatures must have a stable bloodline rank and evolution state');
assert(state.player.beastPowers.length === 0, 'new characters must start without inherited beast powers');
const morphologySample = Array.from({ length: 400 }, (_, index) => generateCreature(`morphology-frequency-${index}`, 'neon', 'morphology-test'));
const variantRate = morphologySample.filter((creature) => creature.variant !== 'fenotipo basal').length / morphologySample.length;
const subvariantRate = morphologySample.filter((creature) => creature.subvariant).length / morphologySample.length;
const tertiaryRate = morphologySample.filter((creature) => creature.tertiaryVariant).length / morphologySample.length;
assert(variantRate >= 0.6 && variantRate <= 0.95, 'main creature variants must be common but not universal');
assert(subvariantRate >= 0.1 && subvariantRate <= 0.22, 'creature subvariants must remain uncommon');
assert(tertiaryRate >= 0.01 && tertiaryRate <= 0.06 && morphologySample.every((creature) => !creature.tertiaryVariant || Boolean(creature.subvariant)), 'tertiary variants must be rare and require a subvariant');
assert(morphologySample.every((creature) => new Set(creature.preySpecies).size === creature.preySpecies.length && !creature.preySpecies.includes(creature.species)), 'predator prey lists must contain unique species and exclude the predator species');
const encounterVariant = generateCreatureVariant('phenotype-encounter-variant', morphologySample[0]!);
assert(encounterVariant.species === morphologySample[0]!.species && encounterVariant.traits.length > morphologySample[0]!.traits.length && encounterVariant.abilities.length > morphologySample[0]!.abilities.length && (!encounterVariant.tertiaryVariant || Boolean(encounterVariant.subvariant)), 'encounter variants must preserve species identity and expose their added traits and abilities');
const bondState = structuredClone(state);
const bondTarget = bondState.creatures.find((creature) => creature.locationId === bondState.currentLocationId && creature.health > 0)!;
assert(bondTarget, 'the bonding test needs fauna in the starting sector');
bondTarget.health = 1;
for (const member of bondState.creatures.filter((creature) => creature.lineage === bondTarget.lineage)) {
  member.lineageTier = 'inferior';
  member.lineageEvolvable = true;
  member.lineageXp = 2;
}
bondState.player.attributes.sintonia = 100;
const tamedState = performAction(bondState, { type: 'bondCreature', targetId: bondTarget.id, method: 'domar' }).state;
const tamedCreature = tamedState.creatures.find((creature) => creature.id === bondTarget.id)!;
assert(tamedCreature.bond?.kind === 'domada' && tamedCreature.bond.loyalty === 75 && tamedCreature.lineageTier === 'intermedio', 'domestication must establish a loyal bond and evolve a lineage at its threshold');
const releasedState = performAction(tamedState, { type: 'releaseCreature', targetId: bondTarget.id }).state;
const reboundState = performAction(releasedState, { type: 'bondCreature', targetId: bondTarget.id, method: 'domar' }).state;
assert(reboundState.creatures.find((creature) => creature.id === bondTarget.id)?.lineageXp === tamedCreature.lineageXp, 'rebonding one creature must not farm repeated lineage experience');
const absorbedPowerState = performAction(tamedState, { type: 'extractCreaturePower', targetId: bondTarget.id }).state;
assert(absorbedPowerState.player.beastPowers.length === 1 && absorbedPowerState.player.beastPowers[0]?.bonus === 2 && absorbedPowerState.creatures.find((creature) => creature.id === bondTarget.id)?.powerExtracted, 'absorbing a bonded creature must grant a lineage-scaled mechanical power exactly once');
assert(migrateGameState(absorbedPowerState).player.beastPowers.length === 1, 'beast powers and their creature provenance must survive save validation');
let evolvedPowerState = absorbedPowerState;
evolvedPowerState = performAction(evolvedPowerState, { type: 'trainBloodline', targetId: bondTarget.id }).state;
evolvedPowerState = performAction(evolvedPowerState, { type: 'trainBloodline', targetId: bondTarget.id }).state;
assert(evolvedPowerState.player.beastPowers[0]?.lineageTier === 'superior' && evolvedPowerState.player.beastPowers[0]?.bonus === 3, 'absorbed powers must strengthen when their shared bloodline evolves');
const unpoweredCheck = performAction(state, { type: 'forage' });
const poweredCheckState = structuredClone(state);
poweredCheckState.player.beastPowers = [{ id: 'test-beast-power', name: 'lectura de entorno', sourceCreatureId: state.creatures[0]!.id, sourceSpecies: state.creatures[0]!.species, lineage: state.creatures[0]!.lineage, lineageTier: 'intermedio', attribute: 'ingenio', bonus: 2, acquiredTick: 0 }];
const poweredCheck = performAction(poweredCheckState, { type: 'forage' });
assert((poweredCheck.roll?.total ?? 0) - (unpoweredCheck.roll?.total ?? 0) === 4, 'inherited powers must change compatible checks rather than remain cosmetic');
const supportFixture = structuredClone(state);
const supportCreature = supportFixture.creatures.find((creature) => creature.locationId === supportFixture.currentLocationId && creature.health > 0)!;
supportCreature.abilities = ['sensor de rastreo'];
supportCreature.traits = [];
supportCreature.bond = { kind: 'domada', ownerId: supportFixture.player.id, loyalty: 75, bondedAtTick: 0 };
assert(getCreatureAffinityAttribute(supportCreature) === 'ingenio' && getCreatureBondSupportBonus(supportCreature) === 1, 'a loyal tame must expose a stable affinity support bonus');
const supportedForage = performAction(supportFixture, { type: 'forage' });
assert((supportedForage.roll?.total ?? 0) - (unpoweredCheck.roll?.total ?? 0) === 2 && supportedForage.roll?.label.includes('apoyo de fauna +1'), 'a local companion must add and disclose its matching support bonus');
const enslavedSupportFixture = structuredClone(supportFixture);
enslavedSupportFixture.creatures.find((creature) => creature.id === supportCreature.id)!.bond = { kind: 'esclavizada', ownerId: enslavedSupportFixture.player.id, loyalty: 25, bondedAtTick: 0 };
const enslavedSupport = performAction(enslavedSupportFixture, { type: 'forage' });
assert((enslavedSupport.roll?.total ?? 0) - (unpoweredCheck.roll?.total ?? 0) === 4 && getCreatureBondSupportBonus(enslavedSupportFixture.creatures.find((creature) => creature.id === supportCreature.id)!) === 2, 'a high-loyalty enslaved creature must give stronger but temporary assistance');
let fadingSupportState = structuredClone(enslavedSupportFixture);
for (let hour = 0; hour < 6; hour += 1) fadingSupportState = advanceTestWorld(fadingSupportState).state;
const fadingSupportCreature = fadingSupportState.creatures.find((creature) => creature.id === supportCreature.id)!;
assert(fadingSupportCreature.bond?.loyalty === 19 && getCreatureBondSupportBonus(fadingSupportCreature) === 1, 'neglected enslavement must weaken companion assistance as loyalty decays');
const combinedSupportState = structuredClone(supportFixture);
combinedSupportState.player.beastPowers = [{ id: 'test-combined-power', name: 'lectura de entorno', sourceCreatureId: supportCreature.id, sourceSpecies: supportCreature.species, lineage: supportCreature.lineage, lineageTier: 'intermedio', attribute: 'ingenio', bonus: 2, acquiredTick: 0 }];
const combinedSupport = performAction(combinedSupportState, { type: 'forage' });
assert((combinedSupport.roll?.total ?? 0) - (unpoweredCheck.roll?.total ?? 0) === 6, 'companion assistance and absorbed powers must share the +3 attribute cap');
const travelState = scoutFrontier(structuredClone(tamedState));
const travelDestination = travelState.chunkStates?.[0]?.locations[0];
assert(travelDestination, 'the companion travel test needs a scouted destination');
const traveledWithBond = performAction(travelState, { type: 'travel', locationId: travelDestination.id }).state;
assertArchivedActiveInvariant(traveledWithBond, 'bonded travel');
assert(traveledWithBond.creatures.find((creature) => creature.id === bondTarget.id)?.locationId === travelDestination.id, 'bonded creatures must follow their owner into restored chunks');
const enslaveState = structuredClone(state);
const enslaveTarget = enslaveState.creatures.find((creature) => creature.locationId === enslaveState.currentLocationId && creature.health > 0)!;
enslaveTarget.health = 1;
enslaveState.player.attributes.fuerza = 100;
const enslavedState = performAction(enslaveState, { type: 'bondCreature', targetId: enslaveTarget.id, method: 'esclavizar' }).state;
const enslavedCreature = enslavedState.creatures.find((creature) => creature.id === enslaveTarget.id)!;
assert(enslavedCreature.bond?.kind === 'esclavizada' && enslavedCreature.bond.loyalty === 25, 'enslavement must create a distinct, low-loyalty bond');
let rebellionState = enslavedState;
for (let hour = 0; hour < 25; hour += 1) rebellionState = advanceTestWorld(rebellionState).state;
assert(!rebellionState.creatures.find((creature) => creature.id === enslaveTarget.id)?.bond && rebellionState.events.some((event) => event.title === 'Criatura liberada'), 'enslaved creatures must eventually break free if loyalty is neglected');
const lineageTrainingState = structuredClone(state);
const lineageTarget = lineageTrainingState.creatures.find((creature) => creature.locationId === lineageTrainingState.currentLocationId)!;
for (const member of lineageTrainingState.creatures.filter((creature) => creature.lineage === lineageTarget.lineage)) {
  member.lineageTier = 'inferior';
  member.lineageEvolvable = true;
  member.lineageXp = 2;
}
lineageTarget.bond = { kind: 'domada', ownerId: lineageTrainingState.player.id, loyalty: 75, bondedAtTick: 0 };
const trainedLineage = performAction(lineageTrainingState, { type: 'trainBloodline', targetId: lineageTarget.id }).state;
assert(trainedLineage.creatures.find((creature) => creature.id === lineageTarget.id)?.lineageTier === 'intermedio' && trainedLineage.player.credits === lineageTrainingState.player.credits - 25, 'paid lineage training must advance shared evolvable bloodlines');
const lineageCommand = resolveCommand(lineageTrainingState, 'entrenar linaje');
assert(lineageCommand.type === 'trainBloodline' && lineageCommand.targetId === lineageTarget.id, 'lineage training must be resolvable from natural text');
const lineageTextOutcome = performAction(structuredClone(lineageTrainingState), { type: 'command', text: 'entrenar linaje' });
assert(lineageTextOutcome.state.tick === lineageTrainingState.tick + 1 && lineageTextOutcome.state.player.credits === lineageTrainingState.player.credits - 25, 'the lineage-training command must execute the paid action once');
assert(state.player.inventory.every((item) => item.contextBiomeId === state.locations.find((location) => location.id === state.currentLocationId)?.biomeId), 'starting equipment must retain the current location biome context');

const oldBiomeSave = structuredClone(state);
oldBiomeSave.schemaVersion = 1;
for (const location of oldBiomeSave.locations) { delete location.biomeId; delete location.biomeName; }
for (const creature of oldBiomeSave.creatures) { delete creature.biomeId; delete creature.biomeName; delete creature.archetypeId; delete creature.bodyPlan; delete creature.origin; delete creature.anatomy; delete creature.traits; delete creature.lineage; delete creature.lineageTier; delete creature.lineageEvolvable; delete creature.lineageXp; delete creature.lineageBondRewarded; delete creature.powerExtracted; delete creature.bond; delete creature.subvariant; delete creature.tertiaryVariant; }
delete oldBiomeSave.player.beastPowers;
for (const settlement of oldBiomeSave.settlements) { delete settlement.biomeId; delete settlement.biomeName; }
for (const scar of oldBiomeSave.scars) { delete scar.biomeId; delete scar.biomeName; delete scar.originBiomeId; delete scar.originBiomeName; delete scar.originEnvironment; }
for (const item of [...oldBiomeSave.player.inventory, ...oldBiomeSave.player.installedCyberware]) { delete item.contextBiomeId; delete item.contextBiomeName; }
for (const npc of oldBiomeSave.npcs) for (const item of npc.inventory) { delete item.contextBiomeId; delete item.contextBiomeName; }
const migratedOldBiomeSave = migrateGameState(oldBiomeSave);
assert(migratedOldBiomeSave.schemaVersion === GAME_SCHEMA_VERSION && migratedOldBiomeSave.creatures.every((creature) => creature.traits.length > 0 && Boolean(creature.lineage) && Boolean(creature.lineageTier) && !creature.powerExtracted) && migratedOldBiomeSave.player.beastPowers.length === 0, 'legacy creature records and characters must receive compatible bloodline defaults');
const legacyCreaturePowerSave = structuredClone(state);
legacyCreaturePowerSave.schemaVersion = 6;
legacyCreaturePowerSave.creatures[0]!.threat = 13;
assert(migrateGameState(legacyCreaturePowerSave).creatures[0]?.threat === 10, 'legacy creature power values must fit the current 0–10 scale');
const malformedPhenotypeSave = structuredClone(state);
malformedPhenotypeSave.creatures[0]!.subvariant = undefined;
malformedPhenotypeSave.creatures[0]!.tertiaryVariant = 'de anatomía recursiva';
let malformedPhenotypeRejected = false;
try { migrateGameState(malformedPhenotypeSave); } catch { malformedPhenotypeRejected = true; }
assert(malformedPhenotypeRejected, 'a tertiary phenotype without its required subvariant must be rejected');

const malformedAnatomySave = structuredClone(state);
malformedAnatomySave.creatures[0]!.anatomy = [{ id: 'broken-part', name: 'Parte rota', function: 'inválida', quantity: -1, children: [] }];
let malformedAnatomyRejected = false;
try { migrateGameState(malformedAnatomySave); } catch { malformedAnatomyRejected = true; }
assert(malformedAnatomyRejected, 'malformed recursive anatomy must be rejected before a save is accepted');
const invalidBiomeSave = structuredClone(state);
invalidBiomeSave.creatures[0]!.biomeId = 'bioma-inexistente';
let invalidBiomeRejected = false;
try { migrateGameState(invalidBiomeSave); } catch { invalidBiomeRejected = true; }
assert(invalidBiomeRejected, 'save validation must reject biome references missing from the catalog');
const mismatchedBiomeSave = structuredClone(state);
const incompatibleBiome = BIOME_CATALOG.find((biome) => biome.environment !== mismatchedBiomeSave.creatures[0]!.environment);
assert(incompatibleBiome, 'biome mismatch fixture needs a biome from another environment');
mismatchedBiomeSave.creatures[0]!.biomeId = incompatibleBiome.id;
let mismatchedBiomeRejected = false;
try { migrateGameState(mismatchedBiomeSave); } catch { mismatchedBiomeRejected = true; }
assert(mismatchedBiomeRejected, 'save validation must reject a known biome that belongs to a different environment');

const contextualLocation = state.locations.find((entry) => entry.id === state.currentLocationId)!;
const contextualCreature = generateCreature('context-creature-seed', contextualLocation.environment, contextualLocation.id, contextualLocation.biomeId);
assert(contextualCreature.biomeId === contextualLocation.biomeId && JSON.stringify(contextualCreature) === JSON.stringify(generateCreature('context-creature-seed', contextualLocation.environment, contextualLocation.id, contextualLocation.biomeId)), 'creature anatomy and biome generation must be seeded and reproducible');
const contextualItem = generateItem('context-item-seed', 'arma', contextualLocation.environment, 3, contextualLocation.biomeId);
assert(contextualItem.contextBiomeId === contextualLocation.biomeId && contextualItem.description.includes(contextualLocation.biomeName ?? ''), 'generated gear must record and describe its contextual biome');
const contextualSettlement = generateSettlement('context-settlement-seed', contextualLocation.id, state.factions, contextualLocation.biomeId);
assert(contextualSettlement.biomeId === contextualLocation.biomeId, 'generated settlements must inherit their location biome');
const corporateFaction = state.factions.find((faction) => faction.kind === 'corporacion');
assert(corporateFaction, 'contextual NPC fixtures need a corporation');
const contextualNpc = Array.from({ length: 16 }, (_, index) => generateNpc(`context-npc-${index}`, contextualLocation.id, [corporateFaction], contextualLocation.environment, contextualLocation.biomeId)).find((npc) => npc.inventory.length > 0);
assert(contextualNpc?.inventory[0]?.contextBiomeId === contextualLocation.biomeId, 'corporate NPC equipment must preserve the NPC location biome');
const contextualSite = generateLocation('context-site-seed', undefined, contextualLocation.environment);
assert(getBiomeById(contextualSite.biomeId)?.environment === contextualSite.environment, 'generated locations must choose biomes compatible with their environment');

let scoutedFaunaContextVerified = false;
for (let attempt = 0; attempt < 24 && !scoutedFaunaContextVerified; attempt += 1) {
  const scoutFixture = createInitialWorld(`scout-biome-seed-${attempt}`, createCharacter('Nara Voss', 'Cazador de Cicatrices', `scout-biome-seed-${attempt}`));
  scoutFixture.creatures.forEach((creature) => { creature.migrationTendency = 0; });
  const oldChunkIds = new Set([...(scoutFixture.loadedChunkIds ?? []), ...(scoutFixture.chunkStates ?? []).map((chunk) => chunk.id)]);
  const scouted = performGameAction(scoutFixture, { type: 'scout' }).state;
  const scoutedTickLogs = scouted.journal.filter((entry) => entry.tick === scouted.worldTick);
  assert(scoutedTickLogs.length > 1, 'scouting must create multiple journal events for this unique-ID fixture');
  assert(new Set(scoutedTickLogs.map((entry) => entry.id)).size === scoutedTickLogs.length, 'multiple journal events in one tick must have unique IDs');
  const scoutedChunk = scouted.chunkStates?.find((chunk) => !oldChunkIds.has(chunk.id));
  const newLocation = scoutedChunk?.locations[0];
  const resident = newLocation && scoutedChunk?.creatures.find((creature) => creature.locationId === newLocation.id);
  scoutedFaunaContextVerified = Boolean(newLocation && newLocation.chunkId === scoutedChunk?.id && resident && resident.biomeId === newLocation.biomeId);
}
assert(scoutedFaunaContextVerified, 'frontier scouting must generate its resident fauna with the newly generated location biome inside the archived chunk');

const fieldPortCalls = { location: 0, worldChunk: 0, scar: 0, encounter: 0, localFauna: 0, advance: 0 };
const observedFieldPorts: FieldActionPorts = {
  ...productionFieldActionPorts,
  generateLocation: (...args) => { fieldPortCalls.location += 1; return productionFieldActionPorts.generateLocation(...args); },
  generateWorldChunk: (...args) => { fieldPortCalls.worldChunk += 1; return productionFieldActionPorts.generateWorldChunk(...args); },
  generateScar: (...args) => { fieldPortCalls.scar += 1; return productionFieldActionPorts.generateScar(...args); },
  generateEncounter: (...args) => { fieldPortCalls.encounter += 1; return productionFieldActionPorts.generateEncounter(...args); },
  generateLocalFauna: (...args) => { fieldPortCalls.localFauna += 1; return productionFieldActionPorts.generateLocalFauna(...args); },
  advanceWorld: (nextState) => { fieldPortCalls.advance += 1; return advanceProductionWorld(nextState); },
};
const reproducibleScoutA = performGameAction(structuredClone(state), { type: 'scout' });
const reproducibleScoutB = performGameAction(structuredClone(state), { type: 'scout' });
assert(JSON.stringify(reproducibleScoutA.state) === JSON.stringify(reproducibleScoutB.state), 'scouting with the same world seed and tick must reproduce the same state');
fieldPortCalls.location = 0;
fieldPortCalls.worldChunk = 0;
fieldPortCalls.advance = 0;
const observedScout = performGameAction(structuredClone(state), { type: 'scout' }, observedFieldPorts);
assert(observedScout.state.tick === state.tick + 1 && observedScout.state.worldTick === state.worldTick && fieldPortCalls.worldChunk === 1 && fieldPortCalls.location === 0 && fieldPortCalls.advance === 0, 'a valid scout resolves immediately through the chunk generator without advancing shared world time');
const blockedFieldState = structuredClone(state);
blockedFieldState.expedition = { scarId: blockedFieldState.scars[0]!.id, turns: 0, collected: [], discovered: [], extractionWindow: 8, apexAwakened: false };
fieldPortCalls.location = 0;
fieldPortCalls.worldChunk = 0;
fieldPortCalls.scar = 0;
fieldPortCalls.encounter = 0;
fieldPortCalls.localFauna = 0;
fieldPortCalls.advance = 0;
const blockedScout = performGameAction(blockedFieldState, { type: 'scout' }, observedFieldPorts);
const blockedScan = performGameAction(blockedFieldState, { type: 'scan' }, observedFieldPorts);
assert(blockedScout.state.tick === blockedFieldState.tick && blockedScan.state.tick === blockedFieldState.tick, 'blocked field actions must not consume a tick');
assert(fieldPortCalls.location === 0 && fieldPortCalls.worldChunk === 0 && fieldPortCalls.scar === 0 && fieldPortCalls.encounter === 0 && fieldPortCalls.localFauna === 0 && fieldPortCalls.advance === 0, 'blocked field actions must not call generation or world-advance ports');

const makeInjectedMarketFactory = (requests: MarketItemRequest[]): MarketItemFactory => (request) => {
  requests.push({ ...request });
  const item = generateItem(request.seed, request.category, request.environment, request.level, request.biomeId);
  item.id = `injected-${item.id}`;
  item.properties = [...item.properties, 'factory-injected'];
  return item;
};
let marketFactoryFixture: GameState | undefined;
let marketFactoryResult: ReturnType<typeof advanceWorld> | undefined;
let marketFactoryRequests: MarketItemRequest[] = [];
for (let attempt = 0; attempt < 40 && !marketFactoryFixture; attempt += 1) {
  const seed = `market-factory-${attempt}`;
  const fixture = createInitialWorld(seed, createCharacter('Nara Voss', 'Cazador de Cicatrices', seed));
  const requests: MarketItemRequest[] = [];
  const advanced = advanceWorld(structuredClone(fixture), undefined, { generateMarketItem: makeInjectedMarketFactory(requests) });
  if (requests.length > 0) {
    marketFactoryFixture = fixture;
    marketFactoryResult = advanced;
    marketFactoryRequests = requests;
  }
}
assert(marketFactoryFixture && marketFactoryResult && marketFactoryRequests.length > 0, 'the market simulation fixture must exercise the injected merchandise factory');
assert(marketFactoryResult.state.npcs.some((npc) => npc.inventory.some((item) => item.id.startsWith('injected-') && item.properties.includes('factory-injected'))), 'NPC purchases must keep merchandise supplied by the injected factory');
const replayRequests: MarketItemRequest[] = [];
const marketFactoryReplay = advanceWorld(structuredClone(marketFactoryFixture), undefined, { generateMarketItem: makeInjectedMarketFactory(replayRequests) });
assert(JSON.stringify(replayRequests) === JSON.stringify(marketFactoryRequests), 'the same seed and tick must request the same merchandise from the injected factory');
assert(JSON.stringify(marketFactoryReplay.state) === JSON.stringify(marketFactoryResult.state) && JSON.stringify(marketFactoryReplay.events) === JSON.stringify(marketFactoryResult.events), 'an injected merchandise factory must preserve deterministic world advancement');
const productionAdvanceA = advanceProductionWorld(structuredClone(state));
const productionAdvanceB = advanceProductionWorld(structuredClone(state));
assert(JSON.stringify(productionAdvanceA.state) === JSON.stringify(productionAdvanceB.state), 'the production world adapter must remain reproducible with the generated merchandise factory');

const sourceLocation = structuredClone(state.locations[0]!);
const destinationLocation = structuredClone(state.locations[0]!);
destinationLocation.id = `${sourceLocation.id}-destination`;
destinationLocation.name = `${sourceLocation.name} · destino`;
destinationLocation.environment = sourceLocation.environment;
destinationLocation.biomeId = sourceLocation.biomeId;
destinationLocation.biomeName = sourceLocation.biomeName;
destinationLocation.connections = [sourceLocation.id];
sourceLocation.connections = [destinationLocation.id];
const migrationGroup = structuredClone(state.creatures.find((creature) => creature.locationId === sourceLocation.id)!);
assert(migrationGroup, 'ecology migration fixture needs a resident group');
migrationGroup.population = 80;
migrationGroup.reproduction = 'none';
migrationGroup.aggression = 0;
migrationGroup.migrationTendency = 100;
const mergeGroup = { ...structuredClone(migrationGroup), id: `${migrationGroup.id}-merge`, locationId: destinationLocation.id, territory: destinationLocation.id, population: 70 };
let migrationConserved = false;
for (let attempt = 0; attempt < 100 && !migrationConserved; attempt += 1) {
  const migrationFixture = structuredClone(state);
  migrationFixture.seed = `migration-conservation-${attempt}`;
  migrationFixture.tick = 0;
  migrationFixture.locations = [structuredClone(sourceLocation), structuredClone(destinationLocation)];
  migrationFixture.scars = [];
  migrationFixture.creatures = [structuredClone(migrationGroup), structuredClone(mergeGroup)];
  const beforePopulation = migrationFixture.creatures.reduce((sum, creature) => sum + creature.population, 0);
  const advanced = advanceTestWorld(migrationFixture).state;
  const afterPopulation = advanced.creatures.reduce((sum, creature) => sum + creature.population, 0);
  migrationConserved = advanced.creatures.length === 1 && afterPopulation === beforePopulation;
}
assert(migrationConserved, 'compatible migrating populations must merge without duplication or population loss');

const local = state.locations.find((location) => location.id === state.currentLocationId);
assert(local, 'the starting location must exist');
const resource = generateResource('resource-seed', local.environment);
assert(resource.category === 'material', 'resource generation must produce a material');
const technology = generateTechnology('tech-seed', 'cicatriz', 4);
assert(['dispositivo', 'ciberware', 'reliquia'].includes(technology.category), 'technology must use a compatible item category');
assert(technology.properties.includes('tecnología dimensional'), 'Scar technology must be marked dimensional');
const encounter = generateEncounter('encounter-seed', 'cicatriz', 'scar-test', 85);
assert(encounter.length >= 1 && encounter.length <= 2, 'encounters must create a bounded group');
assert(encounter.every((creature) => creature.locationId === 'scar-test' && creature.discovered), 'encounters must be placed and registered');
const event = generateWorldEvent('event-seed', 4, local, 'mercado');
assert(event.locationId === local.id && event.authorSeedId === 'economia-de-la-catastrofe', 'generated market events must retain their location and Voyage author-seed provenance');

const listing = state.settlements.find((settlement) => settlement.locationId === local.id)?.market[0];
assert(listing, 'the starting settlement must have a market');
assert(canonicalEconomyKey('filtros reparados') === canonicalEconomyKey('Filtro respiratorio') && canonicalEconomyKey('celdas reacondicionadas') === canonicalEconomyKey('Celdas de energía'), 'settlement flows and visible market labels must resolve to stable commodity keys');
const economyState = structuredClone(state);
const economySettlement = economyState.settlements.find((settlement) => settlement.locationId === local.id);
const filterListing = economySettlement?.market.find((entry) => entry.itemKey === 'filtro_resp');
const waterListing = economySettlement?.market.find((entry) => entry.itemKey === 'agua_filtrada');
assert(economySettlement && filterListing && waterListing, 'market-flow fixture requires canonical filter and water goods');
filterListing.stock = 0;
filterListing.supply = 0;
filterListing.demand = 0;
waterListing.stock = 20;
waterListing.supply = 10;
waterListing.demand = 0;
economySettlement.market = [filterListing, waterListing];
economySettlement.production = ['filtros reparados'];
economySettlement.consumption = ['agua'];
economySettlement.resources.agua = 100;
economyState.npcs = [];
economyState.factions = [];
const flowedEconomy = advanceTestWorld(economyState).state.settlements.find((settlement) => settlement.locationId === local.id);
assert((flowedEconomy?.market.find((entry) => entry.itemKey === 'filtro_resp')?.stock ?? 0) > 0, 'filter production must replenish the matching filter listing');
assert((flowedEconomy?.market.find((entry) => entry.itemKey === 'agua_filtrada')?.stock ?? 20) < 20, 'water consumption must deplete the matching water listing');
assert(
  getMarketPrice({ ...listing, eventModifier: 1.8 }, local) > getMarketPrice({ ...listing, eventModifier: 0.65 }, local),
  'market events must affect prices',
);
const favoredMarketState = structuredClone(state);
const favoredLocation = favoredMarketState.locations.find((entry) => entry.id === local.id);
const localFaction = favoredMarketState.factions[0];
assert(favoredLocation && localFaction, 'market relationship fixture needs a controlled locality and faction');
favoredLocation.factionControl = localFaction.name;
favoredMarketState.player.memberFactionIds.push(localFaction.id);
favoredMarketState.player.factionStanding[localFaction.id] = 90;
favoredMarketState.player.skills.push({ id: 'test-commerce', name: 'Comercio', branch: 'infiltracion', rank: 5, xp: 0, description: 'prueba' });
const favoredRelationship = getPlayerMarketRelationship(favoredMarketState, favoredLocation);
const priceFixture = { ...listing, basePrice: 1000, supply: 1, demand: 1, stock: 20, eventModifier: 1 };
assert(favoredRelationship.affiliated && favoredRelationship.standing === 90 && favoredRelationship.commerceRank === 5, 'the controlled faction, membership, standing and Commerce skill must be read from player state');
assert(getMarketPrice(priceFixture, favoredLocation, undefined, favoredRelationship) < getMarketPrice(priceFixture, favoredLocation, undefined, { standing: -90, affiliated: false, commerceRank: 0 }), 'good standing, affiliation and Commerce must improve prices relative to hostility');

const initialTick = state.tick;
const invalid = performAction(state, { type: 'invalidCommand', text: 'xyzzy' });
assert(invalid.state.tick === initialTick, 'invalid commands must not advance time');
const unresolvedCommands = [
  'comprar artículo inexistente',
  'vender objeto inexistente',
  'reparar herramienta inexistente',
  'desmantelar herramienta inexistente',
  'instalar implante inexistente',
  'equipar arma inexistente',
  'fabricar objeto inexistente',
  'afiliarme a facción inexistente',
  'conversar con contacto inexistente',
  'entrenar habilidad inexistente',
  'entrar a Cicatriz inexistente',
  'viajar a asentamiento inexistente',
];
for (const text of unresolvedCommands) {
  const before = structuredClone(state);
  const parsed = resolveCommand(before, text);
  assert(parsed.type === 'invalidCommand', `an unknown target must not silently resolve: ${text}`);
  const rejected = performAction(before, parsed);
  assert(JSON.stringify(rejected.state) === JSON.stringify(before), `an unresolved command must not mutate or advance the world: ${text}`);
}
const semanticCommands: Array<[string, string]> = [
  ['buscar criaturas', 'searchFauna'],
  ['explorar ruta', 'scout'],
  ['explorar brecha', 'scan'],
  ['explorar bestias', 'searchFauna'],
  ['buscar bestias', 'searchFauna'],
  ['localizar fauna', 'searchFauna'],
  ['reconocer el territorio', 'scout'],
  ['sondear anomalias', 'scan'],
];
for (const [text, expected] of semanticCommands) {
  assert(resolveCommand(state, text).type === expected, `a natural paraphrase must resolve by intent: ${text} -> ${expected}`);
  assert(parsePanelNavigation(text) === undefined, `an action paraphrase must not become panel navigation: ${text}`);
}
const contractionState = scoutFrontier(structuredClone(state));
const contractionTarget = contractionState.chunkStates?.[0]?.locations[0];
assert(contractionTarget, 'contracted travel phrasing needs a scouted archived destination');
contractionTarget.name = 'Puesto-X90';
const contractionResolved = resolveCommand(contractionState, `ir al ${contractionTarget.name}`);
assert(contractionResolved.type === 'travel' && contractionResolved.locationId === contractionTarget.id, 'contracted travel phrasing must resolve an archived destination');
const contractionRepeat = performAction(structuredClone(contractionState), { type: 'command', text: `ir al ${contractionTarget.name} x2` });
assert(contractionRepeat.state.currentLocationId === contractionTarget.id && contractionRepeat.state.loadedChunkIds?.[0] === contractionTarget.chunkId, 'a generated name containing X90 must not be consumed as a repeat marker and travel must hydrate its chunk');
const faunaState = structuredClone(state);
const localFauna = faunaState.creatures.find((creature) => creature.locationId === faunaState.currentLocationId && creature.health > 0 && !creature.bond?.ownerId);
assert(localFauna, 'fauna tracking test needs local wildlife');
localFauna.discovered = false;
faunaState.discoveries = faunaState.discoveries.filter((id) => id !== localFauna.id);
faunaState.knownCreatureIds = faunaState.knownCreatureIds.filter((id) => id !== localFauna.id);
faunaState.player.attributes.ingenio = 100;
for (const skill of faunaState.player.skills) skill.rank = 10;
const faunaOutcome = performAction(faunaState, { type: 'command', text: 'buscar criaturas' });
assert(faunaOutcome.state.tick === faunaState.tick + 1 && faunaOutcome.state.scars.length === faunaState.scars.length && !faunaOutcome.state.expedition, 'fauna tracking must be a local search without Scar or expedition side effects');
assert(faunaOutcome.state.knownCreatureIds.includes(localFauna.id) && faunaOutcome.state.discoveries.includes(localFauna.id), 'successful fauna tracking must persist the creature in both discovery indexes');
const emptyFaunaState = structuredClone(faunaState);
for (const creature of emptyFaunaState.creatures) if (creature.locationId === emptyFaunaState.currentLocationId) creature.health = 0;
const emptyFaunaOutcome = performAction(emptyFaunaState, { type: 'searchFauna' });
assert(emptyFaunaOutcome.narrative.includes('No hay rastros frescos') && !emptyFaunaOutcome.narrative.includes('ya registrada'), 'an empty sector must not claim both no fauna and already-known fauna');
const ambiguousCommands = [
  'explorar criaturas y rutas',
  'buscar bestias en la brecha',
  'explorar fauna y fronteras',
];
for (const text of ambiguousCommands) {
  const before = structuredClone(state);
  const parsed = resolveCommand(before, text);
  assert(parsed.type === 'invalidCommand', `an ambiguous paraphrase must stay unresolved: ${text}`);
  const rejected = performGameAction(before, parsed, observedFieldPorts);
  assert(JSON.stringify(rejected.state) === JSON.stringify(before), `an ambiguous paraphrase must not mutate or advance the world: ${text}`);
}
const repeatClockNow = 1_000_000;
const repeatClockPorts: FieldActionPorts = { ...productionFieldActionPorts, now: () => repeatClockNow };
const repeatBase = structuredClone(state);
const repeatManualStep1 = performAction(structuredClone(repeatBase), { type: 'command', text: 'buscar recursos' });
const repeatManual = performAction(repeatManualStep1.state, { type: 'command', text: 'buscar recursos' });
const repeatCommand = performAction(structuredClone(repeatBase), { type: 'command', text: 'buscar recursos x2' }, repeatClockPorts);
const repeatCommandAgain = performAction(structuredClone(repeatBase), { type: 'command', text: 'buscar recursos x2' }, repeatClockPorts);
const withoutRepeatTimer = (value: GameState): Omit<GameState, 'repeatCooldowns'> => {
  const { repeatCooldowns: _ignored, ...rest } = value;
  return rest;
};
const forageRepeatKey = getRepeatCommandKey('buscar recursos');
const waitRepeatKey = getRepeatCommandKey('esperar');
assert(repeatCommand.heading === 'Repetición ×2', 'xN commands must report repeated execution');
assert(repeatCommand.state.tick === repeatBase.tick + 2 && repeatCommand.state.worldTick === repeatBase.worldTick, 'xN commands must advance action ticks once per repetition without advancing shared world time');
assert(JSON.stringify(withoutRepeatTimer(repeatCommand.state)) === JSON.stringify(repeatManual.state), 'xN command repetition must preserve per-action outcomes and determinism');
assert(JSON.stringify(repeatCommand.state) === JSON.stringify(repeatCommandAgain.state), 'the same xN command from the same state must be deterministic');
assert(repeatCommand.state.repeatCooldowns?.[forageRepeatKey] === repeatClockNow + getRepeatCooldownMs(2), 'xN commands must stamp the repeat usage timer from the injected clock');
const forageX1000 = performAction(structuredClone(repeatBase), { type: 'command', text: 'buscar recursos x1000' }, repeatClockPorts);
const forageX1000Boxes = forageX1000.state.player.inventory.filter((item) => item.category === 'caja' && item.properties.includes('fuente_caja:exploracion'));
assert(forageX1000Boxes.reduce((sum, item) => sum + item.quantity, 0) <= 3, 'foraging ×1000 must not flood inventory with exploration boxes');
const repeatFauna = performAction(structuredClone(state), { type: 'command', text: 'buscar bestias x2' }, observedFieldPorts);
assert(repeatFauna.heading === 'Repetición ×2', 'fauna search repetition must execute as a repeated search action');
assert(repeatFauna.state.tick === state.tick + 2, 'repeated fauna search must consume one tick per repetition');
assert(!repeatFauna.state.expedition, 'repeated fauna search must not force combat/expedition side effects');
const repeatInvalid = performAction(structuredClone(state), { type: 'command', text: 'viajar a asentamiento inexistente x3' });
assert(repeatInvalid.heading === 'Acción bloqueada' && repeatInvalid.state.tick === state.tick, 'repeated invalid commands must fail without consuming ticks');
const repeatZero = performAction(structuredClone(state), { type: 'command', text: 'buscar recursos x0' });
assert(repeatZero.heading === 'Acción bloqueada' && repeatZero.state.tick === state.tick, 'x0 must not silently execute the action once');
const blockedRepeat = performAction(structuredClone(state), { type: 'repeat', action: { type: 'buy', itemKey: 'inexistente' }, quantity: 3 });
assert(blockedRepeat.heading === 'Acción bloqueada' && blockedRepeat.state.tick === state.tick, 'a repeated blocked action must surface the block without consuming ticks');
assert(getRepeatCooldownMs(500) === 15 * 60 * 1000 && getRepeatCooldownMs(1000) === 30 * 60 * 1000, 'the repeat usage timer must scale ×500 to 15 minutes and ×1000 to 30 minutes');
const x500Repeat = performAction(structuredClone(state), { type: 'command', text: 'esperar x500' }, repeatClockPorts);
assert(x500Repeat.heading === 'Repetición ×500' && x500Repeat.state.tick === state.tick + 500, 'xN commands must not be clamped to the old ×20 limit');
assert(x500Repeat.state.repeatCooldowns?.[waitRepeatKey] === repeatClockNow + 15 * 60 * 1000, 'a ×500 command must leave a 15 minute usage timer for that command');
const x1000Repeat = performAction(structuredClone(state), { type: 'command', text: 'esperar x1000' }, repeatClockPorts);
assert(x1000Repeat.heading === 'Repetición ×1000' && x1000Repeat.state.tick === state.tick + 1000, 'x1000 commands must execute completely');
assert(x1000Repeat.state.repeatCooldowns?.[waitRepeatKey] === repeatClockNow + 30 * 60 * 1000, 'a ×1000 command must leave a 30 minute usage timer for that command');
assert(parseAction({ type: 'repeat', action: { type: 'forage' }, quantity: 1000 }).type === 'repeat', 'action validation must accept repeat quantities up to ×1000');
assert(parseAction({ type: 'repeat', action: { type: 'forage' }, quantity: 5000 }).type === 'repeat', 'action validation must accept repeat quantities beyond ×1000');
const directLargeRepeat = performAction(structuredClone(state), { type: 'repeat', action: { type: 'wait' }, quantity: 1000 }, repeatClockPorts);
assert(directLargeRepeat.heading === 'Repetición ×1000' && directLargeRepeat.state.tick === state.tick + 1000, 'direct repeat actions must not be clamped to the old ×20 limit either');
const repeatTimerBlocked = performAction(structuredClone(x500Repeat.state), { type: 'command', text: 'esperar x2' }, repeatClockPorts);
assert(repeatTimerBlocked.heading === 'Acción bloqueada' && repeatTimerBlocked.narrative.includes('Temporizador') && JSON.stringify(repeatTimerBlocked.state) === JSON.stringify(x500Repeat.state), 'an active repeat usage timer must block a new ×N of the same exact command without mutating state');
const otherCommandDuringTimer = performAction(structuredClone(x500Repeat.state), { type: 'command', text: 'buscar recursos x2' }, repeatClockPorts);
assert(otherCommandDuringTimer.heading === 'Repetición ×2' && otherCommandDuringTimer.state.tick === x500Repeat.state.tick + 2, 'the repeat usage timer of one command must not block a different command');
assert(otherCommandDuringTimer.state.repeatCooldowns?.[waitRepeatKey] === x500Repeat.state.repeatCooldowns?.[waitRepeatKey] && otherCommandDuringTimer.state.repeatCooldowns?.[forageRepeatKey] === repeatClockNow + getRepeatCooldownMs(2), 'per-command repeat usage timers must coexist independently');
const normalizedRepeatBlocked = performAction(structuredClone(x500Repeat.state), { type: 'command', text: '  Esperar   x2  ' }, repeatClockPorts);
assert(normalizedRepeatBlocked.heading === 'Acción bloqueada', 'repeat usage timers must still match the same exact command regardless of case or extra spaces');
const singleDuringRepeatTimer = performAction(structuredClone(x500Repeat.state), { type: 'command', text: 'esperar' }, repeatClockPorts);
assert(singleDuringRepeatTimer.state.tick === x500Repeat.state.tick + 1 && JSON.stringify(singleDuringRepeatTimer.state.repeatCooldowns) === JSON.stringify(x500Repeat.state.repeatCooldowns), 'the repeat usage timer must not block single commands');
const expiredRepeatTimerPorts: FieldActionPorts = { ...productionFieldActionPorts, now: () => repeatClockNow + 15 * 60 * 1000 };
const afterRepeatTimer = performAction(structuredClone(x500Repeat.state), { type: 'command', text: 'esperar x2' }, expiredRepeatTimerPorts);
assert(afterRepeatTimer.heading === 'Repetición ×2' && afterRepeatTimer.state.tick === x500Repeat.state.tick + 2, '×N commands must work again once the usage timer expires');
const timerSaveValid = migrateGameState(structuredClone(x500Repeat.state));
assert(timerSaveValid.repeatCooldowns?.[waitRepeatKey] === x500Repeat.state.repeatCooldowns?.[waitRepeatKey], 'valid repeat usage timers must survive save validation');
const timerSaveInvalid = structuredClone(x500Repeat.state);
timerSaveInvalid.repeatCooldowns = { [waitRepeatKey]: -10 };
let invalidRepeatTimerRejected = false;
try { migrateGameState(timerSaveInvalid); } catch { invalidRepeatTimerRejected = true; }
assert(invalidRepeatTimerRejected, 'save validation must reject negative repeat usage timers');
const repeatTimerSplit = splitGameState(x500Repeat.state, x500Repeat.state.currentLocationId);
assert(repeatTimerSplit.world.repeatCooldowns === undefined && JSON.stringify(repeatTimerSplit.character.repeatCooldowns) === JSON.stringify(x500Repeat.state.repeatCooldowns), 'the repeat usage timers must travel with the character in shared worlds, not with the world');
const repeatTimerComposed = composeGameState(repeatTimerSplit.world, repeatTimerSplit.character, repeatTimerSplit.chunks);
assert(JSON.stringify(repeatTimerComposed.repeatCooldowns) === JSON.stringify(x500Repeat.state.repeatCooldowns), 'the repeat usage timers must survive shared-world compose');
const wait = performAction(state, { type: 'wait' });
assert(wait.state.tick === initialTick + 1 && wait.state.worldTick === state.worldTick && wait.state.day === state.day && wait.state.hour === state.hour, 'a valid action must not advance the real-time world clock');
const forage = performAction(state, { type: 'forage' });
assert(forage.state.tick === initialTick + 1, 'foraging must advance the world');
const scanA = performGameAction(structuredClone(state), { type: 'scan' });
const scanB = performGameAction(structuredClone(state), { type: 'scan' });
assert(JSON.stringify(scanA.state) === JSON.stringify(scanB.state), 'scanning with the same world seed and tick must reproduce the same state');
const otherCharacterState = structuredClone(state);
otherCharacterState.player.id = `${otherCharacterState.player.id}-other`;
const otherCharacterScan = performGameAction(otherCharacterState, { type: 'scan' });
assert(scanA.state.scars[0]?.id !== otherCharacterScan.state.scars[0]?.id, 'identical actions by different characters must not generate the same Scar identifier');
fieldPortCalls.scar = 0;
fieldPortCalls.localFauna = 0;
fieldPortCalls.advance = 0;
const scan = performGameAction(state, { type: 'scan' }, observedFieldPorts);
assert(scan.state.tick === state.tick + 1 && scan.state.worldTick === state.worldTick && fieldPortCalls.scar === 1 && fieldPortCalls.localFauna === 1 && fieldPortCalls.advance === 0, 'a valid scan must resolve immediately without advancing shared world time');
assert(scan.state.scars.length === state.scars.length + 1, 'scanning must discover a generated Scar');
fieldPortCalls.location = 0;
fieldPortCalls.worldChunk = 0;
fieldPortCalls.advance = 0;
const commandedScout = performGameAction(state, { type: 'command', text: 'explorar ruta' }, observedFieldPorts);
assert(commandedScout.state.tick === state.tick + 1 && fieldPortCalls.worldChunk === 1 && fieldPortCalls.location === 0 && fieldPortCalls.advance === 0, 'text commands resolving to scout must preserve chunk generation ports without advancing shared time');
fieldPortCalls.scar = 0;
fieldPortCalls.localFauna = 0;
fieldPortCalls.advance = 0;
const commandedScan = performGameAction(state, { type: 'command', text: 'rastrear Cicatriz' }, observedFieldPorts);
assert(commandedScan.state.tick === state.tick + 1 && fieldPortCalls.scar === 1 && fieldPortCalls.localFauna === 1 && fieldPortCalls.advance === 0, 'text commands resolving to scan must preserve generation ports without advancing shared time');
fieldPortCalls.scar = 0;
fieldPortCalls.encounter = 0;
fieldPortCalls.advance = 0;
const scarId = scan.state.scars[0]?.id;
assert(scarId, 'the scan must create an accessible Scar');
assert(scan.state.scars[0]?.originLocationId === state.currentLocationId, 'each discovered Scar must retain its surface origin');
assert(scan.state.scars[0]?.createdAtTick === scan.state.worldTick, 'a scanned Scar must begin its autonomous lifetime at discovery time');
assert(scan.state.scars[0]?.residentCreatureIds?.length, 'each scanned Scar must spawn context-appropriate fauna');
const scannedScar = scan.state.scars[0];
const scannedResidents = scan.state.creatures.filter((creature) => creature.locationId === scannedScar?.id);
assert(scannedScar?.creatures.length && scannedResidents.length > 0 && scannedResidents.every((creature) => creature.environment === scannedScar.environment), 'a generated Scar must store its true internal biome and resident species');
const scanEvent = scan.events.find((event) => event.title === 'Lectura de Cicatriz');
assert(scanEvent && scan.state.events.some((event) => event.id === scanEvent.id), 'action-specific discoveries must persist in the world event state');

const makeScarClock = (clockSeed: string) => {
  const clock = createInitialWorld(clockSeed, createCharacter('Nara Voss', 'Cazador de Cicatrices', clockSeed));
  const clockScar = clock.scars[0];
  assert(clockScar, 'autonomous-dissipation fixture needs a generated Scar');
  clock.scars = [structuredClone(clockScar)];
  clock.creatures = [];
  clock.npcs = [];
  clock.factions = [];
  clock.settlements = [];
  clock.events = [];
  return clock;
};
assert(calculateScarDissipationChance(100, 1) === 0, 'the dissipation grace period must suppress passive risk for the first tick');
assert(calculateScarDissipationChance(10, 40) > calculateScarDissipationChance(10, 10), 'dissipation risk must increase with Scar age when instability is held constant');
assert(calculateScarDissipationChance(90, 20) > calculateScarDissipationChance(10, 20), 'dissipation risk must increase with instability when age is held constant');
assert(calculateScarDissipationChance(100, 10000) === 0.22, 'dissipation risk must remain bounded by its configured maximum');
let dissipationClock = makeScarClock('scar-dissipation-seed');
let repeatedDissipationClock = makeScarClock('scar-dissipation-seed');
const dissipationScarId = dissipationClock.scars[0]!.id;
dissipationClock = advanceTestWorld(dissipationClock).state;
repeatedDissipationClock = advanceTestWorld(repeatedDissipationClock).state;
assert(dissipationClock.scars[0]?.state !== 'disipada', 'a newly generated Scar must receive a short grace period before autonomous dissipation can begin');
let dissipationSteps = 0;
while (dissipationClock.scars[0]?.state !== 'disipada' && dissipationSteps < 500) {
  dissipationClock = advanceTestWorld(dissipationClock).state;
  repeatedDissipationClock = advanceTestWorld(repeatedDissipationClock).state;
  dissipationSteps += 1;
}
const dissipationEvent = dissipationClock.events.find((event) => event.title === 'Disipación de Cicatriz');
assert(dissipationClock.scars[0]?.state === 'disipada' && dissipationClock.scars[0]?.dissipatedAtTick === dissipationEvent?.tick, 'world-time simulation must autonomously dissipate an unoccupied Scar and timestamp the event');
assert(repeatedDissipationClock.scars[0]?.state === 'disipada' && repeatedDissipationClock.scars[0]?.dissipatedAtTick === dissipationClock.scars[0]?.dissipatedAtTick, 'identical world seeds and ticks must reproduce the same autonomous dissipation event');
assert(dissipationClock.scars.length === 1 && dissipationClock.scars[0]?.id === dissipationScarId && !dissipationClock.scars[0]?.collapsed && !isScarAccessible(dissipationClock.scars[0]), 'dissipation must preserve an inaccessible historical Scar record rather than deleting or sealing it');
const persistedDissipation = migrateGameState(JSON.parse(JSON.stringify(dissipationClock)));
assert(persistedDissipation.scars[0]?.state === 'disipada' && persistedDissipation.scars[0]?.dissipatedAtTick === dissipationClock.scars[0]?.dissipatedAtTick, 'saving and migrating a dissipated Scar must preserve its historical timestamp');
const blockedDissipatedEntry = performAction(persistedDissipation, { type: 'enterScar', scarId: dissipationScarId });
assert(blockedDissipatedEntry.state.tick === persistedDissipation.tick && !blockedDissipatedEntry.state.expedition, 'a dissipated historical record must not allow a new crossing or consume time');
const blockedDissipatedCommand = resolveCommand(persistedDissipation, `cruzar ${persistedDissipation.scars[0]!.name}`);
assert(blockedDissipatedCommand.type === 'invalidCommand', 'text commands must not resolve a dissipated historical record as a crossable portal');
let protectedClock = makeScarClock('scar-expedition-protection-seed');
const protectedScar = protectedClock.scars[0]!;
protectedClock.expedition = { scarId: protectedScar.id, turns: 0, collected: [], discovered: [], extractionWindow: 8, apexAwakened: false };
for (let step = 0; step < 100; step += 1) protectedClock = advanceTestWorld(protectedClock).state;
assert(isScarAccessible(protectedClock.scars[0]!), 'the active expedition portal must be protected from passive dissipation while the player is inside');
protectedClock.expedition = undefined;
let resumedDissipationSteps = 0;
while (protectedClock.scars[0]?.state !== 'disipada' && resumedDissipationSteps < 500) {
  protectedClock = advanceTestWorld(protectedClock).state;
  resumedDissipationSteps += 1;
}
assert(protectedClock.scars[0]?.state === 'disipada', 'passive dissipation must resume after the active expedition ends');
let terminalClock = makeScarClock('scar-terminal-state-seed');
const terminalSealedScar = terminalClock.scars[0]!;
terminalSealedScar.state = 'sellada';
terminalSealedScar.collapsed = true;
terminalSealedScar.instability = 100;
const archivedScar = { ...terminalSealedScar, id: `${terminalSealedScar.id}-archived`, state: 'disipada' as const, collapsed: false, dissipatedAtTick: 0 };
terminalClock.scars = [terminalSealedScar, archivedScar];
for (let step = 0; step < 100; step += 1) terminalClock = advanceTestWorld(terminalClock).state;
assert(terminalClock.scars[0]?.state === 'sellada' && terminalClock.scars[0]?.collapsed && terminalClock.scars[1]?.state === 'disipada' && terminalClock.scars[1]?.dissipatedAtTick === 0, 'sealed and dissipated terminal Scar states must not be reconsidered by later world ticks');
const preDissipationSave = structuredClone(state);
preDissipationSave.schemaVersion = 2;
for (const scar of preDissipationSave.scars) {
  const legacyScar = scar as Partial<typeof scar>;
  delete legacyScar.createdAtTick;
  delete legacyScar.dissipatedAtTick;
}
const migratedV2Save = migrateGameState(preDissipationSave);
assert(migratedV2Save.schemaVersion === GAME_SCHEMA_VERSION && migratedV2Save.scars[0]?.createdAtTick === preDissipationSave.tick, 'v2 saves must migrate without prematurely expiring existing Scar records');
const malformedScarTimestampCases: Array<[string, (scar: typeof state.scars[number]) => void]> = [
  ['missing creation tick', (scar) => { delete (scar as Partial<typeof scar>).createdAtTick; }],
  ['non-numeric creation tick', (scar) => { (scar as unknown as Record<string, unknown>).createdAtTick = 'inicio'; }],
  ['fractional creation tick', (scar) => { scar.createdAtTick = 1.5; }],
  ['negative creation tick', (scar) => { scar.createdAtTick = -1; }],
  ['creation tick in the future', (scar) => { scar.createdAtTick = state.tick + 1; }],
  ['fractional dissipation tick', (scar) => { scar.state = 'disipada'; scar.dissipatedAtTick = 0.5; }],
  ['non-numeric dissipation tick', (scar) => { scar.state = 'disipada'; (scar as unknown as Record<string, unknown>).dissipatedAtTick = 'ayer'; }],
  ['negative dissipation tick', (scar) => { scar.state = 'disipada'; scar.dissipatedAtTick = -1; }],
  ['dissipation before creation', (scar) => { scar.state = 'disipada'; scar.createdAtTick = 1; scar.dissipatedAtTick = 0; }],
  ['dissipation tick in the future', (scar) => { scar.state = 'disipada'; scar.dissipatedAtTick = state.tick + 1; }],
  ['dissipation timestamp on an active Scar', (scar) => { scar.dissipatedAtTick = 0; }],
];
for (const [label, corruptTimestamp] of malformedScarTimestampCases) {
  const invalidTemporalSave = structuredClone(state);
  corruptTimestamp(invalidTemporalSave.scars[0]!);
  let rejected = false;
  try {
    migrateGameState(invalidTemporalSave);
  } catch {
    rejected = true;
  }
  assert(rejected, `save validation must reject malformed Scar timestamp case: ${label}`);
}
const entered = performAction(scan.state, { type: 'enterScar', scarId });
assert(entered.state.expedition, 'the player must be able to enter a live Scar');
const startingInstability = entered.state.scars.find((scar) => scar.id === scarId)?.instability ?? 0;
const explored = performAction(entered.state, { type: 'exploreScar', mode: 'survey' });
assert(explored.state.expedition?.turns === 1, 'exploration must consume an expedition turn');
assert(explored.roll?.label === 'Análisis de Cicatrices', 'a survey must identify the skill used in its resolution');
assert((explored.state.scars.find((scar) => scar.id === scarId)?.instability ?? 0) > startingInstability, 'exploration must increase instability');
const blockedTravel = performAction(explored.state, { type: 'travel', locationId: state.currentLocationId });
assert(blockedTravel.state.tick === explored.state.tick && Boolean(blockedTravel.state.expedition), 'travel must not bypass an active Scar extraction');
const extracted = performAction(explored.state, { type: 'extract' });
assert(!extracted.state.expedition, 'extraction must close the expedition');
const extractionFixture = createInitialWorld('extraction-condition-seed', createCharacter('Nara Voss', 'Cazador de Cicatrices', 'extraction-condition-seed'));
const extractionScar = extractionFixture.scars[0];
assert(extractionScar, 'extraction-condition fixture needs a generated Scar');
extractionScar.instability = 20;
const baseExtractionState = structuredClone(extractionFixture);
baseExtractionState.scars[0]!.extraction = 'esclusa manual a dos sectores del umbral';
baseExtractionState.expedition = { scarId: extractionScar.id, turns: 1, collected: [], discovered: [], extractionWindow: 5, apexAwakened: false };
const anchoredExtractionState = structuredClone(baseExtractionState);
anchoredExtractionState.scars[0]!.extraction = 'ruta de extracción que requiere anclaje físico';
const baseExtraction = performAction(baseExtractionState, { type: 'extract' });
const anchoredExtraction = performAction(anchoredExtractionState, { type: 'extract' });
assert((anchoredExtraction.roll?.target ?? 0) - (baseExtraction.roll?.target ?? 0) === 7, 'extraction route conditions must create distinct mechanical difficulty');
assert(anchoredExtraction.roll?.label.includes('condición de ruta +12') && anchoredExtraction.narrative.includes('anclaje físico'), 'the extraction condition and its modifier must be disclosed in the result');
const collapseFixture = createInitialWorld('failed-extraction-collapse-seed', createCharacter('Nara Voss', 'Cazador de Cicatrices', 'failed-extraction-collapse-seed'));
const collapseScar = collapseFixture.scars[0];
assert(collapseScar, 'collapse fixture needs a generated Scar');
collapseScar.instability = 95;
collapseScar.extraction = 'ruta de extracción que requiere anclaje físico';
collapseFixture.expedition = { scarId: collapseScar.id, turns: 1, collected: [], discovered: [], extractionWindow: 0, apexAwakened: false };
const failedExtraction = performAction(collapseFixture, { type: 'extract' });
const sealedScar = failedExtraction.state.scars.find((scar) => scar.id === collapseScar.id);
assert(!failedExtraction.roll?.success && sealedScar?.instability === 100 && sealedScar.collapsed && sealedScar.state === 'sellada', 'a failed extraction reaching 100% must permanently seal the Scar');
assert(failedExtraction.state.events.some((event) => event.title === 'Cicatriz sellada tras extracción fallida'), 'the failed-extraction collapse must persist as a world event');
const sealedReentry = performAction(failedExtraction.state, { type: 'enterScar', scarId: collapseScar.id });
assert(sealedReentry.state.tick === failedExtraction.state.tick && !sealedReentry.state.expedition, 'a sealed Scar cannot be re-entered after saving or extraction');
const organizationBase = createInitialWorld('organization-settlement-gate-seed', createCharacter('Nara Voss', 'Cazador de Cicatrices', 'organization-settlement-gate-seed'));
const organizationSettlementLocation = organizationBase.locations.find((entry) => entry.id === organizationBase.currentLocationId)!;
const registeredSettlement = organizationBase.settlements.find((settlement) => settlement.locationId === organizationSettlementLocation.id);
assert(registeredSettlement, 'organization fixture needs a registered settlement at the origin');
const organizationScouted = scoutFrontier(structuredClone(organizationBase));
const emptyOutpostChunk = organizationScouted.chunkStates![0]!;
const emptyOutpost = emptyOutpostChunk.locations[0]!;
emptyOutpostChunk.settlements = emptyOutpostChunk.settlements.filter((settlement) => settlement.locationId !== emptyOutpost.id);
emptyOutpostChunk.summary = createWorldChunkState(emptyOutpostChunk).summary;
delete emptyOutpost.settlementId;
const organizationFixture = performAction(organizationScouted, { type: 'travel', locationId: emptyOutpost.id }).state;
const creditsBeforeRejectedFounding = organizationFixture.player.credits;
const rejectedFounding = performAction(organizationFixture, { type: 'foundOrganization', name: 'Red de Prueba' });
assert(rejectedFounding.state.tick === organizationFixture.tick && rejectedFounding.state.player.credits === creditsBeforeRejectedFounding && !rejectedFounding.state.factions.some((faction) => faction.name === 'Red de Prueba'), 'founding outside an actual settlement must be rejected without charging credits');
const returnedOrganizationState = performAction(organizationFixture, { type: 'travel', locationId: organizationSettlementLocation.id }).state;
const validFounding = performAction(returnedOrganizationState, { type: 'foundOrganization', name: 'Red de Prueba' });
assert(validFounding.state.player.credits === returnedOrganizationState.player.credits - 80 && validFounding.state.factions.some((faction) => faction.name === 'Red de Prueba') && validFounding.state.loadedChunkIds?.[0] === organizationSettlementLocation.chunkId, 'founding at a restored settlement chunk must create the organization and charge its declared cost');
const stealthState = createInitialWorld('stealth-window-seed', createCharacter('Nara Voss', 'Cazador de Cicatrices', 'stealth-window-seed'));
const stealthScar = stealthState.scars[0];
assert(stealthScar, 'the stealth fixture needs a generated Scar');
stealthScar.instability = 40;
const unstealthyEntry = performAction(stealthState, { type: 'enterScar', scarId: stealthScar.id });
const quietState = structuredClone(stealthState);
quietState.player.skills.push({ id: 'test-stealth', name: 'Sigilo', branch: 'infiltracion', rank: 8, xp: 0, description: 'prueba' });
const quietEntry = performAction(quietState, { type: 'enterScar', scarId: stealthScar.id });
assert((quietEntry.state.expedition?.extractionWindow ?? 0) > (unstealthyEntry.state.expedition?.extractionWindow ?? 0), 'Stealth must create a real, bounded extraction-window advantage');

const missionState = createInitialWorld('mission-objective-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'mission-objective-seed'));
missionState.player.xp = 90;
const mission = missionState.missions[0];
assert(mission, 'the world must generate available contracts');
mission.objectiveType = 'scan';
mission.targetLocationId = missionState.currentLocationId;
mission.progress = 0;
mission.required = 1;
const accepted = performAction(missionState, { type: 'acceptMission', missionId: mission.id });
const prematureClaim = performAction(accepted.state, { type: 'completeMission', missionId: mission.id });
assert(prematureClaim.state.tick === accepted.state.tick && prematureClaim.state.missions.find((entry) => entry.id === mission.id)?.status === 'activa', 'an incomplete objective must not be paid or consume a turn');
const completedScan = performGameAction(accepted.state, { type: 'scan' });
assert(completedScan.state.missions.find((entry) => entry.id === mission.id)?.progress === 1, 'a real scan at the target must complete a scan objective');
const paidMission = performAction(completedScan.state, { type: 'completeMission', missionId: mission.id });
assert(paidMission.state.missions.find((entry) => entry.id === mission.id)?.status === 'completada', 'verified objectives must be claimable');
assert(paidMission.state.player.level === 2, 'earned character XP must advance level and health progression');

const trainingState = createInitialWorld('skill-growth-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'skill-growth-seed'));
let trainedState = trainingState;
const electronics = trainingState.player.skills.find((skill) => skill.name === 'Electrónica');
assert(electronics, 'the technical profession must include an Electronics skill');
for (let index = 0; index < 3; index += 1) {
  trainedState = performAction(trainedState, { type: 'train', skillId: electronics.id }).state;
}
assert(trainedState.player.skills.find((skill) => skill.id === electronics.id)?.rank === electronics.rank + 1, 'repeated training XP must raise a skill rank');
const zeroRankState = createInitialWorld('zero-rank-skill-seed', createCharacter('Nara Voss', 'Cazador de Cicatrices', 'zero-rank-skill-seed'));
const zeroRankSkillBefore = zeroRankState.player.skills.find((skill) => skill.name === 'Supervivencia');
assert(zeroRankSkillBefore, 'the zero-rank fixture needs its Survival skill');
zeroRankSkillBefore.rank = 0;
zeroRankSkillBefore.xp = 0;
const zeroRankForage = performAction(zeroRankState, { type: 'forage' });
const zeroRankSkill = zeroRankForage.state.player.skills.find((skill) => skill.id === zeroRankSkillBefore.id);
assert(zeroRankSkill?.rank === 0 && zeroRankSkill.xp === 4, 'practice must not award a free rank to a zero-rank skill');

const specializationState = createInitialWorld('branch-choice-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'branch-choice-seed'));
const precisionOffer = learnableSkills.find((offer) => offer.name === 'Precisión');
assert(precisionOffer, 'the combat branch must expose a precision specialization');
const parsedLearning = resolveCommand(specializationState, `aprender ${precisionOffer.name}`);
assert(parsedLearning.type === 'learnSkill' && parsedLearning.name === precisionOffer.name, 'text commands must resolve a named skill offer');
const learnedOutcome = performAction(specializationState, { type: 'learnSkill', name: precisionOffer.name });
let specializedState = learnedOutcome.state;
const learnedPrecision = specializedState.player.skills.find((skill) => skill.name === precisionOffer.name);
assert(learnedPrecision?.branch === 'combate' && specializedState.player.credits === specializationState.player.credits - SKILL_UNLOCK_COST, 'learning must add the chosen branch and deduct its listed cost');
for (let index = 0; index < 2; index += 1) specializedState = performAction(specializedState, { type: 'train', skillId: learnedPrecision.id }).state;
assert(specializedState.player.skills.find((skill) => skill.id === learnedPrecision.id)?.rank === 2, 'a learned branch skill must advance through practice');
const combatTarget = specializedState.creatures[0];
assert(combatTarget, 'the branch test needs a generated creature');
combatTarget.locationId = specializedState.currentLocationId;
combatTarget.health = 500;
const unspecializedState = structuredClone(specializedState);
unspecializedState.player.skills = unspecializedState.player.skills.filter((skill) => skill.name !== precisionOffer.name);
const specializedAttack = performAction(specializedState, { type: 'attack', targetId: combatTarget.id });
const unspecializedAttack = performAction(unspecializedState, { type: 'attack', targetId: combatTarget.id });
assert((specializedAttack.roll?.total ?? 0) >= (unspecializedAttack.roll?.total ?? 0) + 3, 'the best matching learned skill must improve the actual attack roll');

const precisionState = createInitialWorld('weapon-precision-seed', createCharacter('Nara Voss', 'Cazador de Cicatrices', 'weapon-precision-seed'));
const precisionLocation = precisionState.locations.find((entry) => entry.id === precisionState.currentLocationId);
const precisionTarget = precisionLocation ? generateEncounter('weapon-precision-target', precisionLocation.environment, precisionLocation.id, 2)[0] : undefined;
const precisionWeapon = precisionState.player.inventory.find((item) => item.id === precisionState.player.equipped.arma);
assert(precisionLocation && precisionTarget && precisionWeapon, 'weapon precision requires a local target and an equipped starting weapon');
precisionTarget.health = 500;
precisionTarget.threat = 2;
precisionState.creatures.push(precisionTarget);
precisionWeapon.subtype = 'hoja manual calibrada';
precisionWeapon.slot = 'arma';
precisionWeapon.condition = 100;
precisionWeapon.stats.precision = 0;
precisionState.player.stamina = precisionState.player.maxStamina;
const impreciseAttack = performAction(structuredClone(precisionState), { type: 'attack', targetId: precisionTarget.id });
const calibratedState = structuredClone(precisionState);
const calibratedWeapon = calibratedState.player.inventory.find((item) => item.id === calibratedState.player.equipped.arma);
assert(calibratedWeapon, 'the calibrated weapon fixture must preserve the equipped item');
calibratedWeapon.stats.precision = 4;
const preciseAttack = performAction(calibratedState, { type: 'attack', targetId: precisionTarget.id });
assert((impreciseAttack.roll?.target ?? 0) - (preciseAttack.roll?.target ?? 0) === 4, 'weapon precision must lower the actual attack difficulty threshold');
assert(preciseAttack.roll?.label.includes('precisión del equipo'), 'the combat log must expose the equipped precision modifier');

const affinityState = createInitialWorld('weapon-affinity-seed', createCharacter('Nara Voss', 'Cazador de Cicatrices', 'weapon-affinity-seed'));
const affinityWeapon = affinityState.player.inventory.find((item) => item.id === affinityState.player.equipped.arma);
const affinityCreature = affinityState.creatures[0];
assert(affinityWeapon && affinityCreature, 'affinity combat needs the generated starting weapon and creature');
affinityWeapon.subtype = 'carabina de riel';
affinityWeapon.properties = ['conduce energía con pérdidas'];
affinityState.player.inventory = affinityState.player.inventory.filter((item) => !item.subtype.includes('municion'));
affinityState.player.inventory.push({ ...generateResource('affinity-ammunition', 'neon'), name: 'Munición de servicio', subtype: 'municion_recuperada', quantity: 5 });
affinityCreature.locationId = affinityState.currentLocationId;
affinityCreature.health = 500;
affinityCreature.threat = 0;
affinityState.player.attributes.reflejos = 50;
for (const skill of affinityState.player.skills) skill.rank = 20;
const neutralTarget = structuredClone(affinityState);
const weakTarget = structuredClone(affinityState);
const resistantTarget = structuredClone(affinityState);
neutralTarget.creatures[0]!.weaknesses = [];
neutralTarget.creatures[0]!.resistances = [];
weakTarget.creatures[0]!.weaknesses = ['descargas eléctricas'];
weakTarget.creatures[0]!.resistances = [];
resistantTarget.creatures[0]!.weaknesses = [];
resistantTarget.creatures[0]!.resistances = ['descargas eléctricas'];
const neutralHit = performAction(neutralTarget, { type: 'attack', targetId: affinityCreature.id });
const weakHit = performAction(weakTarget, { type: 'attack', targetId: affinityCreature.id });
const resistedHit = performAction(resistantTarget, { type: 'attack', targetId: affinityCreature.id });
const neutralDamage = 500 - (neutralHit.state.creatures.find((creature) => creature.id === affinityCreature.id)?.health ?? 500);
const weakDamage = 500 - (weakHit.state.creatures.find((creature) => creature.id === affinityCreature.id)?.health ?? 500);
const resistedDamage = 500 - (resistedHit.state.creatures.find((creature) => creature.id === affinityCreature.id)?.health ?? 500);
assert(weakDamage > neutralDamage && resistedDamage < neutralDamage, 'weapon affinity must mechanically exploit weaknesses and respect creature resistances');
const remainingAmmo = weakHit.state.player.inventory.filter((item) => item.subtype.includes('municion')).reduce((total, item) => total + item.quantity, 0);
assert(remainingAmmo === 4, 'a ranged attack must consume exactly one unit of compatible ammunition');
const behaviorState = createInitialWorld('creature-response-seed', createCharacter('Nara Voss', 'Cazador de Cicatrices', 'creature-response-seed'));
const behaviorLocation = behaviorState.locations.find((location) => location.id === behaviorState.currentLocationId);
const behaviorCreature = behaviorLocation ? generateEncounter('creature-response-target', behaviorLocation.environment, behaviorLocation.id, 3)[0] : undefined;
assert(behaviorCreature, 'behavior-combat fixture requires a generated creature');
behaviorState.creatures.push(behaviorCreature);
behaviorCreature.health = 500;
behaviorCreature.maxHealth = 500;
behaviorCreature.threat = 0;
behaviorCreature.aggression = 10;
behaviorCreature.behavior = 'rodea a la presa y defiende su territorio';
behaviorCreature.abilities = ['descarga de contacto'];
behaviorState.player.equipped.arma = undefined;
behaviorState.player.attributes.fuerza = 0;
behaviorState.player.attributes.reflejos = 100;
for (const skill of behaviorState.player.skills) skill.rank = 0;
const behaviorStaminaBefore = behaviorState.player.stamina;
const behaviorCombat = performAction(behaviorState, { type: 'attack', targetId: behaviorCreature.id });
assert(behaviorCombat.narrative.includes(behaviorCreature.behavior) && behaviorCombat.narrative.includes('descarga de contacto') && behaviorCombat.state.player.stamina <= behaviorStaminaBefore - 4, 'generated creature behavior and special abilities must alter combat narration and stamina rules');
const unloadedState = structuredClone(weakHit.state);
unloadedState.player.inventory = unloadedState.player.inventory.filter((item) => !item.subtype.includes('municion'));
const unloaded = performAction(unloadedState, { type: 'attack', targetId: affinityCreature.id });
assert(unloaded.state.tick === unloadedState.tick + 1 && unloaded.roll?.label.includes('cuerpo a cuerpo') && !unloaded.state.player.inventory.some((item) => item.subtype.includes('municion')), 'automatic combat must fall back to melee when a firearm is unloaded without consuming ammunition');
const unloadedRanged = performAction(unloadedState, { type: 'attack', targetId: affinityCreature.id, style: 'ranged' });
assert(unloadedRanged.state.tick === unloadedState.tick && unloadedRanged.narrative.includes('descargada'), 'explicit ranged attacks must explain that an unloaded firearm cannot fire without advancing the world');
const forcedMelee = performAction(weakHit.state, { type: 'attack', targetId: affinityCreature.id, style: 'melee' });
assert(forcedMelee.state.tick === weakHit.state.tick + 1 && forcedMelee.roll?.label.includes('cuerpo a cuerpo') && forcedMelee.state.player.inventory.filter((item) => item.subtype.includes('municion')).reduce((total, item) => total + item.quantity, 0) === 4, 'players must be able to choose melee with a firearm equipped without consuming its available ammunition');
const blockedSurfaceState = createInitialWorld('blocked-surface-attack-seed', createCharacter('Nara Voss', 'Cazador de Cicatrices', 'blocked-surface-attack-seed'));
const surfaceLocation = blockedSurfaceState.locations.find((location) => location.id === blockedSurfaceState.currentLocationId);
const surfaceCreature = surfaceLocation ? generateEncounter('surface-target-seed', surfaceLocation.environment, surfaceLocation.id, 4)[0] : undefined;
const activeScar = blockedSurfaceState.scars[0];
assert(surfaceCreature && activeScar, 'surface-attack fixture requires an exterior creature and a Scar');
blockedSurfaceState.creatures.push(surfaceCreature);
blockedSurfaceState.expedition = { scarId: activeScar.id, turns: 1, collected: [], discovered: [], extractionWindow: 6, apexAwakened: false };
const surfaceHealthBefore = surfaceCreature.health;
const surfaceTickBefore = blockedSurfaceState.tick;
const blockedSurfaceAttack = performAction(blockedSurfaceState, { type: 'attack', targetId: surfaceCreature.id });
assert(blockedSurfaceAttack.state.tick === surfaceTickBefore && blockedSurfaceAttack.state.creatures.find((creature) => creature.id === surfaceCreature.id)?.health === surfaceHealthBefore && blockedSurfaceAttack.state.expedition, 'surface attacks inside a Scar must be rejected without harm, loot or turn advancement');
const scarHuntState = createInitialWorld('scar-hunt-ammo-seed', createCharacter('Nara Voss', 'Cazador de Cicatrices', 'scar-hunt-ammo-seed'));
const scarHuntScar = scarHuntState.scars[0];
const scarHuntWeapon = scarHuntState.player.inventory.find((item) => item.id === scarHuntState.player.equipped.arma);
const scarResident = scarHuntState.creatures.find((creature) => creature.locationId === scarHuntScar?.id && creature.foodChain !== 'apex');
assert(scarHuntScar && scarHuntWeapon && scarResident, 'Scar hunt requires a live resident, a weapon and a generated portal');
scarHuntWeapon.subtype = 'carabina de riel';
scarHuntState.player.inventory = scarHuntState.player.inventory.filter((item) => !item.subtype.includes('municion'));
scarHuntState.player.inventory.push({ ...generateResource('scar-hunt-ammo', 'cicatriz'), name: 'Munición de campo', subtype: 'municion_recuperada', quantity: 2 });
scarHuntState.expedition = { scarId: scarHuntScar.id, turns: 0, collected: [], discovered: [], extractionWindow: 8, apexAwakened: false };
scarHuntScar.instability = 12;
scarResident.health = 500;
scarResident.threat = 0;
scarHuntState.player.attributes.reflejos = 50;
for (const skill of scarHuntState.player.skills) skill.rank = 20;
const scarHuntOutcome = performAction(scarHuntState, { type: 'exploreScar', mode: 'hunt' });
assert(scarHuntOutcome.roll?.label === 'Combate a distancia', 'a Scar hunt must report its real combat resolution, not the analysis skill');
assert(scarHuntOutcome.state.player.inventory.filter((item) => item.subtype.includes('municion')).reduce((total, item) => total + item.quantity, 0) === 1, 'hunting with a firearm inside a Scar must consume ammunition');
const scarHuntEmpty = structuredClone(scarHuntState);
scarHuntEmpty.player.inventory = scarHuntEmpty.player.inventory.filter((item) => !item.subtype.includes('municion'));
const meleeScarHunt = performAction(scarHuntEmpty, { type: 'exploreScar', mode: 'hunt' });
assert(meleeScarHunt.state.tick === scarHuntEmpty.tick + 1 && meleeScarHunt.roll?.label === 'Combate cuerpo a cuerpo' && !meleeScarHunt.state.player.inventory.some((item) => item.subtype.includes('municion')), 'a Scar hunt without ammunition must use melee and preserve ammunition inventory');
const blockedRangedScarHunt = performAction(scarHuntEmpty, { type: 'exploreScar', mode: 'hunt', combatStyle: 'ranged' });
assert(blockedRangedScarHunt.state.tick === scarHuntEmpty.tick && blockedRangedScarHunt.narrative.includes('descargada'), 'explicit ranged Scar hunts must be rejected clearly when no ammunition remains');

const medicalBase = createInitialWorld('first-aid-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'first-aid-seed'));
const medicalLocation = medicalBase.locations.find((entry) => entry.id === medicalBase.currentLocationId);
assert(medicalLocation, 'the first-aid fixture needs a local environment');
const fieldPatch = generateItem('first-aid-patch', 'consumible', medicalLocation.environment, 1);
fieldPatch.subtype = 'field_patch';
fieldPatch.stats.heal = 4;
fieldPatch.quantity = 1;
const noAidState = structuredClone(medicalBase);
noAidState.player.health = 1;
noAidState.player.inventory.push(structuredClone(fieldPatch));
const aidState = structuredClone(noAidState);
aidState.player.skills.push({ id: 'test-first-aid', name: 'Primeros auxilios', branch: 'cibermejoras', rank: 8, xp: 0, description: 'prueba' });
const ordinaryHealing = performAction(noAidState, { type: 'useItem', itemId: fieldPatch.id });
const trainedHealing = performAction(aidState, { type: 'useItem', itemId: fieldPatch.id });
assert(trainedHealing.state.player.health > ordinaryHealing.state.player.health, 'First Aid must increase the actual health restored by a medical consumable');

const salvageState = createInitialWorld('scar-salvage-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'scar-salvage-seed'));
const salvageScar = salvageState.scars[0];
assert(salvageScar, 'the opening world must include a Scar');
salvageScar.resources = ['Vidrio de fase recuperable'];
salvageScar.technology = ['Núcleo de cartografía extinta'];
salvageScar.instability = 8;
salvageScar.collapsed = false;
salvageState.player.attributes.ingenio = 10;
for (const skill of salvageState.player.skills) skill.rank = 20;
salvageState.expedition = { scarId: salvageScar.id, turns: 0, collected: [], discovered: [], extractionWindow: 8, apexAwakened: false };
const salvage = performAction(salvageState, { type: 'exploreScar', mode: 'salvage' });
const salvagedScar = salvage.state.scars.find((scar) => scar.id === salvageScar.id);
assert(salvage.state.expedition?.collected.length === 1, 'successful salvage must create an actual pending item');
assert((salvagedScar?.resources.length ?? 0) + (salvagedScar?.technology.length ?? 0) === 1, 'salvage must deplete exactly one registered Scar resource');
const lootedName = salvage.state.expedition.collected[0]?.name;
assert(lootedName === 'Vidrio de fase recuperable' || lootedName === 'Núcleo de cartografía extinta', 'Scar loot must derive from its registered contents');
const extractedLoot = performAction(salvage.state, { type: 'extract' });
assert(extractedLoot.state.player.inventory.some((item) => item.name === lootedName), 'successful extraction must transfer Scar loot into persistent inventory');

const waitState = createInitialWorld('scar-rest-seed', createCharacter('Nara Voss', 'Cazador de Cicatrices', 'scar-rest-seed'));
const waitScar = waitState.scars[0];
assert(waitScar, 'the wait regression fixture needs a Scar');
waitScar.instability = 15;
waitState.expedition = { scarId: waitScar.id, turns: 0, collected: [], discovered: [], extractionWindow: 8, apexAwakened: false };
waitState.player.health = 10;
waitState.player.stamina = 12;
const waitOutcome = performAction(waitState, { type: 'wait' });
assert(waitOutcome.state.player.health === 10 && waitOutcome.state.player.stamina === 10, 'waiting inside a Scar must not restore health and must consume energy');
assert((waitOutcome.state.scars.find((scar) => scar.id === waitScar.id)?.instability ?? 0) > 15, 'waiting inside a Scar must advance instability');

const ammoState = createInitialWorld('ammo-market-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'ammo-market-seed'));
const ammoSettlement = ammoState.settlements[0];
assert(ammoSettlement, 'the opening world must generate at least one market');
ammoSettlement.locationId = ammoState.currentLocationId;
const ammoListing = ammoSettlement.market.find((listing) => listing.itemKey === 'municion_recuperada');
assert(ammoListing && ammoListing.category === 'material', 'recovered ammunition must be catalogued as a non-weapon material');
ammoListing.stock = 1;
ammoState.player.credits = 1000;
const ammunitionPurchase = performAction(ammoState, { type: 'buy', itemKey: ammoListing.itemKey, quantity: 1 });
const boughtAmmunition = ammunitionPurchase.state.player.inventory.find((item) => item.subtype === ammoListing.itemKey);
assert(boughtAmmunition?.category === 'material' && !boughtAmmunition.slot, 'purchased ammunition must not become an equippable weapon');
const bulkBuyState = structuredClone(state);
const bulkSettlement = bulkBuyState.settlements.find((entry) => entry.locationId === bulkBuyState.currentLocationId);
const rationListing = bulkSettlement?.market.find((listing) => listing.itemKey === 'racion_compacta');
assert(rationListing && rationListing.stock >= 3, 'bulk purchase test needs a stocked ration listing');
const rationStockBefore = rationListing.stock;
const bulkBuy = performAction(bulkBuyState, { type: 'command', text: `comprar 3 ${rationListing.label.toLowerCase()}` });
const rationStockAfter = bulkBuy.state.settlements.find((entry) => entry.locationId === bulkBuy.state.currentLocationId)?.market.find((listing) => listing.itemKey === 'racion_compacta')?.stock;
assert(bulkBuy.state.tick === bulkBuyState.tick + 1 && rationStockAfter === rationStockBefore - 3, 'a leading quantity must buy that many units in one action');

const dialogueState = createInitialWorld('canon-dialogue-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'canon-dialogue-seed'));
const contact = dialogueState.npcs.find((npc) => npc.locationId === dialogueState.currentLocationId);
assert(contact, 'the opening location must contain a generated contact');
contact.basicInfo = 'Una ruta local cambia con la marea de ceniza.';
contact.hiddenInfo = 'El corredor norte evita el peaje de la facción.';
contact.disposition = 100;
dialogueState.player.attributes.ingenio = 10;
const dialogue = performAction(dialogueState, { type: 'interactNpc', npcId: contact.id, approach: 'conversar' });
assert(dialogue.narrative.includes('Una ruta local cambia con la marea de ceniza'), 'successful conversation must use the contact public information');
assert(dialogue.narrative.includes('El corredor norte evita el peaje'), 'hidden information must require a successful high-trust conversation');

const apexState = createInitialWorld('apex-uniqueness-seed', createCharacter('Nara Voss', 'Cazador de Cicatrices', 'apex-uniqueness-seed'));
const apexScar = apexState.scars[0];
assert(apexScar, 'the Apex regression fixture needs a Scar');
apexScar.instability = 10;
apexScar.apexDefeated = true;
apexScar.apexId = undefined;
const apexEntry = performAction(apexState, { type: 'enterScar', scarId: apexScar.id });
const apexProbe = performAction(apexEntry.state, { type: 'exploreScar', mode: 'hunt' });
assert(!apexProbe.state.creatures.some((creature) => creature.name.startsWith('Apex ·')), 'a defeated unique Apex must not respawn on re-entry');

const deathState = createInitialWorld('death-terminal-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'death-terminal-seed'));
const lethalCreature = deathState.creatures[0];
assert(lethalCreature, 'the death fixture needs a generated enemy');
lethalCreature.locationId = deathState.currentLocationId;
lethalCreature.health = 500;
lethalCreature.maxHealth = 500;
lethalCreature.threat = 10;
lethalCreature.aggression = 10;
lethalCreature.behavior = 'defiende su territorio y persigue intrusos';
lethalCreature.abilities = ['mordida de presión'];
deathState.player.health = 1;
const fatalAttack = performAction(deathState, { type: 'attack', targetId: lethalCreature.id });
assert(fatalAttack.state.player.health === 0 && fatalAttack.narrative.includes('señal biométrica se extingue') && fatalAttack.state.events.some((event) => event.title === 'Señal biométrica extinguida'), 'combat must be able to kill the player and record a terminal world event');
assert(migrateGameState(fatalAttack.state).player.health === 0, 'a terminal character with zero health must survive save validation and recovery');
const afterDeath = performAction(fatalAttack.state, { type: 'wait' });
assert(afterDeath.state.tick === fatalAttack.state.tick && afterDeath.state.player.health === 0, 'a dead character must not take further world turns or recover');

assert(parsePanelNavigation('fabricar kit de herramientas') === undefined && parsePanelNavigation('investigar armamento') === undefined, 'crafting and research commands with arguments must pass through to the mechanical resolver instead of switching panels');
assert(parsePanelNavigation('fabricar') === 'fabricacion' && parsePanelNavigation('abrir investigación') === 'investigacion', 'bare panel commands and explicit navigation cues must keep working');
const kitCommand = resolveCommand(state, 'fabricar kit de herramientas');
assert(kitCommand.type === 'craft' && kitCommand.recipeId === 'field_toolkit', 'crafting commands must resolve tool recipes by name and id syntax');
const armorCommand = resolveCommand(state, 'fabricar armadura');
assert(armorCommand.type === 'craft' && armorCommand.recipeId === 'reinforced_armor', 'crafting armor must resolve the armor recipe instead of a weapon module');
const weaponCommand = resolveCommand(state, 'fabricar arma');
assert(weaponCommand.type === 'craft' && weaponCommand.recipeId === 'weapon_mod', 'referencing a weapon in crafting must resolve the weapon module recipe');
const knifeCommand = resolveCommand(state, 'fabricar cuchillo');
assert(knifeCommand.type === 'craft' && knifeCommand.recipeId === 'melee_knife', 'short weapon synonyms must resolve their catalogue recipe');
const researchCommand = resolveCommand(state, 'investigar armamento');
assert(researchCommand.type === 'research' && researchCommand.method === 'procedural' && researchCommand.domain === 'armamento', 'research commands must reach the engine with method and domain');

const parsedProjectAction = parseAction({ type: 'research', method: 'reverse_engineering', projectId: 'project-1' });
assert(parsedProjectAction.type === 'research', 'action validation must accept continuing an existing reverse-engineering project without a target');
const parsedBlueprintAction = parseAction({ type: 'research', method: 'procedural', domain: 'herramientas', blueprintId: 'research-survey_kit' });
assert(parsedBlueprintAction.type === 'research' && parsedBlueprintAction.blueprintId === 'research-survey_kit', 'action validation must accept a catalogued research blueprint');
function assertActionRejected(value: unknown, label: string): void {
  let rejected = false;
  try {
    parseAction(value);
  } catch (error) {
    rejected = error instanceof ActionRequestError && error.status === 400;
  }
  assert(rejected, `action validation must reject ${label}`);
}
assertActionRejected({ type: 'research', method: 'reverse_engineering' }, 'reverse engineering without a source item or project');
assertActionRejected({ type: 'research', method: 'information_theft' }, 'information theft without a faction target or project');
assertActionRejected({ type: 'research', method: 'telepatia', domain: 'herramientas' }, 'unknown research methods');
assertActionRejected({ type: 'research', method: 'procedural', domain: 'alquimia' }, 'unknown research domains');
assertActionRejected({ type: 'research', method: 'procedural', domain: 'herramientas', blueprintId: 'research-unknown' }, 'unknown research blueprints');
assertActionRejected({ type: 'craft', recipeId: 'not_a_recipe' }, 'unknown crafting recipes');
assertActionRejected({ type: 'teleport' }, 'unknown action types');
assertActionRejected({ type: '__proto__' }, 'prototype-key action types');
assertActionRejected({ type: 'constructor' }, 'constructor-key action types');
assertActionRejected({ type: 'exploreScar', mode: 'loot' }, 'invalid Scar exploration modes');
assertActionRejected({ type: 'buy', itemKey: 'x', quantity: 0 }, 'non-positive quantities');
const validDirectActions: Array<[unknown, string]> = [
  [{ type: 'bondCreature', targetId: 'creature-1', method: 'domar' }, 'bondCreature'],
  [{ type: 'extractCreaturePower', targetId: 'creature-1' }, 'extractCreaturePower'],
  [{ type: 'trainBloodline', targetId: 'creature-1' }, 'trainBloodline'],
  [{ type: 'releaseCreature', targetId: 'creature-1' }, 'releaseCreature'],
  [{ type: 'searchFauna' }, 'searchFauna'],
  [{ type: 'repeat', action: { type: 'forage' }, quantity: 3 }, 'repeat'],
];
for (const [payload, expected] of validDirectActions) {
  assert(parseAction(payload).type === expected, `action validation must accept ${expected}`);
}
assertActionRejected({ type: 'bondCreature', targetId: 'creature-1' }, 'bonding without a method');
assertActionRejected({ type: 'bondCreature', targetId: 'creature-1', method: 'domar!' }, 'invalid bond methods');
assertActionRejected({ type: 'trainBloodline' }, 'lineage training without a target');
assertActionRejected({ type: 'repeat', action: { type: 'repeat', action: { type: 'forage' }, quantity: 2 }, quantity: 2 }, 'nested repeats');
const parsedRepeat = parseAction({ type: 'repeat', action: { type: 'forage' }, quantity: 3 });
assert(parsedRepeat.type === 'repeat' && parsedRepeat.action.type === 'forage' && parsedRepeat.quantity === 3, 'validated repeats must keep their nested action and quantity');
assert(parseAction({ type: 'craft', recipeId: 'field_toolkit' }).type === 'craft', 'valid catalogue crafting actions must pass validation');

const toolBase = createInitialWorld('field-tools-seed', createCharacter('Nara Voss', 'Cazador de Cicatrices', 'field-tools-seed'));
setCraftingMaterials(toolBase, { metal: 8, circuito: 4, fibra: 4 });
toolBase.unlockedRecipeIds = ['survey_kit'];
const toolkitCraftOutcome = performAction(toolBase, { type: 'craft', recipeId: 'field_toolkit' });
const filterCraftOutcome = performAction(toolkitCraftOutcome.state, { type: 'craft', recipeId: 'field_filter' });
const surveyCraftOutcome = performAction(filterCraftOutcome.state, { type: 'craft', recipeId: 'survey_kit' });
const toolState = surveyCraftOutcome.state;
const toolkitItem = toolState.player.inventory.find((item) => item.subtype === 'herramienta_mantenimiento');
const filterItem = toolState.player.inventory.find((item) => item.subtype === 'herramienta_filtrado');
const surveyItem = toolState.player.inventory.find((item) => item.subtype === 'herramienta_prospeccion');
assert(toolkitItem && filterItem && surveyItem, 'crafted field tools must appear in inventory');
assert(toolkitItem.slot === 'herramienta' && filterItem.slot === 'herramienta' && surveyItem.slot === 'herramienta', 'field tools must occupy the tool slot');
for (const item of [toolkitItem, filterItem, surveyItem]) item.condition = 100;
const equipOutcome = performAction(toolState, { type: 'equip', itemId: toolkitItem.id });
assert(equipOutcome.state.player.equipped.herramienta === toolkitItem.id, 'field tools must equip in the tool slot');

toolState.player.attributes.ingenio = 10;
for (const skill of toolState.player.skills) skill.rank = 20;
const forkWithTool = (itemId: string) => {
  const clone = structuredClone(toolState);
  clone.player.equipped.herramienta = itemId;
  return clone;
};
const foragePlain = performAction(structuredClone(toolState), { type: 'forage' });
const forageWithSurvey = performAction(forkWithTool(surveyItem.id), { type: 'forage' });
const forageWithToolkit = performAction(forkWithTool(toolkitItem.id), { type: 'forage' });
const plainForageQty = foragePlain.state.player.inventory.reduce((sum, item) => sum + item.quantity, 0) - toolState.player.inventory.reduce((sum, item) => sum + item.quantity, 0);
const surveyForageQty = forageWithSurvey.state.player.inventory.reduce((sum, item) => sum + item.quantity, 0) - toolState.player.inventory.reduce((sum, item) => sum + item.quantity, 0);
const toolkitForageQty = forageWithToolkit.state.player.inventory.reduce((sum, item) => sum + item.quantity, 0) - toolState.player.inventory.reduce((sum, item) => sum + item.quantity, 0);
assert(forageWithToolkit.roll?.label.includes('herramienta +1') && forageWithToolkit.narrative.includes('Modificadores: herramienta +1'), 'equipped toolkit must add its ingenuity bonus to rolls and the narrative modifier note');
assert(forageWithSurvey.roll?.label.includes('herramienta +2'), 'equipped survey kit must add two points to ingenuity rolls');
assert(surveyForageQty === plainForageQty + 1 && toolkitForageQty === plainForageQty, 'survey kit must add exactly one extra forage unit while other tools do not');

const repairBase = structuredClone(toolState);
const repairLocation = repairBase.locations.find((entry) => entry.id === repairBase.currentLocationId);
if (repairLocation) repairLocation.buildings = [];
setCraftingMaterials(repairBase, { metal: 2 });
const repairTarget = repairBase.player.inventory.find((item) => item.id === surveyItem.id);
assert(repairTarget, 'repair fixture must retain the survey kit item');
repairTarget.condition = 20;
const repairWithKitState = structuredClone(repairBase);
repairWithKitState.player.equipped.herramienta = toolkitItem.id;
const repairWithout = performAction(repairBase, { type: 'repair', itemId: repairTarget.id });
const repairWith = performAction(repairWithKitState, { type: 'repair', itemId: repairTarget.id });
assert(repairWithout.state.player.inventory.find((item) => item.id === repairTarget.id)?.condition === 55, 'baseline repair must restore 35 condition without a toolkit');
assert(repairWith.state.player.inventory.find((item) => item.id === repairTarget.id)?.condition === 70 && repairWith.narrative.includes('kit de herramientas +15'), 'equipped maintenance toolkit must add +15 to repair without consuming extra materials');
const selfRepairBase = structuredClone(repairBase);
const selfRepairTarget = selfRepairBase.player.inventory.find((item) => item.id === repairTarget.id)!;
selfRepairTarget.name = 'Pieza metalica';
selfRepairTarget.subtype = 'metal';
selfRepairTarget.condition = 20;
selfRepairBase.player.inventory = selfRepairBase.player.inventory.filter((item) => item.id === selfRepairTarget.id || !(item.name.toLowerCase().includes('metal') || item.subtype.includes('metal')));
const selfRepair = performAction(selfRepairBase, { type: 'repair', itemId: selfRepairTarget.id });
assert(selfRepair.heading === 'Acción bloqueada' && selfRepair.state.player.inventory.some((item) => item.id === selfRepairTarget.id), 'repair must not consume the item being repaired as its own scrap material');

const waitFilterBase = structuredClone(toolState);
waitFilterBase.player.health = 10;
waitFilterBase.player.stamina = 5;
waitFilterBase.player.radiation = 50;
const waitWithoutFilter = performAction(structuredClone(waitFilterBase), { type: 'wait' });
const waitFilterState = structuredClone(waitFilterBase);
waitFilterState.player.equipped.herramienta = filterItem.id;
const waitWithFilter = performAction(waitFilterState, { type: 'wait' });
assert(waitWithoutFilter.state.player.radiation === 50 && waitWithFilter.state.player.radiation === 47, 'field filter must reduce radiation by 3 when resting');

const travelBase = scoutFrontier(structuredClone(toolState));
travelBase.player.radiation = 0;
const filterTravelOrigin = travelBase.locations.find((entry) => entry.id === travelBase.currentLocationId);
const filterTravelDestination = travelBase.chunkStates?.[0]?.locations[0];
assert(filterTravelOrigin && filterTravelDestination, 'travel fixture needs a scouted archived destination');
filterTravelDestination.environment = 'paramo';
filterTravelDestination.danger = 10;
if (!filterTravelOrigin.connections.includes(filterTravelDestination.id)) filterTravelOrigin.connections.push(filterTravelDestination.id);
const travelWithoutFilter = performAction(structuredClone(travelBase), { type: 'travel', locationId: filterTravelDestination.id });
const travelFilterState = structuredClone(travelBase);
travelFilterState.player.equipped.herramienta = filterItem.id;
const travelWithFilter = performAction(travelFilterState, { type: 'travel', locationId: filterTravelDestination.id });
assert(travelWithoutFilter.state.currentLocationId === filterTravelDestination.id && travelWithFilter.state.currentLocationId === filterTravelDestination.id, 'travel fixture must reach its connected waste destination');
assert(travelWithoutFilter.state.player.radiation > 0 && travelWithFilter.state.player.radiation === Math.max(0, travelWithoutFilter.state.player.radiation - 1), 'field filter must reduce travel contamination by one in the waste');

function addServiceBuilding(game: GameState, services: string[], type: string): void {
  const locationEntry = game.locations.find((entry) => entry.id === game.currentLocationId);
  if (!locationEntry) throw new Error('Service fixture requires a current location.');
  locationEntry.buildings.push({
    id: `building-test-${type}`,
    seed: `seed-test-${type}`,
    name: `Instalación de prueba ${type}`,
    type,
    description: 'Fixture de servicios de edificio.',
    condition: 100,
    era: 'reconstruccion',
    services,
  });
}

const shelterState = createInitialWorld('building-services-seed', createCharacter('Nara Voss', 'Cazador de Cicatrices', 'building-services-seed'));
const shelterLocation = shelterState.locations.find((entry) => entry.id === shelterState.currentLocationId);
assert(shelterLocation, 'shelter fixture needs its current location');
shelterLocation.buildings = [];
addServiceBuilding(shelterState, ['descanso', 'almacenamiento'], 'refugio');
shelterState.player.health = 1;
shelterState.player.stamina = 0;
const shelterWait = performAction(shelterState, { type: 'wait' });
const expectedShelterHealth = Math.min(shelterState.player.maxHealth, 1 + (shelterLocation.settlementId ? 4 : 2) + 4);
const expectedShelterStamina = Math.min(shelterState.player.maxStamina, 6 + 2 + 2);
assert(shelterWait.state.player.health === expectedShelterHealth && shelterWait.state.player.stamina === expectedShelterStamina, 'rest and storage services must raise waiting recovery by the documented amounts');
assert(shelterWait.narrative.includes('refugio acelera') && shelterWait.narrative.includes('almacenamiento seguro'), 'waiting must report the building services that applied');

const workshopBase = createInitialWorld('workshop-service-seed', createCharacter('Nara Voss', 'Cazador de Cicatrices', 'workshop-service-seed'));
const workshopLocation = workshopBase.locations.find((entry) => entry.id === workshopBase.currentLocationId);
if (workshopLocation) workshopLocation.buildings = [];
setCraftingMaterials(workshopBase, { metal: 10, circuito: 4, fibra: 6 });
const workshopWithout = performAction(structuredClone(workshopBase), { type: 'craft', recipeId: 'field_toolkit' });
const workshopState = structuredClone(workshopBase);
addServiceBuilding(workshopState, ['fabricación', 'reparación'], 'taller');
const workshopWith = performAction(workshopState, { type: 'craft', recipeId: 'field_toolkit' });
const kitWithoutWorkshop = workshopWithout.state.player.inventory.find((item) => item.subtype === 'herramienta_mantenimiento');
const kitWithWorkshop = workshopWith.state.player.inventory.find((item) => item.subtype === 'herramienta_mantenimiento');
assert(kitWithoutWorkshop && kitWithWorkshop, 'workshop crafting fixture must produce the toolkit');
assert(kitWithWorkshop.condition === Math.min(100, kitWithoutWorkshop.condition + 10) && workshopWith.narrative.includes('+10 de condición inicial'), 'workshop fabrication service must add 10 initial condition to crafted items');
const workshopRepairState = structuredClone(workshopWith.state);
workshopRepairState.player.equipped = {};
const workshopRepairTarget = workshopRepairState.player.inventory.find((item) => item.id === kitWithWorkshop.id);
assert(workshopRepairTarget, 'workshop repair fixture must retain the crafted item');
workshopRepairTarget.condition = 10;
const workshopRepair = performAction(workshopRepairState, { type: 'repair', itemId: workshopRepairTarget.id });
assert(workshopRepair.state.player.inventory.find((item) => item.id === workshopRepairTarget.id)?.condition === 60 && workshopRepair.narrative.includes('taller de reparación +15'), 'workshop repair service must add +15 to repair');

const modifyBase = createInitialWorld('field-modify-seed', createCharacter('Nara Voss', 'Cazador de Cicatrices', 'field-modify-seed'));
setCraftingMaterials(modifyBase, { metal: 6, circuito: 6, fibra: 2 });
modifyBase.unlockedRecipeIds = ['melee_knife'];
const knifeCraft = performAction(modifyBase, { type: 'craft', recipeId: 'melee_knife' });
const modifyFixture = performAction(knifeCraft.state, { type: 'craft', recipeId: 'weapon_mod' });
const modifyKnifeBase = modifyFixture.state.player.inventory.find((item) => item.subtype === 'cuchillo_cuerpo_a_cuerpo');
const modifyModule = modifyFixture.state.player.inventory.find((item) => item.subtype === 'modulo_arma');
assert(modifyKnifeBase && modifyModule, 'modify fixture must craft the target weapon and a weapon module');
const modifyWithModuleState = structuredClone(modifyFixture.state);
const modifyWithModule = performAction(modifyWithModuleState, { type: 'modify', itemId: modifyKnifeBase.id });
const moduleKnife = modifyWithModule.state.player.inventory.find((item) => item.id === modifyKnifeBase.id);
assert(moduleKnife, 'modified weapon must remain in inventory');
assert(moduleKnife.stats.daño === (modifyKnifeBase.stats.daño ?? 0) + 2 && moduleKnife.condition === Math.max(1, modifyKnifeBase.condition - 8) && moduleKnife.properties.includes('modificación de campo'), 'weapon module modification must add +2 damage, cost 8 condition and tag the item');
assert(!modifyWithModule.state.player.inventory.some((item) => item.subtype === 'modulo_arma') && modifyWithModule.narrative.includes('Consumes un módulo de arma'), 'modifying with a weapon module must consume the module');
const modifyCircuitState = structuredClone(modifyFixture.state);
modifyCircuitState.player.inventory = modifyCircuitState.player.inventory.filter((item) => item.subtype !== 'modulo_arma');
const circuitCountBefore = modifyCircuitState.player.inventory.filter((item) => item.subtype === 'circuito' || item.name === 'circuito').reduce((sum, item) => sum + item.quantity, 0);
const modifyWithCircuit = performAction(modifyCircuitState, { type: 'modify', itemId: modifyKnifeBase.id });
const circuitKnife = modifyWithCircuit.state.player.inventory.find((item) => item.id === modifyKnifeBase.id);
const circuitCountAfter = modifyWithCircuit.state.player.inventory.filter((item) => item.subtype === 'circuito' || item.name === 'circuito').reduce((sum, item) => sum + item.quantity, 0);
assert(circuitKnife?.stats.daño === (modifyKnifeBase.stats.daño ?? 0) + 1 && circuitCountAfter === circuitCountBefore - 1, 'modifying without a module must fall back to one circuit for a +1 improvement');

const blockedReverseState = createInitialWorld('expedition-reverse-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'expedition-reverse-seed'));
maximizeResearchChecks(blockedReverseState);
const blockedReverseTarget = blockedReverseState.player.inventory.find((item) => item.category === 'arma');
const blockedReverseScar = blockedReverseState.scars[0];
assert(blockedReverseTarget && blockedReverseScar, 'expedition reverse-engineering fixture needs a weapon and a Scar');
blockedReverseState.expedition = { scarId: blockedReverseScar.id, turns: 0, collected: [], discovered: [], extractionWindow: 8, apexAwakened: false };
const blockedReverseStart = performAction(blockedReverseState, { type: 'research', method: 'reverse_engineering', targetId: blockedReverseTarget.id });
assert(blockedReverseStart.state.tick === blockedReverseState.tick && blockedReverseStart.narrative.includes('banco de estudio exterior'), 'reverse engineering must be blocked when starting inside an expedition');
assert(blockedReverseStart.state.player.inventory.find((item) => item.id === blockedReverseTarget.id)?.quantity === blockedReverseTarget.quantity, 'blocked reverse engineering must not consume its source item');

const reverseActiveState = createInitialWorld('active-reverse-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'active-reverse-seed'));
maximizeResearchChecks(reverseActiveState);
const activeReverseTarget = reverseActiveState.player.inventory.find((item) => item.category === 'arma');
assert(activeReverseTarget, 'active reverse-engineering fixture needs a weapon');
const reverseStarted = performAction(reverseActiveState, { type: 'research', method: 'reverse_engineering', targetId: activeReverseTarget.id });
const activeReverseProject = reverseStarted.state.researchProjects[0];
assert(activeReverseProject, 'active reverse-engineering fixture must create a project');
const reverseActiveExpedition = structuredClone(reverseStarted.state);
const reverseActiveScar = reverseActiveExpedition.scars[0];
assert(reverseActiveScar, 'active reverse-engineering fixture needs a Scar');
reverseActiveExpedition.expedition = { scarId: reverseActiveScar.id, turns: 0, collected: [], discovered: [], extractionWindow: 8, apexAwakened: false };
const blockedReverseContinue = performAction(reverseActiveExpedition, { type: 'research', method: 'procedural', projectId: activeReverseProject.id });
assert(blockedReverseContinue.state.tick === reverseActiveExpedition.tick && blockedReverseContinue.narrative.includes('banco de estudio exterior'), 'continuing a reverse-engineering project must stay blocked inside an expedition even if the requested method differs');
const reverseExpeditionWorld = advanceTestHours(reverseActiveExpedition, 2);
const pausedReverseProject = reverseExpeditionWorld.researchProjects.find((project) => project.id === activeReverseProject.id);
assert(pausedReverseProject?.status === 'active' && pausedReverseProject.elapsedHours === activeReverseProject.elapsedHours, 'reverse-engineering projects must pause while an expedition is active');

const blockedTheftState = createInitialWorld('expedition-theft-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'expedition-theft-seed'));
const blockedTheftFaction = blockedTheftState.factions[0];
const blockedTheftScar = blockedTheftState.scars[0];
assert(blockedTheftFaction && blockedTheftScar, 'expedition theft fixture needs a faction and a Scar');
blockedTheftState.expedition = { scarId: blockedTheftScar.id, turns: 0, collected: [], discovered: [], extractionWindow: 8, apexAwakened: false };
const blockedTheftStart = performAction(blockedTheftState, { type: 'research', method: 'information_theft', targetId: blockedTheftFaction.id });
assert(blockedTheftStart.state.tick === blockedTheftState.tick && blockedTheftStart.narrative.includes('red exterior'), 'information theft must be blocked when starting inside an expedition');
const theftActiveState = createInitialWorld('active-theft-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'active-theft-seed'));
const activeTheftFaction = theftActiveState.factions[0];
assert(activeTheftFaction, 'active theft fixture needs a faction');
const theftStarted = performAction(theftActiveState, { type: 'research', method: 'information_theft', targetId: activeTheftFaction.id });
const activeTheftProject = theftStarted.state.researchProjects[0];
assert(activeTheftProject, 'active theft fixture must create a project');
const theftExpedition = structuredClone(theftStarted.state);
const theftExpeditionScar = theftExpedition.scars[0];
assert(theftExpeditionScar, 'active theft fixture needs a Scar');
theftExpedition.expedition = { scarId: theftExpeditionScar.id, turns: 0, collected: [], discovered: [], extractionWindow: 8, apexAwakened: false };
const blockedTheftContinue = performAction(theftExpedition, { type: 'research', method: 'reverse_engineering', projectId: activeTheftProject.id });
assert(blockedTheftContinue.state.tick === theftExpedition.tick && blockedTheftContinue.narrative.includes('red exterior'), 'continuing an information-theft project must stay blocked inside an expedition even if the requested method differs');
const theftExpeditionWorld = advanceTestHours(theftExpedition, 2);
const pausedTheftProject = theftExpeditionWorld.researchProjects.find((project) => project.id === activeTheftProject.id);
assert(pausedTheftProject?.status === 'active' && pausedTheftProject.elapsedHours === activeTheftProject.elapsedHours, 'information-theft projects must pause while an expedition is active');

let compromisedStart: GameState | undefined;
let compromisedProjectId = '';
let compromisedFactionId = '';
let compromisedRequiredHours = -1;
let compromisedNarrative = '';
for (let attempt = 0; attempt < 60 && !compromisedStart; attempt += 1) {
  const failureSeed = `theft-failure-seed-${attempt}`;
  const candidate = createInitialWorld(failureSeed, createCharacter('Nara Voss', 'Técnico de ruinas', failureSeed));
  candidate.player.attributes.reflejos = 0;
  candidate.player.attributes.ingenio = 0;
  for (const skill of candidate.player.skills) skill.rank = 0;
  const faction = candidate.factions[0];
  assert(faction, 'theft failure fixture needs a faction');
  const started = performAction(candidate, { type: 'research', method: 'information_theft', targetId: faction.id });
  const project = started.state.researchProjects[0];
  if (project?.compromised) {
    compromisedStart = started.state;
    compromisedProjectId = project.id;
    compromisedFactionId = faction.id;
    compromisedRequiredHours = project.requiredHours;
    compromisedNarrative = started.narrative;
  }
}
assert(compromisedStart && compromisedProjectId && compromisedRequiredHours >= 1, 'an exposed information-theft preparation must mark the project compromised at start');
assert(compromisedNarrative.includes('rastro') && compromisedNarrative.includes('2 puntos'), 'an exposed information-theft start must warn about the reputation penalty on completion');
compromisedStart.player.factionStanding[compromisedFactionId] = 10;
const theftBeforeCompletion = advanceTestHours(compromisedStart, compromisedRequiredHours - 1);
const theftBeforeProject = theftBeforeCompletion.researchProjects.find((project) => project.id === compromisedProjectId);
assert(theftBeforeProject?.status === 'active' && theftBeforeProject.elapsedHours === compromisedRequiredHours - 1 && (theftBeforeCompletion.player.factionStanding[compromisedFactionId] ?? 0) === 10, 'compromised information theft must not penalize standing before its completion hour');
const theftCompletionOutcome = advanceProductionWorld(theftBeforeCompletion);
const completedTheft = theftCompletionOutcome.state;
const theftCompletedProject = completedTheft.researchProjects.find((project) => project.id === compromisedProjectId);
assert(theftCompletedProject?.status === 'completed' && theftCompletedProject.elapsedHours === compromisedRequiredHours, 'compromised information theft must complete on its final world hour');
assert((completedTheft.player.factionStanding[compromisedFactionId] ?? 0) === 8, 'a compromised information-theft completion must cost 2 faction reputation');
assert(theftCompletionOutcome.events.some((event) => event.title.startsWith('Planos desbloqueados · ') && event.description.includes('reputación cae a 8')), 'compromised theft completion must emit an event recording the reputation loss');
assert(completedTheft.unlockedRecipeIds.includes(getResearchRecipeIdFromBlueprint(theftCompletedProject.blueprintId)!), 'compromised information theft must still unlock its generated plan on completion');

const researchSaveRecipeId = 'survey_kit';
const researchSaveBlueprintId = getBlueprintIdForRecipe(researchSaveRecipeId);
assert(researchSaveBlueprintId, 'research save fixture needs a catalogue blueprint id');
const researchSaveBase = structuredClone(state);
researchSaveBase.researchProjects = [{
  id: 'research-project-fixture',
  seed: 'research-project-seed',
  method: 'procedural',
  domain: 'herramientas',
  blueprintId: researchSaveBlueprintId,
  title: 'Instrumentación de campo',
  description: 'Fixture de persistencia de investigación.',
  elapsedHours: 0,
  requiredHours: 2,
  status: 'active',
  createdAtTick: 0,
}];
researchSaveBase.unlockedRecipeIds = [];
assert(migrateGameState(structuredClone(researchSaveBase)).researchProjects.length === 1, 'valid timed research projects must survive save validation');
function assertResearchSaveRejected(mutate: (save: GameState) => void, label: string): void {
  const candidate = structuredClone(researchSaveBase);
  mutate(candidate);
  let rejected = false;
  try {
    migrateGameState(candidate);
  } catch {
    rejected = true;
  }
  assert(rejected, `save validation must reject ${label}`);
}
const unknownRecipeSave = structuredClone(researchSaveBase);
unknownRecipeSave.unlockedRecipeIds = ['not_a_real_recipe'];
let unknownRecipeRejected = false;
try {
  migrateGameState(unknownRecipeSave);
} catch {
  unknownRecipeRejected = true;
}
assert(unknownRecipeRejected, 'save validation must reject unknown unlocked recipe IDs');
const duplicateRecipeSave = structuredClone(researchSaveBase);
duplicateRecipeSave.unlockedRecipeIds = ['field_patch', 'field_patch'];
assert(migrateGameState(duplicateRecipeSave).unlockedRecipeIds.length === 1, 'save validation must deduplicate repeated unlocked recipe IDs');
assertResearchSaveRejected((save) => { (save.researchProjects[0] as unknown as Record<string, unknown>).blueprintId = 'research-unknown'; }, 'research projects with unknown blueprints');
assertResearchSaveRejected((save) => { (save.researchProjects[0] as unknown as Record<string, unknown>).domain = 'medicina'; }, 'research projects whose domain does not match their blueprint');
assertResearchSaveRejected((save) => { (save.researchProjects[0] as unknown as Record<string, unknown>).method = 'telepatia'; }, 'research projects with unknown methods');
assertResearchSaveRejected((save) => { (save.researchProjects[0] as unknown as Record<string, unknown>).compromised = true; }, 'compromised flags on non-theft projects');
assertResearchSaveRejected((save) => { save.researchProjects.push({ ...save.researchProjects[0]!, id: 'second-project-same-blueprint' }); }, 'duplicate active projects for the same blueprint');
assertResearchSaveRejected((save) => { save.researchProjects.push({ ...save.researchProjects[0]! }); }, 'duplicate research project IDs');
assertResearchSaveRejected((save) => { save.researchProjects[0]!.elapsedHours = 2; }, 'active research projects already at their required hours');
assertResearchSaveRejected((save) => { save.researchProjects[0]!.elapsedHours = -1; }, 'research projects with negative elapsed hours');
assertResearchSaveRejected((save) => {
  const project = save.researchProjects[0]!;
  project.status = 'completed';
  project.elapsedHours = project.requiredHours;
  project.completedAtTick = 1;
  save.unlockedRecipeIds = [];
}, 'completed research projects without their unlocked plans');
assertResearchSaveRejected((save) => {
  const project = save.researchProjects[0]!;
  project.status = 'completed';
  project.elapsedHours = project.requiredHours - 1;
  project.completedAtTick = 1;
  save.unlockedRecipeIds = [...getBlueprintRecipeIds(researchSaveBlueprintId)];
}, 'completed research projects with incomplete required hours');
const completeResearchSave = structuredClone(researchSaveBase);
completeResearchSave.researchProjects[0]!.status = 'completed';
completeResearchSave.researchProjects[0]!.elapsedHours = completeResearchSave.researchProjects[0]!.requiredHours;
completeResearchSave.researchProjects[0]!.completedAtTick = 1;
completeResearchSave.unlockedRecipeIds = [...getBlueprintRecipeIds(researchSaveBlueprintId)];
assert(migrateGameState(completeResearchSave).researchProjects[0]?.status === 'completed', 'completed research projects with all plans unlocked and hours elapsed must pass validation');
const legacyActiveSave = structuredClone(state);
legacyActiveSave.schemaVersion = GAME_SCHEMA_VERSION - 1;
legacyActiveSave.researchProjects = [{
  id: 'legacy-research-tools-active',
  seed: 'legacy-seed',
  method: 'procedural',
  domain: 'herramientas',
  blueprintId: 'research-tools',
  title: 'Ingeniería de campo',
  description: 'Proyecto legado activo.',
  progress: 1,
  requiredProgress: 4,
  status: 'active',
  createdAtTick: 0,
}];
legacyActiveSave.unlockedRecipeIds = [];
const migratedLegacyActive = migrateGameState(legacyActiveSave);
assert(migratedLegacyActive.schemaVersion === GAME_SCHEMA_VERSION && migratedLegacyActive.researchProjects.length === getLegacyResearchRecipeIds('research-tools').length, 'legacy domain projects must migrate into one timed project per recipe');
assert(migratedLegacyActive.researchProjects.every((project) => project.blueprintId.startsWith('research-') && project.blueprintId !== 'research-tools' && project.status === 'active' && project.requiredHours >= 1 && project.elapsedHours >= 0 && project.elapsedHours < project.requiredHours && project.progress === undefined && project.requiredProgress === undefined), 'migrated active legacy projects must use hour fields and per-recipe blueprints');
assert(migratedLegacyActive.unlockedRecipeIds.length === 0, 'migrating an active legacy project must not unlock its plans early');
const legacyCompletedSave = structuredClone(state);
legacyCompletedSave.schemaVersion = GAME_SCHEMA_VERSION - 1;
legacyCompletedSave.researchProjects = [{
  id: 'legacy-research-tools-completed',
  seed: 'legacy-seed',
  method: 'procedural',
  domain: 'herramientas',
  blueprintId: 'research-tools',
  title: 'Ingeniería de campo',
  description: 'Proyecto legado completado.',
  progress: 4,
  requiredProgress: 4,
  status: 'completed',
  createdAtTick: 0,
  completedAtTick: 1,
}];
legacyCompletedSave.unlockedRecipeIds = ['survey_kit'];
const migratedLegacyCompleted = migrateGameState(legacyCompletedSave);
assert(migratedLegacyCompleted.researchProjects.length > 1 && migratedLegacyCompleted.researchProjects.every((project) => project.status === 'completed' && project.elapsedHours === project.requiredHours && project.completedAtTick !== undefined), 'completed legacy research must migrate into completed per-recipe timed projects');
assert(getLegacyResearchRecipeIds('research-tools').every((recipeId) => migratedLegacyCompleted.unlockedRecipeIds.includes(recipeId)), 'older completed research projects must backfill newly catalogued fabrication plans');

assert(WORLD_THEMES.length >= 6 && new Set(WORLD_THEMES.map((theme) => theme.id)).size === WORLD_THEMES.length, 'the multiverse catalog must offer distinct playable themes');
assert(WORLD_THEMES.every((theme) => theme.id === DEFAULT_WORLD_THEME_ID || (theme.environments.length > 0 && theme.creatureOrigins.length > 0 && theme.factionKinds.length > 0 && theme.regionNames.length > 0 && theme.factionNames.length > 0 && theme.scarNames.length > 0 && /^#[0-9a-fA-F]{6}$/.test(theme.accent) && /^#[0-9a-fA-F]{6}$/.test(theme.accentAlt) && professions.every((profession) => typeof worldProfessionLabel(theme, profession) === 'string') && theme.openingLine('Nara', 'Puerto', 'Umbral').includes('Nara'))), 'every theme must define coherent generation pools, accents, labels and an opening line');
assert(WORLD_THEMES.every((theme) => isWorldThemeId(theme.id)) && !isWorldThemeId('unknown_theme'), 'theme validation must match the catalog exactly');
const multiverseSeed = 'multiverse-smoke-773';
const canonCharacter = () => createCharacter('Nara Voss', 'Cazador de Cicatrices', multiverseSeed);
const canonWorld = createInitialWorld(multiverseSeed, canonCharacter());
assert(canonWorld.themeId === DEFAULT_WORLD_THEME_ID && JSON.stringify(canonWorld) === JSON.stringify(createInitialWorld(multiverseSeed, canonCharacter(), { themeId: DEFAULT_WORLD_THEME_ID })), 'default-theme generation and seeds must remain byte-for-byte unchanged');
const themedWorlds = WORLD_THEMES.filter((theme) => theme.id !== DEFAULT_WORLD_THEME_ID).map((theme) => createInitialWorld(multiverseSeed, canonCharacter(), { themeId: theme.id, worldName: `Mundo ${theme.name}` }));
assert(new Set(themedWorlds.map((world) => world.scars[0]?.name)).size === themedWorlds.length, 'each theme must generate its own named portal');
for (const [index, world] of themedWorlds.entries()) {
  const theme = WORLD_THEMES.filter((entry) => entry.id !== DEFAULT_WORLD_THEME_ID)[index]!;
  assert(world.themeId === theme.id && world.worldName === `Mundo ${theme.name}`, 'themed creation must persist themeId and worldName');
  assert(theme.scarNames.includes(world.scars[0]?.name ?? '') && theme.dimensionNames.includes(world.scars[0]?.dimension ?? ''), 'themed Scar names and dimensions must come from the selected theme');
  assert(world.journal[0]?.text.includes(theme.terms.scar), 'the opening journal line must adopt the theme vocabulary');
  assert(JSON.stringify(world) === JSON.stringify(createInitialWorld(multiverseSeed, canonCharacter(), { themeId: theme.id, worldName: `Mundo ${theme.name}` })), 'themed world generation must stay deterministic for a fixed seed');
  assert(world.creatures.every((creature) => theme.creatureOrigins.includes(creature.origin ?? 'original')), 'themed fauna origins must respect the selected theme');
  assert(world.locations.every((location) => theme.environments.includes(location.environment)), 'themed locations must use the environments available to that theme');
  const migrated = migrateGameState(JSON.parse(JSON.stringify(world)));
  assert(migrated.themeId === theme.id && migrated.worldName === world.worldName && migrated.schemaVersion === GAME_SCHEMA_VERSION, 'themed saves must survive migration and validation');
  const split = splitGameState(migrated, migrated.currentLocationId);
  const composed = composeGameState(split.world, split.character, split.chunks);
  assert(composed.themeId === theme.id && composed.worldName === migrated.worldName, 'shared-world state splitting must preserve themeId and worldName');
}
const legacyThemeSave = structuredClone(canonWorld) as unknown as Record<string, unknown>;
legacyThemeSave.schemaVersion = GAME_SCHEMA_VERSION - 1;
delete legacyThemeSave.themeId;
delete legacyThemeSave.worldName;
const upgradedLegacyTheme = migrateGameState(legacyThemeSave);
assert(upgradedLegacyTheme.themeId === DEFAULT_WORLD_THEME_ID && upgradedLegacyTheme.schemaVersion === GAME_SCHEMA_VERSION, 'v10 saves must default to the canonical theme on upgrade to v11');
const invalidThemeSave = structuredClone(canonWorld);
invalidThemeSave.themeId = 'unknown_theme' as GameState['themeId'];
let invalidThemeRejected = false;
try { migrateGameState(invalidThemeSave); } catch { invalidThemeRejected = true; }
assert(invalidThemeRejected, 'save validation must reject unknown theme IDs');
const longWorldNameSave = structuredClone(canonWorld);
longWorldNameSave.worldName = 'M'.repeat(65);
let longWorldNameRejected = false;
try { migrateGameState(longWorldNameSave); } catch { longWorldNameRejected = true; }
assert(longWorldNameRejected, 'save validation must reject world names longer than 64 characters');
assert(getWorldTheme(undefined).id === DEFAULT_WORLD_THEME_ID, 'missing theme IDs must resolve to the canonical default theme');

// --- Base y puestos (v13) ---
const baseWorld = createInitialWorld('base-smoke-seed', canonCharacter());
const baseLocation = baseWorld.locations.find((entry) => entry.id === baseWorld.currentLocationId)!;
assert(baseLocation, 'the base smoke world needs a current location');

// setHomeBase establece la ubicación actual como base principal
const baseSetBase = performAction(baseWorld, { type: 'setHomeBase', locationId: baseLocation.id });
assert(baseSetBase.state.homeBaseId === baseLocation.id, 'setHomeBase must record the home base location');
assert(baseSetBase.state.outposts?.includes(baseLocation.id), 'setting a home base must also register it as an outpost');

// travelToHomeBase mueve al jugador a la base
const baseTravel = performAction(baseSetBase.state, { type: 'travelToHomeBase' });
assert(baseTravel.state.currentLocationId === baseLocation.id, 'travelToHomeBase must move the player to the home base');

// claimOutpost reclama una ubicación archivada como puesto avanzado y la restaura al viajar
const baseOutpostFixture = scoutFrontier(structuredClone(baseSetBase.state));
const outpostLocation = baseOutpostFixture.chunkStates?.[0]?.locations[0];
assert(outpostLocation, 'base fixture needs a scouted archived destination');
const travelToOutpost = performAction(baseOutpostFixture, { type: 'travel', locationId: outpostLocation.id });
assert(travelToOutpost.state.currentLocationId === outpostLocation.id && travelToOutpost.state.chunkStates?.some((chunk) => chunk.locations.some((location) => location.id === baseLocation.id)), 'traveling to a scouted outpost must restore its chunk and archive the home chunk');
const baseClaimOutpost = performAction(travelToOutpost.state, { type: 'claimOutpost', locationId: outpostLocation.id });
assert(baseClaimOutpost.state.outposts?.includes(outpostLocation.id), 'claimOutpost must register the location as an outpost');
assert(!baseClaimOutpost.state.outposts?.includes(baseLocation.id) || baseClaimOutpost.state.homeBaseId === baseLocation.id, 'claimOutpost must not overwrite the home base');
const managedArchivedOutpost = performAction(baseClaimOutpost.state, { type: 'manageOutpost', locationId: outpostLocation.id });
assert(managedArchivedOutpost.heading !== 'Acción bloqueada' && managedArchivedOutpost.heading !== 'Orden inválida', 'manageOutpost must resolve outposts in the active restored chunk');
const returnedHome = performAction(baseClaimOutpost.state, { type: 'travelToHomeBase' });
assert(returnedHome.state.currentLocationId === baseLocation.id && returnedHome.state.loadedChunkIds?.[0] === baseLocation.chunkId && returnedHome.state.chunkStates?.some((chunk) => chunk.id === outpostLocation.chunkId), 'travelToHomeBase must archive the outpost chunk and restore the archived home chunk');

// travelToHomeBase sin base establecida falla
const noBaseWorld = createInitialWorld('no-base-seed', canonCharacter());
const noBaseResult = performAction(noBaseWorld, { type: 'travelToHomeBase' });
assert(noBaseResult.heading === 'Acción bloqueada' || noBaseResult.heading === 'Orden inválida', 'travelToHomeBase without a base must be blocked');

// claimOutpost desde una ubicación que ya es base principal falla
const claimHomeAsOutpost = performAction(baseSetBase.state, { type: 'claimOutpost', locationId: baseLocation.id });
assert(claimHomeAsOutpost.heading === 'Acción bloqueada' || claimHomeAsOutpost.heading === 'Orden inválida', 'claiming the home base as an outpost must be blocked');

// resolveCommand para base y puestos
const resolveSetBase = resolveCommand(baseWorld, 'establecer base');
assert(resolveSetBase.type === 'setHomeBase' && resolveSetBase.locationId === baseLocation.id, 'resolveCommand must resolve "establecer base" to setHomeBase');

// Para probar "viajar a base" necesitamos un estado con homeBaseId establecido directamente
const stateWithBase = structuredClone(baseWorld);
stateWithBase.homeBaseId = baseLocation.id;
const resolveTravelBase = resolveCommand(stateWithBase, 'viajar a base');
assert(resolveTravelBase.type === 'travelToHomeBase', 'resolveCommand must resolve "viajar a base" to travelToHomeBase');

const resolveClaimOutpost = resolveCommand(baseWorld, 'reclamar puesto');
assert(resolveClaimOutpost.type === 'claimOutpost' && resolveClaimOutpost.locationId === baseLocation.id, 'resolveCommand must resolve "reclamar puesto" to claimOutpost');

// useVehicle sin edificio válido falla
const useVehicleNoBuilding = performAction(baseWorld, { type: 'useVehicle', targetId: 'edificio-inexistente' });
assert(useVehicleNoBuilding.heading === 'Acción bloqueada' || useVehicleNoBuilding.heading === 'Orden inválida', 'useVehicle with an invalid building id must be blocked');

// repairVehicle sin suficiente metal falla
const repairNoMetal = performAction(baseWorld, { type: 'repairVehicle', targetId: baseLocation.id });
assert(repairNoMetal.heading === 'Acción bloqueada' || repairNoMetal.heading === 'Orden inválida', 'repairVehicle without enough metal must be blocked');

// recyclePlace sin edificio válido falla
const recycleNoBuilding = performAction(baseWorld, { type: 'recyclePlace', targetId: 'edificio-inexistente' });
assert(recycleNoBuilding.heading === 'Acción bloqueada' || recycleNoBuilding.heading === 'Orden inválida', 'recyclePlace with an invalid building id must be blocked');

// Migración v12→v13 preserva homeBaseId y outposts
const baseWorldV12 = structuredClone(baseSetBase.state) as unknown as Record<string, unknown>;
baseWorldV12.schemaVersion = GAME_SCHEMA_VERSION - 1;
const migratedBase = migrateGameState(baseWorldV12);
assert(migratedBase.homeBaseId === baseLocation.id, 'migration v12→v13 must preserve homeBaseId');
assert(Array.isArray(migratedBase.outposts) && migratedBase.outposts.includes(baseLocation.id), 'migration v12→v13 must preserve outposts');

// --- Plano local: cableado de acciones, objetivos y semántica de edificios/vehículos ---
const lmapWorld = createInitialWorld('local-map-wiring-seed', canonCharacter());
const lmapLocation = lmapWorld.locations.find((entry) => entry.id === lmapWorld.currentLocationId)!;
assert(lmapLocation, 'el mundo de prueba del plano local necesita una ubicación actual');
const lmapPlaces = getLocalPlaces(lmapWorld);
assert(lmapPlaces.length > 0, 'getLocalPlaces debe devolver lugares del sector actual');
assert(JSON.stringify(getLocalPlaces(lmapWorld)) === JSON.stringify(lmapPlaces), 'getLocalPlaces debe ser determinista para un estado fijo');

// Las acciones usan IDs planos (sin prefijo de edificio) y declaran targetId cuando apuntan a un edificio.
for (const place of lmapPlaces) {
  for (const action of place.actions) {
    assert(!/^(use|repair|appropriate|investigate|recycle|travel):/.test(action.id), `La acción ${action.id} de ${place.name} no debe usar ID con prefijo de edificio`);
    assert(!action.id.includes(':'), `El ID de acción ${action.id} de ${place.name} debe ser plano`);
  }
}

// Las acciones activas de edificio apuntan a un edificio real de la ubicación actual.
const lmapBuildingPlaces = lmapPlaces.filter((place) => place.id.includes(':building:'));
for (const place of lmapBuildingPlaces) {
  for (const action of place.actions.filter((entry) => !entry.disabled)) {
    assert(typeof action.targetId === 'string' && lmapLocation.buildings.some((building) => building.id === action.targetId), `La acción ${action.id} de ${place.name} debe apuntar a un edificio del sector actual`);
  }
}

// El núcleo expone establecer base / reclamar puesto sin targetId de edificio.
const lmapNucleo = lmapPlaces.find((place) => place.kind === 'nucleo');
assert(lmapNucleo, 'el plano local debe incluir el núcleo');
assert(lmapNucleo.actions.some((action) => action.id === 'setHomeBase'), 'el núcleo debe ofrecer establecer base');

// Los puntos cívicos sin edificio objetivo deshabilitan las acciones que lo requieren y explican por qué;
// la investigación de campo no necesita edificio y queda habilitada sobre el propio punto.
for (const place of lmapPlaces.filter((entry) => entry.id.includes(':spot:'))) {
  for (const action of place.actions) {
    if (['use', 'repair', 'appropriate', 'recycle', 'travel'].includes(action.actionType)) {
      assert(action.disabled === true && typeof action.disabledReason === 'string' && action.disabledReason.length > 0, `La acción ${action.id} del punto cívico ${place.name} debe estar deshabilitada con motivo`);
    }
    if (action.actionType === 'investigate') {
      assert(!action.disabled && !action.targetId, `La acción ${action.id} del punto cívico ${place.name} debe habilitar investigación de campo sin edificio objetivo`);
    }
  }
}

// --- Vehículos / lugares: uso, reparación, apropiación, investigación, reciclaje ---
const vhWorld = createInitialWorld('vehicle-wiring-seed', canonCharacter());
const vhLocation = vhWorld.locations.find((entry) => entry.id === vhWorld.currentLocationId)!;
const vhTarget = vhLocation.buildings[0];
assert(vhTarget, 'el mundo de prueba de vehículos necesita un edificio en la ubicación actual');

// useVehicle funciona sobre un edificio del sector actual y falla con un id inexistente o de otra ubicación.
const vhUseOk = performAction(vhWorld, { type: 'useVehicle', targetId: vhTarget.id });
assert(vhUseOk.heading !== 'Acción bloqueada' && vhUseOk.heading !== 'Orden inválida', 'useVehicle debe funcionar sobre un edificio del sector actual');
const vhUseBad = performAction(vhWorld, { type: 'useVehicle', targetId: 'edificio-inexistente' });
assert(vhUseBad.heading === 'Acción bloqueada' || vhUseBad.heading === 'Orden inválida', 'useVehicle con id inexistente debe bloquearse');
const vhScoutedWorld = scoutFrontier(structuredClone(vhWorld));
const vhOtherBuilding = vhScoutedWorld.chunkStates?.[0]?.locations[0]?.buildings[0];
assert(vhOtherBuilding, 'el fixture de vehículos necesita un edificio en un chunk archivado');
const vhUseOther = performAction(vhScoutedWorld, { type: 'useVehicle', targetId: vhOtherBuilding.id });
assert(vhUseOther.heading === 'Acción bloqueada' || vhUseOther.heading === 'Orden inválida', 'useVehicle no debe alcanzar edificios de un chunk archivado ni de otra localización');

// repairVehicle consume 2 de metal y mejora la condición, acotada a 100.
const vhRepairWorld = createInitialWorld('vehicle-repair-seed', canonCharacter());
setCraftingMaterials(vhRepairWorld, { metal: 5 });
const vhRepairLocation = vhRepairWorld.locations.find((entry) => entry.id === vhRepairWorld.currentLocationId)!;
const vhRepairTarget = vhRepairLocation.buildings[0];
assert(vhRepairTarget, 'el mundo de reparación necesita un edificio');
const vhConditionBefore = vhRepairTarget.condition;
const vhRepairOk = performAction(vhRepairWorld, { type: 'repairVehicle', targetId: vhRepairTarget.id });
assert(vhRepairOk.heading !== 'Acción bloqueada' && vhRepairOk.heading !== 'Orden inválida', 'repairVehicle debe funcionar con suficiente metal');
const vhRepairState = vhRepairOk.state;
const vhRepairedBuilding = vhRepairState.locations.find((entry) => entry.id === vhRepairState.currentLocationId)!.buildings.find((building) => building.id === vhRepairTarget.id)!;
assert(vhRepairedBuilding.condition > vhConditionBefore && vhRepairedBuilding.condition <= 100, 'repairVehicle debe mejorar la condición sin superar 100');
assert(getCraftingMaterialCount(vhRepairState.player.inventory, 'metal') === 3, 'repairVehicle debe consumir exactamente 2 de metal');

// repairVehicle sin metal suficiente se bloquea y no muta la condición.
const vhNoMetalWorld = createInitialWorld('vehicle-repair-seed', canonCharacter());
setCraftingMaterials(vhNoMetalWorld, { metal: 1 });
const vhNoMetalLocation = vhNoMetalWorld.locations.find((entry) => entry.id === vhNoMetalWorld.currentLocationId)!;
const vhNoMetalTarget = vhNoMetalLocation.buildings[0]!;
const vhNoMetalBefore = vhNoMetalTarget.condition;
const vhRepairBlocked = performAction(vhNoMetalWorld, { type: 'repairVehicle', targetId: vhNoMetalTarget.id });
assert(vhRepairBlocked.heading === 'Acción bloqueada' || vhRepairBlocked.heading === 'Orden inválida', 'repairVehicle sin metal suficiente debe bloquearse');
assert(vhNoMetalTarget.condition === vhNoMetalBefore, 'repairVehicle bloqueado no debe mutar la condición');
assert(getCraftingMaterialCount(vhNoMetalWorld.player.inventory, 'metal') === 1, 'repairVehicle bloqueado no debe consumir metal');

// appropriateVehicle registra ownerId al tener éxito y no permite apropiar dos veces.
const vhAppropriateWorld = createInitialWorld('vehicle-wiring-seed', canonCharacter());
const vhAppropriateTarget = vhAppropriateWorld.locations.find((entry) => entry.id === vhAppropriateWorld.currentLocationId)!.buildings[0]!;
const vhAppropriateOutcome = performAction(vhAppropriateWorld, { type: 'appropriateVehicle', targetId: vhAppropriateTarget.id });
assert(vhAppropriateOutcome.heading !== 'Orden inválida', 'appropriateVehicle sobre un edificio válido no debe devolver orden inválida');
const vhAppropriateState = vhAppropriateOutcome.state;
const vhAppropriatedBuilding = vhAppropriateState.locations.find((entry) => entry.id === vhAppropriateState.currentLocationId)!.buildings.find((building) => building.id === vhAppropriateTarget.id)!;
if (vhAppropriatedBuilding.ownerId) {
  assert(vhAppropriatedBuilding.ownerId === vhAppropriateState.player.id, 'appropriateVehicle exitoso debe registrar ownerId del jugador');
  const vhAppropriateAgain = performAction(vhAppropriateState, { type: 'appropriateVehicle', targetId: vhAppropriateTarget.id });
  assert(vhAppropriateAgain.heading === 'Acción bloqueada' || vhAppropriateAgain.heading === 'Orden inválida', 'no se puede apropiar dos veces del mismo edificio');
}

// investigatePlace concede experiencia al tener éxito y no busca edificios fuera del sector.
const vhInvestigateWorld = createInitialWorld('vehicle-wiring-seed', canonCharacter());
const vhInvestigateTarget = vhInvestigateWorld.locations.find((entry) => entry.id === vhInvestigateWorld.currentLocationId)!.buildings[0]!;
const vhInvestigateOutcome = performAction(vhInvestigateWorld, { type: 'investigatePlace', targetId: vhInvestigateTarget.id });
assert(vhInvestigateOutcome.heading !== 'Orden inválida', 'investigatePlace sobre un edificio válido no debe devolver orden inválida');
const vhInvestigateBad = performAction(vhInvestigateWorld, { type: 'investigatePlace', targetId: 'edificio-inexistente' });
assert(vhInvestigateBad.heading === 'Acción bloqueada' || vhInvestigateBad.heading === 'Orden inválida', 'investigatePlace con id inexistente debe bloquearse');

// recyclePlace entrega recursos y remueve el edificio (efecto acotado, no infinito).
const vhRecycleWorld = createInitialWorld('vehicle-wiring-seed', canonCharacter());
const vhRecycleTarget = vhRecycleWorld.locations.find((entry) => entry.id === vhRecycleWorld.currentLocationId)!.buildings[0]!;
const vhRecycleOutcome = performAction(vhRecycleWorld, { type: 'recyclePlace', targetId: vhRecycleTarget.id });
assert(vhRecycleOutcome.heading !== 'Acción bloqueada' && vhRecycleOutcome.heading !== 'Orden inválida', 'recyclePlace debe funcionar sobre un edificio del sector');
const vhRecycleState = vhRecycleOutcome.state;
const vhRecycledLocation = vhRecycleState.locations.find((entry) => entry.id === vhRecycleState.currentLocationId)!;
assert(!vhRecycledLocation.buildings.some((building) => building.id === vhRecycleTarget.id), 'recyclePlace debe remover el edificio reciclado');
const vhRecycleAgain = performAction(vhRecycleState, { type: 'recyclePlace', targetId: vhRecycleTarget.id });
assert(vhRecycleAgain.heading === 'Acción bloqueada' || vhRecycleAgain.heading === 'Orden inválida', 'reciclar un edificio ya removido debe bloquearse');
const vhRecycleBad = performAction(vhRecycleWorld, { type: 'recyclePlace', targetId: 'edificio-inexistente' });
assert(vhRecycleBad.heading === 'Acción bloqueada' || vhRecycleBad.heading === 'Orden inválida', 'recyclePlace con id inexistente debe bloquearse');

// Las acciones inválidas no mutan el estado de entrada (no hay efectos laterales).
const vhBeforeInvalid = JSON.stringify(vhWorld);
performAction(vhWorld, { type: 'useVehicle', targetId: 'no-existe' });
performAction(vhWorld, { type: 'repairVehicle', targetId: vhTarget.id });
performAction(vhWorld, { type: 'investigatePlace', targetId: vhOtherBuilding?.id ?? 'no-existe' });
assert(JSON.stringify(vhWorld) === vhBeforeInvalid, 'las acciones inválidas no deben mutar el estado de entrada');

// Persistencia: ownerId de edificios apropiados sobrevive a la migración/validación estricta.
const vhOwnedWorld = structuredClone(vhAppropriateWorld);
vhOwnedWorld.locations.find((entry) => entry.id === vhOwnedWorld.currentLocationId)!.buildings[0]!.ownerId = vhOwnedWorld.player.id;
const vhMigratedOwned = migrateGameState(JSON.parse(JSON.stringify(vhOwnedWorld)));
const vhMigratedOwnedBuilding = vhMigratedOwned.locations.find((entry) => entry.id === vhMigratedOwned.currentLocationId)!.buildings[0]!;
assert(vhMigratedOwnedBuilding.ownerId === vhOwnedWorld.player.id, 'ownerId del edificio debe sobrevivir a la migración y validación');
const vhBadOwnedSave = structuredClone(vhOwnedWorld);
(vhBadOwnedSave.locations.find((entry) => entry.id === vhBadOwnedSave.currentLocationId)!.buildings[0] as unknown as Record<string, unknown>).ownerId = 42;
let vhBadOwnerRejected = false;
try { migrateGameState(vhBadOwnedSave); } catch { vhBadOwnerRejected = true; }
assert(vhBadOwnerRejected, 'la validación estricta debe rechazar un ownerId no textual');

// Las acciones de vehículo se bloquean durante una expedición.
const vhExpeditionWorld = createInitialWorld('vehicle-wiring-seed', canonCharacter());
const vhExpeditionTarget = vhExpeditionWorld.locations.find((entry) => entry.id === vhExpeditionWorld.currentLocationId)!.buildings[0]!;
vhExpeditionWorld.expedition = { scarId: 'scar-test', turns: 0, collected: [], discovered: [], extractionWindow: 2, apexAwakened: false };
const vhUseInExpedition = performAction(vhExpeditionWorld, { type: 'useVehicle', targetId: vhExpeditionTarget.id });
assert(vhUseInExpedition.heading === 'Acción bloqueada' || vhUseInExpedition.heading === 'Orden inválida', 'useVehicle debe bloquearse durante una expedición');

// resolveCommand: los comandos de nave/lugar apuntan a un edificio real del sector actual.
const vhCmdWorld = createInitialWorld('vehicle-wiring-seed', canonCharacter());
const vhCmdLocation = vhCmdWorld.locations.find((entry) => entry.id === vhCmdWorld.currentLocationId)!;
const vhShipTemplate = vhCmdLocation.buildings[0]!;
const vhShipBuilding = { ...structuredClone(vhShipTemplate), id: 'building-test-ship', name: 'Nave de prueba', type: 'nave de carga' };
vhCmdLocation.buildings.push(vhShipBuilding);
const vhCmdUse = resolveCommand(vhCmdWorld, 'usar nave');
assert(vhCmdUse.type === 'useVehicle' && vhCmdUse.targetId === vhShipBuilding.id, 'resolveCommand debe resolver "usar nave" al edificio-nave del sector');
const vhCmdRepair = resolveCommand(vhCmdWorld, 'reparar nave');
assert(vhCmdRepair.type === 'repairVehicle' && vhCmdRepair.targetId === vhShipBuilding.id, 'resolveCommand debe resolver "reparar nave" al edificio-nave del sector');
const vhCmdAppropriate = resolveCommand(vhCmdWorld, 'apropiar nave');
assert(vhCmdAppropriate.type === 'appropriateVehicle' && vhCmdAppropriate.targetId === vhShipBuilding.id, 'resolveCommand debe resolver "apropiar nave" al edificio-nave del sector');
const vhCmdInvestigate = resolveCommand(vhCmdWorld, 'investigar lugar');
assert(vhCmdInvestigate.type === 'investigatePlace' && vhCmdInvestigate.targetId === vhShipBuilding.id, 'resolveCommand debe resolver "investigar lugar" a un edificio objetivo, no a una ubicación');
const vhCmdRecycle = resolveCommand(vhCmdWorld, 'reciclar lugar');
assert(vhCmdRecycle.type === 'recyclePlace' && vhCmdRecycle.targetId === vhShipBuilding.id, 'resolveCommand debe resolver "reciclar lugar" a un edificio objetivo, no a una ubicación');

// Un edificio que solo se llama "Nave ..." pero cuyo tipo no es una nave no habilita comandos de vehículo.
const vhFalseShipWorld = createInitialWorld('vehicle-wiring-seed', canonCharacter());
const vhFalseShipLocation = vhFalseShipWorld.locations.find((entry) => entry.id === vhFalseShipWorld.currentLocationId)!;
vhFalseShipLocation.buildings = [{ ...structuredClone(vhShipTemplate), id: 'building-fake-ship', name: 'Nave Cero', type: 'archivo de cableado' }];
const vhFalseShipUse = resolveCommand(vhFalseShipWorld, 'usar nave');
assert(vhFalseShipUse.type !== 'useVehicle', 'un edificio llamado "Nave ..." sin tipo de nave no debe resolverse como vehículo');

// Nexo: estadística mental única, capacidad de vínculos y métodos de entrenamiento de atributos.
const attributeWorld = createInitialWorld('attribute-training-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'attribute-training-seed'));
assert(ATTRIBUTE_KEYS.includes('nexo') && attributeWorld.player.attributes.nexo === 1, 'the mental Nexo attribute must exist in every character');
assert(attributeWorld.player.attributeXp && Object.values(attributeWorld.player.attributeXp).every((value) => value === 0), 'attribute practice progress must start empty');
assert(getBondedCreatureCapacity({ nexo: 0 }) === 2 && getBondedCreatureCapacity({ nexo: 1 }) === 2 && getBondedCreatureCapacity({ nexo: 4 }) === 4, 'bonded creature capacity must grow with Nexo at one slot per two points');
assert(getBondedCreatureCapacity({ nexo: 10_000 }) === 100, 'bonded creature capacity must respect its cap');
assert(getAttributeXpThreshold('nexo', 1) === 150 && getAttributeXpThreshold('fuerza', 0) === 100, 'attribute thresholds must scale with current value');

const campoTrainState = structuredClone(attributeWorld);
campoTrainState.player.credits = 500;
campoTrainState.player.stamina = campoTrainState.player.maxStamina;
campoTrainState.player.attributeXp.fuerza = 145;
const campoOutcome = performAction(campoTrainState, { type: 'trainAttribute', attribute: 'fuerza', method: 'campo' });
assert(campoOutcome.heading !== 'Acción bloqueada' && campoOutcome.heading !== 'Orden inválida', 'field attribute training must execute');
assert(campoOutcome.state.player.attributes.fuerza === 2 && campoOutcome.state.player.credits === 500 && campoOutcome.state.player.stamina === campoTrainState.player.stamina - 12, 'field training must be free, cost energy and raise attributes by practice');

const academiaState = structuredClone(attributeWorld);
academiaState.player.credits = 500;
academiaState.player.stamina = academiaState.player.maxStamina;
const academiaOutcome = performAction(academiaState, { type: 'trainAttribute', attribute: 'nexo', method: 'academia' });
assert(academiaOutcome.heading !== 'Acción bloqueada' && academiaOutcome.heading !== 'Orden inválida', 'academy attribute training must execute');
assert(academiaOutcome.state.player.credits < 500 && academiaOutcome.state.player.attributeXp.nexo > 0 && academiaOutcome.state.player.stamina === academiaState.player.stamina - 4, 'academy training must consume credits, some energy and raise Nexo practice');

const nexoMethodState = structuredClone(attributeWorld);
nexoMethodState.player.credits = 500;
nexoMethodState.player.stamina = nexoMethodState.player.maxStamina;
const nexoMethodOutcome = performAction(nexoMethodState, { type: 'trainAttribute', attribute: 'nexo', method: 'nexo' });
assert(nexoMethodOutcome.state.player.attributeXp.nexo > 0 && nexoMethodOutcome.state.player.stamina === nexoMethodState.player.stamina - 10, 'Nexo training must always grant practice and consume energy even on a failed roll');
assert(resolveCommand(attributeWorld, 'entrenar nexo con academia').type === 'trainAttribute', 'natural language must resolve attribute training methods');

// Habilidades mentales procedurales: deterministas por tema+semilla, variables entre mundos y con desarrollo propio.
const tierraOffers = getWorldMentalSkillOffers('tierra_2184', 'mental-seed');
const tierraOffersAgain = getWorldMentalSkillOffers('tierra_2184', 'mental-seed');
const aetherOffers = getWorldMentalSkillOffers('aetheria', 'mental-seed');
const otherSeedOffers = getWorldMentalSkillOffers('tierra_2184', 'other-mental-seed');
assert(tierraOffers.length === 6 && JSON.stringify(tierraOffers) === JSON.stringify(tierraOffersAgain), 'mental skill offers must be deterministic for a fixed theme and seed');
assert(new Set(WORLD_THEMES.flatMap((theme) => getWorldMentalSkillOffers(theme.id, 'mental-seed').map((offer) => offer.name))).size >= WORLD_THEMES.length * 6, 'mental skill offers must be distinct across world themes');
assert(tierraOffers[0]!.name !== otherSeedOffers[0]!.name, 'mental skill offers must vary with the world seed');
assert(aetherOffers.every((offer) => offer.branch === 'mente' && tierraOffers.every((other) => other.name !== offer.name)), 'mental skills must be exclusive to their theme and belong to the mind branch');
assert(new Set(tierraOffers.map((offer) => offer.xpThresholdBase)).size > 1, 'mental skill growth thresholds must vary procedurally');
assert(getMentalSkillXpThreshold(tierraOffers[0], 2) > getMentalSkillXpThreshold(tierraOffers[0], 0), 'mental skill XP thresholds must grow with rank');

const mentalWorld = createInitialWorld('mental-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'mental-seed'), { themeId: 'aetheria' });
const mentalOffer = getWorldMentalSkillOffers(mentalWorld.themeId, mentalWorld.seed).find((offer) => offer.requiredNexo <= mentalWorld.player.attributes.nexo);
assert(mentalOffer, 'a world must offer at least one mental skill available at starting Nexo');
const mentalState = structuredClone(mentalWorld);
mentalState.player.credits = 500;
const learnMental = performAction(mentalState, { type: 'learnSkill', name: mentalOffer!.name });
const learnedMental = learnMental.state.player.skills.find((skill) => skill.name === mentalOffer!.name);
assert(learnedMental?.branch === 'mente' && learnMental.state.player.credits === 500 - mentalOffer!.cost, 'learning a mental skill must use its world offer cost and mind branch');
assert(getMentalSkillRollBonus(learnMental.state) > 0 && getMentalSkillRollBonus(mentalState) === 0, 'learned mental skills must add their rank bonus to Nexo rolls');

const parsedTrainAttribute = parseAction({ type: 'trainAttribute', attribute: 'nexo', method: 'nexo' });
assert(parsedTrainAttribute.type === 'trainAttribute', 'action validation must accept valid attribute training requests');
let invalidTrainAttributeRejected = false;
try { parseAction({ type: 'trainAttribute', attribute: 'caos', method: 'nexo' }); } catch (error) { invalidTrainAttributeRejected = error instanceof ActionRequestError; }
assert(invalidTrainAttributeRejected, 'action validation must reject unknown attribute keys');

// Migración v15→v16: los guardados antiguos reciben Nexo y progreso de práctica con valores por defecto.
const legacyV15 = JSON.parse(JSON.stringify(attributeWorld)) as Record<string, any>;
legacyV15.schemaVersion = 15;
delete legacyV15.player.attributes.nexo;
delete legacyV15.player.attributeXp;
const migratedV16 = migrateGameState(legacyV15);
assert(migratedV16.schemaVersion === GAME_SCHEMA_VERSION && migratedV16.player.attributes.nexo === 1 && Object.values(migratedV16.player.attributeXp ?? {}).every((value) => value === 0), 'v15 saves must migrate with default Nexo and empty attribute progress');
const corruptedV16 = JSON.parse(JSON.stringify(migratedV16)) as Record<string, any>;
corruptedV16.player.attributeXp.nexo = -5;
let corruptedV16Rejected = false;
try { migrateGameState(corruptedV16); } catch { corruptedV16Rejected = true; }
assert(corruptedV16Rejected, 'validation must reject negative attribute practice progress');

// Tratamiento de fauna: descanso recupera a las criaturas vinculadas presentes; los consumibles médicos sirven para jugador o bestia.
const careWorld = createInitialWorld('creature-care-seed', createCharacter('Nara Voss', 'Cazador de Cicatrices', 'creature-care-seed'));
const careLocation = careWorld.locations.find((entry) => entry.id === careWorld.currentLocationId)!;
const careCreature = generateCreature('care-creature-seed', careLocation.environment, careLocation.id, careLocation.biomeId);
careCreature.bond = { kind: 'domada', ownerId: careWorld.player.id, loyalty: 75, bondedAtTick: careWorld.tick };
careCreature.health = Math.max(1, Math.floor(careCreature.maxHealth / 3));
careWorld.creatures.push(careCreature);
const fieldMedicine: Item = {
  id: 'test-field-medicine', seed: 'test-field-medicine', name: 'Parche de campo', category: 'consumible', subtype: 'parche_campo',
  rarity: 'comun', quality: 'estandar', condition: 100, quantity: 2, value: 10, weight: 0.2, stats: { heal: 12 },
  properties: ['primeros auxilios'], material: 'biofibras', description: 'Suministro médico de prueba.',
};
careWorld.player.inventory.push(fieldMedicine);
const companionHealthBeforeRest = careCreature.health;
const companionRest = performAction(careWorld, { type: 'wait' });
const restedCareCreature = companionRest.state.creatures.find((entry) => entry.id === careCreature.id)!;
assert(restedCareCreature.health > companionHealthBeforeRest, 'waiting outside a Scar must heal living bonded creatures in the current sector');

const medicineWorld = structuredClone(careWorld);
medicineWorld.creatures.find((entry) => entry.id === careCreature.id)!.health = Math.max(1, Math.floor(careCreature.maxHealth / 3));
const petHealthBeforeMedicine = medicineWorld.creatures.find((entry) => entry.id === careCreature.id)!.health;
const usedOnPet = performAction(medicineWorld, { type: 'useItem', itemId: fieldMedicine.id, targetId: careCreature.id });
assert(usedOnPet.state.creatures.find((entry) => entry.id === careCreature.id)!.health > petHealthBeforeMedicine, 'a medical consumable must heal an owned bonded creature');
assert(usedOnPet.state.player.inventory.find((entry) => entry.id === fieldMedicine.id)?.quantity === 1, 'treating a beast must consume exactly one medicine unit');
const selfMedicineWorld = structuredClone(careWorld);
selfMedicineWorld.player.health = 10;
const selfHealthBeforeMedicine = selfMedicineWorld.player.health;
const usedOnSelf = performAction(selfMedicineWorld, { type: 'useItem', itemId: fieldMedicine.id });
assert(usedOnSelf.state.player.health > selfHealthBeforeMedicine, 'medical consumables must continue to heal the player');
const wastedMedicineWorld = structuredClone(careWorld);
const wastedMedicine = performAction(wastedMedicineWorld, { type: 'useItem', itemId: fieldMedicine.id });
assert(wastedMedicine.state.player.inventory.find((entry) => entry.id === fieldMedicine.id)?.quantity === fieldMedicine.quantity, 'using healing medicine at full health must not waste a unit');
const malformedMedicineWorld = structuredClone(careWorld);
malformedMedicineWorld.player.health = 20;
malformedMedicineWorld.player.inventory.find((entry) => entry.id === fieldMedicine.id)!.stats.heal = -50;
const malformedMedicine = performAction(malformedMedicineWorld, { type: 'useItem', itemId: fieldMedicine.id });
assert(malformedMedicine.state.player.health === 20 && malformedMedicine.state.player.inventory.find((entry) => entry.id === fieldMedicine.id)?.quantity === fieldMedicine.quantity, 'malformed negative medicine stats must not damage the player or consume the item');
assert(parseAction({ type: 'useItem', itemId: fieldMedicine.id, targetId: careCreature.id }).type === 'useItem', 'multiplayer action validation must accept a medicine target creature');

// Las órdenes de lote respetan cantidades exactas y clasifican recursos por categoría compartida con el inventario.
const batchWorld = createInitialWorld('quantity-batch-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'quantity-batch-seed'));
const batchLocation = batchWorld.locations.find((entry) => entry.id === batchWorld.currentLocationId)!;
let batchSettlement = batchWorld.settlements.find((entry) => entry.locationId === batchLocation.id);
if (!batchSettlement) {
  batchSettlement = generateSettlement('quantity-batch-settlement', batchLocation.id, batchWorld.factions, batchLocation.biomeId);
  batchWorld.settlements.push(batchSettlement);
}
batchLocation.settlementId = batchSettlement.id;
batchWorld.player.inventory = batchWorld.player.inventory.filter((item) => item.category !== 'material' && item.category !== 'carcasa');
const batchResource = (id: string, name: string, subtype: string, material: string, quantity: number): Item => ({
  id, seed: id, name, category: 'material', subtype, rarity: 'comun', quality: 'estandar', condition: 100, quantity, value: 2, weight: 0.1,
  stats: {}, properties: [], material, description: `${name} para pruebas de lote.`,
});
batchWorld.player.inventory.push(batchResource('batch-metal', 'Chatarra de metal', 'metal', 'metal', 1_000));
batchWorld.player.inventory.push(batchResource('batch-bio', 'Biomaterial de micelio', 'biomaterial', 'biomaterial', 500));
const sellAction100 = resolveCommand(batchWorld, 'vender recursos x100');
assert(sellAction100.type === 'sellBatch' && sellAction100.scope === 'material' && sellAction100.maxUnits === 100, 'selling resources x100 must resolve to an exact 100-unit material batch');
const soldHundred = performAction(batchWorld, sellAction100);
assert(soldHundred.state.player.inventory.find((item) => item.id === 'batch-metal')?.quantity === 900 && soldHundred.state.player.inventory.find((item) => item.id === 'batch-bio')?.quantity === 500, 'selling resources x100 must leave the rest of each stack untouched');
const metalAction = resolveCommand(soldHundred.state, 'vender metal x75');
assert(metalAction.type === 'sellBatch' && metalAction.scope === 'material' && metalAction.resourceCategory === 'metal' && metalAction.maxUnits === 75, 'selling a resource category x75 must resolve only that category and quantity');
const soldMetal = performAction(soldHundred.state, metalAction);
assert(soldMetal.state.player.inventory.find((item) => item.id === 'batch-metal')?.quantity === 825 && soldMetal.state.player.inventory.find((item) => item.id === 'batch-bio')?.quantity === 500, 'category sales must not take resources from other categories');
const creditsBeforeDismantle = soldMetal.state.player.credits;
const dismantleAction = resolveCommand(soldMetal.state, 'desmantelar biomateriales x120');
assert(dismantleAction.type === 'dismantleBatch' && dismantleAction.scope === 'material' && dismantleAction.resourceCategory === 'bio' && dismantleAction.maxUnits === 120, 'dismantling a resource category x120 must resolve to a dismantle action with exact quantity');
const dismantledBio = performAction(soldMetal.state, dismantleAction);
assert(dismantledBio.heading.includes('Desmantelamiento') && dismantledBio.state.player.credits === creditsBeforeDismantle, 'dismantling resources must remain dismantling and must not credit a sale');
assert(dismantledBio.state.player.inventory.find((item) => item.id === 'batch-bio')?.quantity === 380 && dismantledBio.state.player.inventory.find((item) => item.id === 'batch-metal')?.quantity === 825, 'dismantling a category must consume only the requested units from that category');
const validatedLargeBatch = parseAction({ type: 'sellBatch', scope: 'material', resourceCategory: 'metal', maxUnits: 1_000 });
assert(validatedLargeBatch.type === 'sellBatch' && validatedLargeBatch.maxUnits === 1_000, 'multiplayer validation must allow explicit batch counts above the old 40-unit limit');
let invalidResourceCategoryRejected = false;
try { parseAction({ type: 'dismantleBatch', scope: 'material', resourceCategory: 'unknown', maxUnits: 100 }); } catch (error) { invalidResourceCategoryRejected = error instanceof ActionRequestError; }
assert(invalidResourceCategoryRejected, 'multiplayer validation must reject unknown resource categories');

// Integración procedural: fabricación por familia de material, variación por calidad y resultados dependientes de materiales.
const genericMetalWorld = createInitialWorld('generic-metal-craft-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'generic-metal-craft-seed'));
genericMetalWorld.player.inventory = genericMetalWorld.player.inventory.filter((item) => item.category !== 'material');
const genericMetal: Item = {
  id: 'generic-metal-stack', seed: 'generic-metal-stack', name: 'Aleación recuperada de vigas', category: 'material', subtype: 'aleacion_recuperada',
  rarity: 'raro', quality: 'refinada', condition: 100, quantity: 2, value: 12, weight: 0.4, stats: {},
  properties: ['familia:metal', 'aleación de vigas'], material: 'aleación de vigas', description: 'Metal genérico de prueba.',
};
genericMetalWorld.player.inventory.push(genericMetal);
assert(getCraftingMaterialCount(genericMetalWorld.player.inventory, 'metal') === 2 && getCraftingAvailability(getRecipeById('ammo_pack')!, genericMetalWorld.player.inventory).available, 'crafting must accept any metal-family material for generic metal recipes');
const genericMetalCraft = performAction(genericMetalWorld, { type: 'craft', recipeId: 'ammo_pack' });
assert(genericMetalCraft.state.player.inventory.some((item) => item.subtype === 'municion_recuperada') && !genericMetalCraft.state.player.inventory.some((item) => item.id === genericMetal.id), 'generic metal crafting must consume the substituted material and produce the recipe output');

const variationBase = createInitialWorld('crafting-variation-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'crafting-variation-seed'));
variationBase.player.inventory = variationBase.player.inventory.filter((item) => item.category !== 'material');
variationBase.unlockedRecipeIds = Array.from(new Set([...variationBase.unlockedRecipeIds, 'field_patch']));
const makeFibreStack = (id: string, rarity: Item['rarity'], quality: Item['quality']): Item => ({
  id, seed: id, name: `Fibra ${quality}`, category: 'material', subtype: 'fibra_prueba', rarity, quality, condition: 100, quantity: 2,
  value: 5, weight: 0.2, stats: {}, properties: ['familia:fibra'], material: 'fibra vegetal', description: 'Fibra de prueba.',
});
const lowVariationWorld = structuredClone(variationBase);
lowVariationWorld.player.inventory.push(makeFibreStack('low-fibre', 'comun', 'improvisada'));
const highVariationWorld = structuredClone(variationBase);
highVariationWorld.player.inventory.push(makeFibreStack('high-fibre', 'epico', 'refinada'));
const lowCraft = performAction(lowVariationWorld, { type: 'craft', recipeId: 'field_patch' });
const highCraft = performAction(highVariationWorld, { type: 'craft', recipeId: 'field_patch' });
const lowPatch = lowCraft.state.player.inventory.find((item) => item.subtype === 'parche_campo');
const highPatch = highCraft.state.player.inventory.find((item) => item.subtype === 'parche_campo');
assert(lowPatch && highPatch && highPatch.value > lowPatch.value && highPatch.condition >= lowPatch.condition, 'crafted outcomes must vary with the rarity and quality of the actual materials consumed');
assert(highPatch.description.includes('Usados:') && highPatch.properties.includes('material:fibra'), 'crafted outcomes must record the materials and dominant family used');

const infiniteResearchWorld = createInitialWorld('infinite-procedural-research-seed', createCharacter('Nara Voss', 'Técnico de ruinas', 'infinite-procedural-research-seed'));
const firstProceduralOpportunity = getResearchOpportunities(infiniteResearchWorld, 'procedural', 'herramientas').find((blueprint) => isProceduralRecipeId(blueprint.recipeIds[0] ?? ''));
assert(firstProceduralOpportunity, 'procedural research must expose generated blueprints before the base catalog is exhausted');
const firstProceduralId = firstProceduralOpportunity.recipeIds[0]!;
const firstProceduralRecipe = getProceduralRecipe(firstProceduralId);
assert(firstProceduralRecipe && firstProceduralRecipe.procedural === true, 'procedural recipe ids must resolve deterministically to craftable recipes');
const firstProceduralStart = performAction(infiniteResearchWorld, { type: 'research', method: 'procedural', domain: 'herramientas', blueprintId: firstProceduralOpportunity.id });
assert(firstProceduralStart.state.researchProjects.some((project) => project.blueprintId === firstProceduralOpportunity.id && project.status === 'active'), 'generated procedural blueprints must start timed research projects');
const unlockedProceduralWorld = structuredClone(firstProceduralStart.state);
unlockedProceduralWorld.unlockedRecipeIds = Array.from(new Set([...unlockedProceduralWorld.unlockedRecipeIds, firstProceduralId]));
unlockedProceduralWorld.researchProjects = unlockedProceduralWorld.researchProjects.filter((project) => project.blueprintId !== firstProceduralOpportunity.id);
const secondProceduralOpportunity = getResearchOpportunities(unlockedProceduralWorld, 'procedural', 'herramientas').find((blueprint) => isProceduralRecipeId(blueprint.recipeIds[0] ?? '') && blueprint.recipeIds[0] !== firstProceduralId);
assert(secondProceduralOpportunity && getRecipeById(secondProceduralOpportunity.recipeIds[0]!)?.procedural === true, 'unlocking one procedural blueprint must expose a new distinct procedural blueprint for endless research');
const requiredMaterials: Record<string, number> = {};
for (const material of firstProceduralRecipe.materials) requiredMaterials[material.key] = (requiredMaterials[material.key] ?? 0) + material.amount;
setCraftingMaterials(unlockedProceduralWorld, requiredMaterials);
const proceduralCraftOutcome = performAction(unlockedProceduralWorld, { type: 'craft', recipeId: firstProceduralId });
const proceduralCrafted = proceduralCraftOutcome.state.player.inventory.find((item) => item.properties.includes('fabricado') && item.subtype.startsWith('proc_'));
assert(proceduralCrafted, 'unlocked procedural recipes must craft their generated output through the normal crafting action');
assert(proceduralCrafted.description.includes('Usados:') && proceduralCrafted.properties.some((property) => property.startsWith('material:')), 'procedural crafted items must carry material-aware variation data');

// Botín anatómico: los restos de una criatura producen partes coherentes con su anatomía y utilizables como materiales.
let anatomicalCreature = generateCreature('anatomy-loot-probe-0', 'neon', 'anatomy-location', undefined);
for (let attempt = 1; attempt < 80; attempt += 1) {
  const candidate = generateCreature(`anatomy-loot-probe-${attempt}`, 'neon', 'anatomy-location', undefined);
  const candidateAnatomyText = JSON.stringify(candidate.anatomy ?? []).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/(garra|ala|caparaz|colmillo|placas|piel)/.test(candidateAnatomyText)) { anatomicalCreature = candidate; break; }
}
const anatomicalCorpse = createBeastCorpse(anatomicalCreature, 'anatomy-corpse-seed', 'anatomy-location', 'Sector anatómico');
const anatomicalPartTags = anatomicalCorpse.properties.filter((property) => property.startsWith('parte:'));
assert(anatomicalPartTags.length > 0, 'beast corpses must record anatomy-derived loot tags');
const anatomicalLoot = dismantleCorpseItem(anatomicalCorpse, 0, 1);
const anatomicalParts = anatomicalLoot.filter((item) => item.properties.includes('parte anatomica'));
assert(anatomicalParts.length >= anatomicalPartTags.length && anatomicalParts.some((item) => item.name.startsWith('Garras de ') || item.name.startsWith('Alas de ') || item.name.startsWith('Caparazón de ') || item.name.startsWith('Colmillos de ') || item.name.startsWith('Placas de ') || item.name.startsWith('Piel de ')), 'dismantled corpses must yield body parts named after the creature anatomy');
for (const part of anatomicalParts) {
  assert(part.properties.some((property) => property.startsWith('familia:')), 'anatomy loot must carry an explicit craftable material family');
  const family = part.properties.find((property) => property.startsWith('familia:'))!.slice('familia:'.length);
  assert(getCraftingMaterialCount([part], family) >= part.quantity, 'anatomy loot must be usable as generic material of its family');
}
assert(anatomicalLoot.some((item) => item.subtype === 'muestra_bestia'), 'corpse dismantling must keep the biological tissue output');

// Lugares procedurales: recursos locales generados por sitio que alimentan la recolección y el crafteo.
const proceduralSite = generateLocation('procedural-site-resource-seed');
assert(proceduralSite.resources.some((resource) => resource.endsWith(`de ${proceduralSite.biomeName}`)), 'generated locations must include procedural site resource nodes tied to their biome');
const siteMaterial = generateResource('site-resource-probe', proceduralSite.environment, 1, proceduralSite.biomeId, proceduralSite.resources);
assert(proceduralSite.resources.includes(siteMaterial.material) && siteMaterial.properties.some((property) => property.startsWith('familia:')), 'site gathering must draw from local resources and expose a material family');
const forageSiteWorld = createInitialWorld('site-forage-seed', createCharacter('Nara Voss', 'Cazador de Cicatrices', 'site-forage-seed'));
const forageSiteLocation = forageSiteWorld.locations.find((location) => location.id === forageSiteWorld.currentLocationId)!;
forageSiteWorld.player.attributes.ingenio = 1_000;
for (const skill of forageSiteWorld.player.skills) skill.rank = 20;
const forageBeforeIds = new Set(forageSiteWorld.player.inventory.map((item) => item.id));
const forageSiteOutcome = performAction(forageSiteWorld, { type: 'forage' });
const forageSiteMaterial = forageSiteOutcome.state.player.inventory.find((item) => !forageBeforeIds.has(item.id));
assert(!forageSiteMaterial || (forageSiteMaterial.category === 'material' && forageSiteMaterial.properties.includes('recurso contextual') && forageSiteLocation.resources.includes(forageSiteMaterial.material)), 'foraging in a sector must recover material tied to that location resources when successful');
const faunaA = generateLocalFauna('local-variety-seed-a', 'neon', 'local-variety-location', 0);
const faunaB = generateLocalFauna('local-variety-seed-a', 'neon', 'local-variety-location', 0);
assert(JSON.stringify(faunaA) === JSON.stringify(faunaB), 'local fauna generation with individual variants must remain deterministic');
let variedLocalFauna = false;
for (let attempt = 0; attempt < 40 && !variedLocalFauna; attempt += 1) {
  variedLocalFauna = generateLocalFauna(`local-variety-probe-${attempt}`, 'neon', 'local-variety-location', 0).some((creature) => creature.variant !== 'fenotipo basal');
}
assert(variedLocalFauna, 'local fauna populations must include procedural individual variants within the same zone');

// Terminología y moneda por mundo: una sola fuente para motor y UI.
const vaporWorld = createInitialWorld('vapor-terminology-seed', createCharacter('Iris Cobre', 'Técnico de ruinas', 'vapor-terminology-seed'), { themeId: 'imperio_de_vapor' });
const vaporScan = performGameAction(vaporWorld, { type: 'scan' });
const vaporScanEvent = vaporScan.state.events[vaporScan.state.events.length - 1];
assert(getWorldTheme('imperio_de_vapor').terms.scar === 'Falla', 'Imperio de Vapor must use «Falla» as its portal term');
assert(vaporScanEvent?.title === 'Lectura de Falla', 'scan event title must use the active world reading-event term');
assert(vaporScan.narrative.includes('Falla') && !/Cicatriz/i.test(vaporScan.narrative), 'scan narrative must use the active world portal term and never «Cicatriz»');
assert(localizeWorldText('Una Cicatriz paga 25 créditos y Radiación.', 'imperio_de_vapor').includes('Falla') && !/Cicatriz|créditos|Radiación/.test(localizeWorldText('Una Cicatriz paga 25 créditos y Radiación.', 'imperio_de_vapor')), 'localizeWorldText must replace generic terms from the theme dictionary');
const aetheriaTheme = getWorldTheme('aetheria');
assert(aetheriaTheme.terms.knownReport === 'Fracturas conocidas' && aetheriaTheme.terms.signalLabel === 'SEÑAL DE FRACTURA', 'Aetheria report and signal labels must come from the same theme terms');
assert(formatWorldMoney(145, 'aetheria', false) === '145 monedas de ámbar' && formatWorldMoney(1, 'aetheria', false) === '1 moneda de ámbar', 'currency labels must follow the active world plural and singular forms');
assert(formatWorldMoney(145, 'aetheria') === '145 ÁMB', 'short currency must use the active world symbol');

// Integridad del catálogo y de las fichas de mercado.
assert(catalogIntegrityIssues().length === 0, `catalog integrity must have no issues: ${catalogIntegrityIssues().join('; ')}`);
const misalignedMetal: Item = {
  id: 'misaligned-metal', seed: 'misaligned-metal', name: 'Metal recuperado', category: 'material', subtype: 'metal_recuperado',
  rarity: 'comun', quality: 'improvisada', condition: 100, quantity: 1, value: 8, weight: 0.4, stats: {},
  properties: ['familia:metal'], material: 'metal', description: 'Polímero sellante de Seda de polilla cenicienta; las esporas sellan cortes.',
};
assert(itemIdentityIssues(misalignedMetal).length > 0, 'itemIdentityIssues must detect a name/category/description mismatch');
const metalListing: MarketListing = { itemKey: 'metal_recuperado', label: 'Metal recuperado', basePrice: 10, supply: 1, demand: 1, stock: 2, category: 'recurso' };
const listedMetal = applyMarketListingIdentity(generateItem('listing-metal-seed', 'material', 'ruinas', 1), metalListing);
assert(listedMetal.name === 'Metal recuperado' && !/Polímero|Seda de polilla|esporas/i.test(listedMetal.description), 'market listings must align name, family and description to the same object');
assert(itemIdentityIssues(listedMetal).length === 0, 'fixed market listing items must pass identity validation');
assert(extractionConditionPenalty('Anclaje físico') === 12 && extractionConditionPenalty('Salida estable') === 0, 'extraction risk preview must match engine penalties');

// Preferencias de presentación: escala de texto independiente y guía opcional persistible.
const defaultPresentation = createDefaultPresentationState();
assert(defaultPresentation.textScale === 1 && defaultPresentation.onboardingDismissed === false, 'presentation defaults must include text scale and onboarding state');
assert(clampTextScale(0.4) === 0.9 && clampTextScale(9) === 1.25 && clampTextScale('x') === 1, 'text scale must be clamped independently from density');
const restoredPresentation = restoreLegacyPresentation({ density: 0.9, textScale: 1.2, onboardingDismissed: true });
assert(restoredPresentation.textScale === 1.2 && restoredPresentation.density === 0.9 && restoredPresentation.onboardingDismissed, 'legacy presentation restoration must keep text scale and onboarding independent');

// Random Boxes: generación procedural, límites por fuente, variedad y apertura determinista.
const boxSourceWorld = createInitialWorld('random-box-smoke-seed', createCharacter('Nara Caja', 'Cazador de Cicatrices', 'random-box-smoke-seed'));
const boxLocation = boxSourceWorld.locations.find((entry) => entry.id === boxSourceWorld.currentLocationId)!;
const probeCreature = boxSourceWorld.creatures.find((entry) => entry.locationId === boxSourceWorld.currentLocationId);
const creatureOrigin = probeCreature ?? { species: 'sabueso de ferrita', abilities: ['mordida de pinza'], resources: ['placas de ferrita'], traits: ['placas dérmicas'], environment: boxLocation.environment };
const creatureBox = createRandomBox('box-creature-test', 'desmantelamiento_criatura', creatureOrigin, boxLocation.environment, boxSourceWorld.player.level, boxLocation.biomeId);
assert(creatureBox.category === 'caja' && creatureBox.properties.includes('fuente_caja:desmantelamiento_criatura'), 'creature boxes must keep source and category metadata');
const creatureOpen = openRandomBox(creatureBox, boxLocation.environment, boxSourceWorld.player.level, boxLocation.biomeId);
assert(creatureOpen.items.length >= 1 && creatureOpen.items.length <= 3, 'opening a creature box must yield 1–3 generated rewards');
assert(creatureOpen.items.every((item) => item.category !== 'caja' && itemIdentityIssues(item).length === 0), 'box rewards must be valid, identifiable items and never another box');
assert(new Set(creatureOpen.items.map((item) => item.category)).size === creatureOpen.items.length, 'a box opening must avoid duplicate reward categories when possible');

const explorationBox = createRandomBox('box-explore-test', 'exploracion', boxLocation, boxLocation.environment, boxSourceWorld.player.level, boxLocation.biomeId);
const marketBox = createRandomBox('box-market-test', 'mercado', boxLocation, boxLocation.environment, boxSourceWorld.player.level, boxLocation.biomeId);
const boxOpenA = openRandomBox(explorationBox, boxLocation.environment, boxSourceWorld.player.level, boxLocation.biomeId);
const boxOpenB = openRandomBox(explorationBox, boxLocation.environment, boxSourceWorld.player.level, boxLocation.biomeId);
assert(JSON.stringify(boxOpenA) === JSON.stringify(boxOpenB), 'Random Box rewards must remain deterministic for the same box seed');
assert(boxOpenA.items.some((item) => ['raro', 'epico', 'anomalo', 'reliquia'].includes(item.rarity)) || boxOpenA.items.length > 0, 'exploration boxes must offer meaningful reward bands');

const heldExplorationBoxes = Array.from({ length: 20 }, (_, index) => ({ ...explorationBox, id: `held-box-${index}`, seed: `held-box-${index}`, properties: [...explorationBox.properties] }));
assert(!shouldBoxDropFrom('exploracion', () => 0, heldExplorationBoxes), 'inventory/source caps must prevent mass accumulation in repeated exploration actions');
assert(shouldBoxDropFrom('mercado', () => 0, []), 'box drops must remain available below their source caps');
assert(RARITY_WEIGHTS_BY_SOURCE.exploracion.reliquia! > RARITY_WEIGHTS_BY_SOURCE.mercado.reliquia!, 'exploration must offer a superior high-end rarity band compared with the market');
assert(QUALITY_WEIGHTS_BY_SOURCE.exploracion.experimental! > QUALITY_WEIGHTS_BY_SOURCE.mercado.experimental!, 'exploration must offer better high-end quality than the market');

const repeatBoxWorld = structuredClone(boxSourceWorld);
repeatBoxWorld.player.inventory.push({ ...creatureBox, quantity: 3 });
const repeatOpen = performAction(repeatBoxWorld, { type: 'command', text: 'abrir caja x3' }, repeatClockPorts);
assert(repeatOpen.heading === 'Repetición ×3', 'open-box commands must support ×N repetition');
assert(repeatOpen.state.player.inventory.every((item) => item.category !== 'caja' || item.id !== creatureBox.id), '×N opening must consume the repeated box stack and not leave it unresolved');

const allBoxSources = ['mercado', 'tarea', 'exploracion', 'desmantelamiento_objeto', 'desmantelamiento_criatura'] as const;
for (const source of allBoxSources) {
  const box = createRandomBox(`box-identity-${source}`, source, boxLocation, boxLocation.environment, boxSourceWorld.player.level, boxLocation.biomeId);
  assert(itemIdentityIssues(box).length === 0, `every box source must produce an identifiable item: ${source} (${itemIdentityIssues(box).join('; ')})`);
  const opened = openRandomBox(box, boxLocation.environment, boxSourceWorld.player.level, boxLocation.biomeId);
  assert(opened.items.length >= 1 && opened.items.length <= 3, `opening a ${source} box must yield 1–3 rewards`);
  assert(opened.items.every((item) => item.category !== 'caja' && itemIdentityIssues(item).length === 0), `${source} box rewards must be valid and never another box`);
  assert(opened.items.every((item) => item.stats[item.category === 'arma' ? 'daño' : item.category === 'armadura' ? 'proteccion' : item.category === 'ciberware' ? 'carga' : item.category === 'herramienta' ? 'utilidad' : item.category === 'consumible' ? 'recuperacion' : 'integridad'] !== undefined), `${source} box rewards must keep a coherent core stat after rarity/quality adjustment`);
  assert(opened.items.every((item) => item.rarity !== 'reliquia' || source !== 'mercado'), 'market boxes must not produce top-tier relic rewards');
}

const multiBoxWorld = structuredClone(boxSourceWorld);
multiBoxWorld.player.inventory.push({ ...creatureBox, quantity: 3 }, { ...marketBox, quantity: 1 });
const boxUnitsBefore = multiBoxWorld.player.inventory.filter((item) => item.category === 'caja').reduce((sum, item) => sum + item.quantity, 0);
const repeatOpenTimes = performAction(multiBoxWorld, { type: 'command', text: 'abrir caja ×3' }, repeatClockPorts);
const boxUnitsAfter = repeatOpenTimes.state.player.inventory.filter((item) => item.category === 'caja').reduce((sum, item) => sum + item.quantity, 0);
assert(repeatOpenTimes.heading.includes('×3') && repeatOpenTimes.heading.startsWith('Repetici'), 'the multiplication sign ×N must trigger repeated box opening');
assert(boxUnitsAfter === boxUnitsBefore - 3, 'abrir caja ×3 must open exactly three boxes even with several box stacks in the inventory');

const stackWorld = structuredClone(boxSourceWorld);
stackWorld.player.inventory.push({ ...marketBox, quantity: 2 });
const beforeStackIds = new Set(stackWorld.player.inventory.map((item) => item.id));
const stackOpen1 = performAction(stackWorld, { type: 'openBox', itemId: marketBox.id });
const added1 = stackOpen1.state.player.inventory.filter((item) => !beforeStackIds.has(item.id) && item.category !== 'caja');
const idsAfterStack1 = new Set(stackOpen1.state.player.inventory.map((item) => item.id));
const stackOpen2 = performAction(stackOpen1.state, { type: 'openBox', itemId: marketBox.id });
const added2 = stackOpen2.state.player.inventory.filter((item) => !idsAfterStack1.has(item.id));
const stackSignature = (items: typeof added1) => items.map((item) => `${item.category}|${item.name}|${item.rarity}|${item.quality}|${item.value}`).sort().join(';');
assert(added1.length > 0 && added2.length > 0 && stackSignature(added1) !== stackSignature(added2), 'opening stacked box units must not repeat identical loot');

const forbiddenBoxWorld = structuredClone(boxSourceWorld);
forbiddenBoxWorld.player.inventory.push({ ...creatureBox, id: 'forbidden-box', quantity: 1 });
forbiddenBoxWorld.player.inventory.push({ ...generateItem('modify-material', 'material', 'neon', 1), name: 'Circuito recuperable', subtype: 'circuito_recuperable', quantity: 1 });
const modifyBox = performAction(forbiddenBoxWorld, { type: 'modify', itemId: 'forbidden-box' });
assert(modifyBox.heading === 'Acción bloqueada' && modifyBox.state.player.inventory.some((item) => item.id === 'forbidden-box'), 'boxes must not be modifiable');
const dismantleBox = performAction(forbiddenBoxWorld, { type: 'dismantle', itemId: 'forbidden-box' });
assert(dismantleBox.heading === 'Acción bloqueada' && dismantleBox.state.player.inventory.some((item) => item.id === 'forbidden-box'), 'boxes must not be dismantled directly');
const batchBoxWorld = structuredClone(forbiddenBoxWorld);
const batchDismantle = performAction(batchBoxWorld, { type: 'dismantleBatch', scope: 'all', maxUnits: 50 });
assert(batchDismantle.state.player.inventory.some((item) => item.id === 'forbidden-box'), 'batch dismantling must never consume boxes');
const batchSell = performAction(batchBoxWorld, { type: 'sellBatch', scope: 'all', maxUnits: 50 });
assert(batchSell.state.player.inventory.some((item) => item.id === 'forbidden-box'), 'batch selling must never consume boxes');

console.log('PASS: seeded generation; expanded catalog uniqueness; contextual biomes; recursive anatomy; legacy save migration and validation; autonomous Scar dissipation, age/instability pressure, deterministic timing, expedition protection and history persistence; ecology migration/merging; chunk allocation and catch-up; scout fauna; fact-grounded narration; seed-specific NPCs; dynamic markets; verified missions; branch progression; stealth window; affinity/ammo combat; First Aid; Scar loot/extraction; Apex; terminal death; world action timing; subcommands and action validation; semantic command paraphrases; fauna tracking and repeat guards; full action validation; chunk cursor persistence; field tools; building services; field modification; expedition research restrictions; save research validation; multiverse themes, determinism, migration and shared-state preservation; base and outpost system; vehicle use/repair/appropriate/investigate/recycle; local-map action wiring; v12→v13 schema migration.');
