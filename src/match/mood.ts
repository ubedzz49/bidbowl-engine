import type { Innings, Mood } from '../types.js';

export function battingMood(inn: Innings): Mood {
  const rr = inn.legalBalls ? (inn.runs / inn.legalBalls) * 6 : 0;
  const w = inn.wickets;
  const half = inn.battingOrder.length / 2;
  const late = inn.legalBalls >= inn.maxOvers * 3.6;
  if (inn.target !== null) {
    const need = Math.max(0, inn.target - inn.runs);
    const left = Math.max(1, inn.maxOvers * 6 - inn.legalBalls);
    const rrr = (need / left) * 6;
    if (w >= half + 2 || rrr >= 14) return 'stressful';
    if (rrr >= 11 || (need <= 24 && left <= 18 && need > 12)) return 'tense';
    if (need <= 12) return 'confident';
    return rrr <= 8 && w <= half / 2 + 1 ? 'good' : 'normal';
  }
  if (w >= half + 1 && late) return 'stressful';
  if (w >= half - 1 && rr < 7) return 'tense';
  if (rr >= 10 && w <= 2) return 'confident';
  return rr >= 8.5 && w <= 3 ? 'good' : 'normal';
}

export function fieldingMood(inn: Innings): Mood {
  const rr = inn.legalBalls ? (inn.runs / inn.legalBalls) * 6 : 0;
  const w = inn.wickets;
  if (w >= 4 && rr <= 7.5) return 'confident';
  if (w >= 2 && rr <= 8.5) return 'good';
  if (w <= 1 && rr >= 11 && inn.legalBalls >= inn.maxOvers * 3) return 'stressful';
  return rr >= 11 ? 'tense' : 'normal';
}
