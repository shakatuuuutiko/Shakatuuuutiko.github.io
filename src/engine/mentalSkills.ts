import type { GameState, Skill } from './types';
import { getWorldTheme, type WorldThemeId } from './multiverse';
import { createRng, forkSeed, hashSeed, intBetween } from './random';

export interface MentalSkillOffer {
  name: string;
  branch: 'mente';
  description: string;
  tier: number;
  requiredNexo: number;
  cost: number;
  xpThresholdBase: number;
  xpThresholdStep: number;
  rankWeight: number;
}

interface MentalLexicon {
  qualifiers: readonly string[];
  concepts: readonly string[];
  practices: readonly string[];
}

const LEXICONS: Record<WorldThemeId, MentalLexicon> = {
  tierra_2184: {
    qualifiers: ['Neural', 'Cromado', 'Silencioso', 'Fantasma', 'Cuántico', 'Urbano', 'Frío', 'Lúcido'],
    concepts: ['Filtro', 'Pulso', 'Reflejo', 'Protocolo', 'Umbral', 'Foco', 'Circuito', 'Eco'],
    practices: ['calibrar la atención entre ruido de red y señal orgánica', 'sostener la calma bajo vigilancia corporativa', 'separar memoria útil de ruido de implante', 'leer intención antes que telemetría'],
  },
  aetheria: {
    qualifiers: ['Rúnico', 'Etéreo', 'Lunar', 'Errante', 'Cristalino', 'Antiguo', 'Sereno', 'Vidente'],
    concepts: ['Canto', 'Sello', 'Velo', 'Juramento', 'Aliento', 'Espejo', 'Nudo', 'Presagio'],
    practices: ['escuchar el pulso de las runas sin entregar la voluntad', 'ordenar ecos de mesa y mito en una sola intención', 'sostener un juramento frente a la niebla arcana', 'interpretar presagios sin confundirlos con deseos'],
  },
  yermos_de_sal: {
    qualifiers: ['Sediento', 'Duro', 'Reseco', 'Paciente', 'Terroso', 'Nocturno', 'Tenaz', 'Sobrio'],
    concepts: ['Instinto', 'Ruta', 'Sed', 'Sombra', 'Pozo', 'Viento', 'Ceniza', 'Oasis'],
    practices: ['economizar fuerzas como se economiza el agua', 'distinguir un espejismo de una decisión real', 'mantener la cabeza fría durante tormentas de sal', 'escuchar al desierto sin confundir silencio con rendición'],
  },
  abismo_de_faro: {
    qualifiers: ['Abisal', 'Silente', 'Invertido', 'Brumoso', 'Insondable', 'Fijo', 'Profundo', 'Vigía'],
    concepts: ['Susurro', 'Marea', 'Linterna', 'Vacío', 'Reflejo', 'Orilla', 'Seña', 'Fondo'],
    practices: ['mirar lo que no debe mirarse sin perder el propio nombre', 'sostener la linterna mental cuando la niebla responde', 'distinguir una voz propia de un eco del abismo', 'fijar un ancla interior ante geometrías imposibles'],
  },
  frontera_orbital: {
    qualifiers: ['Orbital', 'Nulo', 'Helado', 'Cuántico', 'Ingrávido', 'Limpio', 'Remoto', 'Sintético'],
    concepts: ['Vector', 'Señal', 'Deriva', 'Casco', 'Cinturón', 'Reloj', 'Órbita', 'Pulso'],
    practices: ['mantener el rumbo mental en gravedad cero y silencio radioeléctrico', 'separar telemetría real de un eco de estación perdida', 'calcular consecuencias sin depender de una IA tutelar', 'sostener la identidad entre estaciones y vacíos'],
  },
  imperio_de_vapor: {
    qualifiers: ['Latón', 'Calderado', 'Preciso', 'Ahumado', 'Mecánico', 'Firme', 'Cronométrico', 'Hollín'],
    concepts: ['Válvula', 'Engranaje', 'Presión', 'Manómetro', 'Pistón', 'Aguja', 'Caldera', 'Riel'],
    practices: ['pensar con la precisión de un mecanismo bien engrasado', 'regular la propia tensión como se regula una caldera', 'detectar una falla mental antes de que aumente la presión', 'sincronizar decisión y reloj interno bajo niebla de hollín'],
  },
};

const offerCache = new Map<string, readonly MentalSkillOffer[]>();

function shuffleDeterministic<T>(items: readonly T[], seed: string): T[] {
  const rng = createRng(seed);
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = intBetween(rng, 0, index);
    [result[index], result[swap]] = [result[swap]!, result[index]!];
  }
  return result;
}

function lexiconFor(themeId: string | undefined): { id: WorldThemeId; themeName: string; lexicon: MentalLexicon } {
  const theme = getWorldTheme(themeId);
  return { id: theme.id, themeName: theme.name, lexicon: LEXICONS[theme.id] ?? LEXICONS.tierra_2184 };
}

/**
 * Genera habilidades mentales únicas por mundo (temática + semilla). El nombre, la descripción,
 * el coste, el requisito de Nexo y el ritmo de desarrollo son deterministas pero variables.
 */
export function getWorldMentalSkillOffers(themeId: string | undefined, seed: string): readonly MentalSkillOffer[] {
  const { id, themeName, lexicon } = lexiconFor(themeId);
  const cacheKey = `${id}:${seed}`;
  const cached = offerCache.get(cacheKey);
  if (cached) return cached;

  const combos: string[] = [];
  for (const qualifier of lexicon.qualifiers) {
    for (const concept of lexicon.concepts) combos.push(`${qualifier} ${concept}`);
  }
  const uniqueNames = shuffleDeterministic(Array.from(new Set(combos)), forkSeed(seed, `mental-names:${id}`));
  const descriptionOrder = shuffleDeterministic(lexicon.practices, forkSeed(seed, `mental-practices:${id}`));
  const rng = createRng(forkSeed(seed, `mental-growth:${id}`));
  const offers: MentalSkillOffer[] = [];
  for (let index = 0; index < 6; index += 1) {
    const tier = Math.floor(index / 2) + 1;
    const baseName = uniqueNames[index] ?? `${lexicon.qualifiers[index % lexicon.qualifiers.length]} ${lexicon.concepts[(index * 3) % lexicon.concepts.length]}`;
    const practice = descriptionOrder[index % descriptionOrder.length]!;
    offers.push({
      name: baseName,
      branch: 'mente',
      description: `Aptitud mental de ${themeName} (nivel ${tier}): ${practice}. Aporta +${1} por rango a las tiradas de Nexo con un ritmo de práctica propio del mundo.`,
      tier,
      requiredNexo: tier,
      cost: 65 + (tier - 1) * 25,
      xpThresholdBase: 14 + intBetween(rng, 0, 6),
      xpThresholdStep: 16 + intBetween(rng, 0, 8),
      rankWeight: 1 + (rng() < 0.35 ? 1 : 0),
    });
  }
  offerCache.set(cacheKey, offers);
  return offers;
}

export function findWorldMentalSkillOffer(themeId: string | undefined, seed: string, name: string): MentalSkillOffer | undefined {
  return getWorldMentalSkillOffers(themeId, seed).find((offer) => offer.name === name);
}

/** Umbral de XP variable por tema, semilla, habilidad y rango actual. */
export function getMentalSkillXpThreshold(offer: MentalSkillOffer | undefined, rank: number): number {
  if (!offer) return Math.max(20, rank * 20);
  return Math.max(10, offer.xpThresholdBase + offer.xpThresholdStep * Math.max(0, rank));
}

/** Bonus total de las habilidades mentales aprendidas sobre las tiradas de Nexo. */
export function getMentalSkillRollBonus(state: Pick<GameState, 'themeId' | 'seed'> & { player: Pick<GameState['player'], 'skills'> }): number {
  const offers = getWorldMentalSkillOffers(state.themeId, state.seed);
  let bonus = 0;
  for (const skill of state.player.skills) {
    if (skill.branch !== 'mente') continue;
    const offer = offers.find((entry) => entry.name === skill.name);
    if (offer) bonus += Math.max(0, skill.rank) * offer.rankWeight;
  }
  return Math.min(12, bonus);
}

/** Identificador estable para sugerencias de interfaz; el guardado conserva el nombre de la aptitud. */
export function mentalSkillSeedId(themeId: string | undefined, seed: string, name: string): string {
  return `mental-${hashSeed(`${themeId ?? ''}:${seed}:${name}`).toString(16)}`;
}

/** Compatibilidad de tipado para listas combinadas de habilidades aprendibles. */
export type LearnableSkillEntry = Pick<Skill, 'name' | 'branch' | 'description'> & Partial<Pick<MentalSkillOffer, 'tier' | 'requiredNexo' | 'cost'>>;
