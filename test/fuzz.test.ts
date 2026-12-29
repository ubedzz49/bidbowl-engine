import { describe, expect, it } from 'vitest';
import {
  eligibleBatters, eligibleBowlers, impactOptions, nextBid, nextWakeAt, step, suggestLineup, viewFor,
  DELIVERIES, INTENTS, type Command, type Control, type FormatId, type GameState,
} from '../src/index.js';
import { seededRng, type Rng, pick, intBetween } from '../src/rng.js';
import { countSquad, deficits, playersOf } from '../src/squad/quota.js';
import { Game, setup } from './helpers.js';

const TYPES = ['BID', 'PASS', 'AUTO_AUCTION', 'READY', 'START_MATCH', 'SIM_MATCH', 'SET_LINEUP', 'TOSS_CHOICE', 'PICK_BOWLER', 'PICK_BATTER', 'BAT_CHOICE', 'BOWL_CHOICE', 'IMPACT_SWAP', 'CONTINUE', 'SIM_INNINGS', 'SET_AWAY', 'TICK', 'NOPE', 'toString'];
const JUNK: unknown[] = [undefined, null, NaN, Infinity, -1, 1.5, 99, '0', 'r9m9', '__proto__', {}, [], [NaN], true, 1e20];

function garbage(rng: Rng): Command {
  const cmd: Record<string, unknown> = { type: pick(rng, TYPES) };
  for (const key of ['seat', 'amount', 'matchId', 'order', 'choice', 'playerId', 'intent', 'delivery', 'outId', 'inId', 'away', 'timing']) {
    if (rng() < 0.6) cmd[key] = rng() < 0.6 ? pick(rng, JUNK) : intBetween(rng, 0, 8);
  }
  return cmd as unknown as Command;
}

/** a command that is usually legal for the current state */
function sensible(rng: Rng, s: GameState): Command {
  const seat = intBetween(rng, 0, s.teams.length - 1);
  const view = viewFor(s, seat);
  if (rng() < 0.02) return { type: 'SET_AWAY', seat, away: rng() < 0.4 };
  if (s.phase === 'auction') {
    if (rng() < 0.01) return { type: 'AUTO_AUCTION' };
    return rng() < 0.7 ? { type: 'BID', seat, amount: nextBid(view) } : { type: 'PASS', seat };
  }
  if (s.phase === 'squads') return { type: 'READY', seat };
  const fixtures = s.fixtures.filter((f) => f.status === 'ready' || (s.matches[f.id] && !s.matches[f.id].closed));
  const f = fixtures.length ? pick(rng, fixtures) : s.fixtures[0];
  const m = s.matches[f.id];
  const matchId = f.id;
  if (!m) return { type: rng() < 0.5 ? 'START_MATCH' : 'SIM_MATCH', matchId };
  if (rng() < 0.005) return { type: rng() < 0.5 ? 'SIM_INNINGS' : 'SIM_MATCH', matchId };
  const inn = m.innings[m.current];
  const who = m.waitingOn[0] ?? pick(rng, [m.home, m.away]);
  switch (m.phase) {
    case 'lineup': return { type: 'SET_LINEUP', matchId, seat: who, order: suggestLineup(viewFor(s, who), who) };
    case 'toss': return { type: 'TOSS_CHOICE', matchId, seat: who, choice: rng() < 0.5 ? 'bat' : 'bowl' };
    case 'pickBowler': return { type: 'PICK_BOWLER', matchId, seat: who, playerId: pick(rng, eligibleBowlers(view, matchId)) };
    case 'pickBatter': return { type: 'PICK_BATTER', matchId, seat: who, playerId: pick(rng, eligibleBatters(view, matchId)) };
    case 'ball':
      return who === inn.battingSeat
        ? { type: 'BAT_CHOICE', matchId, seat: who, intent: pick(rng, INTENTS), timing: rng() }
        : { type: 'BOWL_CHOICE', matchId, seat: who, delivery: pick(rng, DELIVERIES) };
    default: {
      const options = impactOptions(view, matchId, who);
      if (options.length && rng() < 0.3) {
        const o = pick(rng, options);
        return { type: 'IMPACT_SWAP', matchId, seat: who, outId: o.outId, inId: pick(rng, o.inIds) };
      }
      return { type: 'CONTINUE', matchId };
    }
  }
}

function invariants(s: GameState): void {
  const ids = s.teams.flatMap((t) => t.squad.map((e) => e.playerId));
  expect(new Set(ids).size).toBe(ids.length);
  for (const t of s.teams) {
    expect(t.purse).toBeGreaterThanOrEqual(0);
    const c = countSquad(playersOf(t.squad));
    expect(c.n).toBeLessThanOrEqual(s.rules.squadMax);
    expect(c.overseas).toBeLessThanOrEqual(s.rules.maxOverseasSquad);
    if (s.phase !== 'auction') expect(deficits(s.rules, c).min).toBe(0);
  }
  for (const m of Object.values(s.matches)) {
    for (const inn of m.innings) {
      expect(inn.legalBalls).toBeLessThanOrEqual(inn.maxOvers * 6 + 6 * (m.rainNote ? 4 : 0));
      expect(inn.wickets).toBeLessThanOrEqual(s.rules.xiSize - 1);
      expect(inn.slogLeft).toBeGreaterThanOrEqual(0);
      for (const b of inn.bowl) expect(b.balls).toBeLessThanOrEqual(s.rules.maxOversPerBowler * 6);
    }
  }
}

describe('squads after a lazy auction', () => {
  it('are always legal, even when the keepers run out', () => {
    for (const teams of [2, 5, 6, 8]) {
      for (let seed = 1; seed <= 60; seed++) {
        const rng = seededRng(seed * 977 + teams);
        const g = new Game(setup(Array.from({ length: teams }, (): Control => 'human'), 'blitz', { clock: 'live' }, { seed }));
        for (let i = 0; i < 20000 && g.state.phase === 'auction'; i++) {
          if (rng() < 0.6) g.send(sensible(rng, g.state));
          else g.tick();
        }
        expect(g.state.phase).not.toBe('auction');
        invariants(g.state);
      }
    }
  });
});

describe('fuzz', () => {
  const cases: [FormatId, number][] = [];
  for (let i = 0; i < 30; i++) cases.push([(['blitz', 'blitz', 'classic', 'blitz', 'marathon'] as const)[i % 5], i]);

  it.each(cases)('%s game %i survives random and hostile commands', (format, seed) => {
    const rng = seededRng(seed * 31 + 1);
    const n = 2 + (seed % (format === 'blitz' ? 7 : 3));
    const controls = Array.from({ length: n }, (_, i): Control => (i === 0 || rng() < 0.5 ? 'human' : 'cpu'));
    const g = new Game(setup(controls, format, { clock: seed % 2 ? 'relaxed' : 'live', tournament: seed % 3 ? 'knockout' : 'league', rain: true }, { seed, manualMatches: seed % 4 === 1 }));
    for (let i = 0; i < 60000 && g.state.phase !== 'finished'; i++) {
      const roll = rng();
      if (roll < 0.04) {
        const before = g.state;
        const r = step(g.state, garbage(rng), g.now);
        expect(r.error?.code).not.toBe('INTERNAL');
        if (r.error) expect(r.state).toBe(before);
        g.state = r.state;
      } else if (roll < 0.45 && g.state.phase !== 'finished') {
        const r = g.send(sensible(rng, g.state));
        expect(r.error?.code).not.toBe('INTERNAL');
      } else if (nextWakeAt(g.state) !== null) g.tick();
      // with humans and no timer the game is waiting for one of the commands above
      if (i % 97 === 0) invariants(g.state);
    }
    expect(g.state.phase).toBe('finished');
    invariants(g.state);
  });
});
