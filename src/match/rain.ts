import type { Ctx } from '../context.js';
import { intBetween } from '../rng.js';
import type { MatchState } from '../types.js';
import { quota } from './innings.js';

const CHANCE_PER_BREAK = 0.0028;

/** A simplified DLS: overs come off, and a chase gets a target scaled a little kinder than pro rata. */
export function maybeRain(c: Ctx, m: MatchState): void {
  if (!c.s.rules.rain || m.rainNote || c.rng() >= CHANCE_PER_BREAK) return;
  const inn = m.innings[m.current];
  const bowled = inn.legalBalls / 6;
  const lost = Math.min(intBetween(c.rng, 1, 4), inn.maxOvers - Math.max(5, bowled + 2));
  if (lost <= 0) return;
  const before = inn.maxOvers;
  const usedSlog = quota(before) - inn.slogLeft;
  const usedDefend = quota(before) - inn.defendLeft;
  inn.maxOvers = before - lost;
  inn.slogLeft = Math.max(0, quota(inn.maxOvers) - usedSlog);
  inn.defendLeft = Math.max(0, quota(inn.maxOvers) - usedDefend);
  if (inn.target !== null) {
    inn.target = Math.max(inn.runs + 1, Math.ceil((inn.target - 1) * (inn.maxOvers / before) ** 0.85) + 1);
  }
  m.rainNote = `Rain: ${lost} over(s) lost, ${inn.maxOvers} overs a side${inn.target !== null ? `, new target ${inn.target}` : ''}`;
  c.events.push({ type: 'RAIN', matchId: m.id, oversLost: lost, newTarget: inn.target });
}
