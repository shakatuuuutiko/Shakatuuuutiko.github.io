import type { Building, Item, ItemCategory } from './types';

export interface CraftingMaterial {
  key: string;
  amount: number;
}

export interface ItemRecipeOutput {
  kind: 'item';
  category: ItemCategory;
  name: string;
  subtype: string;
  description: string;
  quantity?: number;
  slot?: Item['slot'];
  stats?: Record<string, number>;
  properties?: string[];
}

export interface BuildingRecipeOutput {
  kind: 'building';
  type: string;
  name: string;
  description: string;
  services: string[];
}

export interface CraftingRecipe {
  id: string;
  name: string;
  description: string;
  materials: CraftingMaterial[];
  output: ItemRecipeOutput | BuildingRecipeOutput;
  researchId?: string;
}

export const CRAFTING_RECIPES: readonly CraftingRecipe[] = [
  {
    id: 'field_patch',
    name: 'Parche de campo',
    description: 'Un vendaje sellado con polímero flexible para estabilizar heridas leves.',
    materials: [{ key: 'fibra', amount: 2 }],
    output: { kind: 'item', category: 'consumible', name: 'Parche de campo', subtype: 'parche_campo', description: 'Recupera integridad al usarlo.', quantity: 1, stats: { heal: 12 }, properties: ['primeros auxilios'] },
  },
  {
    id: 'ammo_pack',
    name: 'Munición reacondicionada',
    description: 'Cuatro cartuchos compatibles recuperados y revisados para uso de campo.',
    materials: [{ key: 'metal', amount: 2 }],
    output: { kind: 'item', category: 'material', name: 'Munición de campo', subtype: 'municion_recuperada', description: 'Munición ligera reacondicionada.', quantity: 4, properties: ['munición'] },
  },
  {
    id: 'weapon_mod',
    name: 'Módulo de arma',
    description: 'Una pieza de ajuste universal que mejora el equipo durante una modificación.',
    materials: [{ key: 'circuito', amount: 2 }],
    output: { kind: 'item', category: 'dispositivo', name: 'Módulo de arma', subtype: 'modulo_arma', description: 'Componente de precisión para modificaciones. Se consume al modificar equipo y añade +1 adicional a su atributo principal.', properties: ['modificación'] },
  },
  {
    id: 'field_toolkit',
    name: 'Kit de herramientas',
    description: 'Útiles reparables para mantenimiento básico y trabajo de campo.',
    materials: [{ key: 'metal', amount: 2 }, { key: 'circuito', amount: 1 }],
    output: { kind: 'item', category: 'herramienta', name: 'Kit de herramientas', subtype: 'herramienta_mantenimiento', description: 'Herramientas modulares para reparar y desmontar equipo. Equipado en la ranura de herramienta: +15 a la reparación y +1 a las tiradas de ingenio.', slot: 'herramienta', stats: { ingenio: 1 }, properties: ['mantenimiento', 'modular'] },
  },
  {
    id: 'field_filter',
    name: 'Filtro portátil',
    description: 'Un filtro mecánico de una sola etapa para agua con sedimentos.',
    materials: [{ key: 'fibra', amount: 2 }, { key: 'metal', amount: 1 }],
    output: { kind: 'item', category: 'herramienta', name: 'Filtro portátil', subtype: 'herramienta_filtrado', description: 'Filtro mecánico de una etapa para agua con sedimentos. Equipado en la ranura de herramienta: reduce la radiación al descansar (-3) y en 1 el incremento al viajar por páramo o marisma.', slot: 'herramienta', properties: ['filtrado de agua'] },
  },
  {
    id: 'melee_knife',
    name: 'Cuchillo de campo',
    description: 'Arma de contacto sencilla, equilibrada para golpes y cortes cortos.',
    materials: [{ key: 'metal', amount: 2 }, { key: 'fibra', amount: 1 }],
    researchId: 'research-armament',
    output: { kind: 'item', category: 'arma', name: 'Cuchillo de campo', subtype: 'cuchillo_cuerpo_a_cuerpo', description: 'Arma cuerpo a cuerpo; no utiliza munición.', slot: 'arma', stats: { damage: 3 }, properties: ['corte cinético', 'cuerpo a cuerpo'] },
  },
  {
    id: 'reconditioned_carbine',
    name: 'Carabina reacondicionada',
    description: 'Un arma de fuego de alcance medio ensamblada con piezas recuperadas.',
    materials: [{ key: 'metal', amount: 3 }, { key: 'circuito', amount: 1 }],
    researchId: 'research-armament',
    output: { kind: 'item', category: 'arma', name: 'Carabina reacondicionada', subtype: 'carabina_recuperada', description: 'Arma de fuego de alcance medio; requiere munición.', slot: 'arma', stats: { damage: 3, precision: 1 }, properties: ['proyectil cinético'] },
  },
  {
    id: 'reinforced_armor',
    name: 'Armadura modular',
    description: 'Placas reemplazables sobre un arnés de fibra resistente.',
    materials: [{ key: 'metal', amount: 3 }, { key: 'fibra', amount: 2 }],
    researchId: 'research-protection',
    output: { kind: 'item', category: 'armadura', name: 'Armadura modular', subtype: 'armadura_modular', description: 'Blindaje reparable con placas de recambio.', slot: 'torso', stats: { defense: 3 }, properties: ['protección modular'] },
  },
  {
    id: 'survey_kit',
    name: 'Kit de prospección',
    description: 'Sensores portátiles para catalogar materiales y anomalías del entorno.',
    materials: [{ key: 'circuito', amount: 2 }, { key: 'metal', amount: 1 }],
    researchId: 'research-tools',
    output: { kind: 'item', category: 'herramienta', name: 'Kit de prospección', subtype: 'herramienta_prospeccion', description: 'Instrumentos reutilizables para análisis de campo. Equipado en la ranura de herramienta: +2 a las tiradas de ingenio y +1 unidad al forrajear con éxito.', slot: 'herramienta', stats: { ingenio: 2 }, properties: ['análisis', 'prospección'] },
  },
  {
    id: 'analysis_implant',
    name: 'Implante de lectura',
    description: 'Un módulo neural de diagnóstico con interfaz de baja carga.',
    materials: [{ key: 'circuito', amount: 3 }, { key: 'reactivo', amount: 1 }],
    researchId: 'research-cybernetics',
    output: { kind: 'item', category: 'ciberware', name: 'Implante de lectura', subtype: 'implante_analisis', description: 'Interfaz de lectura que mejora el análisis del entorno.', slot: 'implante', stats: { ingenio: 2 }, properties: ['lectura de señales'] },
  },
  {
    id: 'field_shelter',
    name: 'Refugio de campaña',
    description: 'Un módulo desplegable para descanso y almacenamiento seguro.',
    materials: [{ key: 'metal', amount: 4 }, { key: 'fibra', amount: 3 }, { key: 'circuito', amount: 1 }],
    researchId: 'research-architecture',
    output: { kind: 'building', type: 'refugio', name: 'Refugio de campaña', description: 'Módulo desplegable para descanso y resguardo temporal. En su sector, descansar recupera más integridad y energía.', services: ['descanso', 'almacenamiento'] },
  },
  {
    id: 'field_workshop',
    name: 'Taller modular',
    description: 'Una mesa de montaje con herramientas y energía para reparaciones avanzadas.',
    materials: [{ key: 'metal', amount: 3 }, { key: 'circuito', amount: 3 }, { key: 'fibra', amount: 1 }],
    researchId: 'research-architecture',
    output: { kind: 'building', type: 'taller', name: 'Taller modular', description: 'Puesto permanente para mantenimiento y fabricación avanzada. En su sector, reparar suma +15 y las piezas fabricadas empiezan con +10 de condición.', services: ['fabricación', 'reparación'] },
  },
  {
    id: 'field_medkit',
    name: 'Botiquín de biofibras',
    description: 'Materiales hemostáticos y un sellador de heridas de emergencia.',
    materials: [{ key: 'fibra', amount: 2 }, { key: 'reactivo', amount: 1 }],
    researchId: 'research-medicine',
    output: { kind: 'item', category: 'consumible', name: 'Botiquín de biofibras', subtype: 'botiquin_campo', description: 'Suministro médico de mayor capacidad.', stats: { heal: 24 }, properties: ['primeros auxilios', 'biofibras'] },
  },
  {
    id: 'weapon_parts',
    name: 'Piezas de armamento',
    description: 'Conjunto de resortes, guías y piezas mecanizadas para ensamblar o reparar armas.',
    materials: [{ key: 'metal', amount: 2 }, { key: 'circuito', amount: 1 }],
    output: { kind: 'item', category: 'material', name: 'Piezas de armamento', subtype: 'pieza_arma', description: 'Componentes mecanizados para ensamblaje de armas.', quantity: 2, properties: ['componente', 'armamento'] },
  },
  {
    id: 'armor_plate',
    name: 'Placa balística',
    description: 'Placa laminada para reforzar chalecos y blindajes de campo.',
    materials: [{ key: 'metal', amount: 2 }, { key: 'fibra', amount: 1 }],
    output: { kind: 'item', category: 'material', name: 'Placa balística', subtype: 'placa_blindaje', description: 'Placa de blindaje modular para armaduras.', quantity: 1, properties: ['componente', 'blindaje'] },
  },
  {
    id: 'salvage_pistol',
    name: 'Pistola recuperada',
    description: 'Arma corta ensamblada a partir de piezas recuperadas y calibrada para uso fiable.',
    materials: [{ key: 'pieza_arma', amount: 1 }, { key: 'metal', amount: 1 }, { key: 'circuito', amount: 1 }],
    researchId: 'research-armament',
    output: { kind: 'item', category: 'arma', name: 'Pistola recuperada', subtype: 'pistola_recuperada', description: 'Arma de fuego corta; requiere munición.', slot: 'arma', stats: { damage: 2, precision: 1 }, properties: ['proyectil cinético', 'compacta'] },
  },
  {
    id: 'assault_rifle',
    name: 'Fusil de asalto modular',
    description: 'Fusil automático ensamblado con piezas mecanizadas y rail de accesorios.',
    materials: [{ key: 'pieza_arma', amount: 2 }, { key: 'metal', amount: 2 }, { key: 'circuito', amount: 1 }],
    researchId: 'research-armament',
    output: { kind: 'item', category: 'arma', name: 'Fusil de asalto modular', subtype: 'fusil_asalto', description: 'Arma de fuego automática de alto impacto; requiere munición.', slot: 'arma', stats: { damage: 4, precision: 1 }, properties: ['proyectil cinético', 'automático'] },
  },
  {
    id: 'tactical_armor',
    name: 'Armadura táctica',
    description: 'Blindaje corporal con placas intercambiables y acolchado de fibra.',
    materials: [{ key: 'placa_blindaje', amount: 2 }, { key: 'fibra', amount: 2 }, { key: 'metal', amount: 1 }],
    researchId: 'research-protection',
    output: { kind: 'item', category: 'armadura', name: 'Armadura táctica', subtype: 'armadura_tactica', description: 'Protección corporal militar con placas reemplazables.', slot: 'torso', stats: { defense: 4 }, properties: ['protección modular', 'táctica'] },
  },
  {
    id: 'reinforced_helmet',
    name: 'Casco reforzado',
    description: 'Casco balístico con visor sellado y forro absorbente.',
    materials: [{ key: 'placa_blindaje', amount: 1 }, { key: 'fibra', amount: 1 }, { key: 'circuito', amount: 1 }],
    researchId: 'research-protection',
    output: { kind: 'item', category: 'armadura', name: 'Casco reforzado', subtype: 'casco_reforzado', description: 'Protección craneal con visor y sellado ambiental.', slot: 'cabeza', stats: { defense: 2, temple: 1 }, properties: ['balístico', 'sellado'] },
  },
  {
    id: 'military_field_kit',
    name: 'Kit militar de campo',
    description: 'Equipo de campaña con herramientas de mantenimiento, navegación y brecha.',
    materials: [{ key: 'metal', amount: 2 }, { key: 'circuito', amount: 2 }, { key: 'fibra', amount: 1 }],
    researchId: 'research-tools',
    output: { kind: 'item', category: 'herramienta', name: 'Kit militar de campo', subtype: 'herramienta_militar', description: 'Equipo militar multiusos. Equipado: +2 ingenio y mejora de mantenimiento en campo.', slot: 'herramienta', stats: { ingenio: 2, temple: 1 }, properties: ['militar', 'mantenimiento', 'navegación'] },
  },
  {
    id: 'combat_implant',
    name: 'Implante de combate',
    description: 'Implante neural-motor que mejora reflejos y coordinación bajo estrés.',
    materials: [{ key: 'circuito', amount: 2 }, { key: 'reactivo', amount: 1 }, { key: 'pieza_arma', amount: 1 }],
    researchId: 'research-cybernetics',
    output: { kind: 'item', category: 'ciberware', name: 'Implante de combate', subtype: 'implante_combate', description: 'Aumenta reflejos y respuesta táctica.', slot: 'implante', stats: { reflejos: 2, fuerza: 1 }, properties: ['militar', 'neural'] },
  },
  {
    id: 'beast_bio_sealant',
    name: 'Sellador de biofibras',
    description: 'Emulsión hemostática obtenida de tejidos de bestias desmanteladas.',
    materials: [{ key: 'muestra de bestia', amount: 1 }, { key: 'fibra', amount: 2 }],
    researchId: 'research-medicine',
    output: { kind: 'item', category: 'consumible', name: 'Sellador de biofibras', subtype: 'sellador_biologico', description: 'Suministro médico de origen biológico de alta potencia.', stats: { heal: 30 }, properties: ['primeros auxilios', 'biofibras'] },
  },
  {
    id: 'chitin_carapace_plate',
    name: 'Placa de caparazón',
    description: 'Placa laminar tallada de la armadura natural de una bestia.',
    materials: [{ key: 'muestra de bestia', amount: 1 }, { key: 'metal', amount: 2 }],
    researchId: 'research-protection',
    output: { kind: 'item', category: 'material', name: 'Placa de caparazón', subtype: 'placa_blindaje', description: 'Placa orgánica reforzada para armaduras modulares.', quantity: 2, properties: ['componente', 'blindaje', 'muestra de bestia'] },
  },
  {
    id: 'fang_edge_knife',
    name: 'Cuchillo de colmillo',
    description: 'Hoja de filo biomineral montada sobre un mango reforzado.',
    materials: [{ key: 'muestra de bestia', amount: 1 }, { key: 'pieza_arma', amount: 1 }],
    researchId: 'research-armament',
    output: { kind: 'item', category: 'arma', name: 'Cuchillo de colmillo', subtype: 'cuchillo_biomineral', description: 'Arma cuerpo a cuerpo de filo orgánico; no consume munición.', slot: 'arma', stats: { damage: 4 }, properties: ['corte cinético', 'cuerpo a cuerpo', 'muestra de bestia'] },
  },
];

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function getCraftingMaterialCount(items: readonly Item[], key: string): number {
  const normalizedKey = normalize(key);
  return items.reduce((total, item) => {
    if (item.category !== 'material') return total;
    const searchable = normalize(`${item.name} ${item.subtype} ${item.material} ${item.properties.join(' ')}`);
    return searchable.includes(normalizedKey) ? total + item.quantity : total;
  }, 0);
}

export function getCraftingAvailability(recipe: CraftingRecipe, items: readonly Item[]): { available: boolean; missing: CraftingMaterial[] } {
  const missing = recipe.materials.filter((material) => getCraftingMaterialCount(items, material.key) < material.amount);
  return { available: missing.length === 0, missing };
}

export function consumeCraftingMaterials(items: Item[], materials: readonly CraftingMaterial[]): Item[] {
  let remainingItems = items;
  for (const material of materials) {
    let remaining = material.amount;
    remainingItems = remainingItems.flatMap((item) => {
      if (remaining <= 0 || item.category !== 'material') return [item];
      const searchable = normalize(`${item.name} ${item.subtype} ${item.material} ${item.properties.join(' ')}`);
      if (!searchable.includes(normalize(material.key))) return [item];
      const consumed = Math.min(item.quantity, remaining);
      remaining -= consumed;
      return item.quantity > consumed ? [{ ...item, quantity: item.quantity - consumed }] : [];
    });
  }
  return remainingItems;
}

export function isRecipeUnlocked(recipe: CraftingRecipe, unlockedRecipeIds: readonly string[]): boolean {
  return !recipe.researchId || unlockedRecipeIds.includes(recipe.id);
}

export function getRecipeById(recipeId: string): CraftingRecipe | undefined {
  return CRAFTING_RECIPES.find((recipe) => recipe.id === recipeId);
}

export function getRecipeBuildingOutput(recipe: CraftingRecipe): BuildingRecipeOutput | undefined {
  return recipe.output.kind === 'building' ? recipe.output : undefined;
}

export function buildCraftedBuilding(seed: string, output: BuildingRecipeOutput): Building {
  return {
    id: `building-${seed}`,
    seed,
    name: output.name,
    type: output.type,
    description: output.description,
    condition: 100,
    era: 'reconstruccion',
    services: [...output.services],
  };
}
