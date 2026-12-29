import type { GameState, TableRow } from '../types.js';

export function leagueTable(s: GameState): TableRow[] {
  const rows = s.teams.map((t) => ({ seat: t.seat, played: 0, won: 0, lost: 0, points: 0, nrr: 0, rf: 0, of: 0, ra: 0, oa: 0 }));
  for (const f of s.fixtures) {
    const m = s.matches[f.id];
    if (f.status !== 'done' || !m || f.label === 'Final') continue;
    for (const seat of [m.home, m.away]) {
      const row = rows[seat];
      row.played++;
      if (m.winner === seat) { row.won++; row.points += 2; } else row.lost++;
    }
    for (const inn of m.innings) {
      // being bowled out counts as having used every over
      const overs = inn.wickets >= s.rules.xiSize - 1 ? inn.maxOvers : inn.legalBalls / 6;
      rows[inn.battingSeat].rf += inn.runs;
      rows[inn.battingSeat].of += overs;
      rows[inn.bowlingSeat].ra += inn.runs;
      rows[inn.bowlingSeat].oa += overs;
    }
  }
  return rows
    .map(({ rf, of, ra, oa, ...r }) => ({ ...r, nrr: Math.round(((of ? rf / of : 0) - (oa ? ra / oa : 0)) * 1000) / 1000 }))
    .sort((a, b) => b.points - a.points || b.nrr - a.nrr || a.seat - b.seat);
}
