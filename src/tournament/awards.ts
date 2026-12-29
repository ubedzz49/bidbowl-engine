import type { Awards, GameState, PlayerTotals } from '../types.js';

export function buildAwards(s: GameState): Awards {
  const final = s.fixtures[s.fixtures.length - 1];
  const champion = final.winner!;
  const runnerUp = final.home === champion ? final.away! : final.home!;
  const top = (score: (t: PlayerTotals) => number) => [...s.totals].sort((a, b) => score(b) - score(a) || b.impact - a.impact)[0];

  let others: number[];
  if (s.rules.tournament === 'league') others = s.table.map((r) => r.seat);
  else {
    const lostIn = (seat: number) => Math.max(-1, ...s.fixtures.filter((f) => f.winner !== seat && (f.home === seat || f.away === seat)).map((f) => f.round));
    const impact = (seat: number) => s.totals.filter((t) => t.seat === seat).reduce((v, t) => v + t.impact, 0);
    others = s.teams.map((t) => t.seat).sort((a, b) => lostIn(b) - lostIn(a) || impact(b) - impact(a));
  }
  const ranking = [champion, runnerUp, ...others.filter((x) => x !== champion && x !== runnerUp)];

  const bought = s.totals.filter((t) => t.price > 0);
  const value = (t: PlayerTotals) => t.impact / t.price;
  const bestBuys = [...bought].sort((a, b) => value(b) - value(a) || b.impact - a.impact).slice(0, 5);
  const flopBuys = bought.filter((t) => !bestBuys.includes(t)).sort((a, b) => value(a) - value(b) || b.price - a.price).slice(0, 5);

  return {
    champion, runnerUp, ranking, bestBuys, flopBuys,
    playerOfTournament: top((t) => t.impact),
    topScorer: top((t) => t.runs),
    topWickets: top((t) => t.wickets),
  };
}
