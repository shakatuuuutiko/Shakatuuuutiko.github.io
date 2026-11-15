import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../src/ui/styles.css', import.meta.url), 'utf8')
const declarations = [...css.matchAll(/(?:font-size:\s*|font:\s*(?:\d{3,4}\s+)?)(\d+(?:\.\d+)?)px/g)]
const undersized = declarations
  .map((match) => Number.parseFloat(match[1]))
  .filter((size) => size < 10)

if (undersized.length > 0) {
  throw new Error(`Hay ${undersized.length} tamaños de fuente explícitos menores de 10 px: ${undersized.join(', ')}`)
}

console.log(`PASS: ${declarations.length} tamaños CSS explícitos son de 10 px o más.`)
