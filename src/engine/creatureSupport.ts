import type { Creature } from './types';

export function getCreatureAffinityAttribute(creature: Creature): 'fuerza' | 'reflejos' | 'ingenio' | 'temple' | 'sintonia' {
  const profile = `${creature.abilities.join(' ')} ${creature.traits.join(' ')}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/coraza|masa|mordida|placa|fuerza|impacto/.test(profile)) return 'fuerza';
  if (/resisten|regener|termorregul|toxina|blindaje/.test(profile)) return 'temple';
  if (/sensor|percepcion|rastreo|intelig|memoria|lectura/.test(profile)) return 'ingenio';
  if (/fase|dimensional|resonancia|ritual|temporal/.test(profile)) return 'sintonia';
  return 'reflejos';
}

export function getCreatureBondSupportBonus(creature: Pick<Creature, 'bond'>): number {
  const bond = creature.bond;
  if (!bond) return 0;
  if (bond.kind === 'domada') return bond.loyalty >= 40 ? 1 : 0;
  if (bond.loyalty >= 20) return 2;
  return bond.loyalty >= 10 ? 1 : 0;
}
