import { getPlayer } from '../players.js';
import { pick, weighted, type Rng } from '../rng.js';
import type { BatIntent, BowlStyle, Delivery, FormatId, Mood, Temper, WicketKind } from '../types.js';
import { matchupHint } from './matchup.js';

type Outcome = 'W' | '0' | '1' | '2' | '3' | '4' | '6';
type Wheel = Record<Outcome, number>;

const BAT_WEAK: Wheel = { W: 7.5, '0': 17, '1': 14, '2': 6, '3': 1, '4': 3, '6': 1.2 };
const BAT_STRONG: Wheel = { W: 2, '0': 8, '1': 15, '2': 9, '3': 1, '4': 10, '6': 6.5 };
const BOWL_WEAK: Wheel = { W: 1.6, '0': 9, '1': 14, '2': 8, '3': 1, '4': 10, '6': 6 };
const BOWL_STRONG: Wheel = { W: 6.5, '0': 19, '1': 14, '2': 5.5, '3': 0.5, '4': 3.5, '6': 1.4 };

/** pace of scoring per format: shorter games are played harder */
const FORMAT: Record<FormatId, { boundary: number; wicket: number }> = {
  blitz: { boundary: 1.05, wicket: 0.95 },
  classic: { boundary: 0.92, wicket: 0.82 },
  marathon: { boundary: 0.72, wicket: 0.62 },
};

interface Mod { W: number; dot: number; run: number; four: number; six: number }
const INTENT: Record<BatIntent, Mod> = {
  defend: { W: 0.35, dot: 1.5, run: 0.85, four: 0.35, six: 0.1 },
  rotate: { W: 0.6, dot: 0.65, run: 1.6, four: 0.85, six: 0.5 },
  attack: { W: 1.3, dot: 0.95, run: 0.85, four: 1.3, six: 1.25 },
  slog: { W: 1.75, dot: 1.05, run: 0.55, four: 1.3, six: 2.4 },
};
const DELIVERY: Record<Delivery, Mod> = {
  good: { W: 1, dot: 1.05, run: 1, four: 0.95, six: 0.95 },
  yorker: { W: 1.1, dot: 1.1, run: 1.05, four: 0.9, six: 0.75 },
  bouncer: { W: 1, dot: 1.1, run: 0.9, four: 1, six: 1.15 },
  slower: { W: 1.05, dot: 1, run: 1, four: 0.95, six: 1.05 },
};
const EDGE = {
  bat: { W: 0.55, dot: 0.75, run: 1.05, four: 1.4, six: 1.4 },
  bowl: { W: 1.6, dot: 1.3, run: 0.95, four: 0.65, six: 0.6 },
  even: { W: 1, dot: 1, run: 1, four: 1, six: 1 },
};

export function thrives(temper: Temper, mood: Mood): boolean {
  if (temper === 'ice') return true;
  if (temper === 'flow') return mood === 'good' || mood === 'confident';
  if (temper === 'steady') return mood === 'normal' || mood === 'good' || mood === 'tense';
  return mood === 'tense' || mood === 'stressful';
}

const skill = (power: number): number => Math.max(-0.25, Math.min(1.3, (power - 48) / 43));

export interface BallInput {
  format: FormatId;
  batterId: number;
  bowlerId: number;
  intent: BatIntent;
  delivery: Delivery;
  phase: 'powerplay' | 'normal' | 'death';
  batMood: Mood;
  bowlMood: Mood;
  timing: number | null;
  chasing?: boolean;
}

export function ballWeights(input: BallInput): Wheel {
  const batter = getPlayer(input.batterId);
  const bowler = getPlayer(input.bowlerId);
  const tb = skill(batter.bat);
  const tw = skill(bowler.bowl);
  const mods: Mod[] = [INTENT[input.intent], DELIVERY[input.delivery], EDGE[matchupHint(input.intent, input.delivery)]];
  const scale = FORMAT[input.format];
  mods.push({ W: scale.wicket, dot: 1, run: 1, four: scale.boundary, six: scale.boundary });
  if (input.phase === 'powerplay') mods.push({ W: 0.85, dot: 1, run: 0.95, four: 1.15, six: 1.1 });
  if (input.phase === 'death') mods.push({ W: 1.2, dot: 0.9, run: 1, four: 1.15, six: 1.25 });
  const flair = (temper: Temper) => (temper === 'ice' ? 0.5 : 1);
  if (thrives(batter.batTemper, input.batMood)) {
    const k = flair(batter.batTemper);
    mods.push({ W: 1 - 0.18 * k, dot: 1 - 0.08 * k, run: 1, four: 1 + 0.12 * k, six: 1 + 0.12 * k });
  }
  if (thrives(bowler.bowlTemper, input.bowlMood)) {
    const k = flair(bowler.bowlTemper);
    mods.push({ W: 1 + 0.15 * k, dot: 1 + 0.08 * k, run: 1, four: 1 - 0.12 * k, six: 1 - 0.12 * k });
  }
  if (input.chasing) mods.push({ W: 1.07, dot: 1.02, run: 1, four: 0.98, six: 0.98 });
  if (input.timing !== null) {
    const d = input.timing - 0.5;
    mods.push({ W: 1 - 0.3 * d, dot: 1 - 0.1 * d, run: 1, four: 1 + 0.16 * d, six: 1 + 0.18 * d });
  }
  const out = {} as Wheel;
  for (const k of ['W', '0', '1', '2', '3', '4', '6'] as const) {
    const base = (BAT_WEAK[k] * (1 - tb) + BAT_STRONG[k] * tb + BOWL_WEAK[k] * (1 - tw) + BOWL_STRONG[k] * tw) / 2;
    const key: keyof Mod = k === 'W' ? 'W' : k === '0' ? 'dot' : k === '4' ? 'four' : k === '6' ? 'six' : 'run';
    out[k] = mods.reduce((v, m) => v * m[key], Math.max(0.1, base));
  }
  return out;
}

function wicketKind(rng: Rng, delivery: Delivery, intent: BatIntent, style: BowlStyle | null): WicketKind {
  const w: Record<WicketKind, number> = { bowled: 25, caught: 50, lbw: 15, stumped: style === 'spin' ? 8 : 0, runout: intent === 'rotate' ? 12 : 4 };
  if (delivery === 'yorker') { w.bowled += 30; w.lbw += 15; w.caught -= 25; }
  if (delivery === 'bouncer') { w.caught += 30; w.bowled = 3; w.lbw = 0; }
  if (delivery === 'slower') { w.caught += 15; w.stumped *= 2; }
  return weighted(rng, w);
}

export function rollBall(rng: Rng, input: BallInput) {
  const outcome = weighted(rng, ballWeights(input));
  const wicket = outcome === 'W' ? wicketKind(rng, input.delivery, input.intent, getPlayer(input.bowlerId).bowlStyle) : null;
  const runs = outcome === 'W' ? 0 : Number(outcome);
  const straight = wicket === 'bowled' || wicket === 'lbw' || wicket === 'stumped';
  const angle = straight ? pick(rng, [160, 180, 200]) : Math.floor(rng() * 360);
  const base = runs === 6 ? 0.85 : runs === 4 ? 0.7 : runs > 0 ? 0.35 : wicket === 'caught' ? 0.5 : 0.05;
  return { runs, wicket, angle, power: Math.round(Math.min(1, base + rng() * 0.15) * 100) / 100 };
}
