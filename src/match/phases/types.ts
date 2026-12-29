import type { Ctx } from '../../context.js';
import type { Command, MatchPhase, MatchState } from '../../types.js';

/** State pattern: one handler per match phase. */
export interface PhaseHandler {
  /** seats whose decision the phase still needs */
  waitingOn(c: Ctx, m: MatchState): number[];
  /** make the computer's decision for one seat */
  decide(c: Ctx, m: MatchState, seat: number): void;
  /** deadline passed: choose for a slow human, or move on */
  timeout(c: Ctx, m: MatchState): void;
  command?(c: Ctx, m: MatchState, cmd: Command): void;
  /** how long the phase lasts under the live clock */
  duration: keyof Ctx['s']['rules']['ms'];
  /** a screen to watch rather than a question */
  pause?: boolean;
}

export type PhaseTable = Record<MatchPhase, PhaseHandler>;
