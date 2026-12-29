import { SLOT_RESERVE } from '../constants.js';
import { PLAYERS, canBowl } from '../players.js';
import { countSquad, deficits, playersOf } from '../squad/quota.js';
import type { Player, Rules, Team } from '../types.js';

export interface Check { ok: boolean; reason?: string }
type Market = { rules: Rules; teams: Team[] };

/**
 * Stops the other teams from being starved of the scarce kinds (home players, keepers, bowlers):
 * enough must stay unowned to cover everyone else's gaps.
 */
function starvesOthers(m: Market, team: Team, player: Player): boolean {
  const owned = new Set(m.teams.flatMap((t) => t.squad.map((e) => e.playerId)));
  owned.add(player.id);
  const kinds = [
    { key: 'domestic', match: (p: Player) => !p.overseas },
    { key: 'wk', match: (p: Player) => p.role === 'WK' },
    { key: 'bowl', match: (p: Player) => canBowl(p) && !p.overseas },
  ] as const;
  const mine = deficits(m.rules, countSquad(playersOf(team.squad)));
  return kinds.some(({ key, match }) => {
    if (!match(player) || mine[key] > 0) return false;
    let needed = 0;
    for (const t of m.teams) if (t.seat !== team.seat) needed += deficits(m.rules, countSquad(playersOf(t.squad)))[key];
    if (needed === 0) return false;
    let free = 0;
    for (const p of PLAYERS) if (match(p) && !owned.has(p.id)) free++;
    return free < needed;
  });
}

/** May this team buy this player at this price and still end with a legal squad? */
export function canAcquire(m: Market, team: Team, player: Player, price: number): Check {
  const { rules } = m;
  const squad = playersOf(team.squad);
  if (squad.length >= rules.squadMax) return { ok: false, reason: 'Squad is full' };
  const after = countSquad([...squad, player]);
  if (after.overseas > rules.maxOverseasSquad) return { ok: false, reason: 'Overseas limit reached' };
  const need = deficits(rules, after).min;
  if (need > rules.squadMax - after.n) return { ok: false, reason: 'You need the remaining slots for bowlers, a keeper or home players' };
  if (price > team.purse) return { ok: false, reason: 'Not enough purse' };
  if (team.purse - price < need * SLOT_RESERVE) return { ok: false, reason: 'You must keep money for the rest of your squad' };
  if (starvesOthers(m, team, player)) return { ok: false, reason: 'Other teams still need this kind of player' };
  return { ok: true };
}

/** Highest price the team may pay for this player, 0 if it may not buy at all. */
export function maxPrice(m: Market, team: Team, player: Player): number {
  if (!canAcquire(m, team, player, 0).ok) return 0;
  const squad = playersOf(team.squad);
  return Math.max(0, team.purse - deficits(m.rules, countSquad([...squad, player])).min * SLOT_RESERVE);
}
