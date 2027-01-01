import type { Item } from '../engine/types';
import { resourceSubcategoryOf, type ResourceKind } from '../engine/resourceCategories';
export { RESOURCE_SUBCATEGORIES, resourceSubcategoryOf } from '../engine/resourceCategories';
export type { ResourceKind } from '../engine/resourceCategories';

export type InventorySort = 'recent' | 'name' | 'value' | 'condition' | 'quantity';
export type InventoryCategory = 'all' | Item['category'];
export type ResourceSubcategory = 'all' | ResourceKind;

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
  { id: 'caja', label: 'Cajas' },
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
