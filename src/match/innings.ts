import type { Ctx } from '../context.js';
import type { BallResult, BatIntent, Delivery, Innings, MatchState } from '../types.js';
import { battingMood, fieldingMood } from './mood.js';
import { rollBall } from './odds.js';
import { matchupHint } from './matchup.js';

export const quota = (maxOvers: number): number => Math.floor((maxOvers * 6) / 5);
export const currentInnings = (m: MatchState): Innings => m.innings[m.current];

export function newInnings(battingSeat: number, bowlingSeat: number, order: number[], maxOvers: number, target: number | null): Innings {
  const inn: Innings = {
    battingSeat, bowlingSeat, runs: 0, wickets: 0, legalBalls: 0, maxOvers, target,
    strikerId: order[0], nonStrikerId: order[1], bowlerId: null, lastBowlerId: null,
    battingOrder: [...order], bat: [], bowl: [], balls: [],
    slogLeft: quota(maxOvers), defendLeft: quota(maxOvers), batMood: 'normal', bowlMood: 'normal', done: false,
  };
  addBatter(inn, order[0]);
  addBatter(inn, order[1]);
  return inn;
}

export function addBatter(inn: Innings, playerId: number): void {
  inn.bat.push({ playerId, runs: 0, balls: 0, fours: 0, sixes: 0, out: null, bowlerId: null });
}

export const waitingBatters = (inn: Innings): number[] => inn.battingOrder.filter((id) => !inn.bat.some((b) => b.playerId === id));

export const inningsOver = (xiSize: number, inn: Innings): boolean =>
  inn.wickets >= xiSize - 1 || inn.legalBalls >= inn.maxOvers * 6 || (inn.target !== null && inn.runs >= inn.target);

function swapStrike(inn: Innings): void {
  [inn.strikerId, inn.nonStrikerId] = [inn.nonStrikerId, inn.strikerId];
}

export function playBall(c: Ctx, m: MatchState, intent: BatIntent, delivery: Delivery, timing: number | null): BallResult {
  const inn = currentInnings(m);
  const rules = c.s.rules;
  if ((intent === 'slog' && inn.slogLeft <= 0) || (intent === 'defend' && inn.defendLeft <= 0)) intent = 'rotate';
  if (intent === 'slog') inn.slogLeft--;
  if (intent === 'defend') inn.defendLeft--;

  const over = Math.floor(inn.legalBalls / 6);
  const strikerId = inn.strikerId!;
  const bowlerId = inn.bowlerId!;
  const nonStrikerId = inn.nonStrikerId;
  const r = rollBall(c.rng, {
    format: rules.format, chasing: inn.target !== null, batterId: strikerId, bowlerId, intent, delivery, timing,
    phase: over < rules.powerplayOvers ? 'powerplay' : over + 1 >= rules.deathFromOver ? 'death' : 'normal',
    batMood: inn.batMood, bowlMood: inn.bowlMood,
  });

  const bat = inn.bat.find((b) => b.playerId === strikerId)!;
  let bowl = inn.bowl.find((b) => b.playerId === bowlerId);
  if (!bowl) inn.bowl.push((bowl = { playerId: bowlerId, balls: 0, runs: 0, wickets: 0, dots: 0 }));
  inn.legalBalls++;
  inn.runs += r.runs;
  bat.balls++;
  bat.runs += r.runs;
  if (r.runs === 4) bat.fours++;
  if (r.runs === 6) bat.sixes++;
  bowl.balls++;
  bowl.runs += r.runs;
  if (!r.runs && !r.wicket) bowl.dots++;
  if (r.wicket) {
    inn.wickets++;
    bat.out = r.wicket;
    if (r.wicket !== 'runout') {
      bat.bowlerId = bowlerId;
      bowl.wickets++;
    }
    inn.strikerId = null;
  } else if (r.runs % 2 === 1) swapStrike(inn);

  const ball: BallResult = {
    n: inn.balls.length + 1, over, ballInOver: ((inn.legalBalls - 1) % 6) + 1,
    strikerId, nonStrikerId, bowlerId, intent, delivery, ...r,
    edge: matchupHint(intent, delivery), total: inn.runs, wickets: inn.wickets,
  };
  inn.balls.push(ball);
  inn.batMood = battingMood(inn);
  inn.bowlMood = fieldingMood(inn);
  c.events.push({ type: 'BALL', matchId: m.id, ball });

  if (inn.legalBalls % 6 === 0) {
    const inOver = inn.balls.slice(-6);
    c.events.push({
      type: 'OVER_ENDED', matchId: m.id, over,
      runs: inOver.reduce((s, b) => s + b.runs, 0), wickets: inOver.filter((b) => b.wicket).length,
    });
    inn.lastBowlerId = bowlerId;
    inn.bowlerId = null;
    swapStrike(inn);
  }
  return ball;
}
