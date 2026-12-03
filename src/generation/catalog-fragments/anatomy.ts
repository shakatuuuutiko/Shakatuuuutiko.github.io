import { createRng, intBetween, pick, shuffle } from '../../engine/random';
import type { AnatomyNode } from '../../engine/types';

export interface AnatomyCatalogRecord {
  id: string;
  name: string;
  group: string;
  function: string;
  childGroups: readonly string[];
}

type AnatomyGroup = { names: readonly string[]; role: string; children: readonly string[] };

const ANATOMY_GROUPS: Record<string, AnatomyGroup> = {
  craneo: { role: 'protección y soporte cefálico', children: ['boca', 'vista', 'audicion', 'sensorial'], names: ['Cabeza', 'Cráneo', 'Frente', 'Occipucio', 'Mandíbula', 'Maxilar', 'Mastoides', 'Cúpula craneal'] },
  boca: { role: 'captura, trituración y comunicación', children: ['denticion', 'olfato', 'sensorial'], names: ['Boca', 'Fauces', 'Mandíbulas', 'Pico', 'Probóscide', 'Quelíceros', 'Faringe bucal', 'Abertura oral'] },
  denticion: { role: 'mordida, defensa y procesamiento de alimento', children: ['boca', 'sensorial'], names: ['Dentición', 'Colmillos', 'Colmillos retráctiles', 'Cuernos bucales', 'Dientes incisivos', 'Dientes trituradores', 'Placas dentales', 'Rádula'] },
  vista: { role: 'visión y lectura del espectro', children: ['sensorial', 'cibernetica'], names: ['Ojos', 'Ojo compuesto', 'Ocelos', 'Ojos laterales', 'Ojos dorsales', 'Cámara ocular', 'Órbitas', 'Órganos fotorreceptores'] },
  audicion: { role: 'percepción de vibración y sonido', children: ['sensorial', 'craneo'], names: ['Oídos', 'Tímpanos', 'Orejas', 'Trompas auditivas', 'Cámaras acústicas', 'Membranas auditivas', 'Antenas auditivas', 'Canales sónicos'] },
  olfato: { role: 'quimiorrecepción y rastreo', children: ['sensorial', 'respiracion'], names: ['Órgano olfativo', 'Fosas nasales', 'Antenas olfativas', 'Palpos químicos', 'Narinas', 'Sacos odoríferos', 'Cilios olfativos', 'Filtros nasales'] },
  locomocion: { role: 'desplazamiento y soporte', children: ['musculatura', 'articulacion', 'sensorial'], names: ['Extremidades locomotoras', 'Patas', 'Piernas', 'Brazos', 'Aletas', 'Pseudópodos', 'Zarcillos prensiles', 'Ruedas biomecánicas'] },
  manipulacion: { role: 'prensión y manipulación del entorno', children: ['articulacion', 'sensorial', 'cibernetica'], names: ['Apéndices manipuladores', 'Manos', 'Garras prensiles', 'Pinzas', 'Tentáculos prensiles', 'Dedos', 'Palpos', 'Herramientas orgánicas'] },
  vuelo: { role: 'vuelo, planeo y maniobra aérea', children: ['musculatura', 'tegumento', 'sensorial'], names: ['Alas', 'Alas membranosas', 'Alas emplumadas', 'Élitros', 'Aletas de planeo', 'Vejigas de sustentación', 'Mantos planeadores', 'Ala dimensional'] },
  cola: { role: 'equilibrio, defensa y señalización', children: ['articulacion', 'defensa', 'sensorial'], names: ['Cola', 'Cola prensil', 'Cola bifurcada', 'Cola segmentada', 'Flagelo', 'Abdomen caudal', 'Aguijón caudal', 'Látigo tentacular'] },
  tegumento: { role: 'barrera, camuflaje y regulación externa', children: ['placas', 'sensorial', 'micelio'], names: ['Tegumento', 'Piel', 'Pelaje', 'Plumaje', 'Escamas', 'Cutícula', 'Caparazón', 'Membrana translúcida'] },
  placas: { role: 'blindaje, aislamiento y disuasión', children: ['tegumento', 'defensa'], names: ['Placas dérmicas', 'Placas óseas', 'Placas quitinosas', 'Escudos dorsales', 'Escudos ventrales', 'Nódulos minerales', 'Coraza segmentada', 'Blindaje cerámico'] },
  defensa: { role: 'protección y respuesta contra amenazas', children: ['denticion', 'placas', 'sensorial'], names: ['Sistema defensivo', 'Cuernos', 'Espinas', 'Púas retráctiles', 'Aguijones', 'Glándulas venenosas', 'Emisores de descarga', 'Barrera refractiva'] },
  organos: { role: 'integración y mantenimiento fisiológico', children: ['circulacion', 'digestivo', 'respiracion', 'nervioso'], names: ['Conjunto visceral', 'Órganos internos', 'Masa visceral', 'Núcleo orgánico', 'Vísceras torácicas', 'Vísceras abdominales', 'Cavidad corporal', 'Sistema homeostático'] },
  circulacion: { role: 'transporte de nutrientes, gases y señales', children: ['organos', 'nervioso'], names: ['Sistema circulatorio', 'Corazón', 'Vasos sanguíneos', 'Hemolinfa', 'Arterias', 'Venas', 'Capilares', 'Bomba circulatoria'] },
  respiracion: { role: 'intercambio gaseoso y filtración', children: ['olfato', 'organos', 'cibernetica'], names: ['Sistema respiratorio', 'Pulmones', 'Branquias', 'Tráqueas', 'Sacos aéreos', 'Órganos de respiración cutánea', 'Filtros respiratorios', 'Fuelles torácicos'] },
  digestivo: { role: 'ingestión, digestión y absorción', children: ['boca', 'organos'], names: ['Sistema digestivo', 'Estómago', 'Intestino', 'Buche', 'Molleja', 'Cámaras fermentativas', 'Hígado', 'Glándulas digestivas'] },
  nervioso: { role: 'control, memoria y coordinación', children: ['sensorial', 'cibernetica', 'dimensional'], names: ['Sistema nervioso', 'Cerebro', 'Ganglios', 'Médula nerviosa', 'Red neuronal', 'Nódulo cognitivo', 'Núcleo sináptico', 'Cerebro distribuido'] },
  sensorial: { role: 'detección de estímulos y orientación', children: ['vista', 'audicion', 'olfato', 'cibernetica'], names: ['Sistema sensorial', 'Sensores táctiles', 'Línea lateral', 'Fosas termoceptoras', 'Órgano electroreceptor', 'Bigotes', 'Cilios sensoriales', 'Matriz de ecolocalización'] },
  musculatura: { role: 'fuerza, contracción y movimiento', children: ['articulacion', 'circulacion'], names: ['Musculatura', 'Músculos flexores', 'Músculos extensores', 'Fibras contráctiles', 'Músculo hidráulico', 'Tendones motores', 'Haces mioeléctricos', 'Músculos de vuelo'] },
  articulacion: { role: 'movilidad, flexión y transmisión de carga', children: ['sensorial', 'cibernetica'], names: ['Articulaciones', 'Codos', 'Rodillas', 'Caderas', 'Tarsos', 'Muñecas', 'Bisagras exoesqueléticas', 'Rótulas'] },
  cibernetica: { role: 'cómputo, comunicación y adaptación sintética', children: ['sensorial', 'nervioso', 'dimensional'], names: ['Módulo sintético', 'Implantes', 'Sensores cibernéticos', 'Procesador orgánico', 'Puertos neurales', 'Actuadores', 'Baterías biológicas', 'Malla de nanocables'] },
  micelio: { role: 'simbiosis, propagación y comunicación fúngica', children: ['tegumento', 'organos', 'sensorial'], names: ['Red de micelio', 'Hifas externas', 'Cuerpos fructíferos', 'Micelio dérmico', 'Nódulos esporíferos', 'Rizomorfos', 'Velo micelial', 'Colonia simbionte'] },
  dimensional: { role: 'anclaje, percepción y tránsito entre planos', children: ['sensorial', 'nervioso', 'dimensional'], names: ['Apéndice dimensional', 'Ojo de pliegue', 'Ancla de fase', 'Boca de umbral', 'Manto extradimensional', 'Nódulo de vacío', 'Matriz de eco', 'Extremidad no euclidiana'] },
};

const PART_FUNCTIONS: Record<string, string> = Object.fromEntries(Object.entries(ANATOMY_GROUPS).map(([group, value]) => [group, value.role]));
const slug = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const ANATOMY_PART_CATALOG: readonly AnatomyCatalogRecord[] = Object.entries(ANATOMY_GROUPS).flatMap(([group, definition]) =>
  definition.names.map((name, index) => ({
    id: `parte-${group}-${String(index + 1).padStart(2, '0')}-${slug(name)}`,
    name,
    group,
    function: `${definition.role}; ${name.toLowerCase()}`,
    childGroups: definition.children,
  })),
);

const SUBPART_NAMES: Record<string, readonly string[]> = {
  craneo: ['Sutura coronal', 'Sutura sagital', 'Base occipital', 'Arco cigomático', 'Hueso frontal', 'Hueso temporal', 'Foramen neural', 'Cámara craneal', 'Placa endocraneal', 'Cartílago basal', 'Apófisis protectora', 'Meninge', 'Tabique óseo', 'Cúpula de queratina'],
  boca: ['Lengua', 'Paladar', 'Labio', 'Faringe', 'Glotis', 'Mandíbula secundaria', 'Conducto salival', 'Saco bucal', 'Valva oral', 'Tentáculo lingual', 'Membrana oral', 'Válvula faríngea', 'Papila gustativa', 'Bomba succionadora'],
  denticion: ['Incisivo', 'Canino', 'Molar', 'Colmillo superior', 'Colmillo inferior', 'Raíz dental', 'Corona dental', 'Saco de reemplazo', 'Diente serrado', 'Placa trituradora', 'Cuerno oral', 'Rádula córnea', 'Diente venenoso', 'Funda retráctil'],
  vista: ['Retina', 'Cristalino', 'Córnea', 'Pupila', 'Nervio óptico', 'Capa reflectante', 'Fotorreceptor ultravioleta', 'Bastón nocturno', 'Cono cromático', 'Párpado nictitante', 'Humor vítreo', 'Cámara infrarroja', 'Lente polarizadora', 'Glándula lacrimal'],
  audicion: ['Tímpano', 'Cóclea', 'Canal auditivo', 'Huesecillo', 'Membrana vibrátil', 'Cámara de resonancia', 'Nervio auditivo', 'Antena vibratoria', 'Válvula acústica', 'Sensor infrasónico', 'Sensor ultrasónico', 'Trompa de presión', 'Placa resonadora', 'Cilios auditivos'],
  olfato: ['Epitelio olfativo', 'Narinas', 'Bulbo olfatorio', 'Palpo químico', 'Cámara de aire', 'Filtro de toxinas', 'Cilio olfativo', 'Saco de feromonas', 'Conducto nasal', 'Receptor de humedad', 'Sensor de amoníaco', 'Sensor de sangre', 'Válvula nasal', 'Glándula aromática'],
  locomocion: ['Fémur', 'Tibia', 'Peroné', 'Húmero', 'Radio', 'Cúbito', 'Metacarpo', 'Metatarso', 'Garra', 'Almohadilla plantar', 'Pata auxiliar', 'Cojinete magnético', 'Actuador de paso', 'Tendón de carga'],
  manipulacion: ['Pulgar oponible', 'Dedo prensil', 'Falange', 'Garra fina', 'Pinza distal', 'Ventosa', 'Almohadilla táctil', 'Tendón flexor', 'Tendón extensor', 'Muñeca rotatoria', 'Copa de succión', 'Uña retráctil', 'Actuador de agarre', 'Sensor de presión'],
  vuelo: ['Húmero alar', 'Radio alar', 'Membrana de vuelo', 'Pluma primaria', 'Pluma secundaria', 'Álula', 'Élitro', 'Vena alar', 'Músculo pectoral', 'Saco de helio', 'Vejiga de sustentación', 'Placa de planeo', 'Gancho alar', 'Sensor de corriente'],
  cola: ['Vértebra caudal', 'Músculo caudal', 'Aguijón', 'Glándula caudal', 'Placa de contrapeso', 'Flagelo distal', 'Espina terminal', 'Válvula de veneno', 'Cámara de equilibrio', 'Anillo de fijación', 'Tentáculo caudal', 'Púa desprendible', 'Nervio caudal', 'Emisor de feromonas'],
  tegumento: ['Epidermis', 'Dermis', 'Folículo', 'Escama', 'Pluma', 'Pelo táctil', 'Glándula sebácea', 'Cromatóforo', 'Mucosa protectora', 'Cilio dérmico', 'Capa aislante', 'Membrana iridiscente', 'Sensor cutáneo', 'Nódulo de queratina'],
  placas: ['Placa frontal', 'Placa dorsal', 'Placa ventral', 'Placa lateral', 'Escudo cervical', 'Escudo pélvico', 'Nódulo de sílice', 'Capa cerámica', 'Bisagra quitinosa', 'Perno óseo', 'Malla amortiguadora', 'Junta elástica', 'Placa reactiva', 'Capa de carburo'],
  defensa: ['Cuerno frontal', 'Espina dorsal', 'Púa lateral', 'Aguijón hueco', 'Glándula de toxina', 'Conducto venenoso', 'Válvula de descarga', 'Cámara eléctrica', 'Saco de tinta', 'Emisor sónico', 'Escudo refractivo', 'Célula detonante', 'Púa retráctil', 'Sensor de amenaza'],
  organos: ['Lóbulo visceral', 'Cápsula orgánica', 'Conducto interno', 'Membrana serosa', 'Nódulo homeostático', 'Saco de reserva', 'Glándula endocrina', 'Válvula visceral', 'Célula regenerativa', 'Cámara de filtrado', 'Lóbulo metabólico', 'Nervio autónomo', 'Envoltura protectora', 'Matriz celular'],
  circulacion: ['Ventrículo', 'Aurícula', 'Aorta', 'Vena cava', 'Capilar', 'Válvula cardíaca', 'Plasma', 'Glóbulo transportador', 'Bomba auxiliar', 'Seno venoso', 'Conducto hemolinfático', 'Malla capilar', 'Nodo de pulso', 'Filtro sanguíneo'],
  respiracion: ['Alvéolo', 'Bronquio', 'Branquia primaria', 'Lamelas branquiales', 'Tráquea', 'Espiráculo', 'Saco aéreo', 'Diafragma', 'Filtro de esporas', 'Válvula respiratoria', 'Cilio pulmonar', 'Cámara de oxígeno', 'Membrana de intercambio', 'Bomba de ventilación'],
  digestivo: ['Esófago', 'Buche', 'Estómago', 'Molleja', 'Intestino delgado', 'Intestino grueso', 'Vellosidad', 'Hígado', 'Páncreas', 'Cámara fermentativa', 'Válvula digestiva', 'Saco de enzimas', 'Ciego simbiótico', 'Filtro de nutrientes'],
  nervioso: ['Lóbulo frontal', 'Lóbulo temporal', 'Ganglio', 'Médula', 'Axón', 'Sinapsis', 'Nervio motor', 'Nervio sensorial', 'Nodo de memoria', 'Núcleo reflejo', 'Red neuronal secundaria', 'Vaina mielínica', 'Nódulo de sueño', 'Corteza distribuida'],
  sensorial: ['Receptor táctil', 'Termorreceptor', 'Electrorreceptor', 'Magnetorreceptor', 'Línea lateral', 'Bigote sensorial', 'Cilio receptor', 'Sensor de vibración', 'Sensor de presión', 'Sensor de radiación', 'Órgano de ecolocalización', 'Poro sensorial', 'Ganglio aferente', 'Antena de detección'],
  musculatura: ['Flexor', 'Extensor', 'Músculo axial', 'Fascículo muscular', 'Tendón', 'Ligamento', 'Músculo hidráulico', 'Fibras de contracción rápida', 'Fibras de resistencia', 'Sarcómero', 'Placa mioeléctrica', 'Bomba muscular', 'Músculo pectoral', 'Músculo caudal'],
  articulacion: ['Cápsula articular', 'Cartílago', 'Menisco', 'Tendón rotuliano', 'Ligamento cruzado', 'Bisagra', 'Rótula', 'Cojinete', 'Actuador de flexión', 'Eje rotatorio', 'Junta de torsión', 'Sensor de ángulo', 'Muelle biológico', 'Nervio articular'],
  cibernetica: ['Microprocesador', 'Bus neural', 'Puerto de diagnóstico', 'Sensor lidar', 'Sensor térmico', 'Fotodiodo', 'Actuador lineal', 'Batería orgánica', 'Condensador de pulso', 'Malla de nanocables', 'Módulo de cifrado', 'Interfaz cortical', 'Fibra óptica', 'Antena de datos'],
  micelio: ['Hifa primaria', 'Hifa secundaria', 'Rizomorfo', 'Espora', 'Cuerpo fructífero', 'Nódulo simbiótico', 'Vesícula de agua', 'Micelio conductor', 'Capa de quitina', 'Glándula esporífera', 'Canal de nutrientes', 'Receptor químico', 'Puente micelial', 'Cápsula de dormancia'],
  dimensional: ['Ancla de fase', 'Membrana de umbral', 'Ojo extradimensional', 'Nódulo de vacío', 'Conducto de pliegue', 'Válvula de portal', 'Cámara de eco', 'Filamento no euclidiano', 'Receptor de realidad', 'Cicatriz tisular', 'Cápsula de fase', 'Bucle topológico', 'Punto de retorno', 'Sutura entre planos'],
};

export const ANATOMY_SUBPART_CATALOG: readonly AnatomyCatalogRecord[] = Object.entries(SUBPART_NAMES).flatMap(([group, names]) =>
  names.map((name, index) => ({
    id: `subparte-${group}-${String(index + 1).padStart(2, '0')}-${slug(name)}`,
    name,
    group,
    function: `${PART_FUNCTIONS[group] ?? 'soporte anatómico'}; componente especializado: ${name.toLowerCase()}`,
    childGroups: ANATOMY_GROUPS[group]?.children ?? ['sensorial', 'organos'],
  })),
);

const COUNT_BY_GROUP: Record<string, readonly [number, number]> = {
  craneo: [1, 1], boca: [1, 2], denticion: [16, 48], vista: [2, 8], audicion: [2, 6], olfato: [2, 8], locomocion: [2, 6], manipulacion: [2, 8], vuelo: [2, 4], cola: [1, 3], tegumento: [1, 1], placas: [4, 24], defensa: [2, 12], organos: [4, 12], circulacion: [1, 4], respiracion: [1, 4], digestivo: [1, 3], nervioso: [1, 3], sensorial: [4, 16], musculatura: [8, 40], articulacion: [4, 24], cibernetica: [1, 4], micelio: [2, 20], dimensional: [1, 5],
};

export function generateAnatomy(seed: string | number, bodyPlan?: string): AnatomyNode[] {
  const rng = createRng(seed);
  const strangePlan = /imposible|dimensional/i.test(bodyPlan ?? '');
  const anomaly = strangePlan || rng() < 0.035;
  const partGroups = [...new Set(ANATOMY_PART_CATALOG.map((part) => part.group))];
  const preferred = ['craneo', 'locomocion', 'tegumento', 'organos', 'sensorial', 'respiracion', 'manipulacion', 'vuelo', 'cola', 'defensa', 'micelio', 'cibernetica'];
  const requestedRootCount = intBetween(rng, 4, 7);
  const chosenGroups = shuffle(rng, preferred).slice(0, requestedRootCount);
  if (strangePlan) chosenGroups.push('dimensional');
  const selectedRoots = chosenGroups.map((group) => {
    const options = ANATOMY_PART_CATALOG.filter((part) => part.group === group);
    const representative = options.find((part) => /^(Cabeza|Extremidades locomotoras|Tegumento|Conjunto visceral|Sistema sensorial|Sistema respiratorio|Apéndices manipuladores|Alas|Cola|Sistema defensivo|Red de micelio|Módulo sintético|Apéndice dimensional)$/i.test(part.name));
    return representative ?? pick(rng, options);
  });
  const subpartsByGroup = new Map<string, AnatomyCatalogRecord[]>();
  for (const subpart of ANATOMY_SUBPART_CATALOG) {
    const bucket = subpartsByGroup.get(subpart.group) ?? [];
    bucket.push(subpart);
    subpartsByGroup.set(subpart.group, bucket);
  }
  const makeNode = (record: AnatomyCatalogRecord, path: string, depth: number): AnatomyNode => {
    let [min, max] = COUNT_BY_GROUP[record.group] ?? [1, 4];
    if (anomaly && rng() < 0.16) [min, max] = [0, Math.max(max, 13)];
    const quantity = min === max ? min : intBetween(rng, min, max);
    const exotic = record.group === 'dimensional' || record.name.toLowerCase().includes('dimensional') || (anomaly && rng() < 0.3);
    const children: AnatomyNode[] = [];
    if (depth < 3 && record.childGroups.length > 0) {
      const availableGroups = shuffle(rng, record.childGroups);
      const wanted = depth === 0 ? intBetween(rng, 3, 5) : intBetween(rng, 1, 4);
      const selectedByGroup = new Map<string, AnatomyCatalogRecord[]>();
      for (let index = 0; index < wanted; index += 1) {
        const group = availableGroups[index % availableGroups.length];
        const pool = subpartsByGroup.get(group) ?? [];
        if (!pool.length) continue;
        const selected = selectedByGroup.get(group) ?? [];
        const child = shuffle(rng, pool.filter((candidate) => !selected.some((entry) => entry.id === candidate.id)))[0];
        if (child) {
          selected.push(child);
          selectedByGroup.set(group, selected);
          children.push(makeNode(child, `${path}.${group}.${selected.length}`, depth + 1));
        }
      }
    }
    return { id: `${path}:${record.id}`, name: record.name, quantity, function: record.function, children, ...(exotic ? { exotic: true } : {}) };
  };
  const roots = selectedRoots.map((record, index) => makeNode(record, `anatomia.${index + 1}`, 0));
  if (anomaly && roots.length < 8 && rng() < 0.65) {
    const candidates = partGroups.filter((group) => chosenGroups.includes(group));
    const group = pick(rng, candidates);
    const duplicate = pick(rng, ANATOMY_PART_CATALOG.filter((part) => part.group === group));
    roots.push(makeNode(duplicate, `anatomia.anomalia.${roots.length + 1}`, 0));
  }
  return roots;
}
