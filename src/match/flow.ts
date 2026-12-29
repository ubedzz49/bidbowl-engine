import { isCpuTeam, type Ctx } from '../context.js';
import type { MatchPhase, MatchState } from '../types.js';
import { ballTime } from '../rules.js';
import type { PhaseTable } from './phases/types.js';

export const isAuto = (c: Ctx, m: MatchState, seat: number): boolean => c.sim === m.id || isCpuTeam(c.s.teams[seat]);
export const nobodyWatching = (c: Ctx, m: MatchState): boolean => isAuto(c, m, m.home) && isAuto(c, m, m.away);

/** Refreshes who the match waits for and when the phase times out. */
export function arm(c: Ctx, m: MatchState, table: PhaseTable, fresh: boolean): void {
  const h = table[m.phase];
  m.waitingOn = h.waitingOn(c, m);
  const live = c.s.rules.clock === 'live';
  const ms = c.now + (m.phase === 'ballAnim' ? ballTime(c.s.rules, m.innings[m.current]?.balls.at(-1)) : c.s.rules.ms[h.duration]);
  let deadline: number | null;
  if (m.phase === 'ballAnim') deadline = ms;
  else if (m.phase === 'result' && m.closed) deadline = null;
  else deadline = live || (h.pause && nobodyWatching(c, m)) ? ms : null;
  if (fresh || deadline === null) m.deadline = deadline;
  else if (m.deadline === null) m.deadline = deadline;
}

/** Lets the computer seats act until the match needs a human or a timer. */
export function settle(c: Ctx, m: MatchState, table: PhaseTable): void {
  for (;;) {
    const phase = m.phase;
    const seat = table[phase].waitingOn(c, m).find((s) => isAuto(c, m, s));
    if (seat === undefined) {
      m.waitingOn = table[phase].waitingOn(c, m);
      return;
    }
    table[phase].decide(c, m, seat);
  }
}

let registry: PhaseTable;
export const registerPhases = (t: PhaseTable): void => {
  registry = t;
};

export function enter(c: Ctx, m: MatchState, phase: MatchPhase): void {
  m.phase = phase;
  arm(c, m, registry, true);
}
