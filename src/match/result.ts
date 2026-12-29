import type { Ctx } from '../context.js';
import type { Innings, MatchState } from '../types.js';

const boundaries = (inn: Innings) => inn.bat.reduce((s, b) => s + b.fours + b.sixes, 0);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function decide(c: Ctx, m: MatchState): { winner: number; summary: string } {
  const [first, second] = m.innings;
  const name = (seat: number) => c.s.teams[seat].name;
  const target = second.target!;
  if (second.runs >= target) {
    const left = c.s.rules.xiSize - 1 - second.wickets;
    return { winner: second.battingSeat, summary: `${name(second.battingSeat)} won by ${plural(left, 'wicket')}` };
  }
  if (second.runs < target - 1) {
    return { winner: first.battingSeat, summary: `${name(first.battingSeat)} won by ${plural(target - 1 - second.runs, 'run')}` };
  }
  let diff = boundaries(first) - boundaries(second);
  let how = 'more boundaries';
  if (!diff) { diff = second.wickets - first.wickets; how = 'fewer wickets lost'; }
  if (!diff) { diff = second.battingSeat - first.battingSeat; how = 'the higher seat'; }
  const winner = diff > 0 ? first.battingSeat : second.battingSeat;
  return { winner, summary: `Scores level, ${name(winner)} won on ${how}` };
}
