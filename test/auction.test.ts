import { describe, expect, it } from 'vitest';
import { canBid, getPlayer, maxBid, nextBid, step, viewFor, nextWakeAt, type GameState } from '../src/index.js';
import { canSchedule } from '../src/match/bowling.js';
import { countSquad, deficits, playersOf } from '../src/squad/quota.js';
import { cpus, Game, setup } from './helpers.js';

const view = (s: GameState) => viewFor(s, 0);

describe('auction', () => {
  const two = () => new Game(setup(['human', 'human'], 'blitz', { clock: 'relaxed' }));

  it('starts at the base price and rejects any other amount', () => {
    const g = two();
    const base = getPlayer(g.state.auction.lot!.playerId).basePrice;
    expect(nextBid(view(g.state))).toBe(base);
    const bad = g.send({ type: 'BID', seat: 0, amount: base + 5 });
    expect(bad.error?.code).toBe('STALE_BID');
    g.ok({ type: 'BID', seat: 0, amount: base });
    expect(nextBid(view(g.state))).toBeGreaterThan(base);
  });

  it('does not let the leader bid against themselves', () => {
    const g = two();
    g.ok({ type: 'BID', seat: 0, amount: nextBid(view(g.state)) });
    expect(g.send({ type: 'BID', seat: 0, amount: nextBid(view(g.state)) }).error?.code).toBe('ALREADY_LEADING');
    expect(canBid(view(g.state), 0).ok).toBe(false);
  });

  it('steps up the increment with the price', () => {
    const g = two();
    let previous = nextBid(view(g.state));
    for (let i = 0; i < 12; i++) {
      g.ok({ type: 'BID', seat: i % 2, amount: previous });
      const next = nextBid(view(g.state));
      expect(next - previous).toBe(previous < 100 ? 5 : previous < 200 ? 10 : previous < 500 ? 25 : 50);
      previous = next;
    }
  });

  it('sells at once when everyone else passes', () => {
    const g = two();
    g.ok({ type: 'BID', seat: 0, amount: nextBid(view(g.state)) });
    const r = g.ok({ type: 'PASS', seat: 1 });
    expect(r.events.map((e) => e.type)).toContain('LOT_SOLD');
    expect(g.state.teams[0].squad).toHaveLength(1);
    g.tick();
    expect(g.state.auction.lot?.status).toBe('open');
  });

  it('runs the hammer on time and refuses late bids', () => {
    const g = two();
    const end = g.state.auction.lot!.endsAt;
    expect(end).toBe(1000 + 7000);
    expect(g.send({ type: 'BID', seat: 0, amount: nextBid(view(g.state)) }, end).error?.code).toBe('LOT_CLOSED');
    g.tick();
    expect(g.state.auction.lot!.status).toBe('unsold');
  });

  it('keeps enough money to complete the squad', () => {
    const g = two();
    const limit = maxBid(view(g.state), 0);
    expect(limit).toBeLessThan(g.state.teams[0].purse);
    expect(limit).toBeGreaterThan(0);
  });

  it('gives every team a legal squad even if the humans never bid', () => {
    for (const format of ['blitz', 'classic', 'marathon'] as const) {
      const g = new Game(setup(['human', 'human', 'human', 'human', 'human', 'human', 'human', 'human'], format));
      g.until((s) => s.phase !== 'auction');
      for (const t of g.state.teams) {
        expect(deficits(g.state.rules, countSquad(playersOf(t.squad))).min).toBe(0);
        expect(t.purse).toBeGreaterThanOrEqual(0);
      }
      const ids = g.state.teams.flatMap((t) => t.squad.map((e) => e.playerId));
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('runs a four team blitz auction in a few minutes', () => {
    const g = new Game(setup(cpus(4)));
    g.until((s) => s.phase !== 'auction');
    expect(g.now / 60000).toBeLessThan(8);
    expect(g.now / 60000).toBeGreaterThan(2);
  });

  it('can be finished instantly offline, and only offline', () => {
    const g = two();
    g.ok({ type: 'AUTO_AUCTION' });
    expect(g.state.phase).toBe('squads');
    const live = new Game(setup(['human', 'human']));
    expect(live.send({ type: 'AUTO_AUCTION' }).error?.code).toBe('NOT_ALLOWED');
  });

  it('never shows the queue, the dice or computer ceilings', () => {
    const g = new Game(setup(['human', 'cpu']));
    const v = view(g.state) as unknown as Record<string, unknown>;
    expect(v.rngState).toBeUndefined();
    expect(v.cpuPlans).toBeUndefined();
    expect(view(g.state).auction.queue).toEqual([]);
    expect(view(g.state).auction.remaining).toBeGreaterThan(0);
  });

  it('is pure: the input state is untouched and the same input gives the same output', () => {
    const g = new Game(setup(cpus(3)));
    const before = JSON.stringify(g.state);
    const at = nextWakeAt(g.state)!;
    const a = step(g.state, { type: 'TICK' }, at);
    const b = step(g.state, { type: 'TICK' }, at);
    expect(JSON.stringify(g.state)).toBe(before);
    expect(a.state).toEqual(b.state);
    expect(step(g.state, { type: 'TICK' }, at - 1).state).toBe(g.state);
  });
});

describe('bowling schedule', () => {
  it('knows when the overs cannot be shared out', () => {
    expect(canSchedule([2, 2, 2], -1, 5)).toBe(true);
    expect(canSchedule([2, 0, 0], -1, 2)).toBe(false);
    expect(canSchedule([1, 1], 0, 2)).toBe(true);
    expect(canSchedule([4, 0], 1, 1)).toBe(true);
  });
});
