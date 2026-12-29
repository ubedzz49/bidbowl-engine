import { PLAYERS } from '../players.js';
import { shuffle, type Rng } from '../rng.js';
import type { Player, Rules, Tier } from '../types.js';

const TIER_SHARE: Record<Tier, number> = { legend: 0.14, elite: 0.24, gold: 0.32, silver: 0.3 };

export const poolSize = (rules: Rules, teams: number): number =>
  Math.min(PLAYERS.length, Math.ceil(teams * rules.squadMin * 1.12) + 1);

/** Player ids for one auction: enough of every role and of home players, tiers mixed, stars spread out. */
export function poolFor(rules: Rules, teams: number, rng: Rng): number[] {
  const size = poolSize(rules, teams);
  const chosen = new Map<number, Player>();
  const tierCount: Record<Tier, number> = { legend: 0, elite: 0, gold: 0, silver: 0 };
  const deck = shuffle(rng, PLAYERS);

  const take = (count: number, match: (p: Player) => boolean): void => {
    for (let i = 0; i < count && chosen.size < size; i++) {
      // the matching player from the tier that is furthest below its share
      const free = deck.filter((p) => !chosen.has(p.id) && match(p));
      if (!free.length) return;
      const gap = (p: Player) => TIER_SHARE[p.tier] * size - tierCount[p.tier];
      const best = free.reduce((a, b) => (gap(b) > gap(a) ? b : a));
      chosen.set(best.id, best);
      tierCount[best.tier]++;
    }
  };
  const have = (match: (p: Player) => boolean) => [...chosen.values()].filter(match).length;

  const domestic = (p: Player) => !p.overseas;
  take(teams + 1, (p) => p.role === 'WK');
  take(teams * (rules.minBowlersSquad - 1), (p) => p.role === 'BOWL');
  take(teams * 2, (p) => p.role === 'AR');
  take(teams * Math.max(1, rules.xiSize - rules.maxOverseasXi + 1) - have(domestic), domestic);
  take(size, () => true);

  const all = shuffle(rng, [...chosen.values()]);
  const stars = all.filter((p) => p.tier === 'legend' || p.tier === 'elite');
  const rest = all.filter((p) => p.tier === 'gold' || p.tier === 'silver');
  const out: number[] = [];
  const total = all.length;
  let s = 0;
  let r = 0;
  for (let i = 0; i < total; i++) {
    const starDue = s < stars.length && (r >= rest.length || (s + 0.5) * total < (i + 1) * stars.length);
    out.push(starDue ? stars[s++].id : rest[r++].id);
  }
  return out;
}

