/** Copy-on-write for step(): everything a command may mutate is copied, finished matches are shared. */
import type { GameState, Innings, MatchState } from './types.js';

export function draftState(s: GameState): GameState {
  return {
    ...s,
    teams: s.teams.map((t) => ({ ...t, squad: [...t.squad] })),
    auction: {
      ...s.auction,
      queue: [...s.auction.queue],
      unsold: [...s.auction.unsold],
      log: [...s.auction.log],
      lot: s.auction.lot && { ...s.auction.lot, history: [...s.auction.lot.history], passed: [...s.auction.lot.passed] },
    },
    fixtures: s.fixtures.map((f) => ({ ...f })),
    matches: { ...s.matches },
    cpuPlans: { ...s.cpuPlans },
    ready: s.ready && [...s.ready],
  };
}

const draftInnings = (i: Innings): Innings => ({
  ...i,
  battingOrder: [...i.battingOrder],
  bat: i.bat.map((b) => ({ ...b })),
  bowl: i.bowl.map((b) => ({ ...b })),
  balls: [...i.balls],
});

export function draftMatch(s: GameState, id: string): MatchState {
  const m = s.matches[id];
  const copy: MatchState = {
    ...m,
    waitingOn: [...m.waitingOn],
    lineups: { ...m.lineups },
    innings: m.innings.map(draftInnings),
    pending: { ...m.pending },
    lastIntent: { ...m.lastIntent },
    lastDelivery: { ...m.lastDelivery },
    impactUsed: { ...m.impactUsed },
  };
  s.matches[id] = copy;
  return copy;
}
