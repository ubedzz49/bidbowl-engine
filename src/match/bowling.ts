import { canBowl, getPlayer } from '../players.js';
import type { Innings, Rules } from '../types.js';

export const bowledOvers = (inn: Innings, id: number): number => Math.floor((inn.bowl.find((b) => b.playerId === id)?.balls ?? 0) / 6);

/**
 * Can `overs` more overs be shared out with nobody bowling twice running?
 * caps = overs left per bowler, prev = index of whoever bowled the last over.
 */
export function canSchedule(caps: number[], prev: number, overs: number): boolean {
  let total = 0;
  for (let i = 0; i < caps.length; i++) total += Math.min(caps[i], i === prev ? Math.floor(overs / 2) : Math.ceil(overs / 2));
  return total >= overs;
}

/** Who may bowl the next over without leaving a later over uncoverable. */
export function bowlerChoices(rules: Rules, inn: Innings, xi: number[]): number[] {
  const bowlers = xi.filter((id) => canBowl(getPlayer(id)));
  const left = (id: number) => Math.max(0, rules.maxOversPerBowler - bowledOvers(inn, id));
  const oversLeft = inn.maxOvers - Math.floor(inn.legalBalls / 6);
  const fresh = bowlers.filter((id) => id !== inn.lastBowlerId && left(id) > 0);
  const safe = fresh.filter((id) => {
    const caps = bowlers.map((b) => left(b) - (b === id ? 1 : 0));
    return canSchedule(caps, bowlers.indexOf(id), oversLeft - 1);
  });
  if (safe.length) return safe;
  if (fresh.length) return fresh;
  return xi.filter((id) => id !== inn.lastBowlerId);
}
