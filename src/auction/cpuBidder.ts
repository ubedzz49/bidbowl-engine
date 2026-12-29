import { canBowl, rating } from '../players.js';
import type { Rng } from '../rng.js';
import { countSquad, deficits, playersOf } from '../squad/quota.js';
import type { CpuStyle, Player, Rules, Team } from '../types.js';

/** Strategy: how a computer owner spends. */
interface BidStyle { spend: number; star: number }
const STYLES: Record<CpuStyle, BidStyle> = {
  aggressive: { spend: 1.2, star: 1.25 },
  balanced: { spend: 1, star: 1 },
  thrifty: { spend: 0.85, star: 0.85 },
};

/** The most this owner privately thinks the player is worth right now. */
export function valuation(rules: Rules, team: Team, player: Player, lotsLeft: number, teams: number, rng: Rng): number {
  const counts = countSquad(playersOf(team.squad));
  const need = deficits(rules, counts);
  const style = STYLES[team.cpuStyle];
  const target = Math.min(rules.squadMax, rules.squadMin + 1);
  const perSlot = team.purse / Math.max(1, target - counts.n);
  const quality = Math.max(0, Math.min(1.2, (rating(player) - 58) / 34));
  let value = perSlot * Math.min(1.45, 0.2 + 1.3 * quality * quality * style.star) * style.spend;
  if (canBowl(player) && need.bowl > 0) value *= 1.3;
  if (player.role === 'WK' && need.wk > 0) value *= 1.4;
  if (player.role === 'WK' && need.wk === 0) value *= 0.6;
  if (need.min === 0) value *= counts.n >= target ? 0.5 : 0.8;
  // few lots left for the gaps: stop waiting for a bargain
  if (need.min > 0 && lotsLeft < need.min * teams) value = Math.max(value, player.basePrice * 1.5);
  if (need.min > 0) value = Math.max(value, quality < 0.3 ? player.basePrice : 0);
  return Math.round(value * (0.7 + rng() * 0.6));
}
