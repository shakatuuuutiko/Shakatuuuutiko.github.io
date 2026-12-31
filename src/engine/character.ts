import type { Character, Skill, SkillBranch } from './types';
import { hashSeed } from './random';
import { createEmptyAttributeProgress } from './attributes';

export const SKILL_UNLOCK_COST = 65;
export const learnableSkills: ReadonlyArray<{ name: string; branch: SkillBranch; description: string }> = [
  { name: 'Precisión', branch: 'combate', description: 'Control de retroceso, respiración y tiro a distancia.' },
  { name: 'Pelea', branch: 'combate', description: 'Defensa, golpes y combate cuerpo a cuerpo.' },
  { name: 'Resistencia', branch: 'combate', description: 'Administrar daño, fatiga y retirada bajo fuego.' },
  { name: 'Táctica', branch: 'combate', description: 'Cobertura, posición y lectura del ritmo del encuentro.' },
  { name: 'Armas de fuego', branch: 'combate', description: 'Manejo y mantenimiento de armas convencionales.' },
  { name: 'Sigilo', branch: 'infiltracion', description: 'Cruzar zonas vigiladas y evitar contactos innecesarios.' },
  { name: 'Intrusión informática', branch: 'infiltracion', description: 'Acceso a terminales, cerraduras y redes locales.' },
  { name: 'Manipulación', branch: 'infiltracion', description: 'Negociación y presión social bajo riesgo.' },
  { name: 'Espionaje', branch: 'infiltracion', description: 'Extraer información y ocultar rastros.' },
  { name: 'Acceso a sistemas', branch: 'infiltracion', description: 'Operar controles precolapso y sistemas de seguridad.' },
  { name: 'Comercio', branch: 'infiltracion', description: 'Leer oferta, demanda, escasez y precio de una ruta.' },
  { name: 'Supervivencia', branch: 'infiltracion', description: 'Rastreo, ruta y campamento en territorios hostiles.' },
  { name: 'Electrónica', branch: 'cibermejoras', description: 'Reparar, modificar y calibrar tecnología.' },
  { name: 'Primeros auxilios', branch: 'cibermejoras', description: 'Estabilizar lesiones y administrar suministros.' },
  { name: 'Mejoras físicas', branch: 'cibermejoras', description: 'Ajustar soporte muscular y tolerancia biomecánica.' },
  { name: 'Interfaz neuronal', branch: 'cibermejoras', description: 'Sincronizar implantes con sistemas y reflejos.' },
  { name: 'Percepción aumentada', branch: 'cibermejoras', description: 'Interpretar señales, rastros y lecturas sensoriales.' },
  { name: 'Análisis de Cicatrices', branch: 'saber_portales', description: 'Leer residuos y ventanas de estabilidad dimensional.' },
  { name: 'Sintonía dimensional', branch: 'saber_portales', description: 'Ajustar el enlace corporal durante una extracción.' },
  { name: 'Xenobiología', branch: 'saber_portales', description: 'Reconocer ecologías, resistencias y recursos de otras dimensiones.' },
  { name: 'Tecnología dimensional', branch: 'saber_portales', description: 'Manipular mecanismos y materiales de origen anómalo.' },
];

export interface ProfessionProfile {
  background: string;
  stats: [number, number, number, number, number, number];
  skills: Array<[string, Skill['branch'], string]>;
  /** Short play-style summary shown before choosing a character. */
  style: string;
  /** Starting equipment context shared by every new world. */
  starterKit: string;
}

const roleData: Record<string, ProfessionProfile> = {
  'Cazador de Cicatrices': {
    background: 'Rastreador dimensional; conoce los patrones falsos y nunca da por segura una extracción.',
    stats: [2, 2, 1, 2, 3, 1],
    skills: [['Análisis de Cicatrices', 'saber_portales', 'Lee residuos y ventanas de estabilidad.'], ['Armas de fuego', 'combate', 'Manejo de armas convencionales.'], ['Supervivencia', 'infiltracion', 'Rastreo, ruta y campamento en territorios hostiles.']],
    style: 'Exploración y lectura de portales: detecta riesgos antes de cruzar y extrae con calma.',
    starterKit: 'Lector de umbral, arma de salida, munición y suministros básicos del entorno.',
  },
  'Mercenario corporativo': {
    background: 'Excontratista de seguridad; sabe qué cláusulas no aparecen en el contrato.',
    stats: [3, 2, 2, 2, 1, 1],
    skills: [['Armas de fuego', 'combate', 'Manejo de armas convencionales.'], ['Táctica', 'combate', 'Cobertura, posición y control del ritmo.'], ['Manipulación', 'infiltracion', 'Negociación bajo presión.']],
    style: 'Combate directo y presión: resuelve encuentros con fuerza y disciplina, negocia desde ventaja.',
    starterKit: 'Arma de fuego de salida, protección ligera, munición y botiquín de campaña.',
  },
  'Técnico de ruinas': {
    background: 'Reparador de sistemas precolapso; distingue un circuito recuperable de una trampa.',
    stats: [1, 2, 2, 4, 1, 1],
    skills: [['Electrónica', 'cibermejoras', 'Reparar y modificar tecnología.'], ['Intrusión informática', 'infiltracion', 'Acceso a terminales y redes locales.'], ['Análisis de Cicatrices', 'saber_portales', 'Estudio de residuos dimensionales.']],
    style: 'Ingeniería y soporte: repara, modifica equipo e investiga planos con ventaja técnica.',
    starterKit: 'Herramienta de mantenimiento, arma de salida, componentes recuperables y suministros.',
  },
  'Contrabandista': {
    background: 'Corredor de rutas laterales; conoce los peajes, los rumores y el valor de una salida.',
    stats: [1, 3, 3, 2, 1, 1],
    skills: [['Sigilo', 'infiltracion', 'Cruzar zonas vigiladas y evitar contacto.'], ['Comercio', 'infiltracion', 'Leer oferta, presión y precio.'], ['Intrusión informática', 'infiltracion', 'Abrir cerraduras digitales.']],
    style: 'Infiltración y comercio: evita combates abiertos, negocia precios y busca rutas laterales.',
    starterKit: 'Arma ligera, herramientas de intrusión, munición y credenciales de trueque.',
  },
  'Superviviente independiente': {
    background: 'Habitante del borde urbano; aprendió a conservar recursos y a no gastar munición por orgullo.',
    stats: [2, 2, 3, 1, 2, 1],
    skills: [['Supervivencia', 'infiltracion', 'Rastreo, ruta y campamento en territorios hostiles.'], ['Pelea', 'combate', 'Defensa y combate cuerpo a cuerpo.'], ['Primeros auxilios', 'cibermejoras', 'Estabilización y uso eficiente de suministros.']],
    style: 'Resistencia y recursos: aguanta más, cura heridas y estira cada suministro.',
    starterKit: 'Arma de salida, protección básica, botiquín y raciones de campaña.',
  },
};

export const professions = Object.keys(roleData);

export function getProfessionProfile(profession: string): ProfessionProfile {
  return roleData[profession] ?? roleData['Superviviente independiente']!;
}

export function createCharacter(name: string, profession: string, seed: string): Character {
  const chosen = roleData[profession] ?? roleData['Superviviente independiente'];
  const [fuerza, reflejos, temple, ingenio, sintonia, nexo] = chosen.stats;
  const skills: Skill[] = chosen.skills.map(([skillName, branch, description], index) => ({
    id: `skill-${hashSeed(`${seed}:${skillName}`).toString(16)}`,
    name: skillName,
    branch,
    rank: index === 0 ? 2 : 1,
    xp: 0,
    description,
  }));
  return {
    id: `pc-${hashSeed(`${seed}:${name}`).toString(16)}`,
    name: name.trim() || 'Sin nombre',
    profession,
    background: chosen.background,
    level: 1,
    xp: 0,
    attributes: { fuerza, reflejos, temple, ingenio, sintonia, nexo },
    attributeXp: createEmptyAttributeProgress(),
    skills,
    health: 32,
    maxHealth: 32,
    stamina: 24,
    maxStamina: 24,
    radiation: 0,
    credits: 145,
    inventory: [],
    installedCyberware: [],
    beastPowers: [],
    equipped: {},
    cyberwareLoad: 0,
    cyberwareLimit: 3,
    factionStanding: {},
    memberFactionIds: [],
    injuries: [],
  };
}
