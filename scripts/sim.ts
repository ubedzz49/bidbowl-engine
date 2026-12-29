/** Balance check: npm run sim */
import { bestXi } from '../src/squad/lineup.js';
import {
  createGame, getPlayer, nextWakeAt, rulesFor, step, TEAM_COLORS, TEAM_EMBLEMS,
  type FormatId, type GameState, type SeatSetup,
} from '../src/index.js';

const seats = (n: number): SeatSetup[] =>
  Array.from({ length: n }, (_, i) => ({ name: `Side ${i + 1}`, color: TEAM_COLORS[i], emblem: TEAM_EMBLEMS[i], control: 'cpu' }));

export function play(format: FormatId, n: number, seed: number, tournament: 'knockout' | 'league' = 'knockout') {
  let s: GameState = createGame({ seed, rules: rulesFor(format, { tournament }), seats: seats(n), manualMatches: false, now: 0 });
  let now = 0;
  let auctionMs = 0;
  for (let i = 0; i < 200000 && s.phase !== 'finished'; i++) {
    now = nextWakeAt(s)!;
    const r = step(s, { type: 'TICK' }, now);
    if (r.error) throw new Error(r.error.message);
    s = r.state;
    if (s.phase === 'auction') auctionMs = now;
  }
  if (s.phase !== 'finished') throw new Error('did not finish');
  return { s, auctionMs, totalMs: now };
}

const started = Date.now();
const pct = (a: number, b: number) => `${((100 * a) / Math.max(1, b)).toFixed(1)}%`;
for (const [format, games] of [['blitz', 700], ['classic', 300], ['marathon', 250]] as const) {
  let innings = 0, runs = 0, wickets = 0, matches = 0, firstWins = 0, strongWins = 0, rated = 0, gapWins = 0, gapped = 0;
  let auction = 0, total = 0, auto = 0, rain = 0, impact = 0;
  for (let g = 0; g < games; g++) {
    const { s, auctionMs, totalMs } = play(format, 4, g * 7919 + 1);
    auction += auctionMs;
    total += totalMs;
    auto += s.teams.reduce((a, t) => a + t.squad.filter((e) => e.auto).length, 0);
    // strength of the best XI: its main batters plus its front-line bowlers
    const strength = (seat: number) => {
      const xi = bestXi(s.rules, s.teams[seat].squad.map((e) => e.playerId)).map(getPlayer);
      const top = (values: number[], n: number) => values.sort((a, b) => b - a).slice(0, n).reduce((a, v) => a + v, 0) / n;
      return top(xi.map((p) => p.bat), Math.ceil(s.rules.xiSize * 0.6)) + top(xi.map((p) => p.bowl), s.rules.minBowlersXi);
    };
    for (const m of Object.values(s.matches)) {
      matches++;
      if (m.rainNote) rain++;
      impact += Object.values(m.impactUsed).filter(Boolean).length;
      for (const inn of m.innings) { innings++; runs += inn.runs; wickets += inn.wickets; }
      if (m.winner === m.innings[0].battingSeat) firstWins++;
      const gap = strength(m.home) - strength(m.away);
      const strong = gap >= 0 ? m.home : m.away;
      rated++;
      if (m.winner === strong) strongWins++;
      if (Math.abs(gap) >= 8) { gapped++; if (m.winner === strong) gapWins++; }
    }
  }
  console.log(
    `${format}: avg innings ${(runs / innings).toFixed(1)} for ${(wickets / innings).toFixed(1)}, bat first wins ${pct(firstWins, matches)}, ` +
    `stronger wins ${pct(strongWins, rated)} (gap>=8: ${pct(gapWins, gapped)} of ${gapped}), auction ${(auction / games / 60000).toFixed(1)} min, ` +
    `whole game ${(total / games / 60000).toFixed(1)} min, autofills/game ${(auto / games).toFixed(1)}, rain ${pct(rain, matches)}, impact/match ${(impact / matches).toFixed(2)}`,
  );
}

// intent and timing value: home side holds one tactic, the other side plays as the computer does
function duel(format: FormatId, games: number, forced: string | null, timing?: number) {
  let wins = 0;
  for (let g = 0; g < games; g++) {
    const rules = rulesFor(format, { clock: 'relaxed' });
    const two = seats(2);
    two[0].control = 'human';
    let s = createGame({ seed: g * 104729 + 3, rules, seats: two, manualMatches: false, now: 0 });
    let now = 0;
    for (let i = 0; i < 100000 && s.phase !== 'finished'; i++) {
      let cmd: Parameters<typeof step>[1] = { type: 'TICK' };
      const m = Object.values(s.matches)[0];
      if (s.phase === 'auction' && nextWakeAt(s) !== null) {
        s = step(s, { type: 'AUTO_AUCTION' }, now).state;
        continue;
      }
      if (s.phase === 'squads') cmd = { type: 'READY', seat: 0 };
      else if (m && m.waitingOn.includes(0)) {
        const inn = m.innings[m.current];
        if (m.phase === 'ball' && inn.battingSeat === 0) {
          const weights = { defend: 8, rotate: 36, attack: 42, slog: 14 };
          const keys = Object.keys(weights) as (keyof typeof weights)[];
          const intent = (forced ?? keys[(i * 7 + g) % 4]) as keyof typeof weights;
          cmd = { type: 'BAT_CHOICE', matchId: m.id, seat: 0, intent, ...(timing === undefined ? {} : { timing }) };
        } else if (m.phase === 'ball') cmd = { type: 'BOWL_CHOICE', matchId: m.id, seat: 0, delivery: (['good', 'yorker', 'bouncer', 'slower'] as const)[(i * 5 + g) % 4] };
        else {
          now += 60000;
          if (m.phase === 'lineup') cmd = { type: 'SET_LINEUP', matchId: m.id, seat: 0, order: bestXi(s.rules, s.teams[0].squad.map((e) => e.playerId)) };
          else if (m.phase === 'toss') cmd = { type: 'TOSS_CHOICE', matchId: m.id, seat: 0, choice: g % 2 ? 'bat' : 'bowl' };
          else if (m.phase === 'pickBowler') {
            cmd = { type: 'SIM_INNINGS', matchId: m.id } as never;
            const xi = m.lineups[0]!;
            const ids = xi.filter((id) => ['BOWL', 'AR'].includes(getPlayer(id).role)).sort((a, b) => getPlayer(b).bowl - getPlayer(a).bowl);
            let done = false;
            for (const id of ids) {
              const r = step(s, { type: 'PICK_BOWLER', matchId: m.id, seat: 0, playerId: id }, now);
              if (!r.error) { s = r.state; done = true; break; }
            }
            if (done) continue;
          } else if (m.phase === 'pickBatter') cmd = { type: 'PICK_BATTER', matchId: m.id, seat: 0, playerId: inn.battingOrder.find((id) => !inn.bat.some((b) => b.playerId === id))! };
        }
      } else if (m && (m.phase === 'overBreak' || m.phase === 'inningsBreak' || m.phase === 'result') && !m.closed) cmd = { type: 'CONTINUE', matchId: m.id };
      else now = nextWakeAt(s) ?? now;
      const r = step(s, cmd, now);
      if (r.error) throw new Error(`${cmd.type}: ${r.error.message}`);
      s = r.state;
    }
    if (Object.values(s.matches)[0].winner === 0) wins++;
  }
  return pct(wins, games);
}
const N = 500;
console.log(`tactics (blitz duel vs computer, ${N} games): mixed ${duel('blitz', N, null)}, ` +
  ['defend', 'rotate', 'attack', 'slog'].map((k) => `${k} ${duel('blitz', N, k)}`).join(', '));
console.log(`timing 0.95: attack ${duel('blitz', N, 'attack', 0.95)} (neutral above), timing 0.05: ${duel('blitz', N, 'attack', 0.05)}`);
console.log(`took ${((Date.now() - started) / 1000).toFixed(1)}s`);
