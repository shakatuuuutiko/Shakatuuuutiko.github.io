import type { PanelId } from './preferences';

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

export function parsePanelNavigation(text: string): PanelId | undefined {
  const command = text.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return panelCommands.find(([pattern]) => pattern.test(command))?.[1];
}
