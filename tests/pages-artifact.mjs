import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDirectory = join(projectRoot, 'dist');
const indexPath = join(distDirectory, 'index.html');

assert.ok(existsSync(indexPath), 'Vite must emit dist/index.html before Pages deployment.');
const html = readFileSync(indexPath, 'utf8');
assert.match(html, /<div\s+id="root"\s*>\s*<\/div>/, 'Production HTML must contain the React mount point.');
assert.doesNotMatch(html, /\/src\/main\.tsx/, 'Production HTML must not expose the Vite development TSX entry.');

const moduleScriptTag = [...html.matchAll(/<script\b[^>]*>/gi)]
  .map(([tag]) => tag)
  .find((tag) => /\btype\s*=\s*["']module["']/i.test(tag));
assert.ok(moduleScriptTag, 'Production HTML must reference a compiled ES module entry.');

const srcMatch = moduleScriptTag.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
assert.ok(srcMatch, 'Compiled module entry must have a src attribute.');
const entryUrl = srcMatch[1];
assert.match(entryUrl, /^\/assets\/[^/]+\.js(?:\?.*)?$/, 'Compiled entry must use the root-hosted Vite assets path.');

const entryPath = resolve(distDirectory, entryUrl.replace(/^\/+/, ''));
const relativeEntryPath = relative(distDirectory, entryPath);
assert.ok(relativeEntryPath && !relativeEntryPath.startsWith(`..${sep}`) && relativeEntryPath !== '..', 'Compiled entry must remain inside dist/.');
assert.ok(existsSync(entryPath), `Compiled JavaScript entry is missing: ${entryUrl}`);
assert.ok(statSync(entryPath).size > 0, `Compiled JavaScript entry is empty: ${entryUrl}`);

for (const asset of ['manus-routes.json', 'scar-mark.svg']) {
  assert.ok(existsSync(join(distDirectory, asset)), `Public production asset is missing: ${asset}`);
}

console.log(`PASS Pages artifact: ${entryUrl} exists under dist/; source TSX is not published.`);
