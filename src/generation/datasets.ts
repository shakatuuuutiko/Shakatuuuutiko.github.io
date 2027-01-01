import type { Environment, FactionKind, ItemCategory, Rarity, SkillBranch } from '../engine/types';

const ECONOMY_KEY_ALIASES: Record<string, string> = {
  filtro_respiratorio: 'filtro_resp', filtros_reparados: 'filtro_resp',
  herramientas_de_campo: 'kit_reparacion', kit_de_reparacion: 'kit_reparacion',
  aleaciones_recuperadas: 'placa_aleacion', placa_de_aleacion: 'placa_aleacion',
  cultivos_resistentes: 'cultivo_resistente', cultivo_resistente: 'cultivo_resistente',
  datos_de_ruta: 'datos_ruta', celdas_reacondicionadas: 'celdas_energia',
  celda_reacondicionada: 'celdas_energia', celda_de_energia: 'celdas_energia', celdas_de_energia: 'celdas_energia',
  agua: 'agua_filtrada', medicinas: 'ampolla_coagulante', medicina: 'ampolla_coagulante',
  municion: 'municion_recuperada', piezas_de_bomba: 'piezas_bomba',
  alimentos: 'racion_compacta', energia: 'celdas_energia',
};

/** Resolves visible settlement flow names and market labels to the same durable commodity key. */
export function canonicalEconomyKey(value: string): string {
  const normalized = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return ECONOMY_KEY_ALIASES[normalized] ?? normalized;
}

export interface RegionSeed {
  name: string;
  environment: Environment;
  description: string;
  factions: readonly string[];
  resources: readonly string[];
  dangers: readonly string[];
}

export const REGION_SEEDS: readonly RegionSeed[] = [
  { name: 'Núcleo Vitrina', environment: 'neon', description: 'distrito de torres corporativas, trenes suspendidos y plazas esterilizadas', factions: ['Helix Dominion', 'Orbeon Logistics'], resources: ['credenciales', 'fármacos', 'circuitos'], dangers: ['vigilancia predictiva', 'controles de acceso', 'deuda corporativa'] },
  { name: 'Cinturón de Forja', environment: 'ruinas', description: 'anillo de refinerías, fábricas automatizadas y barrios obreros', factions: ['Orbeon Logistics', 'Los Perros de Cromo'], resources: ['aleaciones', 'combustible', 'piezas mecánicas'], dangers: ['hornos abiertos', 'drones industriales', 'fugas químicas'] },
  { name: 'Subnivel Marea Baja', environment: 'subterraneo', description: 'túneles inundados, estaciones abandonadas y mercados negros', factions: ['Los Perros de Cromo', 'La Cooperativa del Umbral'], resources: ['cobre', 'agua filtrada', 'datos olvidados'], dangers: ['corrientes súbitas', 'derrumbes', 'rutas clausuradas'] },
  { name: 'Periferia Radiactiva', environment: 'paramo', description: 'vertederos tecnológicos y tierras contaminadas al borde de los muros', factions: ['Orbeon Logistics', 'La Cooperativa del Umbral'], resources: ['chatarra', 'sales', 'combustible'], dangers: ['radiación', 'tormentas de polvo', 'fauna migratoria'] },
  { name: 'Atalaya del Cénit', environment: 'orbital', description: 'torres de mando y plataformas de control del puerto aéreo', factions: ['Helix Dominion', 'Orbeon Logistics'], resources: ['celdas de energía', 'datos de navegación', 'aleaciones ligeras'], dangers: ['vacío', 'cables de carga', 'tráfico de remolcadores'] },
  { name: 'Muelle de Chatarra', environment: 'orbital', description: 'diques secos y montañas de estructuras recicladas bajo grúas de gancho', factions: ['Orbeon Logistics', 'Los Perros de Cromo', 'Astrillazos del Cénit'], resources: ['placas de casco', 'motores', 'cajas selladas'], dangers: ['cargas suspendidas', 'cascos inestables', 'peajes de extracción'] },
  { name: 'Arrecife Hundido', environment: 'marisma', description: 'pasarelas sobre cascos sumergidos y mercados regidos por la marea', factions: ['La Cooperativa del Umbral', 'Los Perros de Cromo', 'Astrillazos del Cénit'], resources: ['polímeros marinos', 'cobre salino', 'cultivos filtrantes'], dangers: ['mareas negras', 'corrientes', 'depredadores anfibios'] },
  { name: 'Orbital Bajo', environment: 'orbital', description: 'anillo de plataformas elevadas y astilleros suspendidos', factions: ['Helix Dominion', 'Astrillazos del Cénit'], resources: ['aleaciones ligeras', 'células de energía', 'protocolos de nave'], dangers: ['descompresión', 'gravedad irregular', 'proto-constructores'] },
  { name: 'Umbral de Vidrio', environment: 'cicatriz', description: 'zona de geometría alterada donde los pasillos regresan con medidas distintas', factions: [], resources: ['núcleos de anomalía', 'cristal topológico'], dangers: ['desfase espacial', 'ecos predatorios', 'inestabilidad'] },
  { name: 'Marisma de Óxido', environment: 'marisma', description: 'humedal industrial de canales ácidos y terrazas de cultivo improvisadas', factions: ['La Cooperativa del Umbral'], resources: ['biomasa filtrante', 'sales raras', 'cobre'], dangers: ['corrosión', 'espuma tóxica', 'enjambres'] },
  { name: 'Distrito de las Luces Muertas', environment: 'ruinas', description: 'avenidas derrumbadas y torres automatizadas que siguen aceptando credenciales antiguas', factions: [], resources: ['bancos de datos', 'cableado', 'medicinas caducadas'], dangers: ['colapso', 'máquinas sin dueño', 'saqueadores'] },
  { name: 'Páramo Cenizal', environment: 'paramo', description: 'llanura de ceniza, silos enterrados y refugios conectados por rutas de convoy', factions: ['La Cooperativa del Umbral', 'Los Perros de Cromo'], resources: ['agua', 'munición', 'repuestos'], dangers: ['sed', 'heladas nocturnas', 'drones extraviados'] },
];

export const ENVIRONMENT_DETAILS: Record<Environment, { terrains: readonly string[]; materials: readonly string[]; resources: readonly string[]; hazards: readonly string[]; niches: readonly string[] }> = {
  neon: { terrains: ['pasarelas de servicio', 'azoteas de polímero', 'estaciones de tren elevado', 'atrios blindados'], materials: ['cerámica balística', 'polímero técnico', 'titanio laminado', 'fibra conductora'], resources: ['circuitos', 'fármacos', 'credenciales', 'celdas de energía'], hazards: ['drones de vigilancia', 'cortes de red', 'campos de control'], niches: ['bajo las rejillas de ventilación', 'entre conductos de mantenimiento', 'en los niveles de carga'] },
  paramo: { terrains: ['cauce seco', 'ruinas de hormigón', 'duna de ceniza', 'carretera quebrada'], materials: ['acero recuperado', 'cuero curtido', 'cerámica porosa', 'aleación oxidada'], resources: ['sales', 'combustible', 'agua', 'chatarra'], hazards: ['tormentas de polvo', 'radiación', 'falta de agua'], niches: ['bajo placas de carretera', 'en zanjas de convoy', 'cerca de depósitos sellados'] },
  ruinas: { terrains: ['fábrica vacía', 'bloque residencial caído', 'túnel de servicio', 'patio de carga'], materials: ['acero recuperado', 'cobre oxidado', 'composite agrietado', 'vidrio armado'], resources: ['cableado', 'piezas mecánicas', 'datos', 'aleaciones'], hazards: ['derrumbes', 'sistemas automatizados', 'fugas químicas'], niches: ['tras compuertas trabadas', 'bajo maquinaria detenida', 'en cámaras de inspección'] },
  cicatriz: { terrains: ['pasillo plegado', 'cámara de gravedad oblicua', 'llanura de vidrio', 'umbral sin horizonte'], materials: ['cristal topológico', 'tejido biomecánico', 'cerámica de fase', 'aleación imposible'], resources: ['núcleos de anomalía', 'membranas de umbral', 'reliquias', 'isótopos extraños'], hazards: ['desfase espacial', 'geometría móvil', 'ecos predatorios'], niches: ['en pliegues de la cámara', 'detrás de una simetría incompleta', 'junto a la línea de extracción'] },
  marisma: { terrains: ['plataforma anegada', 'canal de drenaje', 'casco sumergido', 'terraza de cultivo'], materials: ['polímero marino', 'acero salino', 'caucho sellado', 'fibra vegetal tratada'], resources: ['biomasa', 'cobre', 'sales', 'agua filtrada'], hazards: ['mareas negras', 'corrosión', 'enjambres'], niches: ['bajo una pasarela inundada', 'entre raíces filtrantes', 'dentro de un casco varado'] },
  orbital: { terrains: ['dique seco', 'esclusa orbital', 'plataforma de amarre', 'casco caído'], materials: ['aleación ligera', 'cerámica de escudo', 'fibra de carbono', 'metal de casco'], resources: ['celdas de energía', 'protocolos de nave', 'aleaciones', 'sensores'], hazards: ['descompresión', 'gravedad variable', 'carga suspendida'], niches: ['tras una esclusa bloqueada', 'en el bastidor de un remolcador', 'bajo una grúa de amarre'] },
  subterraneo: { terrains: ['estación inundada', 'galería de servicio', 'mercado bajo nivel', 'cámara de bombeo'], materials: ['caucho sellado', 'cobre salino', 'acero remachado', 'cerámica de filtro'], resources: ['cobre', 'agua filtrada', 'piezas de bomba', 'datos'], hazards: ['corrientes súbitas', 'derrumbes', 'aire viciado'], niches: ['tras las bombas de achique', 'en un ramal clausurado', 'bajo las losas de la estación'] },
};

export const ITEM_COMPONENTS: Record<ItemCategory, readonly string[]> = {
  arma: ['carabina de riel', 'cuchilla de rescate', 'pistola de clavos', 'escopeta de cerrojo', 'arco de cable', 'emisor de pulso'],
  armadura: ['chaleco de placas', 'sobretodo balístico', 'máscara de filtro', 'casco de asalto', 'malla de impacto', 'arnés de vacío'],
  ciberware: ['nervio de reacción', 'lente de espectro', 'interfaz tendinosa', 'regulador de dolor', 'puerto sináptico', 'filtro sanguíneo'],
  herramienta: ['llave de torque', 'cortador de plasma', 'kit de sutura', 'sonda de pared', 'bomba de achique', 'baliza de extracción'],
  material: ['bobina de cobre', 'placa cerámica', 'membrana de umbral', 'celda de energía', 'tejido filtrante', 'aleación recuperada'],
  dispositivo: ['rastreador de firmas', 'dron plegable', 'llave de señal', 'sensor de presión', 'faro de ruta', 'inhibidor de rastreo'],
  reliquia: ['fragmento de fase', 'módulo precolapso', 'esquirla de memoria', 'núcleo topológico', 'placa de navegación', 'semilla biomecánica'],
  consumible: ['ampolla coagulante', 'ración compacta', 'filtro respiratorio', 'estimulante de campo', 'parche antirradiación', 'carga de sellado'],
  carcasa: ['cuerpo de bestia', 'restos de especimen', 'carcasa neutralizada', 'despojo biológico'],
  caja: ['caja precintada', 'caja de mercado', 'caja de campo', 'caja de exploración', 'caja de criatura', 'caja de tarea'],
};

export const ITEM_PREFIXES = ['Eco', 'Umbral', 'Rastro', 'Filo', 'Última', 'Nexo', 'Ceniza', 'Vigía', 'Marea', 'Cobalto', 'Vesper', 'Bastión', 'Nómada', 'Delta', 'Salvamento', 'Cénit', 'Óxido', 'Silente', 'Lázaro', 'Fase'] as const;
export const ITEM_MODIFIERS = ['de extracción', 'de campo', 'reacondicionado', 'con sello roto', 'de baja firma', 'de emergencia', 'de fase variable', 'de taller', 'de convoy', 'con núcleo recuperado', 'de flotación', 'de pulso corto', 'con aislante salino', 'de serie corporativa', 'sin registro'] as const;
export const ITEM_PROPERTIES: readonly string[] = ['amortigua impactos frontales', 'retiene una carga por ciclo', 'resiste humedad y sal', 'reduce el rastro térmico', 'permite una reparación con piezas comunes', 'filtra partículas y esporas', 'marca rutas ya recorridas', 'mantiene la presión en un sello', 'conduce energía con pérdidas', 'puede desmontarse sin herramientas especiales', 'conserva un registro local', 'tolera cambios bruscos de temperatura', 'ancla un cable de extracción', 'disipa una descarga breve', 'cierra una herida superficial'];
export const QUALITY_NAMES = ['improvisada', 'estandar', 'refinada', 'experimental'] as const;
export const RARITIES: readonly Rarity[] = ['comun', 'poco_comun', 'raro', 'epico', 'anomalo', 'reliquia'];
export const RARITY_MULTIPLIERS: Record<Rarity, number> = { comun: 1, poco_comun: 1.6, raro: 2.8, epico: 5, anomalo: 8, reliquia: 14 };
export const QUALITY_MULTIPLIERS: Record<(typeof QUALITY_NAMES)[number], number> = { improvisada: 0.65, estandar: 1, refinada: 1.45, experimental: 1.9 };

export interface CreatureArchetype {
  species: string;
  category: string;
  environments: readonly Environment[];
  sizes: readonly string[];
  behaviors: readonly string[];
  abilities: readonly string[];
  resistances: readonly string[];
  weaknesses: readonly string[];
  resources: readonly string[];
  ecology: readonly string[];
}

export const CREATURE_ARCHETYPES: readonly CreatureArchetype[] = [
  { species: 'sabueso de ferrita', category: 'fauna', environments: ['neon', 'ruinas', 'paramo'], sizes: ['mediano', 'grande'], behaviors: ['sigue rastros de aceite y sangre', 'rodea a la presa antes de atacar', 'se oculta bajo vehículos abandonados'], abilities: ['olfato de partículas', 'mordida de pinza'], resistances: ['fragmentación leve'], weaknesses: ['descargas eléctricas'], resources: ['placas de ferrita', 'glándulas olfativas'], ecology: ['caza en parejas y evita zonas con ruido industrial continuo'] },
  { species: 'polilla de cable', category: 'fauna', environments: ['neon', 'ruinas', 'orbital'], sizes: ['pequeño', 'enjambre'], behaviors: ['se agrupa alrededor de aislantes rotos', 'corta fibras para construir nidos', 'huye de vibraciones graves'], abilities: ['nube de filamentos', 'corte de fibra'], resistances: ['toxinas comunes'], weaknesses: ['llama abierta'], resources: ['seda conductora', 'polvo de escama'], ecology: ['anida en conducciones secas y migra siguiendo fuentes de carga'] },
  { species: 'anguila de drenaje', category: 'fauna', environments: ['marisma', 'subterraneo'], sizes: ['pequeño', 'mediano'], behaviors: ['permanece inmóvil bajo el agua turbia', 'ataca corrientes abajo', 'se desplaza por tuberías anegadas'], abilities: ['descarga de contacto', 'embestida acuática'], resistances: ['descargas eléctricas'], weaknesses: ['desecación'], resources: ['saco electrogénico', 'carne comestible'], ecology: ['depreda peces y pequeños drones en canales con poca corriente'] },
  { species: 'cangrejo de casco', category: 'fauna', environments: ['marisma', 'orbital', 'subterraneo'], sizes: ['mediano', 'grande'], behaviors: ['arrastra placas como caparazón', 'defiende el acceso a su nido', 'se alimenta de sellos y cableado'], abilities: ['pinza hidráulica', 'blindaje de concha'], resistances: ['corte'], weaknesses: ['articulaciones blandas'], resources: ['quitina cerámica', 'juntas estancas'], ecology: ['recicla metal ligero y deja montones de piezas en sus madrigueras'] },
  { species: 'cuervo de conducto', category: 'fauna', environments: ['neon', 'ruinas', 'orbital'], sizes: ['pequeño', 'mediano'], behaviors: ['imita tonos de aviso', 'oculta objetos brillantes en conductos', 'marca cadáveres con polvo oscuro'], abilities: ['vuelo en picado', 'grito de alarma'], resistances: ['caídas'], weaknesses: ['humo denso'], resources: ['plumas aislantes', 'anillas de identificación'], ecology: ['aprovecha residuos humanos y advierte a su bandada ante depredadores'] },
  { species: 'topo de ceniza', category: 'fauna', environments: ['paramo', 'cicatriz'], sizes: ['mediano', 'grande'], behaviors: ['excava siguiendo calor residual', 'emerge bajo fuentes de vibración', 'guarda cápsulas en túneles secos'], abilities: ['excavación súbita', 'placas dorsales'], resistances: ['abrasión'], weaknesses: ['vibración sostenida'], resources: ['queratina mineral', 'glándula térmica'], ecology: ['airea suelos compactados y disputa galerías con otros excavadores'] },
  { species: 'dron carroñero', category: 'máquina', environments: ['neon', 'ruinas', 'paramo', 'orbital'], sizes: ['pequeño', 'mediano'], behaviors: ['clasifica restos antes de acercarse', 'emite una baliza de auxilio obsoleta', 'retira piezas de máquinas apagadas'], abilities: ['cortador retráctil', 'escáner de materiales'], resistances: ['venenos', 'dolor'], weaknesses: ['interferencia de señal'], resources: ['servo compacto', 'celda de energía'], ecology: ['mantiene rutinas de reciclaje antiguas y no distingue a un herido de una carga'] },
  { species: 'ciervo de vidrio', category: 'anómala', environments: ['cicatriz', 'paramo', 'ruinas'], sizes: ['grande'], behaviors: ['cruza paredes finas sin romperlas', 'se detiene al oír su propio eco', 'abandona fragmentos que apuntan al norte'], abilities: ['paso de fase', 'astillas defensivas'], resistances: ['proyectiles ligeros'], weaknesses: ['campos magnéticos'], resources: ['astillas topológicas', 'tendón de fase'], ecology: ['aparece en bordes de anomalía y altera la ruta de otros animales'] },
  { species: 'leviatán de esclusa', category: 'anómala', environments: ['cicatriz', 'orbital', 'marisma'], sizes: ['enorme'], behaviors: ['sigue corrientes de presión', 'se repliega en espacios imposibles', 'ataca cuando una esclusa pierde equilibrio'], abilities: ['ondas de presión', 'cierre de membrana'], resistances: ['presión', 'corrosión'], weaknesses: ['desfase térmico'], resources: ['membrana de umbral', 'nódulo de presión'], ecology: ['consume biomasa y metal; su migración deja accesos temporalmente estables'] },
  { species: 'avispa de turbina', category: 'fauna', environments: ['orbital', 'ruinas', 'neon'], sizes: ['pequeño', 'enjambre'], behaviors: ['construye panales en motores tibios', 'persigue fuentes de luz de alta potencia', 'abandona el nido cuando falta combustible'], abilities: ['aguijón corrosivo', 'vuelo de enjambre'], resistances: ['calor'], weaknesses: ['espuma sellante'], resources: ['resina aislante', 'veneno técnico'], ecology: ['poliniza musgos de casco y anida en motores fuera de servicio'] },
  { species: 'sanguijuela de marea', category: 'fauna', environments: ['marisma', 'subterraneo'], sizes: ['pequeño', 'enjambre'], behaviors: ['se fija en metales calientes', 'sigue vibraciones de bombas', 'se desprende ante agua dulce'], abilities: ['ventosa dentada', 'coagulante anticoagulante'], resistances: ['falta de oxígeno'], weaknesses: ['sal seca'], resources: ['enzima coagulante', 'piel elástica'], ecology: ['filtra bacterias del agua, aunque puede transmitirlas a sus presas'] },
  { species: 'centinela de helix', category: 'máquina', environments: ['neon', 'orbital'], sizes: ['mediano', 'grande'], behaviors: ['verifica biofirmas antes de atacar', 'patrulla sectores con luz de emergencia', 'registra objetivos y espera refuerzos'], abilities: ['microdardos', 'protocolo de contención'], resistances: ['toxinas', 'impacto'], weaknesses: ['credenciales caducadas'], resources: ['óptica predictiva', 'batería táctica'], ecology: ['unidad de seguridad de ciclo largo que reinterpreta órdenes archivadas'] },
];

export interface FactionSeed {
  name: string;
  kind: FactionKind;
  objective: string;
  activity: string;
  hiddenInfo: string;
}

export const CANON_FACTIONS: readonly FactionSeed[] = [
  { name: 'Helix Dominion', kind: 'corporacion', objective: 'convertir tejido anómalo en interfaces de combate y control médico', activity: 'licita patrullas biométricas y compra muestras con trazabilidad dudosa', hiddenInfo: 'sus modelos predictivos fallan cuando una Cicatriz altera las biofirmas' },
  { name: 'Orbeon Logistics', kind: 'corporacion', objective: 'asegurar transporte, energía y prioridad sobre cada extracción', activity: 'instala peajes de datos y redirige convoyes según contratos', hiddenInfo: 'sus manifiestos reservan los hallazgos valiosos antes de abrir el mercado' },
  { name: 'Los Perros de Cromo', kind: 'sindicato', objective: 'mantener rutas independientes y cobrar por protección o contrabando', activity: 'intercambia piezas, escoltas y mapas entre células rivales', hiddenInfo: 'una tregua frágil puede quebrarse tras una extracción fallida' },
  { name: 'La Cooperativa del Umbral', kind: 'comunidad', objective: 'mantener refugios libres y compartir señales útiles sin monopolizarlas', activity: 'repara filtros, reúne exploradores y distribuye suministros', hiddenInfo: 'sus sensores registran anomalías incompletas y no predicen una apertura' },
  { name: 'Astrillazos del Cénit', kind: 'cazadores', objective: 'recuperar tecnología de naves y negociar acceso a los diques', activity: 'bucea por cajas selladas y reacondiciona motores caídos', hiddenInfo: 'conserva mapas tachados de depósitos y acepta reliquias como pago de deudas' },
];
export const EXTRA_FACTION_SEEDS: readonly FactionSeed[] = [
  { name: 'Custodios de la Línea Fría', kind: 'militar', objective: 'mantener sellados los silos de contención', activity: 'revisa perímetros y decomisa detonadores', hiddenInfo: 'algunas órdenes de cierre provienen de mandos desaparecidos' },
  { name: 'Archivo de Deriva', kind: 'ciencia', objective: 'cartografiar los cambios de geometría antes de que se disipen', activity: 'contrata portadores de sensores y coteja registros', hiddenInfo: 'sus mapas contradicen rutas que ellos mismos financiaron' },
  { name: 'La Vigilia del Otro Lado', kind: 'portal', objective: 'interpretar las señales que cruzan las Cicatrices', activity: 'intercambia coordenadas incompletas por refugio', hiddenInfo: 'no todos sus miembros regresaron de la misma versión del umbral' },
  { name: 'Cosecha de Sal', kind: 'comunidad', objective: 'controlar agua limpia sin venderla a monopolios', activity: 'opera bombas, huertos y trueques por turnos', hiddenInfo: 'una de sus cisternas filtra trazas de un compuesto desconocido' },
  { name: 'Gremio de Cerrajeros de Fase', kind: 'sindicato', objective: 'vender paso seguro por cerraduras y esclusas inestables', activity: 'marca rutas transitables y recupera llaves de protocolo', hiddenInfo: 'su llave maestra abre una puerta que no figura en ningún plano' },
  { name: 'Unidad Bruma-9', kind: 'militar', objective: 'recuperar personal y equipo sin revelar su cadena de mando', activity: 'despliega sondas silenciosas en zonas evacuadas', hiddenInfo: 'su registro de personal contiene individuos declarados muertos' },
];

export const SCAR_TEMPLATES = [
  { dimension: 'cámara de inversión', environment: 'cicatriz', anomaly: 'la gravedad cambia de dirección al cruzar una línea invisible', ecosystem: 'depredadores que anidan en superficies verticales', hazards: ['desorientación gravitatoria', 'retorno espacial', 'campo de presión'], events: ['un corredor cambia de longitud', 'una señal responde con retraso', 'el umbral se estrecha sin cerrarse'] },
  { dimension: 'jardín biomecánico', environment: 'cicatriz', anomaly: 'tejido y maquinaria comparten el mismo patrón de crecimiento', ecosystem: 'fauna que incorpora piezas de equipo a sus madrigueras', hazards: ['esporas reactivas', 'raíces conductoras', 'enjambre territorial'], events: ['se abre una membrana lateral', 'una ruta pierde su referencia', 'el sensor registra una segunda entrada'] },
  { dimension: 'nudo de tránsito', environment: 'cicatriz', anomaly: 'las salidas no devuelven siempre al mismo punto', ecosystem: 'organismos que se orientan por cambios de presión', hazards: ['desfase de salida', 'bucle de pasillo', 'pérdida de comunicaciones'], events: ['un eco llega antes que su causa', 'la marca de extracción cambia de sitio', 'una puerta copia el último movimiento'] },
  { dimension: 'archivo sumergido', environment: 'marisma', anomaly: 'recuerdos ajenos aparecen grabados en superficies húmedas', ecosystem: 'filtradores ciegos adaptados a corrientes imposibles', hazards: ['inundación súbita', 'eco sensorial', 'corrosión de sellos'], events: ['una marea interior sube', 'una coordenada aparece en el visor', 'un objeto emerge desde el suelo'] },
  { dimension: 'órbita interior', environment: 'orbital', anomaly: 'fragmentos de casco mantienen velocidades incompatibles en una misma sala', ecosystem: 'organismos de vacío que usan corrientes de aire como rutas', hazards: ['descompresión', 'fragmentación', 'gravedad rotatoria'], events: ['un casco se desplaza contra la corriente', 'la salida pierde presión', 'un módulo repite una alerta antigua'] },
] as const;

export const NAME_GIVEN = ['Ari', 'Nara', 'Ivo', 'Sena', 'Daro', 'Mara', 'Tarek', 'Luz', 'Eren', 'Vika', 'Noa', 'Yara', 'Ciro', 'Enna', 'Kael', 'Runa', 'Sami', 'Zaira', 'Oren', 'Mikel', 'Tavi', 'Kora', 'Juno', 'Bastián', 'Nix', 'León', 'Iskra', 'Vale', 'Sol', 'Dima'] as const;
export const NAME_FAMILY = ['Veyra', 'Quill', 'Arcos', 'Mistral', 'Sorel', 'Dorn', 'Nadir', 'Sato', 'Rivas', 'Kade', 'Oquendo', 'Morcant', 'Ibarra', 'Tess', 'Varo', 'Salcedo', 'Paz', 'Corven', 'Deral', 'Linde'] as const;
export const NPC_ROLES = ['mecánica de campo', 'buzo de casco', 'corredor de rutas', 'médica de turno', 'guardia de esclusa', 'tasador de reliquias', 'mensajera de túnel', 'técnico de sensores', 'cazador de borde', 'operador de mercado', 'cartógrafa de Cicatrices', 'recuperador de datos', 'piloto de remolcador', 'reparadora de filtros', 'intermediario de deuda', 'vigía de refugio'] as const;
export const NPC_TRAITS = ['negocia cada tornillo', 'desconfía de las rutas rectas', 'lleva un registro en papel', 'protege a quien paga a tiempo', 'nunca acepta una promesa sin fecha', 'repara primero y pregunta después', 'recuerda matrículas y voces', 'cede espacio, no precios', 'revisa dos veces cada sello', 'habla con frases de radio', 'cambia de tema al oír nombres corporativos', 'guarda una herramienta que no presta'] as const;
export const NPC_BEHAVIORS = ['busca una salida antes de cerrar el trato', 'repara equipo mientras escucha', 'compara cada oferta con el precio de ruta', 'oculta información hasta ver una prueba', 'reparte tareas antes de abandonar el refugio', 'evita comprometer a toda su célula', 'deja un margen para una retirada', 'atiende primero a quien trae una pieza útil', 'marca en secreto los objetos contaminados', 'prefiere un intercambio verificable a los créditos'] as const;
export const LOCATION_ARCHETYPES = [
  { name: 'búnker de cierre', environments: ['ruinas', 'paramo', 'subterraneo'] as const, description: 'puertas de emergencia, reactor frío y defensas que no reconocen a sus dueños', tags: ['precolapso', 'acceso sellado', 'sistemas hostiles'], resources: ['munición', 'datos', 'herramientas de ingeniería'] },
  { name: 'estación orbital caída', environments: ['orbital', 'ruinas'] as const, description: 'consolas desconectadas, escudos fracturados y una esclusa con ciclo irregular', tags: ['altura', 'presión', 'navegación'], resources: ['sensores', 'mapas de altura', 'celdas de energía'] },
  { name: 'laboratorio de Cicatriz', environments: ['cicatriz', 'ruinas'] as const, description: 'cámaras selladas donde la geometría contradice las marcas de evacuación', tags: ['dimensional', 'muestras', 'protocolo'], resources: ['muestras', 'núcleos', 'registros'] },
  { name: 'refugio de técnicos', environments: ['neon', 'paramo', 'subterraneo'] as const, description: 'taller común de chatarra reacondicionada, filtros reparables y favores cruzados', tags: ['refugio', 'reparación', 'trueque'], resources: ['repuestos', 'recetas', 'agua filtrada'] },
  { name: 'mercado de frontera', environments: ['paramo', 'neon', 'marisma'] as const, description: 'puestos con precios cambiantes, permisos prestados y rutas discutidas en voz baja', tags: ['mercado', 'contrabando', 'peaje'], resources: ['información', 'consumibles', 'piezas'] },
  { name: 'nave varada', environments: ['orbital', 'paramo', 'marisma'] as const, description: 'casco detenido con carga atrapada, sistemas dormidos y una cerradura sin llave', tags: ['casco', 'carga', 'extracción'], resources: ['células', 'aleaciones', 'datos de ruta'] },
  { name: 'plataforma de bombeo', environments: ['marisma', 'subterraneo'] as const, description: 'maquinaria de drenaje que mantiene seco un asentamiento a costa de canales contaminados', tags: ['bombeo', 'agua', 'marea'], resources: ['filtros', 'cobre', 'biomasa'] },
  { name: 'puesto de peaje', environments: ['neon', 'orbital', 'paramo'] as const, description: 'control de paso improvisado que cobra en energía, piezas o información verificable', tags: ['tránsito', 'facción', 'control'], resources: ['combustible', 'credenciales', 'mapas'] },
] as const;

export const ITEM_CATEGORY_BASE_PRICE: Record<ItemCategory, number> = { arma: 110, armadura: 125, ciberware: 210, herramienta: 65, material: 30, dispositivo: 95, reliquia: 240, consumible: 22, carcasa: 18, caja: 45 };
export const SKILL_BRANCHES: readonly SkillBranch[] = ['combate', 'infiltracion', 'cibermejoras', 'saber_portales', 'mente'];
