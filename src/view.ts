import type { GameState, GameView, MatchState } from './types.js';

function viewMatch(m: MatchState, seat: number | null): MatchState {
  const hideLineups = m.phase === 'lineup';
  const inn = m.innings[m.current];
  const batting = inn !== undefined && inn.battingSeat === seat;
  const bowling = inn !== undefined && inn.bowlingSeat === seat;
  return {
    ...m,
    lineups: hideLineups ? Object.fromEntries(Object.entries(m.lineups).map(([k, v]) => [k, Number(k) === seat ? v : null])) : m.lineups,
    pending: {
      intent: batting ? m.pending.intent : null,
      delivery: bowling ? m.pending.delivery : null,
      timing: batting ? m.pending.timing : null,
    },
  };
}

export function viewFor(state: GameState, seat: number | null): GameView {
  const { rngState: _r, cpuPlans: _c, ...rest } = state;
  return {
    ...rest,
    auction: { ...state.auction, queue: [] },
    matches: Object.fromEntries(Object.entries(state.matches).map(([id, m]) => [id, viewMatch(m, seat)])),
    you: seat,
  };
}
