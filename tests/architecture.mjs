import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const app = source('../src/ui/App.tsx');
const actions = source('../src/engine/actions.ts');
const narrator = source('../src/narrative/narrator.ts');
const save = source('../src/persistence/save.ts');
const simulation = source('../src/world/simulation.ts');
const gameTypes = source('../src/engine/types.ts');
const preferences = source('../src/ui/preferences.ts');
const uiCommands = source('../src/ui/commands.ts');

assert.match(app, /await import\('\.\.\/generation\/generators'\)/, 'world generation must load only when creating a game');
assert.match(app, /await import\('\.\.\/engine\/actions'\)/, 'the action resolver must load on first action, not at initial render');
assert.match(app, /if \(creationLockRef\.current\) return;/, 'repeated submits must not start concurrent world creation');
assert.match(app, /from '\.\.\/engine\/market'/, 'the UI must consume the small pure market module, not world simulation');
assert.doesNotMatch(app, /import\s*\{\s*performAction\s*\}\s*from\s*['"]\.\.\/engine\/actions/, 'the action resolver may not be an eager UI dependency');
assert.doesNotMatch(app, /from ['"]\.\.\/world\/simulation['"]/, 'the UI may not pull the simulation/generation dependency graph');
assert.doesNotMatch(actions, /from ['"].*\/(?:ui|narrative)\//, 'the rules engine may not depend on presentation or narration');
assert.doesNotMatch(narrator, /from ['"].*\/(?:ui|engine\/actions)\//, 'narration consumes domain facts and must not resolve game rules');
assert.match(app, /setGame\(next\);\s*const narration = await narrateOutcome\(outcome, next, presentation\.narratorSettings\)/, 'the resolved state must be committed before asynchronous narration');
assert.match(save, /from '\.\.\/generation\/biome-index'/, 'save validation must use the small lookup, not load full catalogs');
assert.doesNotMatch(save, /from ['"]\.\.\/generation\/catalogs['"]/, 'persistence may not eagerly import all generation catalogs');
assert.match(simulation, /export \{ getMarketPrice, getPlayerMarketRelationship \} from '\.\.\/engine\/market'/, 'market callers remain compatible through the simulation facade');
assert.doesNotMatch(gameTypes, /\bselectedPanel\b|\bnarratorSettings\b/, 'authoritative GameState types may not contain presentation or narrator preferences');
assert.match(preferences, /localStorage\.setItem\(STORAGE_KEY/, 'presentation preferences must be stored through their separate browser key');
assert.match(save, /delete state\.selectedPanel;\s*delete state\.narratorSettings;/, 'legacy UI fields must be removed from migrated mechanical saves');
assert.match(save, /legacyPresentationSnapshot\(sourceState\)/, 'legacy settings must be recoverable during loading without re-entering GameState');
assert.match(app, /if \(!presentationReady \|\| !presentationStoredRef\.current\) return;/, 'unselected defaults must not be persisted as explicit presentation preferences and suppress later legacy import');
assert.doesNotMatch(actions, /\bnavigate\b|selectedPanel/, 'the mechanical resolver may not define or mutate navigation');
assert.match(uiCommands, /export function parsePanelNavigation/, 'panel command parsing belongs to the presentation layer');
const panelChange = app.match(/const changePanel = useCallback\([\s\S]*?\n  \}, \[\]\);/)?.[0] ?? '';
assert.match(panelChange, /setPresentation\(/, 'panel navigation must update presentation state');
assert.doesNotMatch(panelChange, /setGame\(/, 'panel navigation must not update or auto-save the authoritative game');
assert.match(app, /void saveGame\(game\)/, 'only GameState changes may trigger the game autosave effect');

console.log('PASS: architecture boundaries; UI/game state separation; resolver-before-narrator; lazy generation/actions; lightweight persistence lookup.');
