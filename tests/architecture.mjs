import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const app = source('../src/ui/App.tsx');
const actions = source('../src/engine/actions.ts');
const narrator = source('../src/narrative/narrator.ts');
const save = source('../src/persistence/save.ts');
const simulation = source('../src/world/simulation.ts');

assert.match(app, /await import\('\.\.\/generation\/generators'\)/, 'world generation must load only when creating a game');
assert.match(app, /await import\('\.\.\/engine\/actions'\)/, 'the action resolver must load on first action, not at initial render');
assert.match(app, /if \(creationLockRef\.current\) return;/, 'repeated submits must not start concurrent world creation');
assert.match(app, /from '\.\.\/engine\/market'/, 'the UI must consume the small pure market module, not world simulation');
assert.doesNotMatch(app, /import\s*\{\s*performAction\s*\}\s*from\s*['"]\.\.\/engine\/actions/, 'the action resolver may not be an eager UI dependency');
assert.doesNotMatch(app, /from ['"]\.\.\/world\/simulation['"]/, 'the UI may not pull the simulation/generation dependency graph');
assert.doesNotMatch(actions, /from ['"].*\/(?:ui|narrative)\//, 'the rules engine may not depend on presentation or narration');
assert.doesNotMatch(narrator, /from ['"].*\/(?:ui|engine\/actions)\//, 'narration consumes domain facts and must not resolve game rules');
assert.match(app, /setGame\(next\);\s*const narration = await narrateOutcome\(outcome, next\)/, 'the resolved state must be committed before asynchronous narration');
assert.match(save, /from '\.\.\/generation\/biome-index'/, 'save validation must use the small lookup, not load full catalogs');
assert.doesNotMatch(save, /from ['"]\.\.\/generation\/catalogs['"]/, 'persistence may not eagerly import all generation catalogs');
assert.match(simulation, /export \{ getMarketPrice, getPlayerMarketRelationship \} from '\.\.\/engine\/market'/, 'market callers remain compatible through the simulation facade');

console.log('PASS: architecture boundaries; resolver-before-narrator; lazy generation/actions; lightweight persistence lookup.');
