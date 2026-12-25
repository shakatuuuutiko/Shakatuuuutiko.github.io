import { createRng, forkSeed } from './random';
import { isScarAccessible } from './scars';
import { corpsesInSector } from './fieldObjects';
import type { Environment, GameState, Location } from './types';

export type LocalPlaceKind = 'nucleo' | 'servicio' | 'mercado' | 'transito' | 'nicho' | 'umbral' | 'restos' | 'punto';

export interface LocalPlace {
  id: string;
  name: string;
  kind: LocalPlaceKind;
  x: number;
  y: number;
  description: string;
  services: string[];
  status: string;
}

const CIVIC_SPOTS: Record<Environment, readonly [string, string, string][]> = {
  neon: [
    ['Plaza de intercambio', 'mercado', 'Puestos de trueque y terminales de crédito bajo la luz de los anuncios.'],
    ['Estación de tránsito', 'transito', 'Andenes hacia los corredores exteriores y control de acceso del sector.'],
    ['Bazar de piezas', 'mercado', 'Recambios, celdas y componentes recuperados de la reconstrucción.'],
    ['Torre de vigilancia', 'punto', 'Observatorio de perívmetro y lectura de señales del sector.'],
    ['Clínica de campo', 'servicio', 'Estabilización básica y filtrado de contaminación para operadores.'],
  ],
  paramo: [
    ['Puesto de filtrado', 'servicio', 'Bombeo y purificación del agua disponible en el páramo.'],
    ['Refugio de viento', 'punto', 'Abrigo contra tormentas y punto de reunión de caravanas.'],
    ['Depósito de chatarra', 'mercado', 'Escombros ordenados para reparación y fabricación de campo.'],
    ['Sendero de rastreo', 'punto', 'Huellas y corredores de fauna que atraviesan el sector.'],
  ],
  ruinas: [
    ['Patio de excavación', 'punto', 'Estructuras parcialmente derrumbadas con material recuperable.'],
    ['Taller de salvamento', 'servicio', 'Bancos de desmontaje y calibración de piezas antiguas.'],
    ['Plaza del mercado', 'mercado', 'Intercambio de hallazgos entre cazadores y técnicos.'],
    ['Acceso a catacumbas', 'transito', 'Pasaje inferior que conecta con los niveles más antiguos.'],
  ],
  cicatriz: [
    ['Ancla de sintonía', 'punto', 'Antena de correlación para mantener estable la ventana de retorno.'],
    ['Zona de aterrizaje', 'transito', 'Punto de entrada y salida de la geometría inestable.'],
    ['Depósito de hallazgos', 'mercado', 'Clasificación de restos extraídos del umbral.'],
  ],
  marisma: [
    ['Muelle de desembarque', 'transito', 'Pasarelas elevadas y embarcaciones de fondo plano.'],
    ['Estación de drenaje', 'servicio', 'Bombas de salida y control de niveles de contaminación.'],
    ['Mercado de caña', 'mercado', 'Fibra, resinas y suministros resolubles del humedal.'],
    ['Mirador de humedal', 'punto', 'Plataforma desde la que observar el movimiento de la fauna.'],
  ],
  orbital: [
    ['Esclusa de acoplamiento', 'transito', 'Compuertas presurizadas hacia los muelles de órbita.'],
    ['Módulo de soporte', 'servicio', 'Regulación de oxígeno, filtrado y mantenimiento de casco.'],
    ['Plaza de intercambio', 'mercado', 'Consigna de cargas y repuestos entre tripulaciones.'],
    ['Ventana de observación', 'punto', 'Cúpula orientada al horizonte planetario.'],
  ],
  subterraneo: [
    ['Nodo de ventilación', 'servicio', 'Conductos de aire y control de temperatura del nivel.'],
    ['Andén subterráneo', 'transito', 'Túneles de servicio hacia los sectores adyacentes.'],
    ['Mercado de galería', 'mercado', 'Puestos montados en los cruces de los corredores principals.'],
    ['Estación de bombeo', 'punto', 'Válvulas y reservas que sostienen el asentamiento.'],
  ],
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Builds a deterministic, sector-local map of the places inside the current settlement or zone. */
export function getLocalPlaces(state: GameState): LocalPlace[] {
  const location: Location | undefined = state.locations.find((entry) => entry.id === state.currentLocationId);
  if (!location) return [];
  const rng = createRng(forkSeed(location.seed, `local-map:${location.id}`));
  const settlement = state.settlements.find((entry) => entry.locationId === location.id);
  const spots: Array<Omit<LocalPlace, 'x' | 'y'>> = [{
    id: `${location.id}:nucleo`,
    name: `Núcleo de ${location.name}`,
    kind: 'nucleo',
    description: `${location.description} Centro de referencia del sector en ${location.region}.`,
    services: location.buildings.flatMap((building) => building.services),
    status: 'POSICIÓN ACTUAL',
  }];

  for (const building of location.buildings) {
    spots.push({
      id: `${location.id}:building:${building.id}`,
      name: building.name,
      kind: 'servicio',
      description: building.description,
      services: [...building.services],
      status: `CONDICIÓN ${building.condition}%`,
    });
  }

  const candidateSpots = CIVIC_SPOTS[location.environment].slice();
  for (let index = candidateSpots.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    [candidateSpots[index], candidateSpots[swap]] = [candidateSpots[swap]!, candidateSpots[index]!];
  }
  for (const [name, kind, description] of candidateSpots.slice(0, 3)) {
    spots.push({
      id: `${location.id}:spot:${name}`,
      name,
      kind: kind as LocalPlaceKind,
      description,
      services: [],
      status: kind === 'mercado' && settlement ? `${settlement.market.length} referencias` : 'PUNTO LOCAL',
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
    });
  }

  const baseAngle = rng() * Math.PI * 2;
  const ringCount = Math.max(1, spots.length - 1);
  return spots.map((spot, index) => {
    if (spot.kind === 'nucleo') return { ...spot, x: 50, y: 50 };
    const angle = baseAngle + ((index - 1) / ringCount) * Math.PI * 2;
    const radius = 24 + rng() * 15;
    return {
      ...spot,
      x: Number(clamp(50 + Math.cos(angle) * radius, 11, 89).toFixed(1)),
      y: Number(clamp(50 + Math.sin(angle) * radius, 13, 87).toFixed(1)),
    };
  });
}
