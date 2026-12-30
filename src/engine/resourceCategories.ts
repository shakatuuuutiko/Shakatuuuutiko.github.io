import type { Item } from './types';

export type ResourceKind = 'municion' | 'piezas' | 'metal' | 'ceramica' | 'fibra' | 'bio' | 'polimero' | 'circuito' | 'otro';
export const RESOURCE_KINDS: readonly ResourceKind[] = ['municion', 'piezas', 'metal', 'ceramica', 'fibra', 'bio', 'polimero', 'circuito', 'otro'];
export const MAX_RESOURCE_BATCH_UNITS = 10_000;

export const RESOURCE_SUBCATEGORIES: ReadonlyArray<{ id: ResourceKind; label: string }> = [
  { id: 'piezas', label: 'Piezas y componentes' },
  { id: 'metal', label: 'Metal y aleaciones' },
  { id: 'ceramica', label: 'Cerámica y vidrio' },
  { id: 'fibra', label: 'Fibras y tejidos' },
  { id: 'bio', label: 'Biomateriales' },
  { id: 'polimero', label: 'Polímeros y geles' },
  { id: 'circuito', label: 'Circuitos y energía' },
  { id: 'municion', label: 'Munición' },
  { id: 'otro', label: 'Otros' },
];

const normalize = (value: string): string => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Classifies resources consistently for inventory filters and quantity-aware batch actions. */
export function resourceSubcategoryOf(item: Item): ResourceKind {
  const explicit = item.properties.find((property) => property.startsWith('familia:'));
  if (explicit) {
    const family = explicit.slice('familia:'.length);
    if ((RESOURCE_KINDS as readonly string[]).includes(family)) return family as ResourceKind;
  }
  const text = normalize(`${item.material} ${item.name} ${item.subtype} ${item.properties.join(' ')}`);
  if (/(municion|cartucho|bala|ammo)/.test(text)) return 'municion';
  if (/(pieza_arma|placa_blindaje|componente|repuesto|modulo|fabricado)/.test(text)) return 'piezas';
  if (/(circuito|electron|chip|datos|sensor|microbateria|cable superconductor|conductor)/.test(text)) return 'circuito';
  if (/(acero|cobre|titanio|aluminio|niquel|hierro|cromo|tungsteno|ferrita|metal|chatarra|aleacion)/.test(text)) return 'metal';
  if (/(ceramica|vidrio|porcelana|silice|carburo|cristal|basalto)/.test(text)) return 'ceramica';
  if (/(fibra|aramida|lino|seda|hifa|tela|tejido|cuero)/.test(text)) return 'fibra';
  if (/(quitina|colageno|cartilago|membrana|resina|bio|organo|micelio|muestra de bestia|carcasa|cuerpo de bestia)/.test(text)) return 'bio';
  if (/(polimero|gel|espuma|sintetico)/.test(text)) return 'polimero';
  return 'otro';
}
