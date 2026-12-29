import type { Ctx } from '../context.js';
import { ensure, fail } from '../errors.js';
import type { Command, Fixture, MatchState } from '../types.js';
import { arm, enter, registerPhases, settle } from './flow.js';
import { applyImpact, impactError } from './impact.js';
import { ball, ballAnim, inningsBreak, overBreak, pickBatter, pickBowler, result } from './phases/play.js';
import { lineup, toss } from './phases/setup.js';
import type { PhaseTable } from './phases/types.js';

const PHASES: PhaseTable = { lineup, toss, pickBowler, pickBatter, ball, ballAnim, overBreak, inningsBreak, result };
registerPhases(PHASES);

export function createMatch(c: Ctx, f: Fixture): MatchState {
  const m: MatchState = {
    id: f.id, home: f.home!, away: f.away!, phase: 'lineup', deadline: null, waitingOn: [],
    lineups: { [f.home!]: null, [f.away!]: null }, tossWinner: null, tossChoice: null, innings: [], current: 0,
    pending: { intent: null, delivery: null, timing: null }, lastIntent: {}, lastDelivery: {},
    impactUsed: { [f.home!]: null, [f.away!]: null }, rainNote: null, winner: null, summary: null, playerOfMatch: null,
  };
  c.events.push({ type: 'MATCH_STARTED', matchId: m.id });
  enter(c, m, 'lineup');
  settle(c, m, PHASES);
  return m;
}

export function matchCommand(c: Ctx, m: MatchState, cmd: Command): void {
  if (cmd.type === 'IMPACT_SWAP') {
    const why = impactError(c.s, m, cmd.seat, cmd.outId, cmd.inId);
    ensure(!why, 'BAD_IMPACT', why ?? '');
    applyImpact(c, m, cmd.seat, cmd.outId, cmd.inId);
    return;
  }
  if (cmd.type === 'CONTINUE') {
    const breaks = m.phase === 'overBreak' || m.phase === 'inningsBreak' || m.phase === 'result';
    ensure(breaks && !m.closed, 'WRONG_PHASE', 'Nothing to continue');
    ensure(c.s.rules.clock === 'relaxed', 'NOT_ALLOWED', 'Online breaks run on the clock');
    PHASES[m.phase].timeout(c, m);
  } else {
    const handler = PHASES[m.phase];
    if (!handler.command) fail('WRONG_PHASE', 'Not now');
    handler.command(c, m, cmd);
  }
  settle(c, m, PHASES);
}

export function tickMatch(c: Ctx, m: MatchState): void {
  PHASES[m.phase].timeout(c, m);
  settle(c, m, PHASES);
}

/** A seat was taken over by the computer or handed back. */
export function matchSeatChanged(c: Ctx, m: MatchState): void {
  settle(c, m, PHASES);
  arm(c, m, PHASES, false);
}

/** Plays on with the computer on both sides until the match, or just this innings, is over. */
export function simulate(c: Ctx, m: MatchState, inningsOnly: boolean): void {
  c.sim = m.id;
  const start = m.current;
  const done = () => m.closed || (inningsOnly && (m.current !== start || m.phase === 'result'));
  settle(c, m, PHASES);
  while (!done()) {
    PHASES[m.phase].timeout(c, m);
    if (!done()) settle(c, m, PHASES);
  }
  c.sim = null;
  arm(c, m, PHASES, true);
}
