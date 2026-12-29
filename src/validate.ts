/** Commands arrive from the network: check shapes before any rule looks at them. */
import { ensure } from './errors.js';
import type { Command, GameState } from './types.js';

type Kind = 'seat' | 'int' | 'str' | 'bool' | 'ints';
const SHAPES: Record<Command['type'], Record<string, Kind>> = {
  BID: { seat: 'seat', amount: 'int' },
  PASS: { seat: 'seat' },
  AUTO_AUCTION: {},
  READY: { seat: 'seat' },
  START_MATCH: { matchId: 'str' },
  SIM_MATCH: { matchId: 'str' },
  SET_LINEUP: { matchId: 'str', seat: 'seat', order: 'ints' },
  TOSS_CHOICE: { matchId: 'str', seat: 'seat', choice: 'str' },
  PICK_BOWLER: { matchId: 'str', seat: 'seat', playerId: 'int' },
  PICK_BATTER: { matchId: 'str', seat: 'seat', playerId: 'int' },
  BAT_CHOICE: { matchId: 'str', seat: 'seat', intent: 'str' },
  BOWL_CHOICE: { matchId: 'str', seat: 'seat', delivery: 'str' },
  IMPACT_SWAP: { matchId: 'str', seat: 'seat', outId: 'int', inId: 'int' },
  CONTINUE: { matchId: 'str' },
  SIM_INNINGS: { matchId: 'str' },
  SET_AWAY: { seat: 'seat', away: 'bool' },
  TICK: {},
};

/** Returns the command rebuilt from its known fields only, so stray keys never reach the rules. */
export function checkShape(s: GameState, cmd: unknown): Command {
  ensure(typeof cmd === 'object' && cmd !== null, 'BAD_COMMAND', 'Not a command');
  const c = cmd as Record<string, unknown>;
  ensure(typeof c.type === 'string' && Object.hasOwn(SHAPES, c.type), 'UNKNOWN_COMMAND', 'Unknown command');
  const clean: Record<string, unknown> = { type: c.type };
  for (const [key, kind] of Object.entries(SHAPES[c.type as Command['type']])) {
    const v = c[key];
    const ok =
      kind === 'seat' ? Number.isInteger(v) && (v as number) >= 0 && (v as number) < s.teams.length
      : kind === 'int' ? Number.isSafeInteger(v)
      : kind === 'str' ? typeof v === 'string'
      : kind === 'bool' ? typeof v === 'boolean'
      : Array.isArray(v) && v.length <= 32 && v.every((x) => Number.isSafeInteger(x));
    ensure(ok, 'BAD_COMMAND', `Bad ${key}`);
    clean[key] = v;
  }
  if (c.type === 'BAT_CHOICE' && c.timing !== undefined) clean.timing = c.timing;
  return clean as Command;
}
