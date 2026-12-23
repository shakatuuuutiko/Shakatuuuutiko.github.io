import type { Creature, Environment, FactionKind } from './types';

export type WorldThemeId =
  | 'tierra_2184'
  | 'aetheria'
  | 'yermos_de_sal'
  | 'abismo_de_faro'
  | 'frontera_orbital'
  | 'imperio_de_vapor';

export const DEFAULT_WORLD_THEME_ID: WorldThemeId = 'tierra_2184';

export interface WorldTerms {
  scar: string;
  scars: string;
  credits: string;
  currencyShort: string;
  radiation: string;
  chrome: string;
  sector: string;
  faction: string;
  relic: string;
  anomaly: string;
}

export interface WorldTheme {
  id: WorldThemeId;
  name: string;
  era: string;
  tagline: string;
  description: string;
  signature: string;
  glyph: string;
  accent: string;
  accentAlt: string;
  environments: readonly Environment[];
  creatureOrigins: readonly NonNullable<Creature['origin']>[];
  factionKinds: readonly FactionKind[];
  regionNames: readonly string[];
  factionNames: readonly string[];
  scarNames: readonly string[];
  dimensionNames: readonly string[];
  traits: readonly string[];
  defaultProfession: string;
  professionLabels: Readonly<Record<string, string>>;
  terms: WorldTerms;
  openingLine: (playerName: string, locationName: string, scarName: string) => string;
}

export const WORLD_THEMES: readonly WorldTheme[] = [
  {
    id: 'tierra_2184',
    name: 'Tierra 2184',
    era: 'COLAPSO // NEÓN',
    tagline: 'Megaciudades, corporaciones y Cicatrices dimensionales',
    description: 'El canon original: tras el colapso, la humanidad sobrevive entre torres de neón, páramos contaminados y portales que no obedecen a ninguna ley.',
    signature: 'Cyberpunk de frontera',
    glyph: 'NEX',
    accent: '#47e8c1',
    accentAlt: '#8b7dff',
    environments: ['neon', 'ruinas', 'paramo', 'orbital', 'subterraneo'],
    creatureOrigins: ['biomecanica', 'sintetica', 'dimensional', 'original'],
    factionKinds: ['corporacion', 'militar', 'sindicato', 'cazadores', 'comunidad', 'ciencia'],
    regionNames: ['Sector de Neón', 'Cinturón de Ruinas', 'Páramo de Ceniza', 'Órbita Baja'],
    factionNames: ['Sindicato del Umbral', 'Dirección Helix', 'Cofradía de la Cicatriz', 'Bloque de Sulfuro', 'Red de Supervivencia', 'Instituto de Frontera'],
    scarNames: ['Cicatriz de Vidrio', 'Cicatriz del Eco', 'Umbral K-9', 'Cicatriz de Sal Negra'],
    dimensionNames: ['Pliegue de Neón', 'Cámara de Reserva', 'Subsuelo Invertido'],
    traits: ['residuo de precolapso', 'señal cifrada'],
    defaultProfession: 'Cazador de Cicatrices',
    professionLabels: {
      'Cazador de Cicatrices': 'Cazador de Cicatrices',
      'Mercenario corporativo': 'Mercenario corporativo',
      'Técnico de ruinas': 'Técnico de ruinas',
      'Contrabandista': 'Contrabandista',
      'Superviviente independiente': 'Superviviente independiente',
    },
    terms: {
      scar: 'Cicatriz', scars: 'Cicatrices', credits: 'créditos', currencyShort: 'CR',
      radiation: 'Radiación', chrome: 'CHROME', sector: 'SECTOR', faction: 'FACCIÓN',
      relic: 'Reliquia', anomaly: 'Anomalía',
    },
    openingLine: (playerName, locationName, scarName) =>
      `${playerName} abre el registro en ${locationName}. Una lectura de ${scarName} llega con dos coordenadas incompletas.`,
  },
  {
    id: 'aetheria',
    name: 'Aetheria',
    era: 'ERA DE LOS ECOS',
    tagline: 'Reinos suspendidos, runas vivas y bestias mitológicas',
    description: 'Un archipiélago de tierras flotantes sostenidas por éter cristalizado. Los gremios custodian las Fracturas y negocian con criaturas de mesa y mito.',
    signature: 'Fantasía arcana',
    glyph: 'AET',
    accent: '#d8a6ff',
    accentAlt: '#f3cb7c',
    environments: ['paramo', 'marisma', 'subterraneo', 'ruinas'],
    creatureOrigins: ['mitologica', 'fantastica', 'original', 'dimensional'],
    factionKinds: ['cazadores', 'comunidad', 'ciencia', 'sindicato', 'militar'],
    regionNames: ['Archipiélago de Lumen', 'Bosque de Ceniza Dulce', 'Meseta de los Ecos', 'Foso de Cristal'],
    factionNames: ['Gremio de la Brújula', 'Corte de la Llama Fría', 'Círculo de Sal y Runa', 'Guardia del Puente', 'Hermandad del Éter', 'Cónclave de las Alas'],
    scarNames: ['Fractura del Canto', 'Fractura de Ópalo', 'Hendra de Aether', 'Fractura del Rey Caído'],
    dimensionNames: ['Jardín Sin Suelo', 'Torre de los Ecos', 'Reino del Crepúsculo'],
    traits: ['resonancia rúnica', 'rastro de éter'],
    defaultProfession: 'Cazador de Cicatrices',
    professionLabels: {
      'Cazador de Cicatrices': 'Rastreador de Fracturas',
      'Mercenario corporativo': 'Espada de los Gremios',
      'Técnico de ruinas': 'Cartógrafo de Runas',
      'Contrabandista': 'Corredor del Éter',
      'Superviviente independiente': 'Errante de los Ecos',
    },
    terms: {
      scar: 'Fractura', scars: 'Fracturas', credits: 'monedas de ámbar', currencyShort: 'ÁMB',
      radiation: 'Miasma', chrome: 'RUNAS', sector: 'TERRITORIO', faction: 'GREMIO',
      relic: 'Reliquia', anomaly: 'Prodigio',
    },
    openingLine: (playerName, locationName, scarName) =>
      `${playerName} llega a ${locationName} con el pergamino aún tibio. Los campanarios señalan ${scarName}: el éter se está agrietando otra vez.`,
  },
  {
    id: 'yermos_de_sal',
    name: 'Yermos de Sal',
    era: 'DESPUÉS DEL ÚLTIMO SOL',
    tagline: 'Dunas radiadas, tribus y chatarra de un imperio muerto',
    description: 'Un desierto inmenso donde las tormentas de sal desentierran ciudades enteras. No hay redes ni leyes salvo el agua, el combustible y la palabra dada.',
    signature: 'Yermo postapocalíptico',
    glyph: 'SAL',
    accent: '#f0a35e',
    accentAlt: '#e86f57',
    environments: ['paramo', 'ruinas', 'subterraneo'],
    creatureOrigins: ['real', 'biomecanica', 'original'],
    factionKinds: ['militar', 'comunidad', 'sindicato', 'cazadores'],
    regionNames: ['Cuenca de la Sal', 'Dunas de Óxido', 'Ciudad Enterrada', 'Cañón del Último Sol'],
    factionNames: ['Caravana del Agua', 'Tribu de la Chatarra', 'Legión del Pozo', 'Sindicato del Combustible', 'Hijos del Polvo', 'Patrulla de la Duna'],
    scarNames: ['Herida de la Duna', 'Herida del Pozo Negro', 'Falla de Sal', 'Herida del Último Sol'],
    dimensionNames: ['Bóveda Enterrada', 'Espejismo Sólido', 'Caverna de Ceniza'],
    traits: ['cicatriz de tormenta', 'piel mineralizada'],
    defaultProfession: 'Superviviente independiente',
    professionLabels: {
      'Cazador de Cicatrices': 'Rastreador de Heridas',
      'Mercenario corporativo': 'Escolta de Caravanas',
      'Técnico de ruinas': 'Recolector de Chatarra',
      'Contrabandista': 'Contrabandista de Agua',
      'Superviviente independiente': 'Nómada del Yermo',
    },
    terms: {
      scar: 'Herida', scars: 'Heridas', credits: 'pecios', currencyShort: 'PEC',
      radiation: 'Contaminación', chrome: 'PRÓTESIS', sector: 'PARAJE', faction: 'CLAN',
      relic: 'Hallazgo', anomaly: 'Falla',
    },
    openingLine: (playerName, locationName, scarName) =>
      `${playerName} descarga el equipo en ${locationName}. El viento trae tierra de ${scarName} y el mapa marca agua a dos jornadas.`,
  },
  {
    id: 'abismo_de_faro',
    name: 'Abismo de Faro',
    era: 'SIN AMANECER',
    tagline: 'Niebla eterna, cultos y geometrías que no deberían existir',
    description: 'Una costa sumergida bajo una bruma luminosa. Los faros siguen girando hacia tierras que aparecen solo cuando nadie las mira directamente.',
    signature: 'Horror cósmico',
    glyph: 'AB',
    accent: '#8fa8ff',
    accentAlt: '#c3e0d6',
    environments: ['marisma', 'subterraneo', 'neon', 'cicatriz'],
    creatureOrigins: ['dimensional', 'original', 'mitologica'],
    factionKinds: ['cazadores', 'ciencia', 'comunidad', 'sindicato'],
    regionNames: ['Marisma del Faro', 'Puerto Sin Orillas', 'Galerías de la Marea', 'Banco de la Niebla'],
    factionNames: ['Orden del Faro Ciego', 'Sociedad de los Sedimentos', 'Culto de la Marea Baja', 'Guardia de la Linterna', 'Hermandad del Susurro', 'Archivo Sumergido'],
    scarNames: ['Hendra del Faro', 'Hendra Sin Reflejo', 'Abertura de la Marea', 'Hendra del Vigía'],
    dimensionNames: ['Sala de los Ecos', 'Puerto Invertido', 'Cámara Sin Ángulos'],
    traits: ['eco de otro puerto', 'geometría inestable'],
    defaultProfession: 'Cazador de Cicatrices',
    professionLabels: {
      'Cazador de Cicatrices': 'Investigador de Hendras',
      'Mercenario corporativo': 'Guardia del Faro',
      'Técnico de ruinas': 'Archivista de la Niebla',
      'Contrabandista': 'Barquero de la Bruma',
      'Superviviente independiente': 'Náufrago de la Costa',
    },
    terms: {
      scar: 'Hendra', scars: 'Hendras', credits: 'ofrendas', currencyShort: 'OFR',
      radiation: 'Corrupción', chrome: 'INJERTOS', sector: 'ZONA', faction: 'ORDEN',
      relic: 'Vestigio', anomaly: 'Manifestación',
    },
    openingLine: (playerName, locationName, scarName) =>
      `${playerName} enciende la linterna en ${locationName}. La niebla trae el nombre de ${scarName} escrito al revés en el cristal.`,
  },
  {
    id: 'frontera_orbital',
    name: 'Frontera Orbital',
    era: 'SIGLO DE LAS ESTACIONES',
    tagline: 'Anillos habitados, IA tutelares y brechas en el vacío',
    description: 'La humanidad se repartió entre estaciones y mundos de baja gravedad. Cada Brecha abre un corredor a ecosistemas imposibles que las estaciones intentan explotar.',
    signature: 'Ciencia ficción de frontera',
    glyph: 'ORB',
    accent: '#7fd8ff',
    accentAlt: '#b2a4ff',
    environments: ['orbital', 'ruinas', 'cicatriz', 'subterraneo'],
    creatureOrigins: ['sintetica', 'dimensional', 'original', 'biomecanica'],
    factionKinds: ['ciencia', 'corporacion', 'militar', 'sindicato', 'cazadores'],
    regionNames: ['Anillo de Kepler', 'Dique de Hielo', 'Estación Órbita Nueve', 'Cinturón de Cascos'],
    factionNames: ['Consorcio de Órbita', 'Junta de Navegación', 'Cuerpo de Brechas', 'Sindicato de Cascos', 'Instituto Helios', 'Flota de Reserva'],
    scarNames: ['Brecha de Kepler', 'Brecha del Dique', 'Corredor Nulo', 'Brecha de Órbita Nueve'],
    dimensionNames: ['Cámara de Gravedad Cero', 'Jardín de Titania', 'Eco de una Estación Perdida'],
    traits: ['residuo de vacío', 'telemetría fantasma'],
    defaultProfession: 'Técnico de ruinas',
    professionLabels: {
      'Cazador de Cicatrices': 'Operador de Brechas',
      'Mercenario corporativo': 'Seguridad de Estación',
      'Técnico de ruinas': 'Ingeniero de Cascos',
      'Contrabandista': 'Corredor de Cinturón',
      'Superviviente independiente': 'Colono Independiente',
    },
    terms: {
      scar: 'Brecha', scars: 'Brechas', credits: 'créditos orbitales', currencyShort: 'ORB',
      radiation: 'Irradiación', chrome: 'IMPLANTES', sector: 'MÓDULO', faction: 'CONSORCIO',
      relic: 'Artefacto', anomaly: 'Anomalía',
    },
    openingLine: (playerName, locationName, scarName) =>
      `${playerName} registra acceso en ${locationName}. El sensor de casco detecta ${scarName} y una señal de socorro con fecha de mañana.`,
  },
  {
    id: 'imperio_de_vapor',
    name: 'Imperio de Vapor',
    era: 'EDAD DE LAS CALDERAS',
    tagline: 'Engranajes, dirigibles y fallas etéreas bajo la niebla de hollín',
    description: 'Ciudades de latón y pistones se elevan sobre terrenos que cambian de forma. Los gremios industriales compiten por dominar las Fallas que alimentan sus calderas.',
    signature: 'Steampunk industrial',
    glyph: 'VAP',
    accent: '#e2c17a',
    accentAlt: '#c97b5d',
    environments: ['ruinas', 'subterraneo', 'marisma', 'paramo'],
    creatureOrigins: ['real', 'mitologica', 'biomecanica'],
    factionKinds: ['sindicato', 'militar', 'comunidad', 'ciencia', 'cazadores'],
    regionNames: ['Distrito de las Calderas', 'Pantano de Latón', 'Altiplano de los Dirigibles', 'Minas del Corazón'],
    factionNames: ['Gremio de los Pistones', 'Compañía del Dirigible', 'Cámara de Válvulas', 'Liga del Carbón', 'Sociedad Cronométrica', 'Guardia de la Caldera'],
    scarNames: ['Falla de la Caldera', 'Falla del Dirigible', 'Grietas del Corazón', 'Falla de Latón'],
    dimensionNames: ['Fábrica Sin Techo', 'Sala de los Engranajes', 'Ciudad Bajo el Vapor'],
    traits: ['hollín metálico', 'engranaje simbiótico'],
    defaultProfession: 'Técnico de ruinas',
    professionLabels: {
      'Cazador de Cicatrices': 'Inspector de Fallas',
      'Mercenario corporativo': 'Guardia de Gremio',
      'Técnico de ruinas': 'Maquinista de Campo',
      'Contrabandista': 'Contrabandista de Válvulas',
      'Superviviente independiente': 'Operario Libre',
    },
    terms: {
      scar: 'Falla', scars: 'Fallas', credits: 'soberanos', currencyShort: 'SOB',
      radiation: 'Hollín', chrome: 'AUTÓMATAS', sector: 'DISTRITO', faction: 'GREMIO',
      relic: 'Mecanismo', anomaly: 'Falla Etérea',
    },
    openingLine: (playerName, locationName, scarName) =>
      `${playerName} revisa los manómetros en ${locationName}. La aguja salta sin presión: ${scarName} vuelve a abrirse bajo las calderas.`,
  },
];

export function getWorldTheme(id: string | undefined): WorldTheme {
  return WORLD_THEMES.find((theme) => theme.id === id) ?? WORLD_THEMES[0]!;
}

export function isWorldThemeId(value: unknown): value is WorldThemeId {
  return typeof value === 'string' && WORLD_THEMES.some((theme) => theme.id === value);
}

export function worldProfessionLabel(theme: WorldTheme, profession: string): string {
  return theme.professionLabels[profession] ?? profession;
}
