import type { BatLine, BowlLine, MatchState, PlayerTotals } from '../types.js';

export function impactOf(bat: BatLine | null, bowl: BowlLine | null): number {
  let v = 0;
  if (bat) v += bat.runs + bat.fours * 2 + bat.sixes * 4 + (bat.runs >= 50 ? 15 : bat.runs >= 30 ? 8 : 0);
  if (bowl && bowl.balls) {
    const econ = (bowl.runs / bowl.balls) * 6;
    v += bowl.wickets * 25 + bowl.dots * 2 + (econ <= 6 ? 12 : econ <= 8 ? 6 : 0);
  }
  return v;
}

type Line = Omit<PlayerTotals, 'price'>;

export function matchPlayerStats(m: MatchState): Line[] {
  const map = new Map<number, Line>();
  const get = (playerId: number, seat: number): Line => {
    let l = map.get(playerId);
    if (!l) map.set(playerId, (l = { playerId, seat, runs: 0, balls: 0, fours: 0, sixes: 0, wickets: 0, ballsBowled: 0, conceded: 0, impact: 0 }));
    return l;
  };
  for (const inn of m.innings) {
    for (const b of inn.bat) {
      const l = get(b.playerId, inn.battingSeat);
      l.runs += b.runs; l.balls += b.balls; l.fours += b.fours; l.sixes += b.sixes;
      l.impact += impactOf(b, null);
    }
    for (const b of inn.bowl) {
      const l = get(b.playerId, inn.bowlingSeat);
      l.wickets += b.wickets; l.ballsBowled += b.balls; l.conceded += b.runs;
      l.impact += impactOf(null, b);
    }
  }
  return [...map.values()];
}

export function playerOfMatch(m: MatchState, winner: number): number | null {
  const score = (l: Line) => l.impact * (l.seat === winner ? 1.15 : 1);
  const lines = matchPlayerStats(m);
  return lines.length ? lines.reduce((a, b) => (score(b) > score(a) ? b : a)).playerId : null;
}
