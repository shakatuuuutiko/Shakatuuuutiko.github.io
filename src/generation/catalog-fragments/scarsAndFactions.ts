import type { Environment, FactionKind } from '../../engine/types';

interface ScarTemplate {
  id: string;
  dimension: string;
  parentEnvironment: Environment;
  ecosystem: string;
  anomaly: string;
  hazards: readonly string[];
  events: readonly string[];
}

type ScarSeed = readonly [string, string, Environment, string, string, string, string];
const SCAR_SEEDS: readonly ScarSeed[] = [
  ['inversion_celeste', 'Cámara de inversión celeste', 'cicatriz', 'depredadores planeadores que anidan en planos verticales y cazan por vibración', 'la gravedad gira noventa grados dentro de franjas móviles', 'desorientación y caída hacia una pared activa', 'un corredor cambia de orientación mientras una presa cruza'],
  ['jardin_de_liga', 'Jardín de ligadura biomecánica', 'cicatriz', 'flora fibrosa que incorpora tornillos y nutre insectos de cobre', 'tejido vivo y metal crecen siguiendo el mismo patrón celular', 'esporas reactivas y raíces conductoras', 'una membrana vegetal cubre una baliza sin desconectarla'],
  ['delta_de_mareas_interiores', 'Delta de mareas interiores', 'marisma', 'filtradores ciegos que anidan en remolinos de agua dulce suspendida', 'canales líquidos fluyen por paredes y techos sin cambiar de recipiente', 'inundación súbita y contaminación de sellos', 'una corriente invierte su curso y arrastra objetos hacia arriba'],
  ['orbita_de_piedra', 'Órbita interior de piedra', 'orbital', 'organismos de vacío que se desplazan por corrientes de presión entre rocas', 'fragmentos permanecen en órbita alrededor de un centro que no existe', 'impactos de roca y descompresión localizada', 'un fragmento describe una órbita que atraviesa una esclusa cerrada'],
  ['bosque_de_sombras', 'Bosque de sombras divergentes', 'ruinas', 'colonias fúngicas que usan siluetas como refugio y alimento', 'las sombras conservan movimiento después de que su objeto se detiene', 'pérdida de orientación y contacto con sombras hostiles', 'una sombra señala un acceso que el mapa no registra'],
  ['salina_suspendida', 'Salina suspendida', 'paramo', 'microbios cristalinos que forman costras y atraen roedores excavadores', 'la sal precipita hacia arriba y se acumula en nubes densas', 'abrasión ocular y corte de visibilidad', 'una nube de sal dibuja durante segundos un cauce enterrado'],
  ['archivo_de_eco', 'Archivo de ecos habitables', 'subterraneo', 'organismos acústicos que se orientan por voces reproducidas', 'las paredes almacenan conversaciones y las reproducen como señalización', 'desorientación acústica y respuesta de fauna', 'un mensaje repetido cambia una sola palabra cada ciclo'],
  ['llanura_de_vidrio_vivo', 'Llanura de vidrio vivo', 'cicatriz', 'herbívoros translúcidos que pastan sobre líquenes minerales', 'el vidrio se regenera alrededor de pisadas y retiene su dirección', 'cortes regenerativos y terreno que cierra la retirada', 'una huella fresca se extiende hacia una ruta que aún no existe'],
  ['estuario_de_hierro', 'Estuario de hierro blando', 'marisma', 'crustáceos que filtran limaduras y construyen madrigueras magnéticas', 'el metal oxidado se comporta como una marea densa', 'arrastre magnético y lodo metálico', 'una lámina de óxido fluye contra la corriente del agua'],
  ['anillo_de_raices', 'Anillo de raíces orbitales', 'orbital', 'raíces huecas que albergan insectos de presión y pequeñas aves de casco', 'las raíces atraviesan estructuras sin abrir brechas ni dejar residuos', 'compartimentos perforados y fauna en conductos', 'una raíz nueva aparece al otro lado de una esclusa sellada'],
  ['pozo_de_luz_negra', 'Pozo de luz negra', 'ruinas', 'depredadores de retina que cazan los reflejos de lámparas antiguas', 'la iluminación absorbe el color y proyecta sombras hacia su fuente', 'pérdida de referencias visuales y tropiezos', 'una lámpara apagada proyecta un camino oscuro sobre el suelo'],
  ['barranco_de_instantes', 'Barranco de instantes lentos', 'paramo', 'carroñeros que se alimentan de insectos atrapados en bolsas temporales', 'el tiempo transcurre a ritmos distintos a cada lado de una grieta', 'exposición desigual y separación del equipo', 'un objeto cae al fondo antes de que su portador lo suelte'],
  ['galeria_de_hielo_calido', 'Galería de hielo cálido', 'subterraneo', 'bacterias termófilas bajo capas de hielo que nunca se derriten', 'una capa congelada conduce calor desde espacios vacíos', 'colapso de techo y quemaduras por contacto', 'el hielo se ilumina desde dentro sin elevar la temperatura ambiental'],
  ['archipielago_de_motores', 'Archipiélago de motores errantes', 'orbital', 'nidos de avispas de turbina que se desplazan entre motores suspendidos', 'motores desconectados migran por rutas periódicas sin empuje', 'colisiones y arranques no autorizados', 'un motor varado cambia de atraque durante una pausa de vigilancia'],
  ['sabana_de_tubos', 'Sabana de tubos resonantes', 'paramo', 'manadas de pequeños mamíferos usan conductos huecos como madrigueras', 'los tubos producen viento aunque sus extremos estén sellados', 'ondas de presión y derrumbes por resonancia', 'una melodía de tubos coincide con las llamadas de una fauna cercana'],
  ['pantano_de_reflejos', 'Pantano de reflejos diferidos', 'marisma', 'anfibios que persiguen imágenes y se refugian bajo espejos de agua', 'los reflejos muestran el canal con varios minutos de retraso', 'riesgo de inmersión y navegación por referencias falsas', 'un reflejo revela una embarcación que todavía no ha llegado'],
  ['plaza_de_pasos', 'Plaza de pasos cruzados', 'cicatriz', 'organismos simétricos que siguen huellas en direcciones opuestas', 'cada cruce de trayectorias desplaza localmente el espacio', 'bucle de recorrido y pérdida de la baliza de regreso', 'dos expedicionarios se cruzan sin encontrarse en el mismo plano'],
  ['cripta_de_ceniza', 'Cripta de ceniza respirante', 'ruinas', 'colonias de escarabajos que ventilan galerías mediante montículos', 'las cenizas inhalan y exhalan siguiendo un pulso irregular', 'asfixia por polvo y hundimiento de la costra', 'una depresión en el suelo exhala aire limpio por unos segundos'],
  ['jardin_de_metal_salobre', 'Jardín de metal salobre', 'marisma', 'plantas que absorben sales y las cristalizan en tallos conductores', 'la corrosión invierte su efecto y repara metales por capas', 'cortocircuitos y cristalización de articulaciones', 'un pasamanos corroído recupera una sección lisa y fría'],
  ['torre_de_mareas', 'Torre de mareas verticales', 'subterraneo', 'peces cavernarios que ascienden por columnas de agua sin salida', 'la gravedad del agua rota a lo largo de una torre hueca', 'corrientes verticales y golpe contra compuertas', 'un chorro asciende desde un pozo y deposita peces vivos en un nivel alto'],
  ['mar_de_placas', 'Mar de placas orbital', 'orbital', 'cangrejos de casco que anidan en placas de blindaje a la deriva', 'placas metálicas flotan como una superficie líquida sin tocarse', 'deslizamiento de carga y bordes cortantes', 'una ola de placas abre un pasillo y lo cierra al siguiente ciclo'],
  ['nido_de_fibras', 'Nido de fibras conductoras', 'neon', 'polillas de cable que tejen redes sobre haces de datos abandonados', 'las fibras transmiten impulsos entre objetos desconectados', 'descarga distribuida y pérdida de comunicaciones', 'una red de filamentos enciende una terminal sin alimentación'],
  ['duna_de_esquirlas', 'Duna de esquirlas migratorias', 'paramo', 'topos de ceniza que usan cristales como marcadores territoriales', 'los fragmentos del suelo migran hacia la última fuente de calor', 'abrasión, enterramiento y atracción de fragmentos', 'una duna de vidrio descubre una trampilla y cubre otra'],
  ['basilica_de_voces', 'Basílica de voces sin garganta', 'ruinas', 'murciélagos de conducto que se agrupan donde oyen nombres propios', 'las estructuras reproducen voces de personas ausentes al recibir vibración', 'pánico, comunicaciones falsas y fauna atraída', 'una voz conocida pide abrir una compuerta desde el otro lado'],
  ['marjal_de_islas_invertidas', 'Marjal de islas invertidas', 'marisma', 'aves anfibias que anidan bajo plataformas suspendidas', 'las islas de barro flotan bajo el agua con raíces hacia arriba', 'corriente de succión y barro profundo', 'una isla sumergida emerge bajo una embarcación anclada'],
  ['valle_de_masa', 'Valle de masa cambiante', 'cicatriz', 'fauna ligera que busca depresiones de baja gravedad para alimentarse', 'el peso de cada objeto varía con su distancia al centro del valle', 'caídas largas y cargas que aplastan de forma súbita', 'una herramienta cae lentamente y golpea el suelo con fuerza inesperada'],
  ['patio_de_polvo_azul', 'Patio de polvo azul', 'ruinas', 'microfauna mineral que consume pigmentos de señalización', 'el polvo cambia de densidad según el material que lo toca', 'nube abrasiva y borrado de marcas de ruta', 'las marcas recientes desaparecen y reaparecen en otra pared'],
  ['cañon_de_raices_fosiles', 'Cañón de raíces fósiles', 'paramo', 'insectos que construyen colmenas dentro de raíces petrificadas', 'raíces antiguas siguen creciendo a través de capas de roca sólida', 'fractura del terreno y enjambres defensivos', 'una raíz abre una grieta que deja escapar aire templado'],
  ['cisterna_de_oleaje', 'Cisterna de oleaje inverso', 'subterraneo', 'anguilas eléctricas que se desplazan entre depósitos comunicados', 'las ondas de presión viajan hacia el origen de cada golpe', 'descarga eléctrica y retorno de agua contaminada', 'una onda empuja una puerta cerrada desde el lado seco'],
  ['invernadero_de_cuerpos', 'Invernadero de formas prestadas', 'cicatriz', 'organismos miméticos que copian estructuras vegetales para ocultar nidos', 'la biomasa adopta la forma del último organismo que la toca', 'contacto biológico y señuelos vegetales', 'un tallo copia el movimiento de una mano a distancia'],
  ['pista_de_gravedad_lateral', 'Pista de gravedad lateral', 'orbital', 'colonias de líquenes que crecen sobre la superficie que recibe más peso', 'la gravedad rota siguiendo marcas pintadas en el casco', 'desplazamiento de carga y choque con el mamparo', 'una herramienta rueda hacia una pared marcada como suelo'],
  ['cantera_de_ecos', 'Cantera de ecos minerales', 'ruinas', 'gusanos de roca que siguen sonidos repetidos entre vetas huecas', 'cada golpe produce un eco sólido que persiste como obstáculo', 'obstrucción de paso y desmoronamiento por vibración', 'un eco antiguo bloquea brevemente un túnel de extracción'],
  ['taiga_de_cable', 'Taiga de cables arraigados', 'neon', 'musgos eléctricos que alimentan polillas y pequeños recolectores mecánicos', 'cables enterrados brotan como ramas hacia los equipos activos', 'cortocircuitos y tropiezos por haces tensos', 'una línea de datos emerge del pavimento y sigue a una baliza'],
  ['playa_de_mareas_siliceas', 'Playa de mareas silíceas', 'marisma', 'crustáceos filtradores que construyen refugios de vidrio húmedo', 'la arena se comporta como una lámina líquida durante la bajamar', 'cortes y atrapamiento bajo arena fluida', 'la costa se retira y deja expuesta una puerta de casco'],
  ['mesa_de_horizontes', 'Meseta de horizontes doblados', 'paramo', 'carroñeros que anidan en sombras de rocas que no están a la vista', 'el horizonte se pliega y revela terreno distante como si fuera cercano', 'caída por desnivel aparente y error de distancia', 'un convoy aparece detrás de una elevación y desaparece sin cruzarla'],
  ['coro_de_compuertas', 'Coro de compuertas vivas', 'subterraneo', 'moluscos de tubería que abren válvulas para filtrar nutrientes', 'las compuertas responden a patrones de sonido en vez de presión', 'inundación por apertura y aislamiento de galerías', 'una secuencia de golpes abre una compuerta en un ramal clausurado'],
  ['dique_de_ceniza_fria', 'Dique de ceniza fría', 'ruinas', 'líquenes que colonizan hornos apagados y atraen pequeños carroñeros', 'el fuego deja ceniza que enfría las superficies que cubre', 'choque térmico y desprendimiento de metal', 'un horno emite ceniza helada al recibir una descarga eléctrica'],
  ['laguna_de_metal_ligero', 'Laguna de metal ligero', 'orbital', 'organismos filtradores que viven en charcos adheridos al casco', 'líquidos metálicos ascienden por superficies verticales en láminas', 'cortaduras, peso repentino y contaminación de traje', 'un charco sube hasta una rejilla y dibuja una ruta brillante'],
  ['canopia_de_vidrio', 'Canopia de vidrio respirante', 'cicatriz', 'insectos de fase que polinizan cristales huecos', 'placas transparentes se abren y cierran como branquias', 'cortes móviles y presión fluctuante', 'una bóveda se abre para dejar pasar aire de origen desconocido'],
  ['red_de_sombras_humedas', 'Red de sombras húmedas', 'marisma', 'anfibios nocturnos que siguen manchas oscuras en los muros', 'las sombras absorben humedad y forman canales secos a su alrededor', 'deshidratación localizada y rutas que se borran', 'una sombra deja una franja seca hacia el centro del humedal'],
  ['cámara_de_multiplicación', 'Cámara de herramientas duplicadas', 'cicatriz', 'organismos pequeños anidan dentro de objetos repetidos', 'los objetos se duplican al atravesar un límite geométrico estrecho', 'sobrecarga de peso y confusión de suministros', 'una herramienta aparece dos veces con daños distintos'],
  ['escalera_de_agua', 'Escalera de agua suspendida', 'subterraneo', 'peces de cueva migran entre bolsas líquidas suspendidas', 'el agua forma escalones inmóviles entre distintos niveles', 'caída entre bolsas y ahogamiento en cámaras aisladas', 'un pez salta por el aire entre dos escalones líquidos'],
  ['cinturon_de_nidos_magneticos', 'Cinturón de nidos magnéticos', 'orbital', 'cangrejos de casco agrupan tornillos y anillas en nidos circulares', 'la atracción magnética cambia de polo a intervalos irregulares', 'equipo metálico arrancado y brújulas inutilizadas', 'un nido se desarma y reordena alrededor de una pieza nueva'],
  ['patio_de_radiacion_verde', 'Patio de radiación verde', 'ruinas', 'hongos resistentes cubren restos de baterías y atraen insectos nocturnos', 'la radiación visible se concentra en líneas que cambian con la humedad', 'exposición ionizante y fallo de sensores ópticos', 'un resplandor marca un perímetro que se desplaza con la lluvia'],
  ['sabana_de_espejos_rotos', 'Sabana de espejos rotos', 'paramo', 'roedores del desierto se orientan por reflejos breves de fragmentos', 'los espejos muestran el último paisaje que se reflejó en ellos', 'señuelos visuales y deslumbramiento', 'una esquirla refleja un refugio que fue demolido hace décadas'],
  ['nube_de_raices_acuaticas', 'Nube de raíces acuáticas', 'marisma', 'peces filtradores anidan dentro de raíces que flotan en el aire húmedo', 'las raíces suspendidas crecen hacia las fuentes de sonido', 'enredo de cables y obstrucción de ventilación', 'una raíz desciende cuando un equipo transmite por radio'],
  ['pasaje_de_nombres', 'Pasaje de nombres intercambiados', 'cicatriz', 'fauna social reconoce a sus miembros por voces, no por aspecto', 'las etiquetas y nombres asociados a personas migran entre objetos', 'identificación errónea y separación de equipos', 'una credencial adopta el nombre de quien la sostiene'],
  ['cruce_de_vientos_subterraneos', 'Cruce de vientos subterráneos', 'subterraneo', 'murciélagos mineros descansan en bolsas de aire aisladas', 'corrientes de aire circulan en bucles sin ventiladores ni salidas', 'bolsas de gas y cambios de presión', 'un viento cálido sopla desde una compuerta hermética'],
  ['muelle_de_naves_en_raiz', 'Muelle de naves enraizadas', 'orbital', 'musgo de vacío y pequeños recolectores cubren cascos inmovilizados', 'raíces fijan naves a puntos que cambian de órbita', 'tensión de amarre y rotura de casco', 'una raíz tensa desplaza lentamente una nave sin encender motores'],
  ['caldera_de_lluvia_seca', 'Caldera de lluvia seca', 'paramo', 'insectos excavadores beben humedad de las piedras sin agua superficial', 'la lluvia cae como vapor y condensa bajo tierra', 'visibilidad nula y cavidades saturadas', 'una tormenta de vapor revela respiraderos en una ladera'],
  ['galeria_de_huellas_futuras', 'Galería de huellas futuras', 'cicatriz', 'organismos rastreadores siguen pisadas antes de que se formen', 'las huellas aparecen minutos antes de que alguien transite el suelo', 'anticipación de derrumbes y rutas que se cruzan', 'surgen marcas de botas que coinciden con el equipo presente'],
];
const SCAR_HAZARDS_BY_ENVIRONMENT: Record<Environment, readonly string[]> = {
  neon: ['interferencia de red y control automatizado'], paramo: ['exposición, polvo y pérdida de referencia'], ruinas: ['derrumbes y sistemas precolapso activos'], cicatriz: ['desfase espacial y cambio de geometría'], marisma: ['corrosión, corrientes y agua contaminada'], orbital: ['pérdida de presión y gravedad irregular'], subterraneo: ['aire viciado, inundación y rutas estrechas'],
};
const SCAR_EVENTS_BY_ENVIRONMENT: Record<Environment, readonly string[]> = {
  neon: ['un nodo local conserva una credencial que nadie reconoce'], paramo: ['una señal de convoy llega desde el lado equivocado del horizonte'], ruinas: ['una máquina reanuda una rutina de mantenimiento sin energía visible'], cicatriz: ['la línea de extracción aparece en una posición distinta'], marisma: ['el nivel del agua cambia sin seguir el ciclo de marea'], orbital: ['una estructura altera su trayectoria sin impulso registrado'], subterraneo: ['un conducto cerrado devuelve aire con olor a lluvia'],
};
export const DIMENSIONAL_SCAR_TEMPLATES: readonly ScarTemplate[] = SCAR_SEEDS.map(([id, dimension, parentEnvironment, ecosystem, anomaly, hazard, event]) => ({
  id,
  dimension,
  parentEnvironment,
  ecosystem,
  anomaly,
  hazards: [hazard, SCAR_HAZARDS_BY_ENVIRONMENT[parentEnvironment][id.length % SCAR_HAZARDS_BY_ENVIRONMENT[parentEnvironment].length]],
  events: [event, SCAR_EVENTS_BY_ENVIRONMENT[parentEnvironment][dimension.length % SCAR_EVENTS_BY_ENVIRONMENT[parentEnvironment].length]],
}));

interface AnomalySeed { id: string; mechanism: string; manifestation: string; effect: string; signature: string }
const ANOMALY_SOURCES = [
  { id: 'sonora', name: 'la resonancia de cavidades', evidence: 'un tono sin fuente visible', result: 'retiene ecos y los reproduce con demora', trace: 'armónicos que aparecen antes del pulso original' },
  { id: 'sombra', name: 'la divergencia de sombras', evidence: 'un contorno que no sigue a su objeto', result: 'oculta rutas o revela volúmenes ausentes', trace: 'bordes oscuros con temperatura distinta al entorno' },
  { id: 'presion', name: 'la inversión de presión', evidence: 'una diferencia entre sellos contiguos', result: 'desplaza aire y líquidos hacia cámaras cerradas', trace: 'marcas de condensación contra el flujo habitual' },
  { id: 'lumínica', name: 'la refracción de fase', evidence: 'un destello en una superficie mate', result: 'muestra referencias de una posición cercana pero no idéntica', trace: 'doble reflejo con una separación constante' },
  { id: 'mnémica', name: 'la persistencia de memoria ambiental', evidence: 'una secuencia de datos repetida sin emisor', result: 'conserva rutinas y fragmentos de interacción', trace: 'registros fechados en ciclos que no ocurrieron' },
  { id: 'másica', name: 'la transferencia de inercia', evidence: 'un objeto que no conserva su aceleración', result: 'redistribuye peso entre objetos en contacto', trace: 'lecturas de masa que cambian sin variación de volumen' },
  { id: 'topológica', name: 'el pliegue topológico', evidence: 'una distancia distinta entre marcas conocidas', result: 'conecta puntos que no comparten trayecto continuo', trace: 'coordenadas locales que cierran un triángulo imposible' },
  { id: 'señal', name: 'la propagación de señal sin canal', evidence: 'un mensaje recibido con el transmisor apagado', result: 'repite o desvía comunicaciones entre equipos', trace: 'paquetes sin origen con latencia negativa registrada' },
  { id: 'biológica', name: 'la simbiosis de patrones vivos', evidence: 'un crecimiento con forma de pieza manufacturada', result: 'adapta organismos y materiales a estímulos cercanos', trace: 'biofirmas mezcladas con polímeros inertes' },
  { id: 'temporal', name: 'la asincronía de ciclos', evidence: 'dos relojes calibrados con tiempos incompatibles', result: 'adelanta, retrasa o repite procesos locales', trace: 'marcas de tiempo ordenadas de manera no causal' },
] as const;
const ANOMALY_CATALYSTS = [
  { id: 'marea', trigger: 'el nivel de marea cambia', focus: 'canales y compuertas', modifier: 'altera el acceso a rutas inundadas', signature: 'lectura más intensa durante la bajamar' },
  { id: 'metal', trigger: 'una pieza metálica entra en el área', focus: 'herramientas y placas de casco', modifier: 'atrae o redistribuye equipo recuperable', signature: 'picos alineados con aleaciones ferrosas' },
  { id: 'voz', trigger: 'una voz transmite una frase completa', focus: 'radios y estructuras huecas', modifier: 'puede engañar comunicaciones o marcar una ruta', signature: 'repetición parcial de la frase en canales apagados' },
  { id: 'pulso', trigger: 'una fuente de energía emite un pulso', focus: 'balizas y celdas', modifier: 'desvía lecturas sin descargar necesariamente la fuente', signature: 'respuesta sincronizada con el ciclo de alimentación' },
  { id: 'calor', trigger: 'la temperatura cruza un umbral local', focus: 'motores y organismos cercanos', modifier: 'abre ventanas de paso o activa defensas ecológicas', signature: 'contraste térmico que invierte su gradiente' },
  { id: 'paso', trigger: 'una persona cruza una marca física', focus: 'pisadas y líneas de extracción', modifier: 'permite detectar rutas, pero puede cambiar el punto de retorno', signature: 'doble huella con separación constante' },
  { id: 'agua', trigger: 'agua filtrada toca la superficie', focus: 'filtros, recipientes y membranas', modifier: 'revela o contamina recursos de forma localizada', signature: 'residuo cristalino soluble solo en agua dulce' },
  { id: 'silencio', trigger: 'cesan las vibraciones por varios segundos', focus: 'cámaras y maquinaria inactiva', modifier: 'reduce una amenaza o libera un registro oculto', signature: 'caída simultánea de ruido en sensores independientes' },
] as const;
export const ANOMALY_CATALOG: readonly AnomalySeed[] = ANOMALY_SOURCES.flatMap((source) => ANOMALY_CATALYSTS.map((catalyst) => ({
  id: `${source.id}_${catalyst.id}`,
  mechanism: `${source.name} se activa cuando ${catalyst.trigger}.`,
  manifestation: `${source.evidence}; la señal se concentra alrededor de ${catalyst.focus}.`,
  effect: `${source.result}; ${catalyst.modifier}.`,
  signature: `${source.trace}; ${catalyst.signature}.`,
})));

interface FactionProfile { id: string; objective: string; activity: string; hiddenInfo: string }
const profiles = (kind: FactionKind, rows: readonly (readonly [string, string, string, string])[]): readonly FactionProfile[] => rows.map(([id, objective, activity, hiddenInfo]) => ({ id: `${kind}_${id}`, objective, activity, hiddenInfo }));
export const FACTION_PROFILE_CATALOG: Record<FactionKind, readonly FactionProfile[]> = {
  corporacion: profiles('corporacion', [
    ['biomedica', 'convertir hallazgos biológicos en tratamientos licenciables', 'compra muestras con trazabilidad y ofrece ensayos clínicos limitados', 'sus lotes piloto presentan fallas bajo exposición a anomalías'],
    ['logistica', 'controlar corredores de carga y prioridad de extracción', 'administra convoyes, depósitos y peajes automatizados', 'sus manifiestos reservan las mejores cargas antes de la subasta'],
    ['seguridad_predictiva', 'reducir pérdidas anticipando movimientos de población', 'despliega cámaras, drones y auditorías de credenciales', 'sus modelos clasifican mal a quien regresa de una Cicatriz'],
    ['infraestructura', 'monetizar agua, energía y comunicaciones urbanas', 'concesiona bombas y nodos a administradores locales', 'mantiene una ruta manual de respaldo que niega al público'],
    ['implantes', 'ampliar el mercado de ciberware con mantenimiento propietario', 'financia clínicas, talleres y contratos de calibración', 'un lote de firmware conserva una puerta trasera de diagnóstico'],
    ['datos', 'obtener registros de rutas, identidades y consumo', 'compra archivos y vende análisis agregados a otras facciones', 'una copia de sus datos predice sucesos que no constan en sus fuentes'],
    ['reciclaje', 'asegurar materiales de ruina antes que competidores', 'clasifica chatarra y puja por contratos de desmontaje', 'sus sensores omiten una aleación que la empresa busca en secreto'],
    ['seguros', 'limitar compensaciones y definir quién asume el riesgo', 'inspecciona expediciones y ofrece cobertura por hitos verificables', 'sus cláusulas excluyen daños por fenómenos que su propio equipo detecta'],
  ]),
  militar: profiles('militar', [
    ['linea_fria', 'mantener sellados los silos y almacenes de contención', 'patrulla perímetros y decomisa explosivos no registrados', 'algunas órdenes de cierre provienen de mandos desaparecidos'],
    ['bruma_nueve', 'recuperar personal y equipo sin exponer su cadena de mando', 'despliega sondas discretas en zonas evacuadas', 'su lista de servicio contiene individuos declarados muertos'],
    ['escolta_convoy', 'mantener abiertas rutas de suministros con pérdidas mínimas', 'coordina puestos de avanzada y ventanas de tránsito', 'vende información de ruta cuando no hay convoy asignado'],
    ['custodia_orbital', 'evitar descompresiones y colisiones en plataformas', 'revisa esclusas, amarres y manifiestos de carga', 'un remolcador protegido transporta carga fuera del registro oficial'],
    ['desactivacion', 'neutralizar artefactos y maquinaria de combate abandonada', 'marca zonas peligrosas y solicita especialistas civiles', 'un dispositivo que debía destruirse aún recibe energía externa'],
    ['rescate_campo', 'recuperar heridos antes de que se cierre una operación', 'organiza equipos médicos con balizas de evacuación', 'prioriza discretamente a personal cuya identidad no puede revelar'],
    ['reserva_comunitaria', 'prevenir que la violencia alcance asentamientos civiles', 'media disputas armadas y vigila rutas neutrales', 'su inventario real de munición está por debajo del reporte'],
    ['archivo_de_ordenes', 'conservar una cadena de mando verificable', 'coteja autenticidad de órdenes y registra cambios de turno', 'una firma criptográfica válida continúa emitiéndose desde un puesto vacío'],
  ]),
  sindicato: profiles('sindicato', [
    ['perros_de_cromo', 'mantener rutas independientes y cobrar por protección útil', 'intercambia piezas, escoltas y mapas entre células rivales', 'una tregua frágil puede quebrarse tras una extracción fallida'],
    ['cerrajeros_de_fase', 'vender paso seguro por cerraduras y esclusas inestables', 'marca accesos y recupera llaves de protocolo', 'su llave maestra abre una puerta que no figura en ningún plano'],
    ['corredores_de_deuda', 'hacer cumplir acuerdos sin perder clientes valiosos', 'negocia plazos y acepta pagos en trabajo o suministros', 'mantienen un libro paralelo de deudas ya saldadas'],
    ['falsificadores', 'sostener el mercado de permisos y manifiestos alternativos', 'produce identidades temporales y sellos de carga', 'una de sus plantillas coincide con credenciales de una unidad activa'],
    ['muelle_negro', 'controlar el intercambio de cargas orbitales sin registro', 'traslada mercancía entre diques y remolcadores', 'rechaza una reliquia concreta porque reconoce su procedencia'],
    ['mediadores', 'evitar guerras abiertas que bloqueen el comercio', 'organiza treguas, arbitra disputas y retiene garantías', 'su neutralidad depende de un pago que ninguna parte conoce'],
    ['talleres_libres', 'proteger el derecho de reparar equipo sin licencia corporativa', 'reconstruye prótesis, motores y filtros con piezas mixtas', 'un diseño de implante distribuido conserva una firma de fabricante'],
    ['contrabando_de_datos', 'mover información censurada entre distritos', 'usa mensajeros y soportes físicos para evitar vigilancia', 'un paquete contiene coordenadas que cambian al ser copiado'],
  ]),
  cazadores: profiles('cazadores', [
    ['astrillazos', 'recuperar tecnología de naves y negociar acceso a diques', 'bucea por cajas selladas y reacondiciona motores caídos', 'conserva mapas tachados de depósitos y acepta reliquias como pago'],
    ['rastreadores_de_fauna', 'reducir ataques sin vaciar territorios de especies útiles', 'censa huellas y publica avisos de desplazamiento', 'sus conteos ocultan una población que está migrando hacia asentamientos'],
    ['tramperos_de_borde', 'proteger rutas de convoy frente a depredadores', 'instala señuelos y barreras lejos de zonas de cría', 'un señuelo imita una llamada de auxilio humana'],
    ['buceadores_de_casco', 'extraer cargas útiles de naves dañadas', 'inspecciona sellos y organiza inmersiones por turnos', 'un casco aparentemente vacío mantiene soporte vital activo'],
    ['guías_de_cicatriz', 'guiar expediciones por ventanas de estabilidad conocidas', 'marca bordes, mantiene balizas y acuerda señales de retirada', 'sus mapas incluyen un punto de extracción que el grupo no visitó'],
    ['recolectores_de_veneno', 'obtener compuestos de fauna sin destruir ecosistemas', 'cría o extrae toxinas en lotes con origen registrado', 'un lote valioso tiene efectos distintos al cambiar de temperatura'],
    ['guardianes_de_nido', 'evitar que cazadores externos perturben zonas de reproducción', 'vigila territorios y negocia desvíos de ruta', 'el nido protegido está vacío desde hace semanas'],
    ['tasadores_de_trofeos', 'establecer precios justos para restos y materiales peligrosos', 'verifica especies y separa partes contaminadas', 'sus certificados no reconocen una nueva variante de fauna'],
  ]),
  comunidad: profiles('comunidad', [
    ['cooperativa_del_umbral', 'mantener refugios libres y compartir señales útiles', 'repara filtros, reúne exploradores y distribuye suministros', 'sus sensores registran anomalías incompletas y no predicen aperturas'],
    ['cosecha_de_sal', 'controlar agua limpia sin venderla a monopolios', 'opera bombas, huertos y trueques por turnos', 'una cisterna filtra trazas de un compuesto desconocido'],
    ['asamblea_de_refugio', 'mantener decisiones y recursos bajo control vecinal', 'organiza turnos de guardia, cuidados y resolución de disputas', 'un fondo de emergencia se comprometió a una reparación no anunciada'],
    ['huertos_de_azotea', 'producir alimento con agua y suelo limitados', 'cultiva especies resistentes y comparte semillas', 'una parcela da cosechas mayores junto a una vieja antena'],
    ['clínica_de_turno', 'atender a cualquier paciente sin exigir afiliación', 'intercambia tratamiento por suministros y tiempo de voluntariado', 'sus registros muestran casos vinculados a una fuente de agua concreta'],
    ['radio_comunal', 'mantener avisos de seguridad disponibles para todos', 'emite pronósticos, rutas y listas de necesidades', 'una voz desconocida inserta mensajes entre transmisiones locales'],
    ['brigada_de_bombeo', 'evitar que las inundaciones destruyan viviendas y talleres', 'mantiene compuertas, bombas y canales de desvío', 'una bomba auxiliar fue reparada con una pieza que nadie recuerda instalar'],
    ['escuela_de_ruta', 'enseñar navegación y primeros auxilios a jóvenes exploradores', 'entrena grupos con salidas cortas y mapas revisados', 'un mapa didáctico reproduce un sector eliminado de los archivos oficiales'],
  ]),
  ciencia: profiles('ciencia', [
    ['archivo_de_deriva', 'cartografiar cambios de geometría antes de que se disipen', 'contrata portadores de sensores y coteja registros', 'sus mapas contradicen rutas que ellos mismos financiaron'],
    ['laboratorio_de_biofirmas', 'entender los efectos de anomalías sobre organismos locales', 'toma muestras pequeñas y mantiene protocolos de cuarentena', 'algunas muestras siguen activas fuera de su contenedor'],
    ['observatorio_de_fase', 'medir actividad dimensional sin provocar aperturas', 'compara balizas con sensores pasivos y relojes independientes', 'sus relojes convergen en una hora que todavía no ocurre'],
    ['censo_ecologico', 'estimar poblaciones para reducir encuentros peligrosos', 'registra rastros, nidos y cambios estacionales', 'un conjunto de huellas no pertenece a ninguna especie conocida'],
    ['equipo_de_sensores', 'mejorar instrumentos de campo con componentes reparables', 'calibra equipos en estaciones distribuidas', 'un sensor vuelve a su calibración original tras ser reprogramado'],
    ['archivo_precolapso', 'conservar datos útiles sin monopolizar su consulta', 'digitaliza soportes y publica copias verificables', 'una caja de registros está catalogada antes de ser descubierta'],
    ['cuarentena_de_muestras', 'impedir propagación de agentes desconocidos', 'aisla materiales y coordina traslados controlados', 'un protocolo fue modificado tras una exposición sin informe'],
    ['estudio_de_gravedad', 'predecir variaciones de peso en estructuras inestables', 'mide cargas y propone límites seguros de tránsito', 'una zona mantiene lecturas normales solo cuando nadie la observa'],
  ]),
  portal: profiles('portal', [
    ['vigilia_del_otro_lado', 'interpretar señales que cruzan Cicatrices sin reclamar su origen', 'intercambia coordenadas incompletas por refugio y testigos', 'no todos sus miembros regresaron de la misma versión del umbral'],
    ['custodios_de_ancla', 'mantener referencias fijas para expediciones que cruzan umbrales', 'instala marcas redundantes y vigila cambios de fase', 'una de sus anclas está fijada a una ubicación no física'],
    ['oyentes_de_membrana', 'distinguir señales ambientales de mensajes deliberados', 'compara ecos en ciclos y conserva grabaciones originales', 'una voz aparece en registros anteriores a la instalación del equipo'],
    ['cartografos_de_retorno', 'encontrar rutas de salida para personas extraviadas', 'coteja recuerdos, balizas y tiempos de expedición', 'sus mapas incluyen caminos descritos por gente que no volvió'],
    ['portadores_de_coordenadas', 'compartir ubicaciones sin permitir que una facción las monopolice', 'transporta datos cifrados en soportes físicos de un solo uso', 'las coordenadas cambian al ser leídas por una segunda persona'],
    ['mediadores_de_umbral', 'negociar reglas de contacto entre grupos y aperturas', 'organiza observación no armada y turnos de comunicación', 'una apertura respondió a un gesto que ningún miembro reconoce'],
    ['rescate_de_extraviados', 'recuperar expedicionarios sin ampliar la zona de riesgo', 'reúne equipos con señales de identidad y rutas de retorno', 'algunos rescatados recuerdan una expedición distinta a la registrada'],
    ['copistas_de_fase', 'preservar mapas de geometrías transitorias en papel', 'compara versiones y marca divergencias con fecha y testigos', 'una hoja nueva aparece en un cuaderno sellado'],
  ]),
};
