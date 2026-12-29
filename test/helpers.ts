import {
  createGame, nextWakeAt, rulesFor, step, TEAM_COLORS, TEAM_EMBLEMS,
  type Command, type Control, type FormatId, type GameSetup, type GameState, type Rules,
} from '../src/index.js';

export function setup(controls: Control[], format: FormatId = 'blitz', rules: Partial<Rules> = {}, extra: Partial<GameSetup> = {}): GameSetup {
  return {
    seed: 7, now: 1000, manualMatches: false, rules: rulesFor(format, rules),
    seats: controls.map((control, i) => ({ name: `Side ${i + 1}`, color: TEAM_COLORS[i], emblem: TEAM_EMBLEMS[i], control })),
    ...extra,
  };
}

export class Game {
  state: GameState;
  now: number;
  constructor(s: GameSetup) {
    this.state = createGame(s);
    this.now = s.now;
  }
  send(cmd: Command, at = this.now) {
    const r = step(this.state, cmd, at);
    this.state = r.state;
    return r;
  }
  ok(cmd: Command) {
    const r = this.send(cmd);
    if (r.error) throw new Error(`${cmd.type}: ${r.error.code} ${r.error.message}`);
    return r;
  }
  tick() {
    const at = nextWakeAt(this.state);
    if (at === null) throw new Error(`nothing to wake for in ${this.state.phase}`);
    this.now = Math.max(this.now, at);
    return this.ok({ type: 'TICK' });
  }
  until(done: (s: GameState) => boolean, limit = 100000) {
    for (let i = 0; i < limit && !done(this.state); i++) this.tick();
    if (!done(this.state)) throw new Error('condition never met');
    return this;
  }
  get match() {
    return Object.values(this.state.matches).find((m) => !m.closed)!;
  }
}

export const cpus = (n: number): Control[] => Array<Control>(n).fill('cpu');
