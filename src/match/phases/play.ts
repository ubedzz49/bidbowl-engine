import type { Ctx } from '../../context.js';
import { ensure } from '../../errors.js';
import type { MatchState } from '../../types.js';
import { bowlerChoices } from '../bowling.js';
import { chooseBatter, chooseBowler, chooseDelivery, chooseIntent } from '../cpuBrain.js';
import { enter } from '../flow.js';
import { cpuImpact } from '../impact.js';
import { addBatter, currentInnings, inningsOver, newInnings, playBall, waitingBatters } from '../innings.js';
import { DELIVERIES, INTENTS } from '../matchup.js';
import { maybeRain } from '../rain.js';
import { decide as decideResult } from '../result.js';
import { playerOfMatch } from '../stats.js';
import type { PhaseHandler } from './types.js';

const choices = (c: Ctx, m: MatchState) => {
  const inn = currentInnings(m);
  return bowlerChoices(c.s.rules, inn, m.lineups[inn.bowlingSeat]!);
};

function sendIn(c: Ctx, m: MatchState, playerId: number): void {
  const inn = currentInnings(m);
  addBatter(inn, playerId);
  if (inn.strikerId === null) inn.strikerId = playerId;
  else inn.nonStrikerId = playerId;
  c.events.push({ type: 'BATTER_IN', matchId: m.id, playerId });
}

/** Moves to whatever the innings needs next: a batter, a bowler or a ball. */
export function nextDelivery(c: Ctx, m: MatchState): void {
  const inn = currentInnings(m);
  if (inningsOver(c.s.rules.xiSize, inn)) return endInnings(c, m);
  if (inn.strikerId === null || inn.nonStrikerId === null) {
    const waiting = waitingBatters(inn);
    if (waiting.length > 1) return enter(c, m, 'pickBatter');
    sendIn(c, m, waiting[0]);
  }
  if (inn.bowlerId === null) return enter(c, m, 'pickBowler');
  m.pending = { intent: null, delivery: null, timing: null };
  enter(c, m, 'ball');
}

function endInnings(c: Ctx, m: MatchState): void {
  const inn = currentInnings(m);
  inn.done = true;
  c.events.push({ type: 'INNINGS_ENDED', matchId: m.id, runs: inn.runs, wickets: inn.wickets });
  if (m.current === 0) {
    m.innings.push(newInnings(inn.bowlingSeat, inn.battingSeat, m.lineups[inn.bowlingSeat]!, inn.maxOvers, inn.runs + 1));
    m.current = 1;
    enter(c, m, 'inningsBreak');
    cpuImpact(c, m);
    return;
  }
  const { winner, summary } = decideResult(c, m);
  m.winner = winner;
  m.summary = summary;
  m.playerOfMatch = playerOfMatch(m, winner);
  c.events.push({ type: 'MATCH_ENDED', matchId: m.id, winner, summary });
  enter(c, m, 'result');
}

export const pickBowler: PhaseHandler = {
  duration: 'pick',
  waitingOn: (_c, m) => [currentInnings(m).bowlingSeat],
  decide(c, m) {
    this.timeout(c, m);
  },
  timeout(c, m) {
    bowl(c, m, chooseBowler(c.rng, choices(c, m), currentInnings(m), c.s.rules.maxOversPerBowler));
  },
  command(c, m, cmd) {
    ensure(cmd.type === 'PICK_BOWLER', 'WRONG_PHASE', 'Choose a bowler');
    ensure(cmd.seat === currentInnings(m).bowlingSeat, 'NOT_YOUR_TURN', 'You are batting');
    ensure(choices(c, m).includes(cmd.playerId), 'BAD_BOWLER', 'That player cannot bowl this over');
    bowl(c, m, cmd.playerId);
  },
};

function bowl(c: Ctx, m: MatchState, playerId: number): void {
  currentInnings(m).bowlerId = playerId;
  c.events.push({ type: 'BOWLER_PICKED', matchId: m.id, playerId });
  nextDelivery(c, m);
}

export const pickBatter: PhaseHandler = {
  duration: 'pick',
  waitingOn: (_c, m) => [currentInnings(m).battingSeat],
  decide(c, m) {
    sendIn(c, m, chooseBatter(waitingBatters(currentInnings(m)), currentInnings(m)));
    nextDelivery(c, m);
  },
  timeout(c, m) {
    sendIn(c, m, waitingBatters(currentInnings(m))[0]);
    nextDelivery(c, m);
  },
  command(c, m, cmd) {
    ensure(cmd.type === 'PICK_BATTER', 'WRONG_PHASE', 'Choose the next batter');
    ensure(cmd.seat === currentInnings(m).battingSeat, 'NOT_YOUR_TURN', 'You are bowling');
    ensure(waitingBatters(currentInnings(m)).includes(cmd.playerId), 'BAD_BATTER', 'That player cannot come in');
    sendIn(c, m, cmd.playerId);
    nextDelivery(c, m);
  },
};

function resolveIfReady(c: Ctx, m: MatchState): void {
  const { intent, delivery, timing } = m.pending;
  if (intent === null || delivery === null) {
    m.waitingOn = ball.waitingOn(c, m);
    return;
  }
  const inn = currentInnings(m);
  m.lastIntent[inn.battingSeat] = intent;
  m.lastDelivery[inn.bowlingSeat] = delivery;
  playBall(c, m, intent, delivery, timing);
  m.pending = { intent: null, delivery: null, timing: null };
  enter(c, m, 'ballAnim');
}

export const ball: PhaseHandler = {
  duration: 'ball',
  waitingOn(_c, m) {
    const inn = currentInnings(m);
    const out: number[] = [];
    if (m.pending.intent === null) out.push(inn.battingSeat);
    if (m.pending.delivery === null) out.push(inn.bowlingSeat);
    return out;
  },
  decide(c, m, seat) {
    const inn = currentInnings(m);
    if (seat === inn.battingSeat) m.pending.intent = chooseIntent(c.rng, c.s.rules, inn);
    else m.pending.delivery = chooseDelivery(c.rng, c.s.rules, inn);
    resolveIfReady(c, m);
  },
  timeout(c, m) {
    const inn = currentInnings(m);
    m.pending.intent ??= m.lastIntent[inn.battingSeat] ?? 'rotate';
    m.pending.delivery ??= m.lastDelivery[inn.bowlingSeat] ?? 'good';
    resolveIfReady(c, m);
  },
  command(c, m, cmd) {
    const inn = currentInnings(m);
    if (cmd.type === 'BAT_CHOICE') {
      ensure(cmd.seat === inn.battingSeat, 'NOT_YOUR_TURN', 'You are bowling');
      ensure(m.pending.intent === null, 'ALREADY_CHOSEN', 'Choice already made');
      ensure(INTENTS.includes(cmd.intent), 'BAD_CHOICE', 'Unknown intent');
      const t = cmd.timing;
      ensure(t === undefined || (typeof t === 'number' && t >= 0 && t <= 1), 'BAD_TIMING', 'Timing must be between 0 and 1');
      m.pending.intent = cmd.intent;
      m.pending.timing = t ?? null;
    } else {
      ensure(cmd.type === 'BOWL_CHOICE', 'WRONG_PHASE', 'A ball is about to be bowled');
      ensure(cmd.seat === inn.bowlingSeat, 'NOT_YOUR_TURN', 'You are batting');
      ensure(m.pending.delivery === null, 'ALREADY_CHOSEN', 'Choice already made');
      ensure(DELIVERIES.includes(cmd.delivery), 'BAD_CHOICE', 'Unknown delivery');
      m.pending.delivery = cmd.delivery;
    }
    resolveIfReady(c, m);
  },
};

const watch = { waitingOn: () => [], decide: () => {}, pause: true } as const;

export const ballAnim: PhaseHandler = {
  ...watch,
  duration: 'ballAnim',
  timeout(c, m) {
    const inn = currentInnings(m);
    const overJustEnded = inn.legalBalls > 0 && inn.legalBalls % 6 === 0;
    if (overJustEnded && !inningsOver(c.s.rules.xiSize, inn)) {
      enter(c, m, 'overBreak');
      maybeRain(c, m);
    } else nextDelivery(c, m);
  },
};

export const overBreak: PhaseHandler = { ...watch, duration: 'overBreak', timeout: nextDelivery };
export const inningsBreak: PhaseHandler = { ...watch, duration: 'inningsBreak', timeout: (c, m) => enter(c, m, 'pickBowler') };
export const result: PhaseHandler = {
  ...watch,
  duration: 'matchResult',
  timeout(_c, m) {
    m.closed = true;
    m.deadline = null;
  },
};
