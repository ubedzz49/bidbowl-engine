import { canBowl, getPlayer, rating } from '../players.js';
import type { Player, Rules } from '../types.js';
import type { Check } from '../auction/eligibility.js';

export function checkXi(rules: Rules, players: readonly Player[]): Check {
  if (players.length !== rules.xiSize) return { ok: false, reason: `Pick exactly ${rules.xiSize} players` };
  if (new Set(players.map((p) => p.id)).size !== players.length) return { ok: false, reason: 'A player is listed twice' };
  if (players.filter((p) => p.overseas).length > rules.maxOverseasXi) return { ok: false, reason: `At most ${rules.maxOverseasXi} overseas players` };
  if (players.filter(canBowl).length < rules.minBowlersXi) return { ok: false, reason: `Pick at least ${rules.minBowlersXi} bowlers or all-rounders` };
  return { ok: true };
}

/** The computer's XI and batting order. */
export function bestXi(rules: Rules, squad: readonly number[]): number[] {
  const all = squad.map(getPlayer).sort((a, b) => rating(b) - rating(a));
  const xi: Player[] = [];
  const add = (p: Player): boolean => {
    if (xi.length >= rules.xiSize || xi.includes(p)) return false;
    if (p.overseas && xi.filter((x) => x.overseas).length >= rules.maxOverseasXi) return false;
    xi.push(p);
    return true;
  };
  // bowlers first; home bowlers count towards the bowlers without using an overseas slot
  const bowlers = all.filter(canBowl);
  let picked = 0;
  for (const p of bowlers) if (picked < rules.minBowlersXi && add(p)) picked++;
  const keeper = all.find((p) => p.role === 'WK');
  if (keeper) add(keeper);
  for (const p of all) add(p);
  // overseas picks can crowd out the home players needed to fill the side
  for (let i = all.length - 1; xi.length < rules.xiSize && i >= 0; i--) add(all[i]);
  return xi.sort((a, b) => b.bat - a.bat || a.id - b.id).map((p) => p.id);
}
