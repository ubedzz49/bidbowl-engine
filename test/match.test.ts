import { describe, expect, it } from 'vitest';
import {
  ballTime, eligibleBatters, eligibleBowlers, getPlayer, impactOptions, matchupHint, suggestLineup, validateLineup, viewFor,
  INTENTS, DELIVERIES, type GameState, type Rules,
} from '../src/index.js';
import { ballWeights } from '../src/match/odds.js';
import { decide } from '../src/match/result.js';
import { cpus, Game, setup } from './helpers.js';

function toMatch(rules: Partial<Rules> = {}, format: 'blitz' | 'classic' = 'blitz') {
  const g = new Game(setup(['human', 'human'], format, { clock: 'relaxed', ...rules }, { manualMatches: true }));
  g.ok({ type: 'AUTO_AUCTION' });
  g.ok({ type: 'READY', seat: 0 });
  g.ok({ type: 'READY', seat: 1 });
  g.ok({ type: 'START_MATCH', matchId: g.state.fixtures[0].id });
  return g;
}
const lineup = (g: Game, seat: number) => ({ type: 'SET_LINEUP' as const, matchId: g.match.id, seat, order: suggestLineup(viewFor(g.state, seat), seat) });

function toBall(g: Game) {
  g.ok(lineup(g, 0));
  g.ok(lineup(g, 1));
  g.ok({ type: 'TOSS_CHOICE', matchId: g.match.id, seat: g.match.tossWinner!, choice: 'bat' });
  const inn = g.match.innings[0];
  g.ok({ type: 'PICK_BOWLER', matchId: g.match.id, seat: inn.bowlingSeat, playerId: eligibleBowlers(viewFor(g.state, inn.bowlingSeat), g.match.id)[0] });
  return g;
}

function bowlBall(g: Game, intent: 'rotate' | 'slog' = 'rotate') {
  const inn = g.match.innings[g.match.current];
  g.ok({ type: 'BAT_CHOICE', matchId: g.match.id, seat: inn.battingSeat, intent });
  return g.ok({ type: 'BOWL_CHOICE', matchId: g.match.id, seat: inn.bowlingSeat, delivery: 'good' });
}

/** plays the match by hand until it is over */
function playOut(g: Game) {
  const id = g.match.id;
  for (let i = 0; i < 2000; i++) {
    const m = g.state.matches[id];
    if (m.closed) return;
    const inn = m.innings[m.current];
    if (m.phase === 'ball') bowlBall(g);
    else if (m.phase === 'ballAnim') g.tick();
    else if (m.phase === 'pickBowler') g.ok({ type: 'PICK_BOWLER', matchId: id, seat: inn.bowlingSeat, playerId: eligibleBowlers(viewFor(g.state, 0), id)[0] });
    else if (m.phase === 'pickBatter') g.ok({ type: 'PICK_BATTER', matchId: id, seat: inn.battingSeat, playerId: eligibleBatters(viewFor(g.state, 0), id)[0] });
    else g.ok({ type: 'CONTINUE', matchId: id });
  }
  throw new Error('match did not finish');
}

describe('match', () => {
  it('keeps each lineup secret until both are locked', () => {
    const g = toMatch();
    g.ok(lineup(g, 0));
    const id = g.match.id;
    expect(viewFor(g.state, 1).matches[id].lineups[0]).toBeNull();
    expect(viewFor(g.state, null).matches[id].lineups[0]).toBeNull();
    expect(viewFor(g.state, 0).matches[id].lineups[0]).not.toBeNull();
    g.ok(lineup(g, 1));
    expect(viewFor(g.state, 1).matches[id].lineups[0]).not.toBeNull();
  });

  it('rejects illegal lineups', () => {
    const g = toMatch();
    const order = suggestLineup(viewFor(g.state, 0), 0);
    expect(validateLineup(viewFor(g.state, 0), 0, order).ok).toBe(true);
    expect(validateLineup(viewFor(g.state, 0), 0, order.slice(1)).ok).toBe(false);
    for (const bad of [order.slice(1), [...order.slice(1), order[1]], suggestLineup(viewFor(g.state, 1), 1)]) {
      expect(g.send({ type: 'SET_LINEUP', matchId: g.match.id, seat: 0, order: bad }).error).toBeDefined();
    }
  });

  it('hides a choice from the other side until the ball is bowled', () => {
    const g = toBall(toMatch());
    const inn = g.match.innings[0];
    g.ok({ type: 'BAT_CHOICE', matchId: g.match.id, seat: inn.battingSeat, intent: 'attack' });
    const id = g.match.id;
    expect(viewFor(g.state, inn.bowlingSeat).matches[id].pending.intent).toBeNull();
    expect(viewFor(g.state, null).matches[id].pending.intent).toBeNull();
    expect(viewFor(g.state, inn.battingSeat).matches[id].pending.intent).toBe('attack');
    expect(g.match.waitingOn).toEqual([inn.bowlingSeat]);
    const r = g.ok({ type: 'BOWL_CHOICE', matchId: id, seat: inn.bowlingSeat, delivery: 'yorker' });
    expect(r.events[0].type).toBe('BALL');
    expect(g.match.phase).toBe('ballAnim');
    expect(g.match.deadline).toBe(g.now + ballTime(g.state.rules, g.match.innings[0].balls.at(-1)));
  });

  it('plays a whole match by hand with legal bowling and a result', () => {
    const g = toBall(toMatch());
    playOut(g);
    const m = Object.values(g.state.matches)[0];
    expect(m.innings).toHaveLength(2);
    expect(m.winner).not.toBeNull();
    expect(m.summary).toBeTruthy();
    expect(m.playerOfMatch).not.toBeNull();
    for (const inn of m.innings) {
      expect(inn.legalBalls).toBeLessThanOrEqual(30);
      for (const b of inn.bowl) expect(b.balls).toBeLessThanOrEqual(12);
      for (let over = 1; over * 6 < inn.balls.length; over++) expect(inn.balls[over * 6].bowlerId).not.toBe(inn.balls[over * 6 - 1].bowlerId);
      expect(inn.runs).toBe(inn.balls.reduce((a, b) => a + b.runs, 0));
    }
    expect(g.state.phase).toBe('finished');
    expect(g.state.awards?.champion).toBe(m.winner);
    expect(g.state.awards?.bestBuys.length).toBeGreaterThan(0);
  });

  it('falls back to rotate once the slog balls are used up', () => {
    const g = toBall(toMatch());
    const used: string[] = [];
    for (let i = 0; i < 12 && used.length < 8; i++) {
      if (g.match.phase !== 'ball') break;
      bowlBall(g, 'slog');
      used.push(g.match.innings[0].balls.at(-1)!.intent);
      g.tick();
      while (g.match.phase !== 'ball') {
        const m = g.match;
        const inn = m.innings[0];
        if (m.phase === 'overBreak') g.ok({ type: 'CONTINUE', matchId: m.id });
        else if (m.phase === 'pickBatter') g.ok({ type: 'PICK_BATTER', matchId: m.id, seat: inn.battingSeat, playerId: eligibleBatters(viewFor(g.state, 0), m.id)[0] });
        else if (m.phase === 'pickBowler') g.ok({ type: 'PICK_BOWLER', matchId: m.id, seat: inn.bowlingSeat, playerId: eligibleBowlers(viewFor(g.state, 0), m.id)[0] });
        else break;
      }
    }
    expect(used.slice(0, 6).every((x) => x === 'slog')).toBe(true);
    expect(used.slice(6).every((x) => x === 'rotate')).toBe(true);
  });

  it('decides ties by boundaries, then wickets, then seat', () => {
    const g = toBall(toMatch());
    const m = structuredClone(g.match);
    const c = { s: g.state } as never;
    const first = m.innings[0];
    const second = structuredClone(first);
    second.battingSeat = first.bowlingSeat;
    second.target = 11;
    first.runs = second.runs = 10;
    second.bat[0].fours = 2;
    m.innings.push(second);
    expect(decide(c, m).winner).toBe(second.battingSeat);
    second.bat[0].fours = 0;
    second.wickets = 1;
    expect(decide(c, m).winner).toBe(first.battingSeat);
  });

  it('allows one impact swap at a break', () => {
    const g = toBall(toMatch({}, 'classic'));
    const id = g.match.id;
    while (g.match.phase !== 'overBreak') {
      if (g.match.phase === 'ball') bowlBall(g);
      else if (g.match.phase === 'ballAnim') g.tick();
      else g.ok({ type: 'PICK_BATTER', matchId: id, seat: g.match.innings[0].battingSeat, playerId: eligibleBatters(viewFor(g.state, 0), id)[0] });
    }
    const options = impactOptions(viewFor(g.state, 0), id, 0);
    expect(options.length).toBeGreaterThan(0);
    const { outId, inIds } = options[0];
    g.ok({ type: 'IMPACT_SWAP', matchId: id, seat: 0, outId, inId: inIds[0] });
    expect(g.match.lineups[0]).toContain(inIds[0]);
    expect(impactOptions(viewFor(g.state, 0), id, 0)).toEqual([]);
    expect(g.send({ type: 'IMPACT_SWAP', matchId: id, seat: 0, outId: inIds[0], inId: outId }).error?.code).toBe('BAD_IMPACT');
  });

  it('lets an opener be swapped at the innings break', () => {
    const g = toBall(toMatch({}, 'classic'));
    const id = g.match.id;
    g.ok({ type: 'SIM_INNINGS', matchId: id });
    const seat = g.match.innings[1].battingSeat;
    const openers = [g.match.innings[1].strikerId, g.match.innings[1].nonStrikerId];
    const option = impactOptions(viewFor(g.state, seat), id, seat).find((o) => openers.includes(o.outId))!;
    g.ok({ type: 'IMPACT_SWAP', matchId: id, seat, outId: option.outId, inId: option.inIds[0] });
    const inn = g.match.innings[1];
    expect([inn.strikerId, inn.nonStrikerId]).toContain(option.inIds[0]);
    expect(inn.bat.map((b) => b.playerId)).not.toContain(option.outId);
    expect(inn.battingOrder).not.toContain(option.outId);
    g.ok({ type: 'SIM_MATCH', matchId: id });
  });

  it('waits only for the captain who has not picked yet', () => {
    const g = new Game(setup(['human', 'cpu']));
    g.until((s) => Object.keys(s.matches).length > 0);
    expect(g.match.waitingOn).toEqual([0]);
  });

  it('can simulate an innings and then the match offline', () => {
    const g = toBall(toMatch());
    const id = g.match.id;
    g.ok({ type: 'SIM_INNINGS', matchId: id });
    expect(g.match.current).toBe(1);
    expect(g.match.phase).toBe('inningsBreak');
    g.ok({ type: 'SIM_MATCH', matchId: id });
    expect(g.state.phase).toBe('finished');
  });

  it('gives slow humans a sensible choice when the live clock runs out', () => {
    const g = new Game(setup(['human', 'human']));
    g.until((s: GameState) => s.phase === 'finished');
    expect(g.state.awards).not.toBeNull();
  });

  it('lets the computer cover an away seat at once', () => {
    const g = new Game(setup(['human', 'human']));
    g.until((s) => Object.keys(s.matches).length > 0);
    g.ok({ type: 'SET_AWAY', seat: 0, away: true });
    expect(g.match.waitingOn).not.toContain(0);
    expect(g.send({ type: 'SET_LINEUP', matchId: g.match.id, seat: 0, order: [] }).error?.code).toBe('SEAT_AWAY');
    g.ok({ type: 'SET_AWAY', seat: 0, away: false });
    g.until((s) => s.phase === 'finished');
  });

  it('finishes with computers only under the relaxed clock too', () => {
    const g = new Game(setup(cpus(3), 'blitz', { clock: 'relaxed' }, { manualMatches: true }));
    g.until((s) => s.phase === 'finished');
    expect(g.state.awards?.ranking).toHaveLength(3);
  });
});

describe('matchups and odds', () => {
  it('gives each intent one delivery it beats and one that beats it', () => {
    for (const intent of INTENTS) {
      const hints = DELIVERIES.map((d) => matchupHint(intent, d));
      expect(hints.filter((h) => h === 'bat')).toHaveLength(1);
      expect(hints.filter((h) => h === 'bowl')).toHaveLength(1);
    }
    for (const d of DELIVERIES) expect(INTENTS.filter((i) => matchupHint(i, d) === 'bowl')).toHaveLength(1);
  });

  const base = { format: 'blitz', batterId: 60, bowlerId: 34, intent: 'attack', delivery: 'good', phase: 'normal', batMood: 'normal', bowlMood: 'normal', timing: null } as const;
  const share = (w: ReturnType<typeof ballWeights>, k: 'W' | '6') => w[k] / Object.values(w).reduce((a, b) => a + b, 0);

  it('rewards the matchup, skill and good timing', () => {
    expect(share(ballWeights({ ...base }), 'W')).toBeLessThan(share(ballWeights({ ...base, delivery: 'slower' }), 'W'));
    expect(share(ballWeights({ ...base, timing: 0.95 }), 'W')).toBeLessThan(share(ballWeights({ ...base }), 'W'));
    const tail = 34;
    expect(getPlayer(tail).bat).toBeLessThan(getPlayer(60).bat);
    expect(share(ballWeights({ ...base, batterId: tail }), '6')).toBeLessThan(share(ballWeights({ ...base }), '6'));
  });
});
