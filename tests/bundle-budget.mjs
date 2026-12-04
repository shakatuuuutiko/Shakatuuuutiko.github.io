import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = join(projectRoot, 'dist');
const assetsDir = join(distDir, 'assets');
const html = readFileSync(join(distDir, 'index.html'), 'utf8');
const moduleScripts = [...html.matchAll(/<script\b([^>]*)>/g)]
  .map((match) => match[1] ?? '')
  .filter((attributes) => /\btype=["']module["']/.test(attributes))
  .map((attributes) => attributes.match(/\bsrc=["']([^"']+)["']/)?.[1])
  .filter((src) => src !== undefined);

assert.equal(moduleScripts.length, 1, 'production HTML must expose exactly one module entry');
const entryPath = resolve(distDir, `.${new URL(moduleScripts[0], 'https://cicatriz.local/').pathname}`);
const entry = readFileSync(entryPath);
const entryGzipBytes = gzipSync(entry, { level: 9 }).byteLength;
const jsFiles = readdirSync(assetsDir).filter((filename) => filename.endsWith('.js'));
const largestChunkBytes = Math.max(...jsFiles.map((filename) => statSync(join(assetsDir, filename)).size));
const initialBudgetBytes = 200_000;
const chunkBudgetBytes = 500_000;

assert.ok(entryGzipBytes <= initialBudgetBytes, `initial JavaScript is ${(entryGzipBytes / 1000).toFixed(1)} kB gzip-9; budget is ${initialBudgetBytes / 1000} kB`);
assert.ok(largestChunkBytes <= chunkBudgetBytes, `largest JavaScript chunk is ${(largestChunkBytes / 1000).toFixed(1)} kB minified; budget is ${chunkBudgetBytes / 1000} kB`);
console.log(`PASS: initial JS ${(entryGzipBytes / 1000).toFixed(1)} kB gzip-9 / ${initialBudgetBytes / 1000} kB budget; largest chunk ${(largestChunkBytes / 1000).toFixed(1)} kB / ${chunkBudgetBytes / 1000} kB budget.`);
