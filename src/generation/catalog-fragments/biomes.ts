import type { Environment } from '../../engine/types';

export interface BiomeProfile {
  id: string;
  name: string;
  environment: Environment;
  parentEnvironment: Environment;
  terrain: string;
  alteration: string;
  dimensional: boolean;
  description: string;
  hazards: readonly string[];
  resources: readonly string[];
  niches: readonly string[];
  tags: readonly string[];
}

type BiomeFamily = {
  key: string;
  name: string;
  environment: Environment;
  parentEnvironment?: Environment;
  dimensional?: boolean;
  overview: string;
  alteration: string;
  hazards: readonly string[];
  resources: readonly string[];
  niches: readonly string[];
  tags: readonly string[];
  microhabitats: readonly { name: string; terrain: string }[];
};

const FAMILIES: readonly BiomeFamily[] = [
  {
    key: 'selva', name: 'Selva', environment: 'marisma', overview: 'estrato tropical cerrado de dosel alto, calor húmedo y reciclaje rápido de biomasa',
    alteration: 'la humedad persistente mezcla crecimiento espontáneo con residuos de asentamientos', hazards: ['esporas irritantes', 'raíces que ocultan huecos', 'parásitos de agua estancada'], resources: ['fibras medicinales', 'frutos resistentes', 'resina conductora'], niches: ['bajo raíces-puente', 'en copas conectadas por lianas', 'dentro de troncos huecos'], tags: ['selva', 'tropical', 'vegetacion-densa'],
    microhabitats: [
      { name: 'de dosel cerrado', terrain: 'copas entrelazadas sobre suelo anegado' }, { name: 'de quebrada roja', terrain: 'cauce cálido encajado entre contrafuertes de raíz' }, { name: 'de claros de lluvia', terrain: 'claros temporales cubiertos de hojarasca profunda' }, { name: 'de pantano de palmas', terrain: 'islas de palma rodeadas de agua somera' }, { name: 'de ladera velada', terrain: 'ladera húmeda con escalones de roca y helechos' }, { name: 'de jardín feral', terrain: 'antiguo vivero absorbido por vegetación trepadora' }, { name: 'de ribera de lianas', terrain: 'ribera tupida con puentes vegetales naturales' }, { name: 'de turbera cálida', terrain: 'suelo esponjoso con pozas oscuras y troncos caídos' },
    ],
  },
  {
    key: 'bosque', name: 'Bosque templado', environment: 'paramo', overview: 'bosque estacional de fronda mixta, sotobosque estratificado y ciclos de lluvia moderados',
    alteration: 'la contaminación residual aparece en manchas aisladas y no desplaza la sucesión vegetal', hazards: ['ramas quebradizas', 'garrapatas portadoras', 'niebla que reduce visibilidad'], resources: ['hongos comestibles', 'madera flexible', 'bayas de invierno'], niches: ['en oquedades de árboles viejos', 'bajo mantos de hojas', 'junto a arroyos sombreados'], tags: ['bosque', 'templado', 'suelo-vivo'],
    microhabitats: [
      { name: 'de robledal de ceniza', terrain: 'robledal abierto con troncos ennegrecidos' }, { name: 'de hayedo húmedo', terrain: 'hayedo umbrío sobre suelo mullido' }, { name: 'de pinar mixto', terrain: 'pinar mezclado con claros de matorral' }, { name: 'de bosque de ribera', terrain: 'arboleda estrecha a ambos lados de un arroyo' }, { name: 'de sotobosque de helechos', terrain: 'sotobosque denso sobre una ladera fresca' }, { name: 'de parque asilvestrado', terrain: 'parque antiguo cuyos senderos ya no se mantienen' }, { name: 'de bosque de niebla', terrain: 'dosel cubierto por bruma baja y musgo' }, { name: 'de arboleda quemada', terrain: 'regeneración joven entre árboles parcialmente calcinados' },
    ],
  },
  {
    key: 'taiga', name: 'Taiga', environment: 'paramo', overview: 'bosque boreal de coníferas, inviernos largos y claros dominados por líquenes',
    alteration: 'las antiguas líneas de tala sirven de corredores para fauna migratoria', hazards: ['frío nocturno extremo', 'hielo bajo la nieve', 'incendios de turba'], resources: ['resina aislante', 'madera de conífera', 'líquenes nutritivos'], niches: ['bajo raíces superficiales', 'en huecos de coníferas caídas', 'junto a manantiales térmicos'], tags: ['taiga', 'boreal', 'frio'],
    microhabitats: [
      { name: 'de abetal profundo', terrain: 'abetal compacto sobre una capa de agujas' }, { name: 'de pinar de turbera', terrain: 'pinos dispersos en suelo frío y esponjoso' }, { name: 'de corredor de alces', terrain: 'paso forestal ancho entre coníferas altas' }, { name: 'de claro de líquenes', terrain: 'claro rocoso tapizado por líquenes pálidos' }, { name: 'de ribera congelada', terrain: 'ribera boreal con placas de hielo estacional' }, { name: 'de bosque de incendios', terrain: 'rodal en regeneración tras un incendio antiguo' }, { name: 'de linde de permafrost', terrain: 'borde de bosque donde aflora suelo permanentemente helado' }, { name: 'de refugio de coníferas', terrain: 'grupo de árboles densos que corta el viento' },
    ],
  },
  {
    key: 'tundra', name: 'Tundra', environment: 'paramo', overview: 'llanura fría sin arbolado alto, vegetación baja y suelo con deshielo superficial breve',
    alteration: 'las cicatrices de maquinaria y los restos de antenas quedan expuestos al deshielo', hazards: ['ventiscas', 'grietas de permafrost', 'hipotermia rápida'], resources: ['musgos resistentes', 'agua de deshielo', 'depósitos minerales'], niches: ['bajo salientes de roca', 'en madrigueras poco profundas', 'entre cojines de musgo'], tags: ['tundra', 'polar', 'permafrost'],
    microhabitats: [
      { name: 'de tundra pedregosa', terrain: 'llanura de guijarros con vegetación almohadillada' }, { name: 'de tundra costera', terrain: 'planicie baja batida por viento salino' }, { name: 'de tundra de lagunas', terrain: 'mosaico de charcas someras y suelo helado' }, { name: 'de loma de líquenes', terrain: 'loma expuesta con líquenes y roca desnuda' }, { name: 'de vega de deshielo', terrain: 'depresión húmeda alimentada por nieve fundida' }, { name: 'de campo de polígonos', terrain: 'suelo cuarteado en polígonos de hielo' }, { name: 'de barrera de cantos', terrain: 'cordón de piedras que retiene nieve' }, { name: 'de linde glaciar', terrain: 'borde de glaciar con sedimento recién expuesto' },
    ],
  },
  {
    key: 'sabana', name: 'Sabana', environment: 'paramo', overview: 'pradera cálida de gramíneas altas, árboles dispersos y marcada estación seca',
    alteration: 'los incendios controlados desaparecieron y la vegetación responde a fuegos espontáneos', hazards: ['fuego de avance rápido', 'estampidas', 'falta estacional de agua'], resources: ['semillas resistentes', 'cuero ligero', 'tubérculos secos'], niches: ['en termiteros abandonados', 'bajo acacias dispersas', 'en cauces de estación'], tags: ['sabana', 'pradera', 'estacional'],
    microhabitats: [
      { name: 'de pastizal alto', terrain: 'mar de gramíneas por encima de la cintura' }, { name: 'de acacias dispersas', terrain: 'pradera abierta con árboles espinosos aislados' }, { name: 'de termiteros', terrain: 'pastizal salpicado de montículos duros' }, { name: 'de cauce estacional', terrain: 'cauce seco que vuelve a llenarse en lluvias' }, { name: 'de llanura de ceniza', terrain: 'campo negro reverdecido tras un fuego reciente' }, { name: 'de bosque de galería', terrain: 'franja arbolada junto a agua permanente' }, { name: 'de meseta herbosa', terrain: 'meseta ventosa con hierba corta y suelo firme' }, { name: 'de abrevadero antiguo', terrain: 'depresión de agua rodeada de huellas y barro' },
    ],
  },
  {
    key: 'desierto', name: 'Desierto', environment: 'paramo', overview: 'región árida con lluvias escasas, fuerte oscilación térmica y vida concentrada en refugios',
    alteration: 'el polvo industrial se mezcla con sedimentos naturales en abanicos y dunas', hazards: ['deshidratación', 'tormentas abrasivas', 'radiación solar'], resources: ['sales útiles', 'vidrio de sílice', 'agua atrapada en roca'], niches: ['bajo costras rocosas', 'en cámaras de sombra', 'en grietas de dunas estabilizadas'], tags: ['desierto', 'arido', 'escasez-agua'],
    microhabitats: [
      { name: 'de dunas de hierro', terrain: 'dunas oscuras cargadas de granos metálicos' }, { name: 'de salar agrietado', terrain: 'costra salina fracturada en placas' }, { name: 'de cañón seco', terrain: 'barranco erosionado con sombra profunda' }, { name: 'de pedregal térmico', terrain: 'planicie de roca caliente y cantos angulosos' }, { name: 'de oasis sellado', terrain: 'manantial protegido por ruinas de hormigón' }, { name: 'de campo de vidrio', terrain: 'suelo vitrificado por calor y antiguos incendios' }, { name: 'de badlands', terrain: 'crestas de arcilla erosionada y cauces efímeros' }, { name: 'de salinas rojas', terrain: 'cuenca mineral con costras rojizas' },
    ],
  },
  {
    key: 'manglar', name: 'Manglar', environment: 'marisma', overview: 'bosque litoral salobre enraizado en sedimentos blandos y sometido al pulso de las mareas',
    alteration: 'raíces filtrantes retienen plásticos y metales sin detener el intercambio mareal', hazards: ['barro que succiona', 'agua salobre contaminada', 'mareas que cubren rutas'], resources: ['semillas filtrantes', 'cobre precipitado', 'biomasa fibrosa'], niches: ['entre raíces aéreas', 'en charcas detrás del manglar', 'bajo plataformas de raíz'], tags: ['manglar', 'litoral', 'salobre'],
    microhabitats: [
      { name: 'de raíces rojas', terrain: 'laberinto de raíces aéreas sobre limo oscuro' }, { name: 'de canal mareal', terrain: 'canal sinuoso con orillas de barro firme' }, { name: 'de islotes salobres', terrain: 'islas bajas rodeadas de agua de mezcla' }, { name: 'de vivero de propágulos', terrain: 'banco de plántulas protegido por raíces' }, { name: 'de ribera de ostras', terrain: 'borde fangoso con bancos de conchas' }, { name: 'de manglar de casco', terrain: 'raíces que han colonizado un casco varado' }, { name: 'de poza de marea', terrain: 'depresiones someras aisladas durante la bajamar' }, { name: 'de borde de estuario', terrain: 'frente de raíces expuesto a corriente fluvial' },
    ],
  },
  {
    key: 'costa', name: 'Costa', environment: 'marisma', overview: 'franja de transición entre tierra y mar con oleaje, salpicadura y comunidades adaptadas a ambos medios',
    alteration: 'las obras costeras abandonadas redistribuyen sedimentos y forman refugios artificiales', hazards: ['oleaje de retorno', 'sal en conexiones expuestas', 'derrumbes de acantilado'], resources: ['conchas y carbonato', 'algas resistentes', 'chatarra de deriva'], niches: ['bajo salientes intermareales', 'en pozas de roca', 'tras rompeolas fracturados'], tags: ['costa', 'intermareal', 'salino'],
    microhabitats: [
      { name: 'de playa negra', terrain: 'playa de arena volcánica con arribazones' }, { name: 'de acantilado de sal', terrain: 'acantilado bajo erosionado por aerosol marino' }, { name: 'de dunas costeras', terrain: 'cordones de arena estabilizados por hierbas' }, { name: 'de rompeolas feral', terrain: 'bloques de contención colonizados por fauna litoral' }, { name: 'de poza intermareal', terrain: 'plataformas rocosas con charcas aisladas' }, { name: 'de estuario bajo', terrain: 'desembocadura ancha con bancos de limo' }, { name: 'de playa de deriva', terrain: 'costa cubierta de restos flotantes y algas' }, { name: 'de terraza marina', terrain: 'plataforma elevada que conserva antiguos depósitos de marea' },
    ],
  },
  {
    key: 'arrecife', name: 'Arrecife', environment: 'marisma', overview: 'estructura marina somera de alta diversidad donde organismos constructores crean relieves y refugios',
    alteration: 'los polímeros y el calor dañaron sectores concretos, pero persisten núcleos de recuperación', hazards: ['coral cortante', 'corrientes de canal', 'toxinas de floración'], resources: ['carbonato poroso', 'pigmentos de coral', 'proteínas filtrantes'], niches: ['en grietas del arrecife', 'bajo cornisas coralinas', 'en lagunas protegidas'], tags: ['arrecife', 'marino', 'biodiversidad-alta'],
    microhabitats: [
      { name: 'de coral de hierro', terrain: 'cresta coralina con incrustaciones metálicas' }, { name: 'de laguna coralina', terrain: 'laguna somera protegida por una barrera viva' }, { name: 'de jardín de esponjas', terrain: 'pared de esponjas filtrantes en aguas claras' }, { name: 'de canal azul', terrain: 'paso profundo entre dos crestas coralinas' }, { name: 'de arrecife de casco', terrain: 'armazón de nave cubierto por coral y anémonas' }, { name: 'de plataforma de algas', terrain: 'meseta rocosa con bosques de algas cortas' }, { name: 'de coral blanqueado', terrain: 'estructura calcárea pálida con brotes de recolonización' }, { name: 'de jardín de abanicos', terrain: 'pared protegida con corales blandos en abanico' },
    ],
  },
  {
    key: 'oceano', name: 'Océano', environment: 'marisma', overview: 'columna de agua abierta con gradientes de presión, luz y temperatura según la profundidad',
    alteration: 'corredores de residuos y boyas rotas concentran nutrientes y materiales recuperables', hazards: ['presión creciente', 'corrientes de resaca', 'baja visibilidad'], resources: ['aceites biológicos', 'sales raras', 'aleaciones de naufragio'], niches: ['en la sombra de estructuras flotantes', 'junto a respiraderos naturales', 'bajo termoclinas estables'], tags: ['oceano', 'pelagico', 'profundidad'],
    microhabitats: [
      { name: 'pelágico superficial', terrain: 'agua abierta iluminada con deriva de algas' }, { name: 'de plataforma continental', terrain: 'fondo amplio de arena y roca bajo aguas productivas' }, { name: 'de talud profundo', terrain: 'pendiente submarina que desciende a oscuridad' }, { name: 'de fosa abisal', terrain: 'fondo de gran presión con sedimento fino' }, { name: 'de surgencia fría', terrain: 'columna de agua rica en nutrientes ascendentes' }, { name: 'de bosque de kelp', terrain: 'bosque submarino de algas altas y flexibles' }, { name: 'de corriente de naufragios', terrain: 'ruta de cascos dispersos arrastrados por una corriente' }, { name: 'de respiradero mineral', terrain: 'fondo oscuro alrededor de emanaciones calientes' },
    ],
  },
  {
    key: 'montana', name: 'Montaña', environment: 'paramo', overview: 'relieve elevado con pisos térmicos, pendientes pronunciadas y corredores de viento',
    alteration: 'antiguos repetidores y túneles de servicio marcan las rutas entre cotas', hazards: ['caídas', 'avalanchas de roca', 'hipoxia en altura'], resources: ['minerales expuestos', 'agua de nieve', 'fibras de matorral'], niches: ['bajo repisas protegidas', 'en canchales estables', 'cerca de manantiales de altura'], tags: ['montana', 'altura', 'relieve'],
    microhabitats: [
      { name: 'de bosque montano', terrain: 'bosque bajo en una ladera húmeda' }, { name: 'de canchal alto', terrain: 'acumulación inclinada de bloques sueltos' }, { name: 'de circo glaciar', terrain: 'anfiteatro rocoso con hielo persistente' }, { name: 'de paso de viento', terrain: 'collado expuesto entre dos crestas' }, { name: 'de terraza mineral', terrain: 'banco natural rico en vetas visibles' }, { name: 'de barranco alpino', terrain: 'garganta fría con pequeñas cascadas' }, { name: 'de meseta de altura', terrain: 'planicie elevada con matorral almohadillado' }, { name: 'de cono dormido', terrain: 'ladera volcánica antigua de grava porosa' },
    ],
  },
  {
    key: 'cueva', name: 'Cueva', environment: 'subterraneo', overview: 'sistema subterráneo natural con oscuridad permanente, humedad localizada y recursos dispersos',
    alteration: 'sondeos abandonados y filtraciones han introducido metales en algunas galerías', hazards: ['derrumbes', 'aire pobre', 'pérdida de orientación'], resources: ['calcita translúcida', 'guano tratado', 'agua mineral'], niches: ['en fisuras húmedas', 'bajo repisas de calcita', 'junto a corrientes subterráneas'], tags: ['cueva', 'karstico', 'oscuridad'],
    microhabitats: [
      { name: 'de caverna kárstica', terrain: 'galería amplia de caliza con columnas' }, { name: 'de tubo de lava', terrain: 'conducto volcánico liso y oscuro' }, { name: 'de cueva de hielo', terrain: 'cavidad fría con hielo azul y goteo lento' }, { name: 'de río subterráneo', terrain: 'galería inundada por corriente de agua' }, { name: 'de cámara de guano', terrain: 'sala seca bajo una colonia de murciélagos' }, { name: 'de mina naturalizada', terrain: 'caverna abierta por sondeos y recubierta de mineral' }, { name: 'de laberinto de estalactitas', terrain: 'pasaje estrecho entre formaciones calcáreas' }, { name: 'de pozo de respiración', terrain: 'chimenea natural con corrientes verticales de aire' },
    ],
  },
  {
    key: 'urbano', name: 'Urbano', environment: 'neon', overview: 'tejido construido de alta densidad donde fauna oportunista ocupa huecos de infraestructura',
    alteration: 'la red energética y los sistemas de seguridad funcionan por sectores y con protocolos heredados', hazards: ['drones de patrulla', 'vidrio estructural suelto', 'picos de radiación electromagnética'], resources: ['componentes recuperables', 'cultivos de azotea', 'datos de señal'], niches: ['en conductos de ventilación', 'bajo plataformas de tránsito', 'en fachadas sin mantenimiento'], tags: ['urbano', 'infraestructura', 'antropico'],
    microhabitats: [
      { name: 'de azoteas escalonadas', terrain: 'tejados conectados por pasarelas de servicio' }, { name: 'de cañón de torres', terrain: 'calle profunda entre edificios altos' }, { name: 'de parque suspendido', terrain: 'jardín elevado con depósitos de lluvia' }, { name: 'de estación elevada', terrain: 'plataformas de tren con zonas de sombra' }, { name: 'de barrio inundable', terrain: 'calles bajas donde se acumula agua de tormenta' }, { name: 'de fachada vegetal', terrain: 'paredes cubiertas por plantas espontáneas' }, { name: 'de mercado nocturno', terrain: 'pasajes comerciales estrechos tras el cierre' }, { name: 'de patio de ventilación', terrain: 'patio interior dominado por extractores y rejillas' },
    ],
  },
  {
    key: 'industrial', name: 'Industrial', environment: 'ruinas', overview: 'complejo de fabricación, carga y mantenimiento con focos de calor y sustratos artificiales',
    alteration: 'automatismos incompletos siguen moviendo piezas y contaminantes en ciclos irregulares', hazards: ['fugas químicas', 'prensas activas', 'polvo metálico inhalable'], resources: ['aleaciones', 'catalizadores usados', 'cableado de potencia'], niches: ['en bandejas de cables', 'bajo cintas transportadoras', 'en depósitos térmicos fuera de servicio'], tags: ['industrial', 'antropico', 'chatarra'],
    microhabitats: [
      { name: 'de fundición fría', terrain: 'nave de hornos apagados con escoria endurecida' }, { name: 'de refinería salina', terrain: 'batería de tanques corroídos junto a un canal' }, { name: 'de patio de contenedores', terrain: 'apilamiento irregular de módulos de carga' }, { name: 'de planta de polímeros', terrain: 'galería de extrusión con resina solidificada' }, { name: 'de estación de bombeo', terrain: 'sala de bombas y tuberías de gran diámetro' }, { name: 'de silo de grano sintético', terrain: 'torres de almacenamiento con residuos orgánicos secos' }, { name: 'de taller de ensamblaje', terrain: 'línea de montaje detenida entre brazos robóticos' }, { name: 'de vertedero técnico', terrain: 'terrazas de descarte clasificadas por material' },
    ],
  },
  {
    key: 'orbital', name: 'Orbital', environment: 'orbital', overview: 'hábitat de casco presurizado, gravedad variable y exposición directa al vacío exterior',
    alteration: 'microimpactos y reparaciones de campo abrieron nichos para organismos de casco y sistemas autónomos', hazards: ['descompresión', 'radiación cósmica', 'gravedad irregular'], resources: ['aleaciones ligeras', 'celdas de energía', 'cultivos de circuito cerrado'], niches: ['tras paneles térmicos', 'en esclusas secundarias', 'en anillos de condensación'], tags: ['orbital', 'microgravedad', 'casco'],
    microhabitats: [
      { name: 'de dique seco', terrain: 'plataforma de mantenimiento junto a un casco inmovilizado' }, { name: 'de esclusa exterior', terrain: 'vestíbulo de presión con compuertas redundantes' }, { name: 'de jardín presurizado', terrain: 'módulo de cultivo con gravedad parcial' }, { name: 'de campo de escombros', terrain: 'nube de fragmentos atrapados en una órbita de servicio' }, { name: 'de anillo de amarre', terrain: 'bastidor circular de sujeción de cargueros' }, { name: 'de colector solar', terrain: 'estructura de paneles plegados y cables tensos' }, { name: 'de módulo centrifugado', terrain: 'pasillo curvo con gravedad rotatoria' }, { name: 'de casco varado', terrain: 'interior de nave sin energía con sectores presurizados' },
    ],
  },
  {
    key: 'subterraneo', name: 'Subterráneo urbano', environment: 'subterraneo', overview: 'infraestructura enterrada de tránsito, bombeo y refugio bajo capas de ciudad',
    alteration: 'el drenaje desigual forma mosaicos de agua limpia, salobre y contaminada', hazards: ['inundación repentina', 'aire viciado', 'cables energizados bajo el agua'], resources: ['cobre salino', 'piezas de bomba', 'agua recuperable'], niches: ['tras compuertas de servicio', 'en cámaras de inspección', 'bajo los andenes abandonados'], tags: ['subterraneo', 'urbano', 'inundacion'],
    microhabitats: [
      { name: 'de metro anegado', terrain: 'andén ferroviario cubierto por agua estancada' }, { name: 'de túnel de servicio', terrain: 'conducto de mantenimiento con ramales clausurados' }, { name: 'de cisterna antigua', terrain: 'depósito subterráneo de paredes revestidas' }, { name: 'de colector pluvial', terrain: 'galería circular atravesada por corrientes de lluvia' }, { name: 'de refugio sellado', terrain: 'búnker con ventilación de emergencia intermitente' }, { name: 'de mercado bajo nivel', terrain: 'pasaje comercial adaptado entre soportes estructurales' }, { name: 'de bóveda de datos', terrain: 'sala de servidores seca tras compuertas blindadas' }, { name: 'de cantera urbana', terrain: 'cámara excavada bajo cimientos antiguos' },
    ],
  },
  {
    key: 'cicatriz-selvatica', name: 'Cicatriz selvática', environment: 'cicatriz', parentEnvironment: 'marisma', dimensional: true, overview: 'ecosistema de dosel tropical alojado en una geometría que se pliega sobre sí misma',
    alteration: 'la flora repite patrones en capas desplazadas y los claros no conservan coordenadas estables', hazards: ['raíces que cruzan pliegues', 'ecos predatorios', 'desfase de profundidad'], resources: ['membranas vegetales de fase', 'semillas de umbral', 'núcleos de anomalía'], niches: ['en copas duplicadas', 'junto a raíces que atraviesan paredes', 'en claros que cambian de altura'], tags: ['dimensional', 'cicatriz', 'selva', 'geometria-inestable'],
    microhabitats: [
      { name: 'del dosel duplicado', terrain: 'copas tropicales repetidas a distintas alturas' }, { name: 'de raíz atravesada', terrain: 'bosque húmedo con raíces que emergen de roca sólida' }, { name: 'del claro sin horizonte', terrain: 'claro de selva que termina en una pared de niebla' }, { name: 'de río ascendente', terrain: 'cauce suspendido que fluye hacia una bóveda' }, { name: 'del vivero invertido', terrain: 'matorral creciendo desde el techo de una cámara' }, { name: 'de fruto resonante', terrain: 'estrato cargado de frutos con ecos de voz' }, { name: 'del sendero circular', terrain: 'sendero vegetal que vuelve al mismo tronco por otra ruta' }, { name: 'de manglar interior', terrain: 'raíces salobres creciendo en una sala sin costa' },
    ],
  },
  {
    key: 'cicatriz-rocosa', name: 'Cicatriz pétrea', environment: 'cicatriz', parentEnvironment: 'paramo', dimensional: true, overview: 'relieve mineral de origen montañoso donde planos inclinados comparten un mismo espacio',
    alteration: 'vetas y gravas aparecen antes de que exista una pared que las contenga', hazards: ['gravedad oblicua', 'derrumbes que se repiten', 'distancia no euclidiana'], resources: ['cristal topológico', 'isótopos extraños', 'mineral de fase'], niches: ['detrás de cornisas imposibles', 'en fallas que no llegan al suelo', 'junto a vetas suspendidas'], tags: ['dimensional', 'cicatriz', 'montana', 'geologia-anomala'],
    microhabitats: [
      { name: 'de cresta plegada', terrain: 'cresta rocosa que se curva sobre sí misma' }, { name: 'del valle suspendido', terrain: 'valle elevado sobre una llanura visible' }, { name: 'de canchal inmóvil', terrain: 'canchal cuyos bloques flotan a pocos centímetros' }, { name: 'de falla luminosa', terrain: 'fractura mineral que emite luz desde ambos extremos' }, { name: 'de meseta repetida', terrain: 'meseta que aparece en dos direcciones simultáneas' }, { name: 'de glaciar sin frío', terrain: 'lengua cristalina que se desplaza sin derretirse' }, { name: 'del paso que regresa', terrain: 'collado cuyo descenso devuelve al mismo punto' }, { name: 'de caverna abierta', terrain: 'cámara mineral con techo que parece cielo exterior' },
    ],
  },
  {
    key: 'cicatriz-oceanica', name: 'Cicatriz oceánica', environment: 'cicatriz', parentEnvironment: 'marisma', dimensional: true, overview: 'columna abisal de agua y presión contenida en espacios sin una superficie exterior fija',
    alteration: 'las corrientes transportan señales, sedimento y organismos entre profundidades incompatibles', hazards: ['presión por pulsos', 'corrientes de retorno temporal', 'pérdida de orientación vertical'], resources: ['aceite de fase', 'perlas de memoria', 'membrana de umbral'], niches: ['en pliegues de la columna', 'bajo bancos que flotan en oscuridad', 'junto a corrientes sin origen visible'], tags: ['dimensional', 'cicatriz', 'oceano', 'presion-anomala'],
    microhabitats: [
      { name: 'de fosa invertida', terrain: 'fosa que asciende hacia una bóveda de agua' }, { name: 'del arrecife suspendido', terrain: 'arrecife flotante dentro de una corriente cerrada' }, { name: 'de mareas interiores', terrain: 'cuenca anegada por mareas que nacen en sus paredes' }, { name: 'del bosque abisal', terrain: 'colonia de organismos luminosos sobre un fondo vertical' }, { name: 'de columna sin fondo', terrain: 'agua oscura que no devuelve eco de profundidad' }, { name: 'de naufragio repetido', terrain: 'casco que aparece en varios estados de hundimiento' }, { name: 'de surgencia muda', terrain: 'respiradero que expulsa agua sin temperatura ni olor' }, { name: 'de playa bajo el mar', terrain: 'franja de arena seca sumergida en agua suspendida' },
    ],
  },
  {
    key: 'cicatriz-urbana', name: 'Cicatriz urbana', environment: 'cicatriz', parentEnvironment: 'neon', dimensional: true, overview: 'fragmento urbano donde calles, torres y accesos cambian de relación sin cambiar de apariencia',
    alteration: 'la arquitectura conserva señales de uso, pero sus interiores no coinciden con las fachadas', hazards: ['pasillos que reordenan salidas', 'ecos de tránsito', 'señales que atraen depredadores'], resources: ['datos de coordenadas', 'vidrio topológico', 'credenciales duplicadas'], niches: ['en escaleras que no terminan', 'detrás de fachadas huecas', 'en estaciones que solo aparecen al cerrar los ojos'], tags: ['dimensional', 'cicatriz', 'urbano', 'arquitectura-imposible'],
    microhabitats: [
      { name: 'de avenida plegada', terrain: 'avenida recta que vuelve al mismo cruce' }, { name: 'de torre interior', terrain: 'torre cuyo exterior ocupa menos espacio que sus plantas' }, { name: 'de estación sin tren', terrain: 'estación con andenes de distinta longitud' }, { name: 'de patio duplicado', terrain: 'patio donde cada ventana muestra una hora distinta' }, { name: 'de azotea invertida', terrain: 'azotea construida bajo un techo urbano continuo' }, { name: 'de barrio sin calle', terrain: 'bloques conectados por puertas sin pasillos' }, { name: 'de túnel de retorno', terrain: 'pasaje que devuelve al caminante con orientación cambiada' }, { name: 'de mercado detenido', terrain: 'plaza comercial conservada en un instante repetido' },
    ],
  },
] as const;

const slug = (value: string): string => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const BASE_BIOMES: readonly BiomeProfile[] = FAMILIES.flatMap((family) => family.microhabitats.map((microhabitat, index) => {
  const dimensional = family.dimensional ?? false;
  const parentEnvironment = family.parentEnvironment ?? family.environment;
  const environment: Environment = dimensional ? 'cicatriz' : family.environment;
  const tags = [...family.tags, family.key, `microhabitat-${index + 1}`, `entorno-${environment}`, ...(dimensional ? ['dimensional', `sustrato-${parentEnvironment}`] : [])];
  return {
    id: `bioma-${slug(family.key)}-${String(index + 1).padStart(2, '0')}`,
    name: `${family.name} ${microhabitat.name}`,
    environment,
    parentEnvironment,
    terrain: microhabitat.terrain,
    alteration: family.alteration,
    dimensional,
    description: `Zona de ${family.name.toLowerCase()} ${microhabitat.name}: ${family.overview}. Rasgo local: ${microhabitat.terrain}; ${family.alteration}.`,
    hazards: family.hazards,
    resources: family.resources,
    niches: family.niches,
    tags,
  };
}));

const DIMENSIONAL_PARENT_EXTENSIONS: readonly Environment[] = ['ruinas', 'orbital', 'subterraneo'];
const DIMENSIONAL_PARENT_BIOMES: readonly BiomeProfile[] = DIMENSIONAL_PARENT_EXTENSIONS.flatMap((parentEnvironment) =>
  BASE_BIOMES.filter((biome) => biome.dimensional).map((biome) => ({
    ...biome,
    id: `${biome.id}-injerto-${parentEnvironment}`,
    name: `${biome.name} · injerto ${parentEnvironment}`,
    parentEnvironment,
    terrain: `${biome.terrain}; sustrato de ${parentEnvironment}`,
    description: `${biome.description} La firma exterior corresponde a ${parentEnvironment}; el terreno interno conserva esa huella sin obedecer su geometría.`,
    tags: [...biome.tags.filter((tag) => !tag.startsWith('sustrato-')), `sustrato-${parentEnvironment}`],
  })),
);

export const BIOME_CATALOG: readonly BiomeProfile[] = [...BASE_BIOMES, ...DIMENSIONAL_PARENT_BIOMES];
