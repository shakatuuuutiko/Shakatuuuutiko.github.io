import type { PanelId } from './preferences';
import { normalizeCommandText, parseCommandIntent } from '../engine/commandIntents';

const panelCommands: Array<[RegExp, PanelId]> = [
  [/\b(inventario|carga|equipo)\b/, 'inventario'],
  [/\b(fabricacion|fabricar|construccion|construir)\b/, 'fabricacion'],
  [/\b(investigacion|investigar|ingenieria inversa|robar informacion)\b/, 'investigacion'],
  [/\b(mapa|cartografia|rutas)\b/, 'mapa'],
  [/\b(bestiario|fauna|criaturas)\b/, 'bestiario'],
  [/\b(facciones|alianzas|organizaciones)\b/, 'facciones'],
  [/\b(mercado|comercio|precios)\b/, 'mercado'],
  [/\b(misiones|contratos)\b/, 'misiones'],
  [/\b(cicatrices|portales|anomalias)\b/, 'cicatrices'],
  [/\b(progresion|habilidades|implantes)\b/, 'progresion'],
  [/\b(registro|bitacora|mundo)\b/, 'mundo'],
];

const navigationCue = /\b(abrir|ir a|ir al|ve a|ver|mostrar|muestra|panel|pestana|seccion)\b/;
const purePanelCommand = /^(el |la |los |las |al |a )?(inventario|carga|equipo|fabricacion|fabricar|construccion|construir|investigacion|investigar|ingenieria inversa|robar informacion|mapa|cartografia|rutas|bestiario|fauna|criaturas|facciones|alianzas|organizaciones|mercado|comercio|precios|misiones|contratos|cicatrices|portales|anomalias|progresion|habilidades|implantes|registro|bitacora|mundo)$/;

export function parsePanelNavigation(text: string): PanelId | undefined {
  const command = normalizeCommandText(text);
  if (/(?:^|\s)(?:x\s*\d+|\d+\s*x)(?=\s|$)/.test(command)) return undefined;
  // Intent phrases such as "buscar criaturas" or "explorar brecha" are mechanical actions,
  // even though they contain a word that also names a panel.
  if (parseCommandIntent(command).kind !== 'none') return undefined;
  if (!navigationCue.test(command) && !purePanelCommand.test(command)) return undefined;
  return panelCommands.find(([pattern]) => pattern.test(command))?.[1];
}
