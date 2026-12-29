import { ROWS } from './data/players.js';
import type { Player } from './types.js';

const DOMESTIC = 'IN';

export const PLAYERS: readonly Player[] = ROWS.map(
  ([id, name, country, role, bowlStyle, bat, bowl, tier, batTemper, bowlTemper, basePrice]) =>
    Object.freeze({ id, name, country, overseas: country !== DOMESTIC, role, bowlStyle, bat, bowl, tier, batTemper, bowlTemper, basePrice }),
);

const BY_ID = new Map(PLAYERS.map((p) => [p.id, p]));

export function getPlayer(id: number): Player {
  const p = BY_ID.get(id);
  if (!p) throw new Error(`unknown player ${id}`);
  return p;
}

export const canBowl = (p: Player): boolean => p.role === 'BOWL' || p.role === 'AR';

/** single number for how good a player is at their job, 1-110 */
export function rating(p: Player): number {
  if (p.role === 'BOWL') return p.bowl * 0.92 + p.bat * 0.08;
  if (p.role === 'AR') return Math.max(p.bat, p.bowl) * 0.58 + Math.min(p.bat, p.bowl) * 0.42;
  return p.bat * 0.92 + p.bowl * 0.08;
}
