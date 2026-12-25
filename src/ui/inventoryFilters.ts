import type { Item } from '../engine/types';

export type InventorySort = 'recent' | 'name' | 'value' | 'condition' | 'quantity';
export type InventoryCategory = 'all' | Item['category'];
export type ResourceKind = 'municion' | 'piezas' | 'metal' | 'ceramica' | 'fibra' | 'bio' | 'polimero' | 'circuito' | 'otro';
export type ResourceSubcategory = 'all' | ResourceKind;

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

export const INVENTORY_CATEGORIES: ReadonlyArray<{ id: InventoryCategory; label: string }> = [
  { id: 'all', label: 'Todo' },
  { id: 'arma', label: 'Armas' },
  { id: 'armadura', label: 'Armaduras' },
  { id: 'herramienta', label: 'Herramientas' },
  { id: 'ciberware', label: 'Implantes' },
  { id: 'consumible', label: 'Consumibles' },
  { id: 'material', label: 'Recursos' },
  { id: 'carcasa', label: 'Cuerpos' },
  { id: 'dispositivo', label: 'Dispositivos' },
  { id: 'reliquia', label: 'Reliquias' },
];

const normalize = (value: string): string =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const itemSearchText = (item: Item): string => normalize([
  item.name,
  item.category,
  item.subtype,
  item.material,
  item.rarity,
  item.quality,
  item.contextBiomeName ?? '',
  ...item.properties,
].join(' '));

/** Classifies a resource by its procedural component name and base material family. */
export function resourceSubcategoryOf(item: Item): ResourceKind {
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

export interface InventoryFilterOptions {
  query?: string;
  category?: InventoryCategory;
  resourceSubcategory?: ResourceSubcategory;
  equippedOnly?: boolean;
  equippedIds?: ReadonlySet<string>;
  sort?: InventorySort;
}

export function filterAndSortInventory(items: readonly Item[], options: InventoryFilterOptions = {}): Item[] {
  const {
    query = '',
    category = 'all',
    resourceSubcategory = 'all',
    equippedOnly = false,
    equippedIds,
    sort = 'recent',
  } = options;
  const needle = normalize(query.trim());
  return items
    .filter((item) => category === 'all' || item.category === category)
    .filter((item) => category !== 'material' || resourceSubcategory === 'all' || resourceSubcategoryOf(item) === resourceSubcategory)
    .filter((item) => !equippedOnly || Boolean(equippedIds?.has(item.id)))
    .filter((item) => !needle || itemSearchText(item).includes(needle))
    .slice()
    .sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name, 'es');
      if (sort === 'value') return (b.value * b.quantity) - (a.value * a.quantity) || a.name.localeCompare(b.name, 'es');
      if (sort === 'condition') return b.condition - a.condition || a.name.localeCompare(b.name, 'es');
      if (sort === 'quantity') return b.quantity - a.quantity || a.name.localeCompare(b.name, 'es');
      return 0;
    });
}
