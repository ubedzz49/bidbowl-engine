/** How the computer plays. Mixed strategies, so it cannot be read with certainty. */
import { getPlayer, rating } from '../players.js';
import { weighted, type Rng } from '../rng.js';
import type { BatIntent, Delivery, Innings, Rules } from '../types.js';

export function chooseIntent(rng: Rng, rules: Rules, inn: Innings): BatIntent {
  const left = Math.max(1, inn.maxOvers * 6 - inn.legalBalls);
  const batter = getPlayer(inn.strikerId!);
  const tail = batter.bat < 45;
  const wicketsLeft = rules.xiSize - 1 - inn.wickets;
  const w: Record<BatIntent, number> = { defend: 8, rotate: 36, attack: 42, slog: 14 };
  const over = Math.floor(inn.legalBalls / 6);
  if (rules.format === 'blitz') { w.attack += 14; w.slog += 8; w.defend = 4; }
  if (rules.format === 'marathon') { w.rotate += 22; w.slog = 7; }
  if (over < rules.powerplayOvers) w.attack += 12;
  if (over + 1 >= rules.deathFromOver) { w.slog += 25; w.defend = 2; }
  if (inn.target !== null) {
    const rrr = ((inn.target - inn.runs) / left) * 6;
    if (rrr > 11) { w.slog += 30; w.attack += 15; w.defend = 1; w.rotate -= 15; }
    else if (rrr < 6) { w.rotate += 30; w.defend += 8; w.slog = 3; }
  }
  if (wicketsLeft <= 2 && left > 12) { w.defend += 22; w.rotate += 15; w.slog *= 0.4; }
  if (tail) { w.rotate += 20; w.defend += 10; }
  if (inn.slogLeft <= 0) w.slog = 0;
  if (inn.defendLeft <= 0) w.defend = 0;
  return weighted(rng, w);
}

export function chooseDelivery(rng: Rng, rules: Rules, inn: Innings): Delivery {
  const over = Math.floor(inn.legalBalls / 6);
  const w: Record<Delivery, number> = { good: 34, yorker: 24, bouncer: 20, slower: 22 };
  if (over + 1 >= rules.deathFromOver) { w.yorker += 16; w.slower += 8; w.good -= 14; }
  if (over < rules.powerplayOvers) { w.good += 10; w.bouncer += 4; }
  // lean against what this batting side has been doing lately, never fully
  const recent = inn.balls.slice(-6);
  const attacks = recent.filter((b) => b.intent === 'attack').length;
  const slogs = recent.filter((b) => b.intent === 'slog').length;
  const rotates = recent.filter((b) => b.intent === 'rotate').length;
  const defends = recent.filter((b) => b.intent === 'defend').length;
  w.yorker += defends * 6;
  w.slower += attacks * 7;
  w.good += slogs * 8;
  w.bouncer += rotates * 6;
  if (getPlayer(inn.bowlerId!).bowlStyle === 'spin') { w.slower += 10; w.bouncer -= 8; }
  return weighted(rng, w);
}

export function chooseBowler(rng: Rng, choices: number[], inn: Innings, maxOvers: number): number {
  const death = inn.legalBalls / 6 >= inn.maxOvers - 2;
  const score = (id: number) => {
    const line = inn.bowl.find((b) => b.playerId === id);
    const econ = line && line.balls ? (line.runs / line.balls) * 6 : 8;
    const saved = death ? 0 : ((line?.balls ?? 0) / 6 >= maxOvers - 1 && getPlayer(id).bowl > 85 ? 8 : 0);
    return getPlayer(id).bowl + (line?.wickets ?? 0) * 3 - econ - saved + rng() * 10;
  };
  return choices.map((id) => ({ id, s: score(id) })).sort((a, b) => b.s - a.s)[0].id;
}

export function chooseBatter(choices: number[], inn: Innings): number {
  const late = inn.legalBalls >= inn.maxOvers * 4;
  // in the closing overs the biggest hitter jumps the queue
  return late ? choices.reduce((a, b) => (getPlayer(b).bat > getPlayer(a).bat ? b : a)) : choices[0];
}

/** true when batting first suits this side: a deeper bowling attack likes defending */
export function chooseToss(rng: Rng, xi: number[]): 'bat' | 'bowl' {
  const bowl = xi.map((id) => getPlayer(id)).filter((p) => p.role !== 'BAT' && p.role !== 'WK').reduce((s, p, _, a) => s + rating(p) / a.length, 0);
  return rng() < (bowl > 82 ? 0.6 : 0.45) ? 'bat' : 'bowl';
}
