import type { WorldEvent } from '../engine/types';

export interface CanonNpcSeed {
  name: string;
  location: string;
  faction: string;
  role: string;
  personality: readonly string[];
  basicInfo: string;
  hiddenInfo: string;
  visualDescription: string;
}

/** Personajes nombrados del canon Voyage; conviven con NPCs nuevos generados por semilla. */
export const CANON_NPC_SEEDS: readonly CanonNpcSeed[] = [
  {
    name: 'Iria Voss', location: 'Aguja de Helix', faction: 'Helix Dominion',
    role: 'Operadora de recuperación', personality: ['calculadora', 'persuasiva', 'impaciente'],
    basicInfo: 'Compra información sobre bestias y tecnología antes del mercado abierto.',
    hiddenInfo: 'Sospecha que los modelos predictivos de Helix son deliberadamente defectuosos.',
    visualDescription: 'Traje corporativo negro con filamentos plateados e implante ocular azul.',
  },
  {
    name: 'Raúl Quilla', location: 'Terminal Lastre', faction: 'Los Perros de Cromo',
    role: 'Mecánico del bajo mundo', personality: ['directo', 'ingenioso', 'desconfiado'],
    basicInfo: 'Sabe qué cargamentos desaparecen de los manifiestos de Terminal Lastre.',
    hiddenInfo: 'Debe favores a dos células de Los Perros de Cromo.',
    visualDescription: 'Hombre ancho con brazos mecánicos desparejados y tatuajes de rutas en la nuca.',
  },
  {
    name: 'Sena Kade', location: 'Estación Sumergida K-9', faction: 'La Cooperativa del Umbral',
    role: 'Cazadora independiente', personality: ['observadora', 'seca', 'solidaria'],
    basicInfo: 'Vende lecturas anómalas y consejos sobre criaturas; no promete predecir una Cicatriz.',
    hiddenInfo: 'Ha visto demasiadas señales falsas para afirmar que puede predecir una Cicatriz.',
    visualDescription: 'Cabello rapado, abrigo blindado con placas de bestia y cable de extracción al cinturón.',
  },
  {
    name: 'Noem Ketz', location: 'Estación Sumergida K-9', faction: 'La Cooperativa del Umbral',
    role: 'Corredora de contratos del bajo mundo', personality: ['pragmática', 'cauta', 'informada'],
    basicInfo: 'Conoce precios, rutas y deudas; compra botín de incursión y encarga escoltas, rescates y sabotajes.',
    hiddenInfo: 'Paga a la Cooperativa para proteger sus rutas y guarda favores por cobrar con Los Perros de Cromo.',
    visualDescription: 'Cara marcada con cicatrices finas, abrigo gris remendado y lector de anomalías al cuello.',
  },
  {
    name: 'Yara Marea', location: 'Astillero del Cénit', faction: 'Astrillazos del Cénit',
    role: 'Capitana de remolcadores', personality: ['directa', 'desconfiada', 'leal'],
    basicInfo: 'Alquila boyas, vende rutas y encarga rescates de cajas hundidas.',
    hiddenInfo: 'Guarda un mapa tachado de depósitos hundidos que solo cambia por piezas de Cicatriz.',
    visualDescription: 'Trenzas saladas, mono de buzo reforzado, coderas remachadas y transceptor de muñeca.',
  },
];

/** Encuentros-semilla de Voyage convertidos en sucesos del mundo; las reglas aplican sus efectos. */
export const CANON_ENCOUNTERS: readonly Pick<WorldEvent, 'title' | 'description' | 'kind'>[] = [
  { title: 'Tormenta radiactiva', description: 'El cielo ceniciento y la lluvia de partículas cierran rutas; los refugios se llenan y los precios de filtrado suben.', kind: 'mercado' },
  { title: 'Convoy perdido', description: 'Una señal de auxilio marca un convoy atrapado con carga valiosa; rivales también siguen la baliza.', kind: 'faccion' },
  { title: 'Señales falsas', description: 'Una lectura de Cicatriz puede ser un eco engañoso; verificarla cuesta tiempo y recursos.', kind: 'cicatriz' },
  { title: 'Migración de bestias', description: 'Megafauna biomecánica atraviesa las rutas; el tránsito se vuelve hostil y deja rastros aprovechables.', kind: 'ecologia' },
  { title: 'Peaje disputado', description: 'Dos bandos disputan el paso y bloquean una ruta; el perímetro queda abierto a negociación o desvío.', kind: 'faccion' },
  { title: 'Hallazgo extra', description: 'Una reliquia atrae interés corporativo y disputa; conservarla, venderla o esconderla cambia su valor.', kind: 'mercado' },
];

/** Los cinco authorSeeds del documento Voyage quedan asociados a tipos de suceso. */
export const CANON_AUTHOR_SEEDS = [
  { id: 'presion-en-los-limites', principle: 'La exploración de frontera añade regiones procedurales.' },
  { id: 'economia-de-la-catastrofe', principle: 'Rareza y escasez alteran precios y disputas.' },
  { id: 'oscuridad-que-responde', principle: 'Las acciones previas cambian facciones, precios y rutas.' },
  { id: 'anomalia-volatil', principle: 'Las Cicatrices generan señales y riesgos variables.' },
  { id: 'esperanza-cara', principle: 'Las oportunidades y alianzas surgen después del riesgo.' },
] as const;
