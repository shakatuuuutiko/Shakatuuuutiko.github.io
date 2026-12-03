import type { Environment, FactionKind, MissionObjectiveType, WorldEvent } from '../../engine/types';

interface LocationVariant {
  id: string;
  name: string;
  environments: readonly Environment[];
  description: string;
  tags: readonly string[];
  resources: readonly string[];
}

const LOCATION_FAMILIES: readonly { id: string; name: string; environments: readonly Environment[]; character: string; resources: readonly string[]; tags: readonly string[] }[] = [
  { id: 'megaciudad', name: 'Megaciudad', environments: ['neon'], character: 'torres habitadas, infraestructura vertical y vigilancia corporativa', resources: ['credenciales', 'fármacos', 'circuitos', 'celdas de energía'], tags: ['urbano', 'red', 'vigilancia'] },
  { id: 'ruina', name: 'Ruina', environments: ['ruinas'], character: 'estructuras precolapso ocupadas por máquinas sin mantenimiento', resources: ['cableado', 'aleaciones', 'datos archivados', 'piezas mecánicas'], tags: ['precolapso', 'derrumbe', 'recuperación'] },
  { id: 'paramo', name: 'Páramo', environments: ['paramo'], character: 'terreno abierto de ceniza, rutas de convoy y refugios distantes', resources: ['agua filtrada', 'sales', 'combustible', 'chatarra'], tags: ['exterior', 'convoy', 'exposición'] },
  { id: 'marisma', name: 'Marisma', environments: ['marisma'], character: 'humedal industrial de canales, cascos varados y cultivos filtrantes', resources: ['biomasa', 'cobre salino', 'sales', 'filtros'], tags: ['humedal', 'marea', 'corrosión'] },
  { id: 'orbital', name: 'Enclave orbital', environments: ['orbital'], character: 'plataformas elevadas y cascos sometidos a presión y gravedad irregular', resources: ['aleaciones ligeras', 'sensores', 'protocolos de nave', 'celdas de energía'], tags: ['altura', 'presión', 'tránsito'] },
  { id: 'subterraneo', name: 'Subnivel', environments: ['subterraneo'], character: 'red enterrada de galerías, estaciones y cámaras de bombeo', resources: ['cobre', 'agua filtrada', 'piezas de bomba', 'datos olvidados'], tags: ['bajo nivel', 'rutas clausuradas', 'aire viciado'] },
  { id: 'cicatriz', name: 'Cicatriz', environments: ['cicatriz'], character: 'territorio dimensional donde la geometría no obedece a las referencias locales', resources: ['cristal topológico', 'núcleos de anomalía', 'membranas de umbral', 'registros de fase'], tags: ['dimensional', 'inestable', 'exploración'] },
];
const LOCATION_STATES = [
  { id: 'intacto', name: 'Íntegro', note: 'con sistemas funcionales y señales de ocupación reciente', tags: ['funcional', 'ocupado'] },
  { id: 'abandonado', name: 'Abandonado', note: 'vacío en apariencia, aunque conserva rastros de una evacuación apresurada', tags: ['abandonado', 'rastros'] },
  { id: 'disputado', name: 'Disputado', note: 'con accesos vigilados por grupos que no comparten sus límites', tags: ['disputado', 'facción'] },
  { id: 'inundado', name: 'Afectado', note: 'marcado por daños ambientales y mantenimiento incompleto', tags: ['deterioro', 'riesgo'] },
  { id: 'aislado', name: 'Aislado', note: 'fuera de las rutas fiables y con comunicaciones intermitentes', tags: ['aislado', 'sin señal'] },
] as const;
const LOCATION_FUNCTIONS = [
  { id: 'mercado', name: 'mercado de frontera', detail: 'puestos temporales intercambian suministros, noticias y permisos', tags: ['mercado', 'trueque'], resources: ['consumibles', 'mapas', 'piezas útiles'] },
  { id: 'refugio', name: 'refugio técnico', detail: 'un núcleo de habitantes repara filtros y organiza turnos de guardia', tags: ['refugio', 'comunidad'], resources: ['agua', 'herramientas', 'raciones'] },
  { id: 'archivo', name: 'archivo de operaciones', detail: 'registros fragmentarios permiten reconstruir rutas y antiguas órdenes', tags: ['datos', 'investigación'], resources: ['registros', 'credenciales', 'coordenadas'] },
  { id: 'extraccion', name: 'punto de extracción', detail: 'un equipo de izado o una ruta de salida admite cargas con tiempo limitado', tags: ['extracción', 'tránsito'], resources: ['aleaciones', 'celdas de energía', 'carga recuperable'] },
] as const;

export const LOCATION_VARIANTS: readonly LocationVariant[] = LOCATION_FAMILIES.flatMap((family) => LOCATION_STATES.flatMap((state) => LOCATION_FUNCTIONS.map((fn) => ({
  id: `${family.id}_${state.id}_${fn.id}`,
  name: `${family.name} ${state.name.toLowerCase()}: ${fn.name}`,
  environments: family.environments,
  description: `Sector de ${family.name.toLowerCase()} ${state.note}; funciona como ${fn.detail}. El entorno conserva ${family.character}.`,
  tags: [...family.tags, ...state.tags, ...fn.tags],
  resources: [...family.resources, ...fn.resources],
}))));

export const BUILDING_CATALOG: Record<Environment, readonly string[]> = {
  neon: ['torre de vivienda corporativa', 'clínica de implantes', 'centro de auditoría biométrica', 'estación de tren elevado', 'mercado de pasarela', 'planta de filtrado vertical', 'garaje de drones', 'archivo de credenciales', 'comedor de turno', 'nodo de telecomunicaciones', 'refugio de mantenimiento', 'puesto de control de acceso', 'invernadero de azotea', 'taller de prótesis'],
  paramo: ['búnker de convoy', 'silo semienterrado', 'torre de captación de niebla', 'puesto de peaje', 'estación de bombeo solar', 'garaje de vehículos blindados', 'refugio de chapa', 'depósito de agua sellado', 'observatorio de tormentas', 'granja de algas de secano', 'taller de chatarra', 'clínica de ruta', 'antena de emergencia', 'almacén de combustible'],
  ruinas: ['fábrica automatizada', 'bloque residencial colapsado', 'centro de datos precolapso', 'estación de metro derruida', 'planta química abandonada', 'hangar de maquinaria', 'búnker de cierre', 'laboratorio evacuado', 'central de respaldo', 'patio de carga', 'escuela reconvertida en refugio', 'subestación eléctrica', 'depósito de archivos físicos', 'taller de desmontaje'],
  cicatriz: ['observatorio de fase', 'ancla de coordenadas', 'puesto de extracción sellado', 'archivo de geometría cambiante', 'estación de sensores remotos', 'bastión de membrana', 'invernadero de ecosistema imposible', 'nodo de balizas sincronizadas', 'laboratorio de contención', 'refugio de tránsito', 'torre de anclaje topológico', 'estación de cuarentena', 'cámara de intercambio de muestras', 'plataforma de sondeo'],
  marisma: ['plataforma de bombeo', 'granja de cultivos filtrantes', 'muelle de casco hundido', 'aldea sobre pilotes', 'destilería de agua salobre', 'torre de marea', 'mercado flotante', 'refugio de pescadores', 'depósito de polímeros marinos', 'estación de descontaminación', 'taller de motores sellados', 'clínica de esporas', 'canal de esclusas', 'puesto de observación anfibia'],
  orbital: ['esclusa de tránsito', 'dique seco', 'plataforma de remolcadores', 'terminal de carga presurizada', 'torre de control de órbita', 'hábitat rotatorio', 'astillero de casco ligero', 'depósito de trajes de vacío', 'estación de rescate orbital', 'grúa de amarre', 'laboratorio de microgravedad', 'módulo de comunicaciones', 'hangar de drones de casco', 'refugio de tripulación'],
  subterraneo: ['estación de bombeo', 'mercado de túnel', 'galería de mantenimiento', 'refugio bajo nivel', 'cámara de válvulas', 'estación ferroviaria inundada', 'búnker de servicio', 'depósito de agua filtrada', 'clínica de presión', 'archivo de cableado', 'taller de bombas', 'compuerta de drenaje', 'colonia de cultivo fúngico', 'nodo de ventilación'],
};

export const NPC_ROLE_CATALOG: Record<FactionKind | 'independent', readonly string[]> = {
  corporacion: ['analista de riesgos', 'auditor de contrato', 'agente de adquisiciones', 'técnica de implantes', 'guardia biométrica', 'supervisor de convoy', 'abogada de patentes', 'operador de vigilancia', 'médica de empresa', 'tasador de muestras', 'gestor de deuda', 'portavoz de distrito'],
  militar: ['sargento de perímetro', 'explorador de avanzada', 'especialista en explosivos', 'operadora de dron', 'médico de campaña', 'oficial de logística', 'tiradora de cobertura', 'técnico de comunicaciones', 'interrogador de campo', 'custodio de silo', 'piloto de transporte', 'desactivadora de trampas'],
  sindicato: ['intermediaria de favores', 'corredor de piezas', 'cobrador de peaje', 'falsificador de permisos', 'jefa de célula', 'mecánica de barrio', 'contrabandista de datos', 'vigía de ruta', 'mediador de tregua', 'organizador de apuestas', 'cerrajero de fase', 'contable de deudas'],
  cazadores: ['rastreadora de fauna', 'buzo de casco', 'trampero de borde', 'desollador de placas', 'guía de expedición', 'tirador de largo alcance', 'recolectora de venenos', 'adiestrador de señuelos', 'tasador de trofeos', 'vigía de extracción', 'cartógrafo de madrigueras', 'armero de campo'],
  comunidad: ['reparadora de filtros', 'cultivador de terraza', 'maestra de refugio', 'médica de turno', 'encargado de cisterna', 'mensajera de túnel', 'mediadora de asamblea', 'cocinero de raciones', 'guardia de cosecha', 'técnico de bomba', 'maestra de aprendices', 'cuidadora de radio'],
  ciencia: ['cartógrafa de Cicatrices', 'biólogo de campo', 'técnica de sensores', 'archivista de muestras', 'físico de fase', 'especialista en cuarentena', 'analista de biofirmas', 'operador de sonda', 'etóloga de fauna anómala', 'química de campo', 'estadístico de expedición', 'conservadora de registros'],
  portal: ['intérprete de señales', 'guardián de umbral', 'portador de coordenadas', 'vigía de membrana', 'mediadora de retorno', 'marcador de rutas imposibles', 'custodia de ancla', 'oyente de ecos', 'mensajero del otro lado', 'observador de aperturas', 'rescatista de extraviados', 'copista de mapas cambiantes'],
  independent: ['mecánica de campo', 'buzo de casco', 'corredor de rutas', 'cazador de borde', 'operador de mercado', 'recuperadora de datos', 'piloto de remolcador', 'intermediaria de deuda', 'guía de páramo', 'chatarrera itinerante', 'médico sin licencia', 'explorador a sueldo'],
};

export const NPC_TRAIT_CATALOG: readonly string[] = [
  'negocia cada tornillo y anota el precio final', 'desconfía de las rutas rectas', 'lleva un registro en papel protegido con cera', 'protege a quien paga a tiempo', 'nunca acepta una promesa sin fecha', 'repara primero y pregunta después', 'recuerda matrículas, voces y matrículas falsas', 'cede espacio, no precios', 'revisa dos veces cada sello', 'habla con frases breves de radio', 'cambia de tema al oír nombres corporativos', 'guarda una herramienta que nunca presta',
  'prioriza las vidas de su equipo sobre cualquier encargo', 'cree más en los mapas dibujados a mano', 'tiene paciencia para enseñar a aprendices', 'se irrita cuando alguien desperdicia agua', 'oculta el cansancio detrás de bromas secas', 'prefiere una retirada limpia a una victoria costosa', 'conserva insignias de una unidad desaparecida', 'jamás trabaja sin una salida marcada', 'se aprende de memoria las deudas ajenas', 'sospecha de las muestras demasiado perfectas', 'comparte comida antes de compartir información', 'cuenta sus pasos cuando pierde la señal',
  'habla con respeto a las máquinas antiguas', 'no tolera que se toque su equipo médico', 'marca cada hallazgo con hora y coordenadas', 'mantiene la calma durante una descompresión', 'colecciona permisos vencidos', 'no mira directamente una anomalía activa', 'se ofrece a cargar el equipo más pesado', 'protege un secreto familiar de la facción', 'desconfía de quienes no dejan huellas', 'prefiere pagos en piezas verificables', 'se niega a abandonar a un animal herido', 'cambia de acento al negociar',
  'duerme cerca de una salida y nunca de espaldas a una puerta', 'verifica los nombres contra listas de desaparecidos', 'anota los cambios de marea en la manga', 'siente orgullo por sus reparaciones improvisadas', 'considera sagrada la neutralidad del refugio', 'compensa cada favor con otro favor concreto', 'se pone nervioso ante silencios de radio', 'mide las distancias en minutos de oxígeno', 'evita los ascensores desde un accidente antiguo', 'protege su identidad civil con cuidado', 'cree que toda reliquia exige una cuarentena', 'se niega a vender agua contaminada',
  'trata a los novatos como posibles supervivientes', 'desconfía de los sensores sin calibrar', 'conoce canciones de convoy para mantener el ritmo', 'oculta una lesión que reduce su movilidad', 'se toma literalmente las órdenes ambiguas', 'recuerda cada ruta por sus olores', 'conserva una llave cuya cerradura desconoce', 'prefiere escuchar antes de emitir una hipótesis', 'no acepta crédito por trabajo comunitario', 'insiste en probar los filtros en parejas', 'señala el cielo cuando busca una mentira', 'no confía en una Cicatriz que permanece quieta',
];

export const NPC_BEHAVIOR_CATALOG: readonly string[] = [
  'busca una salida antes de cerrar el trato', 'repara equipo mientras escucha', 'compara cada oferta con el precio de ruta', 'oculta información hasta ver una prueba', 'reparte tareas antes de abandonar el refugio', 'evita comprometer a toda su célula', 'deja margen para una retirada', 'atiende primero a quien trae una pieza útil', 'marca en secreto los objetos contaminados', 'prefiere un intercambio verificable a los créditos',
  'consulta a su equipo antes de autorizar una expedición', 'registra toda muestra antes de permitir que se transporte', 'revisa los cierres de presión en orden inverso', 'interrumpe una reunión si falta agua para el turno', 'pide referencias antes de revelar una coordenada', 'envía una sonda antes de entrar en un pasaje', 'vigila los flancos mientras negocia', 'comparte información a cambio de datos contrastables', 'aisla los implantes dañados en una bolsa sellada', 'cobra el peaje en combustible o información',
  'reconstruye la última ruta a partir de huellas y residuos', 'sigue protocolos hasta que la evidencia los contradice', 'hace una pausa para escuchar ecos antes de avanzar', 'organiza una retirada por parejas', 'escolta a civiles antes de recuperar mercancía', 'comprueba el inventario al cambiar de guardia', 'pone a prueba una puerta con una herramienta larga', 'compara lecturas de dos sensores distintos', 'ofrece una historia parcial para medir la reacción', 'negocia un paso seguro con las células locales',
  'intercambia piezas por comida sin usar intermediarios', 'traslada los cultivos cuando cambia la salinidad', 'anuncia las reglas de refugio a cada recién llegado', 'marca con tiza los conductos aún respirables', 'evita disparar si el sonido puede atraer fauna', 'cierra compuertas detrás del último miembro del grupo', 'conserva copias físicas de las coordenadas críticas', 'busca señales de actividad antes de abrir un contenedor', 'guarda muestras duplicadas en ubicaciones separadas', 'solicita confirmación de identidad mediante una frase acordada',
  'persigue a un objetivo solo si la ruta de regreso sigue abierta', 'reparte la carga para no superar el margen de extracción', 'oculta la baliza hasta identificar quién patrulla', 'se detiene a reparar el filtro de un desconocido', 'compara la sombra con la posición de la baliza', 'intercala descansos para vigilar síntomas de exposición', 'verifica una credencial contra registros locales fuera de línea', 'rodea un área de caza sin cruzar territorio comunitario', 'paga primero las deudas que sostienen el refugio', 'guarda silencio cuando una señal repite su voz',
  'registra anomalías sin acercar equipo biológico', 'ofrece escolta a cambio de acceso a un taller', 'comprueba cada cadáver en busca de una baliza activa', 'mantiene abierta una ruta para equipos de rescate', 'separa chatarra útil de material marcado por radiación', 'usa señales manuales cuando falla la comunicación', 'deja provisiones en un punto de paso acordado', 'cambia de posición tras cada transmisión larga', 'negocia con hechos observables y no con rumores', 'espera a que se estabilice una esclusa antes de cruzar',
];

interface MissionContract {
  id: string;
  objectiveType: MissionObjectiveType;
  hook: string;
  complication: string;
  approach: string;
}
const contractSet = (objectiveType: MissionObjectiveType, rows: readonly (readonly [string, string, string, string])[]): MissionContract[] => rows.map(([id, hook, complication, approach]) => ({ id, objectiveType, hook, complication, approach }));
export const MISSION_CONTRACTS: readonly MissionContract[] = [
  ...contractSet('visit', [
    ['visitar_mercado_cerrado', 'Un mercado de frontera dejó de transmitir precios y horarios.', 'Dos grupos atribuyen el cierre a una deuda distinta.', 'Llegar por una ruta secundaria y hablar con los puestos antes de tomar partido.'],
    ['visitar_refugio_de_turno', 'Un refugio solicita una inspección presencial de sus filtros.', 'La radio funciona, pero sus lecturas de presión no coinciden.', 'Visitar el refugio con repuestos básicos y cotejar los registros del turno.'],
    ['visitar_antena_de_convoy', 'Un convoy pide confirmar la posición de una antena de ruta.', 'La antena aparece en mapas viejos con dos coordenadas incompatibles.', 'Acercarse desde terreno visible y confirmar la baliza sin desmontarla.'],
    ['visitar_clinica_de_borde', 'Una clínica aislada requiere un enlace con el asentamiento vecino.', 'El paso habitual está ocupado por una patrulla con órdenes vencidas.', 'Buscar una ruta transitable y dejar constancia de la entrega.'],
    ['visitar_dique_seco', 'Los Astrillazos piden comprobar una señal desde un dique orbital.', 'Un remolcador sin tripulación cruza el acceso a intervalos irregulares.', 'Coordinar una ventana segura y evitar alterar la carga suspendida.'],
    ['visitar_cisterna_comunal', 'Una comunidad necesita testigos para abrir una cisterna reparada.', 'El agua es segura, pero faltan firmas en el registro de mantenimiento.', 'Acompañar la apertura y documentar el estado del sello.'],
    ['visitar_estacion_inundada', 'Una mensajera no regresó de una estación bajo nivel.', 'La marea sube por un conducto que figuraba clausurado.', 'Visitar en pareja y acordar una señal de retirada antes de entrar.'],
    ['visitar_puesto_de_peaje', 'Un puesto ofrece paso a cambio de una negociación presencial.', 'Su responsable no reconoce el acuerdo transmitido por radio.', 'Confirmar términos, testigos y ruta antes de entregar el pago.'],
    ['visitar_observatorio', 'Un observatorio comunitario solicita una revisión de sus lecturas.', 'Las mediciones difieren solo cuando la torre queda a oscuras.', 'Inspeccionar desde la plataforma de servicio y conservar las lecturas originales.'],
    ['visitar_taller_de_convoy', 'Un taller guarda una pieza necesaria para una reparación urgente.', 'La pieza está bajo custodia compartida de mecánicos y guardias.', 'Acordar acceso con ambas partes y verificar la compatibilidad en sitio.'],
    ['visitar_borde_de_cicatriz', 'Un equipo pide marcar el borde actual de una Cicatriz conocida.', 'Los hitos de la última expedición aparecen desplazados.', 'Visitar con balizas redundantes y retirarse si la geometría cambia.'],
    ['visitar_patio_de_carga', 'Una cooperativa necesita confirmar si un patio de carga es habitable.', 'Un sistema automático sigue clasificando a los visitantes como mercancía.', 'Observar desde cobertura, buscar una entrada manual y registrar riesgos.'],
  ]),
  ...contractSet('scan', [
    ['scan_baliza_sin_id', 'Una baliza sin identificador emite desde un bloque vacío.', 'Su señal contiene fragmentos de una comunicación que aún no ocurre.', 'Escanear a distancia y guardar una copia local antes de responder.'],
    ['scan_lote_de_filtros', 'Un asentamiento sospecha que un lote de filtros fue adulterado.', 'El fabricante ofrece una recompensa por impedir una prueba independiente.', 'Analizar varias unidades selladas y documentar la cadena de custodia.'],
    ['scan_fauna_de_canal', 'Una serie de ataques coincide con actividad en un canal industrial.', 'Las lecturas confunden fauna local con maquinaria activa.', 'Escanear agua, huellas y firmas térmicas desde una posición segura.'],
    ['scan_esclusa_irregular', 'Una esclusa orbital cicla sin un operador registrado.', 'Cada ciclo altera brevemente la gravedad del corredor.', 'Tomar lecturas entre ciclos y no entrar mientras las presiones diverjan.'],
    ['scan_transmisor_de_celda', 'Un transmisor de mercado registra pérdidas de energía inusuales.', 'La avería parece seguir a quien transporta la celda de prueba.', 'Separar fuentes de alimentación y comparar firmas con el equipo apagado.'],
    ['scan_membrana_de_umbral', 'Un equipo científico pide una lectura no invasiva de una membrana.', 'El sensor devuelve una señal idéntica a la del pulso del operador.', 'Usar sonda remota, calibración doble y límite de exposición breve.'],
    ['scan_cisterna_salobre', 'Varias personas enfermaron tras una reparación de cisterna.', 'La contaminación fluctúa según el nivel de marea.', 'Tomar muestras por profundidad y cotejar con el registro de bombeo.'],
    ['scan_dron_de_patruya', 'Un dron de seguridad abandonado conserva un patrón de patrulla activo.', 'Su clasificación de amenazas se basa en permisos caducados.', 'Escanear desde cobertura y evitar emitir credenciales cercanas.'],
    ['scan_suelo_de_ceniza', 'Una caravana detectó pulsos bajo un campo de ceniza.', 'La costra oculta cavidades y un posible nido.', 'Usar radar de baja potencia y marcar el suelo antes de acercarse.'],
    ['scan_archivo_fisico', 'Un archivo físico contiene cajas con etiquetas borradas.', 'El polvo de aislamiento puede dañar lectores y vías respiratorias.', 'Escanear etiquetas sin abrir cajas y usar protección respiratoria.'],
    ['scan_nodo_de_comunicaciones', 'Un nodo repite llamadas de auxilio sin origen visible.', 'Parte de las voces pertenece a expediciones dadas por desaparecidas.', 'Triangular desde puntos separados y no transmitir datos personales.'],
    ['scan_motor_sumergido', 'Un motor bajo el agua mantiene caliente el canal circundante.', 'La temperatura atrae fauna y puede ocultar una fuga química.', 'Escanear desde pasarela y comparar el agua corriente arriba y abajo.'],
  ]),
  ...contractSet('survey', [
    ['survey_ruta_de_polvo', 'Una caravana necesita cartografiar un paso tras una tormenta.', 'El polvo cubre las señales de una ruta de convoy antigua.', 'Levantar puntos de referencia y dejar una vía de retirada señalada.'],
    ['survey_barrio_vertical', 'Una célula comunitaria busca una ruta segura entre azoteas.', 'Varias pasarelas soportan más peso del que indican sus placas.', 'Inspeccionar anclajes y estimar cargas antes de cruzar en grupo.'],
    ['survey_marismas_de_oxido', 'Cultivadores solicitan un mapa de canales menos corrosivos.', 'Las corrientes cambian cuando se enciende una bomba abandonada.', 'Medir en más de un ciclo de marea y registrar fuentes de contaminación.'],
    ['survey_galeria_clausurada', 'Un equipo de rescate necesita una ruta alternativa bajo tierra.', 'Las marcas de pared fueron copiadas por alguien que no conoce el sistema.', 'Triangular con ventilación, desniveles y señales verificables.'],
    ['survey_dique_de_chatarra', 'Un gremio quiere identificar zonas estables para recuperar placas.', 'Las grúas siguen moviendo carga sin aviso de control.', 'Cartografiar desde el perímetro y señalar zonas de caída.'],
    ['survey_borde_variable', 'Un grupo pide medir cuánto se desplazó el borde de una Cicatriz.', 'Las referencias visibles no conservan la misma distancia entre sí.', 'Usar balizas sincronizadas y un límite de exploración previamente acordado.'],
    ['survey_corredor_de_fauna', 'Cazadores necesitan reconocer una ruta de migración reciente.', 'El rastro cruza el territorio de una comunidad que no quiere trampas.', 'Registrar huellas y pasos sin instalar dispositivos de captura.'],
    ['survey_refugios_de_piedra', 'Una ola de evacuados busca refugios útiles en un páramo.', 'Algunos silos contienen depósitos de presión aún cargados.', 'Inspeccionar ventilación, agua y accesos desde el exterior primero.'],
    ['survey_cables_de_datos', 'Una archivista pide trazar un cable de red entre dos ruinas.', 'Un tramo atraviesa un sector vigilado por máquinas sin dueño.', 'Seguir el cable por etapas y copiar los datos sin desconectar nodos activos.'],
    ['survey_plataformas_de_marea', 'Un asentamiento requiere conocer ventanas seguras entre plataformas.', 'Los pilotes están debilitados por corrosión desigual.', 'Medir profundidad y estabilidad en cada cambio de marea.'],
    ['survey_estacion_orbital', 'Una tripulación quiere una carta actualizada del anillo exterior.', 'Los fragmentos de casco alteran los puntos de referencia.', 'Registrar trayectorias desde una esclusa segura y marcar campos móviles.'],
    ['survey_territorio_de_nido', 'Un taller necesita recoger metal cerca de un nido activo.', 'La especie abandona el nido al amanecer y lo defiende al caer la tarde.', 'Identificar rutas de paso y proponer una ventana sin perturbar la cría.'],
  ]),
  ...contractSet('recover', [
    ['recover_caja_de_medicinas', 'Una clínica perdió una caja de medicamentos durante un traslado.', 'La caja se encuentra en un área con identificadores de lote duplicados.', 'Confirmar sellos y fecha antes de moverla; entregar directamente a la clínica.'],
    ['recover_registro_de_convoy', 'Una familia quiere recuperar el registro de un convoy desaparecido.', 'El archivo está fragmentado entre una terminal y una copia física.', 'Recuperar ambas versiones y conservar cualquier discrepancia.'],
    ['recover_bomba_de_achique', 'Un refugio necesita una bomba compatible para contener filtraciones.', 'La unidad disponible está fijada a una cámara con agua electrificada.', 'Aislar energía y presión antes del desmontaje, con equipo de apoyo.'],
    ['recover_modulo_de_navegacion', 'Una tripulación ofrece pago por un módulo de navegación perdido.', 'Un tercero afirma que el módulo contiene coordenadas privadas.', 'Verificar número de serie y aclarar custodia antes de transportarlo.'],
    ['recover_semillas_filtrantes', 'Una comunidad busca recuperar semillas de cultivo resistentes a la sal.', 'Las semillas están junto a esporas desconocidas en un invernadero cerrado.', 'Aislar contenedores y evitar mezclar muestras o abrir el lote.'],
    ['recover_baliza_de_extraccion', 'Un equipo de campo pide recuperar una baliza con rutas guardadas.', 'La baliza transmite una posición desactualizada que atrae a terceros.', 'Desactivar emisión, copiar registros y avisar a los equipos cercanos.'],
    ['recover_herramientas_de_rescate', 'Un escuadrón necesita sus herramientas abandonadas para evacuar heridos.', 'Una máquina industrial clasifica cualquier objeto como carga recuperable.', 'Desviar sensores sin enfrentamiento y retirar solo el equipo identificado.'],
    ['recover_nucleo_de_fase', 'Un laboratorio contrata la recogida de un núcleo de fase sellado.', 'El contenedor registra variaciones térmicas aunque su interior parece frío.', 'Mantener el sello intacto y seguir el protocolo local de aislamiento.'],
    ['recover_libro_de_turnos', 'Una cooperativa quiere recuperar un libro con turnos y raciones pendientes.', 'El refugio fue ocupado por personas que no reconocen la administración anterior.', 'Negociar acceso y copiar los datos esenciales antes de cualquier traslado.'],
    ['recover_celdas_de_energia', 'Un taller requiere celdas para alimentar un sistema de ventilación.', 'Las celdas están conectadas en una serie de origen desconocido.', 'Comprobar voltaje y desconectar de una en una con equipo aislante.'],
    ['recover_muestras_de_fauna', 'Una investigadora necesita muestras de un animal que mudó su caparazón.', 'Un cazador reclama el territorio y prohíbe armas o trampas.', 'Acordar límites y recoger solo restos desprendidos sin perseguir al animal.'],
    ['recover_paquete_de_raciones', 'Un puesto comunitario solicita sus raciones perdidas durante una crecida.', 'El paquete flota entre residuos que pueden haber perforado el embalaje.', 'Recuperar con protección y revisar cada envase antes de redistribuir.'],
  ]),
  ...contractSet('hunt', [
    ['hunt_sabueso_de_ferrita', 'Un sabueso de ferrita amenaza una ruta de suministros.', 'La criatura sigue el olor del combustible de una caravana concreta.', 'Rastrear desde sotavento y priorizar ahuyentarla sobre abatirla.'],
    ['hunt_dron_de_cobro', 'Un dron antiguo ataca a quienes cruzan un peaje abandonado.', 'Sus reglas confunden insignias civiles con una unidad hostil.', 'Identificar su patrón y cortar su señal de mando sin acercarse a su armamento.'],
    ['hunt_dep_de_canal', 'Pescadores denuncian ataques en una plataforma de marisma.', 'El animal protege un área de cría y evita los canales iluminados.', 'Reconocer el límite territorial y despejar una ruta alternativa para la comunidad.'],
    ['hunt_cuervo_de_conducto', 'Un ave imitadora atrae exploradores hacia un conducto inestable.', 'La bandada también alerta de un depredador mayor en la zona.', 'Seguir sus llamadas desde cobertura y localizar el riesgo real antes de actuar.'],
    ['hunt_topo_de_ceniza', 'Excavaciones recientes amenazan un depósito enterrado.', 'El topo emerge ante vibraciones y puede colapsar el terreno.', 'Reducir ruido, marcar galerías y conducirlo lejos del silo sin detonaciones.'],
    ['hunt_avispa_de_turbina', 'Un enjambre impide reparar el motor de un remolcador.', 'Las avispas están polinizando un musgo que estabiliza el casco.', 'Desviar el enjambre con luz y espuma selectiva antes de tocar el motor.'],
    ['hunt_ecos_de_cicatriz', 'Un grupo pide localizar los ecos que separaron a dos exploradores.', 'Las voces imitadas no corresponden siempre a personas vivas.', 'Rastrear firmas independientes y usar palabras de comprobación acordadas.'],
    ['hunt_cangrejo_de_casco', 'Un cangrejo ocupa una esclusa y bloquea el acceso a repuestos.', 'Su caparazón contiene placas útiles para una comunidad cercana.', 'Despejar una salida y ahuyentarlo sin dañar innecesariamente el ecosistema.'],
    ['hunt_centinela_sin_orden', 'Un centinela autónomo marca a todo viajero como objetivo.', 'La unidad protege un corredor usado por pacientes de una clínica.', 'Aislar su línea de visión o reprogramar el acceso evitando fuego cruzado.'],
    ['hunt_sanguijuela_de_marea', 'Una colonia de sanguijuelas afecta las bombas de un asentamiento.', 'La infestación aumenta cuando baja el nivel de agua dulce.', 'Retirar la fauna de los filtros y estabilizar el flujo sin contaminar el canal.'],
    ['hunt_cazador_de_ruta', 'Una persona armada embosca a transportistas en una ruta secundaria.', 'Las víctimas describen el mismo equipo, pero relatos contradictorios.', 'Confirmar hechos, ofrecer salida negociada y proteger a los testigos.'],
    ['hunt_depredador_de_membrana', 'Un depredador aparece cerca de un borde dimensional recién abierto.', 'La criatura sigue cambios de presión que también anuncian inestabilidad.', 'Vigilar sus movimientos desde una ruta marcada y retirarse ante una nueva apertura.'],
  ]),
];

interface EventSeed { kind: WorldEvent['kind']; title: string; action: string }
const eventSet = (kind: WorldEvent['kind'], rows: readonly (readonly [string, string])[]): EventSeed[] => rows.map(([title, action]) => ({ kind, title, action }));
export const WORLD_EVENT_CATALOG: readonly EventSeed[] = [
  ...eventSet('faccion', [
    ['Pacto de paso', 'Dos facciones acuerdan compartir una ruta durante un ciclo; los puestos locales revisan sus peajes.'],
    ['Cambio de mando', 'Una célula sustituye a su portavoz y renegocia los compromisos pendientes.'],
    ['Patrulla retirada', 'Una unidad abandona un perímetro y deja sin supervisión varios accesos.'],
    ['Auditoría sorpresa', 'Agentes corporativos revisan credenciales y trazabilidad en el distrito.'],
    ['Tregua frágil', 'Grupos rivales suspenden hostilidades mientras se recupera una carga común.'],
    ['Convocatoria de cazadores', 'Un gremio ofrece pago por información verificable sobre fauna peligrosa.'],
    ['Disputa de coordenadas', 'Dos equipos reclaman la autoría de un mapa de rutas recién difundido.'],
    ['Reclutamiento abierto', 'Una facción busca especialistas, pero no garantiza equipo ni protección.'],
    ['Deuda expuesta', 'Un registro de pagos filtrado compromete a varios intermediarios de una misma célula.'],
    ['Entrega de suministros', 'Una comunidad recibe repuestos bajo escolta y organiza su distribución pública.'],
    ['Orden contradictoria', 'Una patrulla recibe instrucciones incompatibles de mandos que no responden.'],
    ['Contacto de umbral', 'Un grupo de portales comparte una señal y solicita testigos para interpretarla.'],
  ]),
  ...eventSet('mercado', [
    ['Escasez de filtros', 'La demanda de filtros respiratorios sube y los talleres limitan las ventas por persona.'],
    ['Lote de celdas', 'Aparece una oferta de celdas reacondicionadas con procedencia todavía sin verificar.'],
    ['Ruta de convoy abierta', 'El combustible baja de precio mientras una ruta alternativa permanece transitable.'],
    ['Cierre de puestos', 'Vendedores suspenden operaciones tras detectar cobros sin autorización.'],
    ['Subasta de chatarra', 'Un lote de placas se ofrece por partes y atrae compradores de varias facciones.'],
    ['Precio de agua variable', 'La calidad del agua filtrada fluctúa y los puestos publican nuevos análisis.'],
    ['Credenciales retiradas', 'Un proveedor invalida permisos antiguos y ofrece un canje limitado.'],
    ['Demanda de medicamentos', 'Una clínica compra ampollas y vendajes por encima del precio habitual.'],
    ['Taller con cupos', 'Un taller acepta reparaciones solo mediante turnos previamente registrados.'],
    ['Datos en circulación', 'Un paquete de mapas se vende con rutas útiles y anotaciones de dudosa fecha.'],
    ['Reapertura del muelle', 'El muelle retoma operaciones con inspecciones adicionales de carga y casco.'],
    ['Intercambio sin créditos', 'Un mercado comunitario publica una jornada de trueque de alimentos por herramientas.'],
  ]),
  ...eventSet('ecologia', [
    ['Migración de ceniza', 'Fauna del páramo cruza una carretera y obliga a los convoyes a reducir velocidad.'],
    ['Floración filtrante', 'Las plantas de marisma limpian un canal, aunque atraen insectos territoriales.'],
    ['Nido en el conducto', 'Una especie de cable anida en una ventilación y reduce el caudal de aire.'],
    ['Agua turbia', 'La corriente arrastra sedimento y altera temporalmente los filtros de un asentamiento.'],
    ['Fauna de casco', 'Un animal usa una nave varada como refugio y cubre sus accesos con material aislante.'],
    ['Rastro de depredador', 'Huellas recientes rodean un punto de agua sin acercarse a los recipientes.'],
    ['Esporas estacionales', 'Una colonia libera esporas durante varias horas y requiere protección respiratoria.'],
    ['Recuperación del humedal', 'El nivel de toxinas baja en un tramo donde se detuvo una bomba industrial.'],
    ['Plaga de sanguijuelas', 'Una colonia se concentra en las rejillas de bombeo durante la bajamar.'],
    ['Nido abandonado', 'Una madriguera queda vacía y expone restos útiles, pero también atrae carroñeros.'],
    ['Corredor de polinización', 'Insectos migratorios conectan terrazas de cultivo y cambian las rutas seguras.'],
    ['Agua con biofirma', 'Un análisis detecta microorganismos desconocidos y el asentamiento aísla la cisterna.'],
  ]),
  ...eventSet('cicatriz', [
    ['Borde desplazado', 'Una Cicatriz altera sus límites y deja desfasadas las balizas de referencia.'],
    ['Ventana estable', 'La actividad anómala baja por un periodo breve y permite una medición controlada.'],
    ['Eco adelantado', 'Un sonido llega antes de su causa aparente y los sensores registran ambas señales.'],
    ['Baliza duplicada', 'Una baliza aparece en dos lecturas simultáneas con coordenadas incompatibles.'],
    ['Membrana pulsante', 'El umbral se contrae y expande con un ritmo que no coincide con ningún reloj local.'],
    ['Ruta repetida', 'Un pasaje devuelve a los exploradores a un punto conocido con marcas alteradas.'],
    ['Lecturas cruzadas', 'Instrumentos distintos informan la misma anomalía desde posiciones separadas.'],
    ['Silencio de fase', 'Una zona deja de producir señales y dificulta distinguir estabilidad de interferencia.'],
    ['Fragmento emergente', 'Una pieza de material extraño aparece cerca del borde sin que se detecte su traslado.'],
    ['Geometría inclinada', 'La gravedad varía entre dos superficies contiguas de una misma estructura.'],
    ['Apertura secundaria', 'Se detecta un segundo acceso estrecho que no estaba presente en el mapa previo.'],
    ['Cierre incompleto', 'La Cicatriz parece sellarse, pero una vibración residual persiste en los sensores.'],
  ]),
  ...eventSet('asentamiento', [
    ['Turno de cisterna', 'El asentamiento publica nuevos horarios de agua para equilibrar reservas.'],
    ['Asamblea de refugio', 'Vecinos debaten si aceptar protección externa a cambio de acceso al taller.'],
    ['Reparación de filtros', 'Un equipo comunitario restaura una línea de filtrado y solicita piezas compatibles.'],
    ['Cosecha retrasada', 'Una terraza produce menos alimentos por salinidad y activa reservas comunes.'],
    ['Llegada de desplazados', 'Nuevas familias buscan alojamiento y el refugio organiza camas temporales.'],
    ['Alerta de ventilación', 'Una galería queda cerrada hasta que se repare su extractor de aire.'],
    ['Clínica sin turnos', 'Personal médico atiende urgencias mientras reorganiza su lista de suministros.'],
    ['Puente reforzado', 'La comunidad abre un cruce reconstruido con límite de carga señalizado.'],
    ['Radio comunal', 'Una emisora local comparte pronósticos de tormenta y reportes de rutas.'],
    ['Depósito inventariado', 'Voluntarios registran herramientas y publican lo que puede prestarse.'],
    ['Guardia vecinal', 'El asentamiento rota vigilancia nocturna tras hallar marcas cerca de sus cercas.'],
    ['Mercado de cosecha', 'Productores ofrecen alimentos frescos a cambio de filtros, sal y reparación.'],
  ]),
  ...eventSet('jugador', [
    ['Reputación reconocida', 'Un contacto recuerda una ayuda anterior y ofrece una conversación sin intermediarios.'],
    ['Equipo marcado', 'Una pieza transportada emite una firma registrada por un puesto de control local.'],
    ['Rastro de expedición', 'Una persona del camino identifica las marcas de una ruta recorrida recientemente.'],
    ['Contacto insistente', 'Llega un mensaje breve que solicita respuesta antes del próximo cambio de turno.'],
    ['Rumor sobre el jugador', 'Circula una versión incompleta de una acción reciente y los testigos discrepan.'],
    ['Favor pendiente', 'Un aliado recuerda un compromiso y propone varias formas de saldarlo.'],
    ['Sensor calibrado', 'Un escaneo reciente mejora la lectura de un equipo, pero consume una carga de prueba.'],
    ['Herida atendida', 'Un profesional ofrece revisar una lesión antes de que el jugador abandone el refugio.'],
    ['Permiso provisional', 'Una facción concede acceso limitado sujeto a identificación y hora de salida.'],
    ['Alerta de inventario', 'Un comerciante notifica que un artículo buscado llegó a su puesto.'],
    ['Señal de auxilio cercana', 'Una transmisión pide ayuda y aporta una referencia parcial de ubicación.'],
    ['Descubrimiento compartido', 'Un explorador solicita cotejar un hallazgo antes de publicarlo en el mercado.'],
  ]),
];
