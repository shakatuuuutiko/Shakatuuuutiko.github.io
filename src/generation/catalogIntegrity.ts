import type { Item } from '../engine/types';
import { RESOURCE_KINDS, resourceSubcategoryOf } from '../engine/resourceCategories';
import { ITEM_COMPONENT_CATALOG, MATERIAL_CATALOG } from './catalog-fragments/items';

const normalize = (value: string): string =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * Detects item records whose visible identity is misaligned: a description that talks about a
 * different component/material, a family property that disagrees with the classification, or a
 * name that clearly belongs to another resource family.
 */
export function itemIdentityIssues(item: Item): string[] {
  const issues: string[] = [];
  if (!item.name?.trim() || !item.subtype?.trim() || !item.description?.trim()) {
    issues.push('faltan nombre, subtipo o descripción');
    return issues;
  }
  const description = normalize(item.description);
  const name = normalize(item.name);
  const subtype = normalize(item.subtype.replaceAll('_', ' '));
  if (!description.includes(name) && !description.includes(subtype)) {
    issues.push(`la descripción no corresponde a «${item.name}» (${item.subtype})`);
  }
  if (item.category === 'material' || item.category === 'carcasa') {
    const family = resourceSubcategoryOf(item);
    const declared = item.properties.find((property) => property.startsWith('familia:'))?.slice('familia:'.length);
    if (declared && declared !== family) {
      issues.push(`la familia declarada «${declared}» no coincide con la clasificación «${family}»`);
    }
    if (!(RESOURCE_KINDS as readonly string[]).includes(family)) {
      issues.push(`familia de recurso desconocida «${family}»`);
    }
    if (declared) {
      const nameFamily = resourceSubcategoryOf({ ...item, properties: [], material: '' });
      if (nameFamily !== 'otro' && nameFamily !== family) {
        issues.push(`el nombre sugiere «${nameFamily}» pero el objeto se clasifica como «${family}»`);
      }
    }
  }
  return issues;
}

export function catalogIntegrityIssues(): string[] {
  const issues: string[] = [];
  const seenIds = new Set<string>();
  for (const [category, records] of Object.entries(ITEM_COMPONENT_CATALOG)) {
    for (const record of records) {
      if (!record.id?.trim() || !record.name?.trim()) issues.push(`componente sin id/nombre en ${category}`);
      if (!Array.isArray(record.properties) || record.properties.length === 0) issues.push(`componente sin propiedades: ${record.id}`);
      if (seenIds.has(record.id)) issues.push(`id de componente duplicado: ${record.id}`);
      seenIds.add(record.id);
    }
  }
  const materialIds = new Set<string>();
  for (const material of MATERIAL_CATALOG) {
    if (!material.id?.startsWith('material-')) issues.push(`material con id inválido: ${material.id}`);
    if (!material.name?.includes(' — ')) issues.push(`material sin base y tratamiento: ${material.name}`);
    if (!Array.isArray(material.environments) || material.environments.length === 0) issues.push(`material sin entornos: ${material.id}`);
    if (!Array.isArray(material.properties) || material.properties.length === 0) issues.push(`material sin propiedades: ${material.id}`);
    if (materialIds.has(material.id)) issues.push(`id de material duplicado: ${material.id}`);
    materialIds.add(material.id);
  }
  return issues;
}
