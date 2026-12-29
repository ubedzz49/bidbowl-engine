import type { Rng } from './rng.js';
import type { GameEvent, GameState, Team } from './types.js';

/** A mutable draft of the state plus everything one step needs. */
export interface Ctx {
  s: GameState;
  now: number;
  rng: Rng;
  events: GameEvent[];
  /** match being fast-forwarded: every seat in it is played by the computer */
  sim: string | null;
}

export const isCpuTeam = (t: Team): boolean => t.control === 'cpu' || t.away;
export const hasHumans = (s: { teams: Team[] }): boolean => s.teams.some((t) => t.control === 'human');
