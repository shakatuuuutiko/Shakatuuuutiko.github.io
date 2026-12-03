import type { Scar } from './types';

/** A historical Scar record can remain in the world after its crossing has ended. */
export function isScarAccessible(scar: Pick<Scar, 'collapsed' | 'state'>): boolean {
  return !scar.collapsed && scar.state !== 'sellada' && scar.state !== 'disipada';
}
