import { describe, expect, it } from 'vitest';
import { seededRng } from '../src/rng.js';
import { buildFixtures } from '../src/tournament/fixtures.js';
import { cpus, Game, setup } from './helpers.js';

describe('tournament', () => {
  it('builds knockouts where nobody plays twice in a round or meets themselves', () => {
    for (let n = 2; n <= 8; n++) {
      const fixtures = buildFixtures('knockout', n, seededRng(n));
      expect(fixtures).toHaveLength(n - 1);
      expect(fixtures.at(-1)!.label).toBe('Final');
      for (let round = 0; round <= fixtures.at(-1)!.round; round++) {
        const slots = fixtures.filter((f) => f.round === round).flatMap((f) => [f.home ?? f.homeFrom, f.away ?? f.awayFrom]);
        expect(new Set(slots).size).toBe(slots.length);
      }
    }
  });

  it('builds a league where every pair meets once before the final', () => {
    for (let n = 2; n <= 8; n++) {
      const fixtures = buildFixtures('league', n, seededRng(n));
      const pairs = fixtures.slice(0, -1).map((f) => [f.home, f.away].sort().join('-'));
      expect(new Set(pairs).size).toBe((n * (n - 1)) / 2);
      expect(pairs).toHaveLength((n * (n - 1)) / 2);
      for (const f of fixtures.slice(0, -1)) {
        expect(fixtures.filter((x) => x.round === f.round && [x.home, x.away].includes(f.home))).toHaveLength(1);
      }
    }
  });

  it('plays a round together and finishes a league with a correct table', () => {
    const g = new Game(setup(cpus(4), 'blitz', { tournament: 'league' }));
    g.until((s) => s.phase === 'tournament');
    expect(g.state.fixtures.filter((f) => f.status === 'live')).toHaveLength(2);
    g.until((s) => s.phase === 'finished');
    const table = g.state.table;
    expect(table.reduce((a, r) => a + r.points, 0)).toBe(12);
    expect(table.every((r) => r.played === 3)).toBe(true);
    const final = g.state.fixtures.at(-1)!;
    expect([final.home, final.away].sort()).toEqual([table[0].seat, table[1].seat].sort());

    const seat = table[0].seat;
    let rf = 0, of = 0, ra = 0, oa = 0;
    for (const f of g.state.fixtures.slice(0, -1)) {
      for (const inn of g.state.matches[f.id].innings) {
        const overs = inn.wickets === 6 ? inn.maxOvers : inn.legalBalls / 6;
        if (inn.battingSeat === seat) { rf += inn.runs; of += overs; }
        if (inn.bowlingSeat === seat) { ra += inn.runs; oa += overs; }
      }
    }
    expect(table[0].nrr).toBeCloseTo(rf / of - ra / oa, 2);
  });

  it('completes every format with eight teams', () => {
    for (const format of ['blitz', 'classic', 'marathon'] as const) {
      const g = new Game(setup(cpus(8), format));
      g.until((s) => s.phase === 'finished');
      expect(g.state.fixtures.every((f) => f.status === 'done')).toBe(true);
      expect(new Set(g.state.awards!.ranking).size).toBe(8);
      expect(JSON.parse(JSON.stringify(g.state))).toEqual(g.state);
    }
  });
});
