import { PLAYERS, canBowl, getPlayer, rating } from '../players.js';
import type { Rng } from '../rng.js';
import { countSquad, deficits, playersOf } from '../squad/quota.js';
import type { Player, Rules, Team } from '../types.js';

/** Completes every short squad with the weakest suitable free players, so nobody is disqualified. */
export function autoFill(rules: Rules, teams: Team[], rng: Rng): { seat: number; playerId: number }[] {
  const owned = new Set(teams.flatMap((t) => t.squad.map((e) => e.playerId)));
  const added: { seat: number; playerId: number }[] = [];
  let progressed = true;
  while (progressed) {
    progressed = false;
    // one player per team per pass, so no team hoards the scarce kinds
    for (const team of teams) {
      const squad = playersOf(team.squad);
      const need = deficits(rules, countSquad(squad));
      if (need.min === 0 || squad.length >= rules.squadMax) continue;
      const score = (p: Player): number => {
        const c = countSquad([...squad, p]);
        if (c.overseas > rules.maxOverseasSquad) return -1;
        const d = deficits(rules, c);
        const gain = need.bowl - d.bowl + need.wk - d.wk + need.domestic - d.domestic + need.size - d.size;
        if (d.min > rules.squadMax - c.n || gain <= 0) return -1;
        return gain * 1000 - rating(p) - (p.overseas ? 40 : 0) - (canBowl(p) && need.bowl === 0 ? 20 : 0) + rng() * 8;
      };
      let best: Player | null = null;
      let bestScore = 0;
      for (const p of PLAYERS) {
        if (owned.has(p.id)) continue;
        const sc = score(p);
        if (sc > bestScore) [best, bestScore] = [p, sc];
      }
      if (!best) {
        if (swapStuck(rules, team, owned, added)) progressed = true;
        continue;
      }
      const price = Math.min(best.basePrice, team.purse);
      team.purse -= price;
      team.squad.push({ playerId: best.id, price, auto: true });
      owned.add(best.id);
      added.push({ seat: team.seat, playerId: best.id });
      progressed = true;
    }
  }
  return added;
}

/**
 * No free player fits as the squad stands, for example the overseas places are used up and only overseas keepers are left.
 * Refunds the weakest player whose place lets a free one reduce what is missing.
 */
function swapStuck(rules: Rules, team: Team, owned: Set<number>, added: { seat: number; playerId: number }[]): boolean {
  const before = deficits(rules, countSquad(playersOf(team.squad))).min;
  const byRating = [...team.squad].sort((a, b) => rating(getPlayer(a.playerId)) - rating(getPlayer(b.playerId)));
  const free = PLAYERS.filter((p) => !owned.has(p.id)).sort((a, b) => a.basePrice - b.basePrice);
  for (const out of byRating) {
    const rest = team.squad.filter((e) => e !== out);
    const base = playersOf(rest);
    const pick = free.find((p) => {
      const c = countSquad([...base, p]);
      return c.overseas <= rules.maxOverseasSquad && deficits(rules, c).min < before;
    });
    if (!pick) continue;
    const money = team.purse + out.price;
    const price = Math.min(pick.basePrice, money);
    team.purse = money - price;
    team.squad = [...rest, { playerId: pick.id, price, auto: true }];
    owned.delete(out.playerId);
    owned.add(pick.id);
    const earlier = added.findIndex((a) => a.playerId === out.playerId);
    if (earlier >= 0) added.splice(earlier, 1);
    added.push({ seat: team.seat, playerId: pick.id });
    return true;
  }
  return false;
}
