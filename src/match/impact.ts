import { isCpuTeam, type Ctx } from '../context.js';
import { canBowl, getPlayer, rating } from '../players.js';
import { checkXi } from '../squad/lineup.js';
import type { MatchState, Rules, Team } from '../types.js';
import { bowledOvers, canSchedule } from './bowling.js';

type View = { rules: Rules; teams: Team[] };

/** Why this swap is not allowed, or null. */
export function impactError(v: View, m: MatchState, seat: number, outId: number, inId: number): string | null {
  if (!v.rules.impactSub) return 'No impact player in this format';
  if (m.phase !== 'overBreak' && m.phase !== 'inningsBreak') return 'Only at a break';
  if (seat !== m.home && seat !== m.away) return 'Not your match';
  if (m.impactUsed[seat]) return 'Impact player already used';
  const xi = m.lineups[seat];
  if (!xi?.includes(outId)) return 'That player is not in your XI';
  if (xi.includes(inId) || !v.teams[seat].squad.some((e) => e.playerId === inId)) return 'Pick someone from your bench';
  const next = xi.map((id) => (id === outId ? inId : id));
  const check = checkXi(v.rules, next.map(getPlayer));
  if (!check.ok) return check.reason!;
  const inn = m.phase === 'overBreak' ? m.innings[m.current] : null;
  if (!inn) return null;
  if (inn.battingSeat === seat && (inn.strikerId === outId || inn.nonStrikerId === outId)) return 'That batter is at the crease';
  if (inn.bowlingSeat === seat) {
    const bowlers = next.filter((id) => canBowl(getPlayer(id)));
    const caps = bowlers.map((id) => Math.max(0, v.rules.maxOversPerBowler - bowledOvers(inn, id)));
    if (!canSchedule(caps, bowlers.indexOf(inn.lastBowlerId ?? -1), inn.maxOvers - inn.legalBalls / 6)) return 'Not enough overs left among your bowlers';
  }
  return null;
}

export function applyImpact(c: Ctx, m: MatchState, seat: number, outId: number, inId: number): void {
  const replace = (ids: number[]) => ids.map((id) => (id === outId ? inId : id));
  m.lineups[seat] = replace(m.lineups[seat]!);
  m.impactUsed[seat] = { outId, inId };
  const inn = m.innings[m.current];
  if (inn.battingSeat === seat) {
    if (m.phase === 'inningsBreak') {
      // the innings has not started, so an opener can be swapped out too
      inn.battingOrder = replace(inn.battingOrder);
      for (const line of inn.bat) if (line.playerId === outId) line.playerId = inId;
      if (inn.strikerId === outId) inn.strikerId = inId;
      if (inn.nonStrikerId === outId) inn.nonStrikerId = inId;
    } else {
      // someone who already batted keeps their line; the newcomer joins the queue
      inn.battingOrder = inn.bat.some((b) => b.playerId === outId) ? [...inn.battingOrder, inId] : replace(inn.battingOrder);
    }
  }
  c.events.push({ type: 'IMPACT_USED', matchId: m.id, seat, outId, inId });
}

/** The computer brings in a specialist for the innings ahead. */
export function cpuImpact(c: Ctx, m: MatchState): void {
  if (!c.s.rules.impactSub) return;
  const next = m.innings[m.current];
  for (const seat of [m.home, m.away]) {
    const team = c.s.teams[seat];
    if (!isCpuTeam(team)) continue;
    const xi = m.lineups[seat]!;
    const batting = seat === next.battingSeat;
    const value = (id: number) => (batting ? getPlayer(id).bat : getPlayer(id).bowl);
    const bench = team.squad.map((e) => e.playerId).filter((id) => !xi.includes(id)).sort((a, b) => value(b) - value(a));
    const outs = [...xi].sort((a, b) => rating(getPlayer(a)) + value(a) - (rating(getPlayer(b)) + value(b)));
    search: for (const inId of bench.slice(0, 3)) {
      for (const outId of outs.slice(0, 5)) {
        if (value(inId) > value(outId) + 12 && !impactError(c.s, m, seat, outId, inId)) {
          applyImpact(c, m, seat, outId, inId);
          break search;
        }
      }
    }
  }
}
