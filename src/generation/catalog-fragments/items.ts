import type { Environment, ItemCategory } from '../../engine/types';

export type ItemComponentRecord = { id: string; name: string; environments?: readonly Environment[]; properties?: readonly string[] };
export type MaterialRecord = { id: string; name: string; environments: readonly Environment[]; properties: readonly string[]; rarity?: 'comun' | 'poco_comun' | 'raro' | 'epico' | 'anomalo' | 'reliquia' };

const E: Record<string, readonly Environment[]> = {
  urbano: ['neon', 'ruinas'], ruinas: ['ruinas'], desierto: ['paramo', 'ruinas'], cicatriz: ['cicatriz', 'ruinas'], pantano: ['marisma', 'subterraneo'], orbital: ['orbital', 'neon'], subsuelo: ['subterraneo', 'ruinas'], silvestre: ['paramo', 'marisma'], mixto: ['neon', 'paramo', 'ruinas', 'cicatriz', 'marisma', 'orbital', 'subterraneo'],
};

const components = (category: ItemCategory, names: readonly string[], environments: readonly Environment[], properties: readonly string[] = []): ItemComponentRecord[] =>
  names.map((name, index) => ({ id: `${category}-${String(index + 1).padStart(2, '0')}-${slug(name)}`, name, environments, properties }));
const slug = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const ITEM_COMPONENT_CATALOG: Record<ItemCategory, readonly ItemComponentRecord[]> = {
  arma: components('arma', ['Hoja monomolecular', 'Cañón electromagnético', 'Pistola de riel compacta', 'Emisor de arco', 'Módulo de puntería', 'Culata amortiguada', 'Cargador inteligente', 'Filo cerámico', 'Lanzador de dardos', 'Bobina de inducción', 'Tambor de munición', 'Mecanismo de cerrojo', 'Silenciador de fase', 'Arpón de cable', 'Cámara de combustión', 'Mira espectral', 'Empuñadura biométrica', 'Núcleo de pulso'], E.urbano, ['reparable', 'modular']),
  armadura: components('armadura', ['Placa torácica laminada', 'Casco sellado', 'Malla balística', 'Refuerzo de rodilla', 'Hombrera reactiva', 'Visor antiirradiación', 'Filtro respiratorio acorazado', 'Capa de camuflaje', 'Guantelete blindado', 'Greba articulada', 'Escudo desplegable', 'Forro aislante', 'Placa cerámica', 'Arnés de carga', 'Máscara de presión', 'Cuello antifragmentación', 'Capa de dispersión térmica', 'Sellos de vacío'], E.mixto, ['protección', 'reparable']),
  ciberware: components('ciberware', ['Interfaz cortical', 'Ojo de espectro', 'Mano protésica', 'Filtro sanguíneo implantable', 'Conector neural', 'Malla subdérmica', 'Procesador auxiliar', 'Músculo artificial', 'Receptor de radio neural', 'Regulador endocrino', 'Implante de memoria', 'Módulo de reflejos', 'Pulmón de respaldo', 'Puerto de diagnóstico', 'Batería biológica', 'Piel de camuflaje', 'Ancla de equilibrio', 'Traductor de señales'], E.urbano, ['implantable', 'modular']),
  herramienta: components('herramienta', ['Llave de trinquete', 'Cortador de plasma', 'Kit de sutura', 'Taladro de carburo', 'Pinza aislada', 'Sonda de diagnóstico', 'Cizalla hidráulica', 'Lector de circuitos', 'Filtro de extracción', 'Multímetro de campo', 'Palanca telescópica', 'Soldador de arco', 'Cuerda de anclaje', 'Cuchilla de despiece', 'Mazo de impacto', 'Sellador de fisuras', 'Lupa espectral', 'Kit de microrreparación'], E.mixto, ['reutilizable', 'reparable']),
  material: components('material', ['Lingote de acero recuperado', 'Fibra de carbono', 'Cerámica balística', 'Cable superconductor', 'Polímero sellante', 'Lámina de cobre', 'Cristal fotónico', 'Resina micelial', 'Gel conductor', 'Compuesto de grafeno', 'Piel curtida de mutante', 'Polvo de ferrita', 'Malla de titanio', 'Esponja de filtrado', 'Membrana de portal', 'Microbatería intacta', 'Placa de circuito precolapso', 'Hilo de sutura sintético'], E.mixto, ['componente', 'intercambiable']),
  dispositivo: components('dispositivo', ['Baliza de rastreo', 'Dron de inspección', 'Radio de banda estrecha', 'Proyector holográfico', 'Sensor de movimiento', 'Terminal portátil', 'Bomba de vacío', 'Repetidor de señal', 'Cámara térmica', 'Sonda de Cicatriz', 'Generador de campo', 'Lector de biomasa', 'Trampa de proximidad', 'Purificador de agua', 'Batería de respaldo', 'Traductor de patrones', 'Ancla de coordenadas', 'Emisor de pulso sónico'], E.mixto, ['portátil', 'alimentado']),
  reliquia: components('reliquia', ['Núcleo de archivo precolapso', 'Llave de bóveda corporativa', 'Moneda de la vieja red', 'Prisma de memoria', 'Sello de evacuación', 'Matriz de navegación orbital', 'Fragmento de IA tutelar', 'Cápsula de datos cifrada', 'Medallón de la primera colonia', 'Mapa de tránsito imposible', 'Reloj de cuarzo intacto', 'Insignia de unidad desaparecida', 'Disco de vidrio fotónico', 'Protocolo de acceso raíz', 'Semilla de biobanco', 'Ídolo de pliegue', 'Carta de evacuación sellada', 'Módulo de control de portal'], E.cicatriz, ['único', 'histórico']),
  consumible: components('consumible', ['Ampolla coagulante', 'Ración de algas', 'Estimulante de reflejos', 'Filtro de agua desechable', 'Antídoto de esporas', 'Parche dérmico', 'Carga de batería', 'Inhalador bronquial', 'Cápsula de sales', 'Gel cicatrizante', 'Inyección antirradiación', 'Cartucho de oxígeno', 'Suero de micelio', 'Pastilla purificadora', 'Carga de nanorreparación', 'Dosis de estabilizador', 'Tónico de vigilia', 'Sellador de emergencia'], E.mixto, ['consumible', 'uso limitado']),
  carcasa: components('carcasa', ['Cuerpo de bestia', 'Restos de especimen', 'Carcasa neutralizada', 'Despojo biológico'], E.mixto, ['desmantelable', 'muestra organica']),
  caja: components('caja', ['Caja precintada de mercado', 'Caja de campo de exploración', 'Caja de restos de criatura', 'Caja de recompensa de tarea', 'Caja sellada de origen desconocido', 'Caja de suministros de facción'], E.mixto, ['sellada', 'contenedor']),
};

type MaterialBase = { name: string; family: string; environments: readonly Environment[]; properties: readonly string[]; rarity: MaterialRecord['rarity'] };
const MATERIAL_BASES: readonly MaterialBase[] = [
  { name: 'Acero de vigas precolapso', family: 'metal', environments: E.ruinas, properties: ['recuperado precolapso', 'estructural', 'ferromagnético'], rarity: 'poco_comun' },
  { name: 'Cobre de cableado antiguo', family: 'metal', environments: E.urbano, properties: ['recuperado precolapso', 'conductor', 'reciclable'], rarity: 'comun' },
  { name: 'Titanio de instrumental médico', family: 'metal', environments: E.urbano, properties: ['recuperado precolapso', 'biocompatible', 'anticorrosivo'], rarity: 'raro' },
  { name: 'Aluminio aeronáutico', family: 'metal', environments: E.orbital, properties: ['recuperado precolapso', 'ligero', 'estructural'], rarity: 'poco_comun' },
  { name: 'Níquel de batería industrial', family: 'metal', environments: E.ruinas, properties: ['recuperado precolapso', 'electroquímico', 'tóxico en polvo'], rarity: 'poco_comun' },
  { name: 'Hierro meteórico de Cicatriz', family: 'metal', environments: E.cicatriz, properties: ['Cicatriz', 'alta densidad', 'magnetizado'], rarity: 'anomalo' },
  { name: 'Cromo de blindaje militar', family: 'metal', environments: E.desierto, properties: ['precolapso', 'reflectante', 'resistente al calor'], rarity: 'raro' },
  { name: 'Tungsteno de contrapeso orbital', family: 'metal', environments: E.orbital, properties: ['tecnociencia', 'alta densidad', 'refractario'], rarity: 'raro' },
  { name: 'Acero de ferrita micelial', family: 'metal', environments: E.pantano, properties: ['biomineralizado', 'conductor', 'simbiótico'], rarity: 'epico' },
  { name: 'Vidrio volcánico del páramo', family: 'ceramica', environments: E.desierto, properties: ['geológico', 'cortante', 'frágil'], rarity: 'comun' },
  { name: 'Cerámica de blindaje precolapso', family: 'ceramica', environments: E.ruinas, properties: ['recuperado precolapso', 'aislante', 'antifragmentación'], rarity: 'poco_comun' },
  { name: 'Porcelana de laboratorio', family: 'ceramica', environments: E.urbano, properties: ['tecnociencia', 'inerte', 'resistente a reactivos'], rarity: 'poco_comun' },
  { name: 'Sílice de portal cristalizada', family: 'ceramica', environments: E.cicatriz, properties: ['Cicatriz', 'piezoeléctrico', 'resonante'], rarity: 'anomalo' },
  { name: 'Carburo de perforación', family: 'ceramica', environments: E.subsuelo, properties: ['industrial', 'abrasivo', 'alta dureza'], rarity: 'poco_comun' },
  { name: 'Cristal fotónico de archivo', family: 'ceramica', environments: E.orbital, properties: ['recuperado precolapso', 'almacena luz', 'óptico'], rarity: 'raro' },
  { name: 'Basalto poroso de marisma', family: 'ceramica', environments: E.pantano, properties: ['geológico', 'filtrante', 'poroso'], rarity: 'comun' },
  { name: 'Fibra de carbono de fuselaje', family: 'fibra', environments: E.orbital, properties: ['recuperado precolapso', 'ligero', 'alta tensión'], rarity: 'poco_comun' },
  { name: 'Aramida de chaleco policial', family: 'fibra', environments: E.urbano, properties: ['recuperado precolapso', 'antibalístico', 'tejible'], rarity: 'comun' },
  { name: 'Lino mutado del páramo', family: 'fibra', environments: E.desierto, properties: ['cultivado', 'biodegradable', 'fibroso'], rarity: 'comun' },
  { name: 'Seda de polilla cenicienta', family: 'fibra', environments: E.desierto, properties: ['biomaterial', 'ligera', 'aislante'], rarity: 'poco_comun' },
  { name: 'Hifa tensora de micelio', family: 'fibra', environments: E.pantano, properties: ['micelio', 'autoensamblable', 'elástica'], rarity: 'raro' },
  { name: 'Cable de nanofibra óptica', family: 'fibra', environments: E.orbital, properties: ['tecnociencia', 'transmite datos', 'frágil'], rarity: 'raro' },
  { name: 'Quitina de escarabajo acorazado', family: 'bio', environments: E.silvestre, properties: ['biomaterial', 'ligera', 'segmentable'], rarity: 'comun' },
  { name: 'Colágeno de megafauna', family: 'bio', environments: E.desierto, properties: ['biomaterial', 'flexible', 'reparable'], rarity: 'poco_comun' },
  { name: 'Cartílago de leviatán marismeño', family: 'bio', environments: E.pantano, properties: ['biomaterial', 'amortiguador', 'húmedo'], rarity: 'raro' },
  { name: 'Membrana de hongo filtrador', family: 'bio', environments: E.pantano, properties: ['micelio', 'filtrante', 'regenerativo'], rarity: 'poco_comun' },
  { name: 'Resina de árbol de ceniza', family: 'bio', environments: E.desierto, properties: ['biomaterial', 'adhesivo', 'combustible'], rarity: 'comun' },
  { name: 'Órgano electroplásmico', family: 'bio', environments: E.cicatriz, properties: ['Cicatriz', 'bioeléctrico', 'inestable'], rarity: 'anomalo' },
  { name: 'Polímero de aislamiento criogénico', family: 'polimero', environments: E.orbital, properties: ['recuperado precolapso', 'aislante', 'flexible'], rarity: 'poco_comun' },
  { name: 'Gel conductor de tecnociencia', family: 'polimero', environments: E.urbano, properties: ['tecnociencia', 'conductor', 'sellante'], rarity: 'raro' },
  { name: 'Polímero autorreparable de portal', family: 'polimero', environments: E.cicatriz, properties: ['Cicatriz', 'autorreparable', 'metamaterial'], rarity: 'epico' },
  { name: 'Espuma cerámica de cápsula orbital', family: 'polimero', environments: E.orbital, properties: ['recuperado precolapso', 'aislante térmico', 'ultraligera'], rarity: 'raro' },
];

const TREATMENTS: Record<string, readonly { label: string; properties: readonly string[] }[]> = {
  metal: [
    { label: 'laminado en frío', properties: ['laminado', 'alta resistencia'] }, { label: 'recocido de precisión', properties: ['recocido', 'maleable'] }, { label: 'recubierto contra corrosión', properties: ['anticorrosivo', 'sellado'] }, { label: 'templado por inducción', properties: ['endurecido', 'resistente al desgaste'] }, { label: 'microperforado para disipación', properties: ['disipador', 'ventilado'] }, { label: 'sinterizado con polvo compatible', properties: ['sinterizado', 'reparable'] },
  ],
  ceramica: [
    { label: 'vitrificado', properties: ['vitrificado', 'impermeable'] }, { label: 'sinterizado a alta presión', properties: ['sinterizado', 'alta dureza'] }, { label: 'pulido óptico', properties: ['pulido', 'superficie precisa'] }, { label: 'reforzado con microfibras cerámicas', properties: ['reforzado', 'resistente a impacto'] }, { label: 'grabado para anclaje', properties: ['texturizado', 'fijación mecánica'] }, { label: 'sellado con esmalte inerte', properties: ['sellado', 'resistente a químicos'] },
  ],
  fibra: [
    { label: 'trenzado de tensión cruzada', properties: ['trenzado', 'resistente a tracción'] }, { label: 'tejido de trama cerrada', properties: ['tejido fino', 'flexible'] }, { label: 'impregnado con resina compatible', properties: ['impregnado', 'estabilizado'] }, { label: 'tratado contra humedad', properties: ['hidrófugo', 'durable'] }, { label: 'laminado en panel flexible', properties: ['laminado', 'amortiguador'] }, { label: 'hilado en cordón técnico', properties: ['hilado', 'reparable'] },
  ],
  bio: [
    { label: 'curtido y estabilizado', properties: ['curtido', 'estable'] }, { label: 'liofilizado para transporte', properties: ['liofilizado', 'almacenable'] }, { label: 'cultivado en matriz estéril', properties: ['cultivado', 'trazable'] }, { label: 'colonizado con micelio compatible', properties: ['simbiótico', 'regenerativo'] }, { label: 'descelularizado para injerto', properties: ['biocompatible', 'injertable'] }, { label: 'secado con sales minerales', properties: ['mineralizado', 'resistente a hongos'] },
  ],
  polimero: [
    { label: 'extrudido en perfil técnico', properties: ['extrudido', 'dimensionalmente estable'] }, { label: 'reticulado por radiación controlada', properties: ['reticulado', 'resistente al calor'] }, { label: 'plastificado para sellado', properties: ['flexible', 'sellante'] }, { label: 'curado en matriz de reparación', properties: ['curado', 'reparable'] }, { label: 'laminado con barrera química', properties: ['laminado', 'resistente a químicos'] }, { label: 'microtexturizado para agarre', properties: ['texturizado', 'antideslizante'] },
  ],
};

export const MATERIAL_CATALOG: readonly MaterialRecord[] = MATERIAL_BASES.flatMap((base) =>
  TREATMENTS[base.family].map((treatment) => ({
    id: `material-${slug(base.name)}-${slug(treatment.label)}`,
    name: `${base.name} — ${treatment.label}`,
    environments: base.environments,
    properties: [...base.properties, ...treatment.properties],
    rarity: base.rarity,
  })),
);
