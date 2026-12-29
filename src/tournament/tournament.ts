import { hasHumans, isCpuTeam, type Ctx } from '../context.js';
import { createMatch } from '../match/match.js';
import { matchPlayerStats } from '../match/stats.js';
import { buildAwards } from './awards.js';
import { buildFixtures } from './fixtures.js';
import { leagueTable } from './table.js';

export function enterSquads(c: Ctx): void {
  c.s.phase = 'squads';
  c.s.ready = [];
  const allCpu = c.s.teams.every(isCpuTeam);
  c.s.phaseDeadline = c.s.rules.clock === 'live' || allCpu ? c.now + c.s.rules.ms.lineup : null;
  c.s.totals = c.s.teams.flatMap((t) =>
    t.squad.map((e) => ({ playerId: e.playerId, seat: t.seat, runs: 0, balls: 0, fours: 0, sixes: 0, wickets: 0, ballsBowled: 0, conceded: 0, impact: 0, price: e.price })),
  );
}

export function startIfAllReady(c: Ctx): void {
  const active = c.s.teams.filter((t) => !isCpuTeam(t));
  if (active.length && active.every((t) => c.s.ready?.includes(t.seat))) startTournament(c);
}

export function startTournament(c: Ctx): void {
  c.s.phase = 'tournament';
  c.s.phaseDeadline = null;
  c.s.fixtures = buildFixtures(c.s.rules.tournament, c.s.teams.length, c.rng);
  if (c.s.rules.tournament === 'league') c.s.table = leagueTable(c.s);
  c.events.push({ type: 'TOURNAMENT_STARTED' });
  advance(c);
}

export function startMatch(c: Ctx, id: string): void {
  const f = c.s.fixtures.find((x) => x.id === id)!;
  f.status = 'live';
  c.s.matches[id] = createMatch(c, f);
  recordIfFinished(c, id);
}

/** Books a finished match into the fixtures, table and player totals, once. */
export function recordIfFinished(c: Ctx, id: string): void {
  const m = c.s.matches[id];
  const f = c.s.fixtures.find((x) => x.id === id)!;
  if (m.phase !== 'result' || f.status === 'done') return;
  f.status = 'done';
  f.winner = m.winner;
  f.summary = m.summary;
  const lines = new Map(matchPlayerStats(m).map((l) => [l.playerId, l]));
  c.s.totals = c.s.totals.map((t) => {
    const l = lines.get(t.playerId);
    if (!l) return t;
    return {
      ...t, runs: t.runs + l.runs, balls: t.balls + l.balls, fours: t.fours + l.fours, sixes: t.sixes + l.sixes,
      wickets: t.wickets + l.wickets, ballsBowled: t.ballsBowled + l.ballsBowled, conceded: t.conceded + l.conceded, impact: t.impact + l.impact,
    };
  });
  if (c.s.rules.tournament === 'league') c.s.table = leagueTable(c.s);
}

/** Fills in the bracket and opens the next round once the current one is over. */
export function advance(c: Ctx): void {
  const s = c.s;
  if (s.phase !== 'tournament') return;
  for (;;) {
    const open = s.fixtures.find((f) => !(f.status === 'done' && s.matches[f.id]?.closed));
    if (!open) {
      s.phase = 'finished';
      s.awards = buildAwards(s);
      c.events.push({ type: 'GAME_FINISHED', awards: s.awards });
      return;
    }
    const round = s.fixtures.filter((f) => f.round === open.round);
    for (const f of round) {
      if (f.status !== 'waiting') continue;
      if (f.homeFrom) f.home = s.fixtures.find((x) => x.id === f.homeFrom)!.winner;
      if (f.awayFrom) f.away = s.fixtures.find((x) => x.id === f.awayFrom)!.winner;
      if (f.home === null && s.rules.tournament === 'league') [f.home, f.away] = [s.table[0].seat, s.table[1].seat];
      f.status = 'ready';
    }
    const due = round.filter((f) => f.status === 'ready' && (!s.manualMatches || !hasHumans(s)));
    if (!due.length) return;
    for (const f of due) startMatch(c, f.id);
  }
}
