import { createRng, forkSeed } from './random';
import { isScarAccessible } from './scars';
import { corpsesInSector } from './fieldObjects';
import type { Building, Environment, GameState, Location } from './types';

export type LocalPlaceKind =
  | 'nucleo'
  | 'servicio'
  | 'mercado'
  | 'transito'
  | 'nicho'
  | 'umbral'
  | 'restos'
  | 'punto'
  | 'nave'
  | 'puesto'
  | 'taller'
  | 'laboratorio'
  | 'reciclaje'
  | 'vivienda';

export interface LocalPlaceAction {
  id: string;
  label: string;
  actionType: 'use' | 'repair' | 'appropriate' | 'investigate' | 'recycle' | 'travel' | 'collect' | 'forage' | 'scan' | 'hunt';
  /** Identificador del objetivo del motor (id del edificio o ubicación). Undefined para acciones de servicio sin objetivo de edificio. */
  targetId?: string;
  disabled?: boolean;
  disabledReason?: string;
}

export interface LocalPlace {
  id: string;
  name: string;
  kind: LocalPlaceKind;
  x: number;
  y: number;
  description: string;
  services: string[];
  status: string;
  actions: readonly LocalPlaceAction[];
  sourceId?: string; // id of the source building/creature/scar this place derives from
}

const CIVIC_SPOTS: Record<Environment, readonly [string, LocalPlaceKind, string, readonly { id: string; label: string; actionType: LocalPlaceAction['actionType'] }[]][]> = {
  neon: [
    ['Plaza de intercambio', 'mercado', 'Puestos de trueque y terminales de crédito bajo la luz de los anuncios.', []],
    ['Estación de tránsito', 'transito', 'Andenes hacia los corredores exteriores y control de acceso del sector.', [{ id: 'travel', label: 'Viajar rápido', actionType: 'travel' }]],
    ['Bazar de piezas', 'mercado', 'Recambios, celdas y componentes recuperados de la reconstrucción.', []],
    ['Torre de vigilancia', 'punto', 'Observatorio de perímetro y lectura de señales del sector.', [{ id: 'scan', label: 'Escanear sector', actionType: 'scan' }]],
    ['Clínica de campo', 'servicio', 'Estabilización básica y filtrado de contaminación para operadores.', [{ id: 'use', label: 'Curarse', actionType: 'use' }]],
    ['Nave abandonada', 'nave', 'Nave espacial abandonada en el hangar del sector. Puede usarse, repararse, apropiarse, investigarse o reciclarse.', [
      { id: 'use', label: 'Usar nave', actionType: 'use' },
      { id: 'repair', label: 'Reparar nave', actionType: 'repair' },
      { id: 'appropriate', label: 'Apropiarse', actionType: 'appropriate' },
      { id: 'investigate', label: 'Investigar', actionType: 'investigate' },
      { id: 'recycle', label: 'Reciclar', actionType: 'recycle' },
    ]],
    ['Taller de nave', 'taller', 'Bancos de reparación y calibración de naves espaciales.', [{ id: 'repair', label: 'Reparar vehículo', actionType: 'repair' }]],
  ],
  paramo: [
    ['Puesto de filtrado', 'servicio', 'Bombeo y purificación del agua disponible en el páramo.', [{ id: 'use', label: 'Obtener agua', actionType: 'use' }]],
    ['Refugio de viento', 'punto', 'Abrigo contra tormentas y punto de reunión de caravanas.', [{ id: 'use', label: 'Descansar', actionType: 'use' }]],
    ['Depósito de chatarra', 'mercado', 'Escombros ordenados para reparación y fabricación de campo.', [{ id: 'recycle', label: 'Reciclar chatarra', actionType: 'recycle' }]],
    ['Sendero de rastreo', 'punto', 'Huellas y corredores de fauna que atraviesan el sector.', [{ id: 'forage', label: 'Buscar recursos', actionType: 'forage' }]],
    ['Nave estelar averiada', 'nave', 'Nave espacial averiada en el páramo. Puede repararse, apropiarse, investigarse o reciclarse.', [
      { id: 'repair', label: 'Reparar nave', actionType: 'repair' },
      { id: 'appropriate', label: 'Apropiarse', actionType: 'appropriate' },
      { id: 'investigate', label: 'Investigar', actionType: 'investigate' },
      { id: 'recycle', label: 'Reciclar', actionType: 'recycle' },
    ]],
  ],
  ruinas: [
    ['Patio de excavación', 'punto', 'Estructuras parcialmente derrumbadas con material recuperable.', [{ id: 'investigate', label: 'Investigar ruinas', actionType: 'investigate' }]],
    ['Taller de salvamento', 'servicio', 'Bancos de desmontaje y calibración de piezas antiguas.', [{ id: 'recycle', label: 'Reciclar piezas', actionType: 'recycle' }, { id: 'repair', label: 'Reparar equipo', actionType: 'repair' }]],
    ['Plaza del mercado', 'mercado', 'Intercambio de hallazgos entre cazadores y técnicos.', []],
    ['Acceso a catacumbas', 'transito', 'Pasaje inferior que conecta con los niveles más antiguos.', [{ id: 'travel', label: 'Viajar rápido', actionType: 'travel' }]],
    ['Laboratorio precolapso', 'laboratorio', 'Laboratorio de investigación de tecnología antigua.', [{ id: 'investigate', label: 'Investigar tecnología', actionType: 'investigate' }]],
  ],
  cicatriz: [
    ['Ancla de sintonía', 'punto', 'Antena de correlación para mantener estable la ventana de retorno.', [{ id: 'scan', label: 'Analizar anomala', actionType: 'scan' }]],
    ['Zona de aterrizaje', 'transito', 'Punto de entrada y salida de la geometría inestable.', [{ id: 'travel', label: 'Extraer / viajar', actionType: 'travel' }]],
    ['Depósito de hallazgos', 'mercado', 'Clasificación de restos extraídos del umbral.', [{ id: 'collect', label: 'Recoger botín', actionType: 'collect' }]],
  ],
  marisma: [
    ['Muelle de desembarque', 'transito', 'Pasarelas elevadas y embarcaciones de fondo plano.', [{ id: 'travel', label: 'Viajar rápido', actionType: 'travel' }]],
    ['Estación de drenaje', 'servicio', 'Bombas de salida y control de niveles de contaminación.', [{ id: 'use', label: 'Controlar drenaje', actionType: 'use' }]],
    ['Mercado de caña', 'mercado', 'Fibra, resinas y suministros resolubles del humedal.', []],
    ['Mirador de humedal', 'punto', 'Plataforma desde la que observar el movimiento de la fauna.', [{ id: 'scan', label: 'Observar fauna', actionType: 'scan' }]],
    ['Nave varada', 'nave', 'Nave espacial varada en el humedal. Puede usarse, repararse, apropiarse, investigarse o reciclarse.', [
      { id: 'use', label: 'Usar nave', actionType: 'use' },
      { id: 'repair', label: 'Reparar nave', actionType: 'repair' },
      { id: 'appropriate', label: 'Apropiarse', actionType: 'appropriate' },
      { id: 'investigate', label: 'Investigar', actionType: 'investigate' },
      { id: 'recycle', label: 'Reciclar', actionType: 'recycle' },
    ]],
  ],
  orbital: [
    ['Esclusa de acoplamiento', 'transito', 'Compuertas presurizadas hacia los muelles de órbita.', [{ id: 'travel', label: 'Viajar rápido', actionType: 'travel' }]],
    ['Módulo de soporte', 'servicio', 'Regulación de oxígeno, filtrado y mantenimiento de casco.', [{ id: 'use', label: 'Soporte vital', actionType: 'use' }]],
    ['Plaza de intercambio', 'mercado', 'Consigna de cargas y repuestos entre tripulaciones.', []],
    ['Ventana de observación', 'punto', 'Cúpula orientada al horizonte planetario.', [{ id: 'scan', label: 'Escanear órbita', actionType: 'scan' }]],
    ['Nave en muelle', 'nave', 'Nave espacial acoplada en la estación orbital. Puede usarse, repararse, apropiarse, investigarse o reciclarse.', [
      { id: 'use', label: 'Usar nave', actionType: 'use' },
      { id: 'repair', label: 'Reparar nave', actionType: 'repair' },
      { id: 'appropriate', label: 'Apropiarse', actionType: 'appropriate' },
      { id: 'investigate', label: 'Investigar', actionType: 'investigate' },
      { id: 'recycle', label: 'Reciclar', actionType: 'recycle' },
    ]],
  ],
  subterraneo: [
    ['Nodo de ventilación', 'servicio', 'Conductos de aire y control de temperatura del nivel.', [{ id: 'use', label: 'Ventilar área', actionType: 'use' }]],
    ['Andén subterráneo', 'transito', 'Túneles de servicio hacia los sectores adyacentes.', [{ id: 'travel', label: 'Viajar rápido', actionType: 'travel' }]],
    ['Mercado de galería', 'mercado', 'Puestos montados en los cruces de los corredores principales.', []],
    ['Estación de bombeo', 'punto', 'Válvulas y reservas que sostienen el asentamiento.', [{ id: 'use', label: 'Controlar bombas', actionType: 'use' }]],
    ['Refugio subterráneo', 'vivienda', 'Refugio habilitado como base habitacional. Puede reclamarse como puesto o base principal.', [
      { id: 'use', label: 'Usar refugio', actionType: 'use' },
      { id: 'appropriate', label: 'Reclamar como puesto', actionType: 'appropriate' },
    ]],
  ],
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Tipos de edificio que representan realmente una nave o vehículo (no solo un nombre con el prefijo "Nave"). */
const SHIP_TYPE_TERMS = ['nave', 'casco', 'dique', 'hangar', 'astillero', 'muelle'];

export function isShipBuilding(building: Building): boolean {
  const bType = building.type.toLowerCase();
  return SHIP_TYPE_TERMS.some((term) => bType.includes(term));
}

function isWorkshopBuilding(building: Building): boolean {
  const bType = building.type.toLowerCase();
  const bName = building.name.toLowerCase();
  const bDesc = building.description.toLowerCase();
  return bType.includes('taller') || bName.includes('taller') || bDesc.includes('repar');
}

function isLabBuilding(building: Building): boolean {
  const bType = building.type.toLowerCase();
  const bName = building.name.toLowerCase();
  const bDesc = building.description.toLowerCase();
  return bType.includes('laboratorio') || bName.includes('laboratorio') || bDesc.includes('investig');
}

function isRecycleBuilding(building: Building): boolean {
  const bType = building.type.toLowerCase();
  const bName = building.name.toLowerCase();
  const bDesc = building.description.toLowerCase();
  return bType.includes('depósito') || bName.includes('chatarra') || bName.includes('depósito') || bDesc.includes('recicl');
}

function isMedicalBuilding(building: Building): boolean {
  const bType = building.type.toLowerCase();
  const bName = building.name.toLowerCase();
  const bDesc = building.description.toLowerCase();
  return bType.includes('clínica') || bName.includes('clínica') || bName.includes('médico') || bDesc.includes('cur');
}

function isTransitBuilding(building: Building): boolean {
  const bType = building.type.toLowerCase();
  const bName = building.name.toLowerCase();
  return bName.includes('estación') || bName.includes('andén') || bName.includes('muelle') || bType.includes('transito');
}

/** Builds a deterministic, sector-local map of the places inside the current settlement or zone. */
export function getLocalPlaces(state: GameState): LocalPlace[] {
  const location: Location | undefined = state.locations.find((entry) => entry.id === state.currentLocationId);
  if (!location) return [];
  const rng = createRng(forkSeed(location.seed, `local-map:${location.id}`));
  const settlement = state.settlements.find((entry) => entry.locationId === location.id);
  const isHomeBase = location.id === state.homeBaseId;
  const isOutpost = Boolean(state.outposts?.includes(location.id));
  const spots: Array<Omit<LocalPlace, 'x' | 'y'>> = [{
    id: `${location.id}:nucleo`,
    name: `Núcleo de ${location.name}`,
    kind: 'nucleo',
    description: `${location.description} Centro de referencia del sector en ${location.region}.${isHomeBase ? ' TU BASE PRINCIPAL.' : ''}${isOutpost ? ' PUESTO AVANZADO.' : ''}`,
    services: location.buildings.flatMap((building) => building.services),
    status: isHomeBase ? 'BASE PRINCIPAL' : isOutpost ? 'PUESTO AVANZADO' : 'POSICIÓN ACTUAL',
    actions: [
      ...(!isHomeBase ? [{ id: 'setHomeBase', label: 'Establecer como base', actionType: 'travel' } as const] : []),
      ...(!isOutpost && !isHomeBase ? [{ id: 'claimOutpost', label: 'Reclamar como puesto', actionType: 'appropriate' } as const] : []),
    ],
    sourceId: location.id,
  }];

  for (const building of location.buildings) {
    const buildingActions: LocalPlaceAction[] = [];
    const isShip = isShipBuilding(building);
    const isWorkshop = isWorkshopBuilding(building);
    const isLab = isLabBuilding(building);
    const isRecycle = isRecycleBuilding(building);
    const isMedical = isMedicalBuilding(building);
    const isTransit = isTransitBuilding(building);

    const baseKind = isShip ? 'nave' : isWorkshop ? 'taller' : isLab ? 'laboratorio' : isRecycle ? 'reciclaje' : isMedical ? 'servicio' : 'servicio';

    if (isShip) {
      buildingActions.push(
        { id: 'use', label: 'Usar nave', actionType: 'use', targetId: building.id },
        { id: 'repair', label: 'Reparar nave', actionType: 'repair', targetId: building.id },
        { id: 'appropriate', label: 'Apropiarse', actionType: 'appropriate', targetId: building.id },
        { id: 'investigate', label: 'Investigar', actionType: 'investigate', targetId: building.id },
        { id: 'recycle', label: 'Reciclar', actionType: 'recycle', targetId: building.id }
      );
    } else if (isWorkshop) {
      buildingActions.push(
        { id: 'repair', label: 'Reparar equipo', actionType: 'repair', targetId: building.id },
        { id: 'recycle', label: 'Reciclar piezas', actionType: 'recycle', targetId: building.id }
      );
    } else if (isLab) {
      buildingActions.push(
        { id: 'investigate', label: 'Investigar tecnología', actionType: 'investigate', targetId: building.id }
      );
    } else if (isRecycle) {
      buildingActions.push(
        { id: 'recycle', label: 'Reciclar materiales', actionType: 'recycle', targetId: building.id }
      );
    } else if (isMedical) {
      buildingActions.push(
        { id: 'use', label: 'Curarse', actionType: 'use', targetId: building.id }
      );
    } else if (isTransit) {
      buildingActions.push({
        id: 'travel',
        label: 'Viajar rápido',
        actionType: 'travel',
        disabled: true,
        disabledReason: 'Los viajes entre sectores se hacen desde el mapa de rutas regionales.',
        targetId: building.id,
      });
    }

    spots.push({
      id: `${location.id}:building:${building.id}`,
      name: building.name,
      kind: baseKind,
      description: building.description,
      services: [...building.services],
      status: `CONDICIÓN ${building.condition}%`,
      actions: buildingActions,
      sourceId: building.id,
    });
  }

  const candidateSpots = CIVIC_SPOTS[location.environment].slice();
  for (let index = candidateSpots.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    [candidateSpots[index], candidateSpots[swap]] = [candidateSpots[swap]!, candidateSpots[index]!];
  }
  for (const [name, kind, description, actions] of candidateSpots.slice(0, 3)) {
    const civicActions: LocalPlaceAction[] = [];
    for (const action of actions) {
      // Los puntos cívicos son servicios sin un edificio objetivo real. Las acciones que requieren
      // un edificio (nave, taller, laboratorio, reciclaje) se deshabilitan; las de recolección,
      // rastreo, escaneo y recolección de cuerpos no necesitan objetivo de edificio.
      const needsBuilding = action.actionType === 'use' || action.actionType === 'repair' || action.actionType === 'appropriate' || action.actionType === 'investigate' || action.actionType === 'recycle' || action.actionType === 'travel';
      civicActions.push(needsBuilding
        ? { ...action, disabled: true, disabledReason: 'Este punto de servicio no tiene un edificio objetivo asignado en el sector.' }
        : { ...action, targetId: undefined });
    }
    spots.push({
      id: `${location.id}:spot:${name}`,
      name,
      kind: kind as LocalPlaceKind,
      description,
      services: [],
      status: kind === 'mercado' && settlement ? `${settlement.market.length} referencias` : 'PUNTO LOCAL',
      actions: civicActions,
      sourceId: undefined,
    });
  }

  const liveFauna = state.creatures.filter((creature) => creature.locationId === location.id && creature.health > 0);
  if (liveFauna.length > 0) {
    const species = new Set(liveFauna.map((creature) => creature.species)).size;
    spots.push({
      id: `${location.id}:fauna`,
      name: 'Nichos de fauna activos',
      kind: 'nicho',
      description: `${liveFauna.length} criatura(s) viva(s) de ${species} especie(s) registradas en el sector.`,
      services: [],
      status: `${liveFauna.length} PRESENCIAS`,
      actions: [
        { id: 'forage', label: 'Buscar recursos', actionType: 'forage' } as const,
        { id: 'hunt', label: 'Cazar fauna', actionType: 'hunt' } as const,
      ],
      sourceId: undefined,
    });
  }

  const corpses = corpsesInSector(state, location.id);
  if (corpses.length > 0) {
    spots.push({
      id: `${location.id}:corpses`,
      name: 'Restos de bestias en campo',
      kind: 'restos',
      description: `${corpses.length} cuerpo(s) sin recoger. Recógelos antes de desmantelarlos en el inventario.`,
      services: [],
      status: `${corpses.length} CUERPOS`,
      actions: [
        { id: 'collect', label: 'Recoger cuerpos', actionType: 'collect' },
      ],
      sourceId: undefined,
    });
  }

  const localScar = state.scars.find((scar) => scar.originLocationId === location.id && scar.discovered && isScarAccessible(scar));
  if (localScar) {
    spots.push({
      id: `${location.id}:scar:${localScar.id}`,
      name: `Umbral · ${localScar.name}`,
      kind: 'umbral',
      description: `${localScar.anomaly} Inestabilidad ${localScar.instability}%.`,
      services: [],
      status: `${localScar.instability}% INESTABILIDAD`,
      actions: [
        { id: 'scan', label: 'Analizar umbral', actionType: 'scan' },
      ],
      sourceId: localScar.id,
    });
  }

  const baseAngle = rng() * Math.PI * 2;
  const ringCount = Math.max(1, spots.length - 1);
  return spots.map((spot, index) => {
    if (spot.kind === 'nucleo') return { ...spot, x: 50, y: 50 };
    const angle = baseAngle + ((index - 1) / ringCount) * Math.PI * 2;
    const outerRing = index % 2 === 0;
    const radiusX = (outerRing ? 32 : 22) + rng() * 3;
    const radiusY = (outerRing ? 26 : 17) + rng() * 3;
    return {
      ...spot,
      x: Number(clamp(50 + Math.cos(angle) * radiusX, 12, 88).toFixed(1)),
      y: Number(clamp(50 + Math.sin(angle) * radiusY, 16, 80).toFixed(1)),
    };
  });
}