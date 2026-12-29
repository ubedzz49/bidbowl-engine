import { canBowl, getPlayer } from '../players.js';
import type { Player, Rules } from '../types.js';

export interface Counts { n: number; overseas: number; domestic: number; bowlers: number; domBowlers: number; wk: number }

export function countSquad(players: readonly Player[]): Counts {
  const c: Counts = { n: 0, overseas: 0, domestic: 0, bowlers: 0, domBowlers: 0, wk: 0 };
  for (const p of players) {
    c.n++;
    if (p.overseas) c.overseas++;
    else c.domestic++;
    if (canBowl(p)) {
      c.bowlers++;
      if (!p.overseas) c.domBowlers++;
    }
    if (p.role === 'WK') c.wk++;
  }
  return c;
}

export const playersOf = (squad: readonly { playerId: number }[]): Player[] => squad.map((e) => getPlayer(e.playerId));

/** What a squad still lacks before it can field a legal XI. */
export function deficits(rules: Rules, c: Counts) {
  const osBowlers = Math.min(c.bowlers - c.domBowlers, rules.maxOverseasXi);
  const bowl = Math.max(0, rules.minBowlersSquad - c.bowlers, rules.minBowlersXi - c.domBowlers - osBowlers);
  const wk = Math.max(0, 1 - c.wk);
  const domestic = Math.max(0, rules.xiSize - rules.maxOverseasXi - c.domestic);
  const size = Math.max(0, rules.squadMin - c.n);
  return { bowl, wk, domestic, size, min: Math.max(size, domestic, bowl + wk) };
}

export const squadIsLegal = (rules: Rules, players: readonly Player[]): boolean => {
  const c = countSquad(players);
  return deficits(rules, c).min === 0 && c.n <= rules.squadMax && c.overseas <= rules.maxOverseasSquad;
};
