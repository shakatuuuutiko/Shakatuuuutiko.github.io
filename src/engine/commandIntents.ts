/** Canonical, accent-free command text used by both the engine and the presentation layer. */
export function normalizeCommandText(text: string): string {
  return text.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

type Term = string | RegExp;

const groups: Readonly<Record<string, readonly Term[]>> = {
  contextScar: [
    /\bcicatriz(?:es)?\b/,
    /\bumbra?les?\b/,
    /\bportales?\b/,
    /\banomalias?\b/,
    /\bdimension(?:es)?\b/,
    /\bbrecha(?:s)?\b/,
  ],
  contextRoute: [
    /\brutas?\b/,
    /\bfrontera(?:s)?\b/,
    /\bterritorio(?:s)?\b/,
    /\bsectores?\b/,
    /\bmapa\b/,
    /\bcartografia\b/,
  ],
  contextFauna: [
    /\bfauna\b/,
    /\bcriaturas?\b/,
    /\bbestias?\b/,
    /\bmonstruos?\b/,
    /\balimañas?\b/,
    /\bespecimen(?:es)?\b/,
  ],
  actionExplore: [
    /\bexplorar\b/,
    /\breconocer\b/,
    /\bcartografiar\b/,
    /\binspeccionar\b/,
    /\banalizar\b/,
    /\bsondear\b/,
  ],
  actionSearch: [
    /\bbuscar\b/,
    /\bbusca\b/,
    /\brastrear\b/,
    /\brastro\b/,
    /\blocalizar\b/,
    /\bencontrar\b/,
    /\bdetectar\b/,
    /\bescanear\b/,
    /\bexaminar\b/,
    /\bojear\b/,
    /\bver\s+que\s+hay\b/,
    /\bque\s+hay\b/,
  ],
};

function mentions(command: string, group: keyof typeof groups): boolean {
  return groups[group].some((term) => typeof term === 'string' ? command.includes(term) : term.test(command));
}

/** Intent signatures are kept separate from GameAction so UI navigation stays out of the rules engine. */
export type CommandIntent =
  | { kind: 'searchScar' }
  | { kind: 'searchFauna' }
  | { kind: 'exploreScar' }
  | { kind: 'exploreRoute' }
  | { kind: 'ambiguous' }
  | { kind: 'none' };

/**
 * Resolves a natural paraphrase into a narrow intent. It never invents targets or fallbacks:
 * a command that mixes two explicit domains (for example fauna and route) stays ambiguous so the
 * caller can reject it without mutating the world.
 */
export function parseCommandIntent(text: string): CommandIntent {
  const command = normalizeCommandText(text);
  const scar = mentions(command, 'contextScar');
  const route = mentions(command, 'contextRoute');
  const fauna = mentions(command, 'contextFauna');
  const explore = mentions(command, 'actionExplore');
  const search = mentions(command, 'actionSearch');

  const domains = [scar, route, fauna].filter(Boolean).length;

  if ((search || explore) && domains > 1) return { kind: 'ambiguous' };

  // "explorar brecha" es buscar una brecha (cicatriz), no escanear.
  if (explore) {
    if (scar) return { kind: 'exploreScar' };
    if (fauna && !scar && !route) return { kind: 'searchFauna' };
    if (route && !scar && !fauna) return { kind: 'exploreRoute' };
    return { kind: 'none' };
  }

  // "buscar criaturas"/"buscar bestias"/"localizar fauna" son búsqueda de fauna local.
  // Solo cuando el verbo indica búsqueda/exploración; "cazar/atacar/domar bestia" deben seguir por sus handlers.
  if (search && fauna) {
    return { kind: 'searchFauna' };
  }
  if (fauna) {
    // Mención de fauna sin verbo de búsqueda/exploración: dejar que otros handlers (cazar/atacar/domar) decidan.
    return { kind: 'none' };
  }
  if (scar) {
    if (search) return { kind: 'searchScar' };
    return { kind: 'none' };
  }
  if (route) {
    return { kind: 'none' };
  }
  return { kind: 'none' };
}