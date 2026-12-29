/**
 * The contract between the engine, the game server and every client.
 * State only ever stores player ids; look players up with getPlayer(id).
 * All times are epoch milliseconds supplied by the caller: the engine never reads a clock.
 * Money is in lakhs (100 lakh = 1 crore).
 */

export type Role = 'BAT' | 'WK' | 'AR' | 'BOWL';
export type BowlStyle = 'pace' | 'spin';
export type Tier = 'legend' | 'elite' | 'gold' | 'silver';
/** Which match moods a player thrives in. `ice` = comfortable in all of them. */
export type Temper = 'ice' | 'flow' | 'steady' | 'clutch';
export type Mood = 'normal' | 'tense' | 'stressful' | 'good' | 'confident';

export interface Player {
  id: number;
  name: string;
  country: string; // ISO-like code: IN AU GB-ENG NZ ZA WI LK AF PK BD
  overseas: boolean;
  role: Role;
  bowlStyle: BowlStyle | null;
  bat: number; // 1-110
  bowl: number; // 1-110
  tier: Tier;
  batTemper: Temper;
  bowlTemper: Temper;
  basePrice: number;
}

export type FormatId = 'blitz' | 'classic' | 'marathon';
export type TournamentKind = 'knockout' | 'league';

/** Data-only description of a format. Everything that differs between formats lives here. */
export interface Rules {
  format: FormatId;
  overs: number;
  xiSize: number; // players on the field per side
  squadMin: number;
  squadMax: number;
  maxOverseasSquad: number;
  maxOverseasXi: number;
  minBowlersXi: number; // BOWL + AR
  minBowlersSquad: number;
  maxOversPerBowler: number;
  powerplayOvers: number;
  deathFromOver: number;
  purse: number;
  tournament: TournamentKind;
  rain: boolean;
  impactSub: boolean;
  /** live: every human decision has a deadline (online). relaxed: only the auction hammer does (offline). */
  clock: 'live' | 'relaxed';
  ms: {
    lotOpen: number; // hammer when nobody has bid yet
    lotBid: number; // hammer after a bid
    lotResult: number; // pause on SOLD / UNSOLD
    lineup: number;
    toss: number;
    pick: number; // bowler / next batter
    ball: number; // choose intent + delivery
    ballAnim: number; // time clients get to play a dot ball; `ballTime` stretches it for longer ones
    overBreak: number;
    inningsBreak: number;
    matchResult: number;
  };
}

export type Control = 'human' | 'cpu';
export type CpuStyle = 'aggressive' | 'balanced' | 'thrifty';

export interface SeatSetup {
  name: string; // 3-20 chars, validated by validateTeamName
  color: string; // one of TEAM_COLORS
  emblem: string; // one of TEAM_EMBLEMS
  control: Control;
  cpuStyle?: CpuStyle;
}
export interface GameSetup {
  seed: number;
  rules: Rules;
  seats: SeatSetup[];
  /** true offline: matches start with START_MATCH. false online: every match in a round starts on its own. */
  manualMatches: boolean;
  now: number;
  /** 0-1 source for the hidden auction order. Online this must not come from the seed, which players could work out. */
  random?: () => number;
}

export interface SquadEntry { playerId: number; price: number; auto: boolean }
export interface Team {
  seat: number;
  name: string;
  color: string;
  emblem: string;
  control: Control;
  /** human seat currently covered by the computer (disconnected) */
  away: boolean;
  cpuStyle: CpuStyle;
  purse: number;
  squad: SquadEntry[];
}

export interface Lot {
  playerId: number;
  bid: number | null; // current highest bid
  leader: number | null; // seat
  history: { seat: number; amount: number }[];
  passed: number[]; // seats
  endsAt: number;
  status: 'open' | 'sold' | 'unsold';
}
export interface AuctionState {
  round: 'main' | 'accelerated';
  queue: number[]; // player ids still to come (hidden from clients, see GameView)
  remaining: number; // queue length, safe to show
  unsold: number[];
  lot: Lot | null;
  log: { playerId: number; seat: number | null; price: number | null }[];
}

export interface Fixture {
  id: string; // 'r0m0'
  round: number;
  label: string; // 'Semi-final 1', 'Final', 'Match 3'
  home: number | null; // seat; null = to be decided
  away: number | null;
  homeFrom?: string; // fixture id whose winner fills the slot
  awayFrom?: string;
  status: 'waiting' | 'ready' | 'live' | 'done';
  winner: number | null;
  summary: string | null; // 'Falcons won by 12 runs'
}
export interface TableRow { seat: number; played: number; won: number; lost: number; points: number; nrr: number }

export type BatIntent = 'defend' | 'rotate' | 'attack' | 'slog';
export type Delivery = 'good' | 'yorker' | 'bouncer' | 'slower';
export type WicketKind = 'bowled' | 'caught' | 'lbw' | 'stumped' | 'runout';

export interface BallResult {
  n: number; // running number inside the innings, starts at 1
  over: number; // 0-based over index
  ballInOver: number; // 1-6
  strikerId: number;
  nonStrikerId: number | null;
  bowlerId: number;
  intent: BatIntent;
  delivery: Delivery;
  runs: number; // 0-6
  wicket: WicketKind | null;
  /** shot direction for the animation, degrees 0-359, 0 = straight back past the bowler, clockwise */
  angle: number;
  /** 0-1 how cleanly it was hit */
  power: number;
  /** who won the tactical battle */
  edge: 'bat' | 'bowl' | 'even';
  total: number; // team runs after the ball
  wickets: number;
}
export interface BatLine { playerId: number; runs: number; balls: number; fours: number; sixes: number; out: WicketKind | null; bowlerId: number | null }
export interface BowlLine { playerId: number; balls: number; runs: number; wickets: number; dots: number }

export interface Innings {
  battingSeat: number;
  bowlingSeat: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  maxOvers: number;
  target: number | null;
  strikerId: number | null;
  nonStrikerId: number | null;
  bowlerId: number | null;
  lastBowlerId: number | null;
  battingOrder: number[]; // XI in order; players already in or out are in `bat`
  bat: BatLine[];
  bowl: BowlLine[];
  balls: BallResult[];
  slogLeft: number; // slog balls left in the quota
  defendLeft: number;
  batMood: Mood;
  bowlMood: Mood;
  done: boolean;
}

export type MatchPhase =
  | 'lineup' // both captains pick their XI and order in secret
  | 'toss' // tossWinner picks bat or bowl
  | 'pickBowler'
  | 'pickBatter' // after a wicket
  | 'ball' // both captains choose; resolves once both are in
  | 'ballAnim' // result is out, clients animate
  | 'overBreak'
  | 'inningsBreak'
  | 'result';

export interface MatchState {
  id: string; // fixture id
  home: number;
  away: number;
  phase: MatchPhase;
  /** when the current phase resolves by itself; null = waits for the human */
  deadline: number | null;
  /** seats the match is waiting for */
  waitingOn: number[];
  lineups: Record<number, number[] | null>; // seat -> XI in batting order
  tossWinner: number | null;
  tossChoice: 'bat' | 'bowl' | null;
  innings: Innings[];
  current: number; // innings index
  pending: { intent: BatIntent | null; delivery: Delivery | null; timing: number | null };
  lastIntent: Record<number, BatIntent>;
  lastDelivery: Record<number, Delivery>;
  impactUsed: Record<number, { outId: number; inId: number } | null>;
  rainNote: string | null;
  winner: number | null;
  summary: string | null;
  playerOfMatch: number | null;
  /** the result screen has been left; the tournament may move on */
  closed?: boolean;
}

export interface PlayerTotals { playerId: number; seat: number; runs: number; balls: number; fours: number; sixes: number; wickets: number; ballsBowled: number; conceded: number; impact: number; price: number }
export interface Awards {
  champion: number;
  runnerUp: number;
  playerOfTournament: PlayerTotals;
  topScorer: PlayerTotals;
  topWickets: PlayerTotals;
  bestBuys: PlayerTotals[]; // up to 5
  flopBuys: PlayerTotals[]; // up to 5
  ranking: number[]; // seats, best first
}

export interface GameState {
  v: 1;
  rngState: number;
  rules: Rules;
  manualMatches: boolean;
  phase: 'auction' | 'squads' | 'tournament' | 'finished';
  /** end of the squads screen (live clock) */
  phaseDeadline: number | null;
  teams: Team[];
  auction: AuctionState;
  fixtures: Fixture[];
  table: TableRow[]; // league only
  matches: Record<string, MatchState>;
  totals: PlayerTotals[];
  awards: Awards | null;
  /** engine-private: when each cpu seat acts next, keyed 'auction:2' or 'r0m0:1' */
  cpuPlans: Record<string, { at: number; max?: number }>;
  /** seats that pressed READY on the squads screen */
  ready?: number[];
}

/** What a client sees. Same shape, with secrets removed (see viewFor). */
export type GameView = Omit<GameState, 'rngState' | 'cpuPlans'> & { you: number | null };

export type Command =
  | { type: 'BID'; seat: number; amount: number } // must equal nextBid(); stale amounts are rejected
  | { type: 'PASS'; seat: number }
  | { type: 'AUTO_AUCTION' } // offline: finish the whole auction now
  | { type: 'READY'; seat: number } // leave the squads screen
  | { type: 'START_MATCH'; matchId: string }
  | { type: 'SIM_MATCH'; matchId: string } // offline: play it out instantly
  | { type: 'SET_LINEUP'; matchId: string; seat: number; order: number[] }
  | { type: 'TOSS_CHOICE'; matchId: string; seat: number; choice: 'bat' | 'bowl' }
  | { type: 'PICK_BOWLER'; matchId: string; seat: number; playerId: number }
  | { type: 'PICK_BATTER'; matchId: string; seat: number; playerId: number }
  | { type: 'BAT_CHOICE'; matchId: string; seat: number; intent: BatIntent; timing?: number } // timing 0-1, offline only
  | { type: 'BOWL_CHOICE'; matchId: string; seat: number; delivery: Delivery }
  | { type: 'IMPACT_SWAP'; matchId: string; seat: number; outId: number; inId: number }
  | { type: 'CONTINUE'; matchId: string } // relaxed clock: leave overBreak / inningsBreak / result now
  | { type: 'SIM_INNINGS'; matchId: string } // offline: play out the rest of this innings
  | { type: 'SET_AWAY'; seat: number; away: boolean } // server: player dropped or came back
  | { type: 'TICK' };

export type GameEvent =
  | { type: 'LOT_OPENED'; playerId: number }
  | { type: 'BID_PLACED'; seat: number; amount: number; playerId: number }
  | { type: 'SEAT_PASSED'; seat: number }
  | { type: 'LOT_SOLD'; seat: number; price: number; playerId: number }
  | { type: 'LOT_UNSOLD'; playerId: number }
  | { type: 'ROUND_CHANGED'; round: 'accelerated' }
  | { type: 'AUCTION_ENDED'; autoFilled: { seat: number; playerId: number }[] }
  | { type: 'TOURNAMENT_STARTED' }
  | { type: 'MATCH_STARTED'; matchId: string }
  | { type: 'LINEUPS_LOCKED'; matchId: string }
  | { type: 'TOSS_WON'; matchId: string; seat: number }
  | { type: 'TOSS_DECIDED'; matchId: string; seat: number; choice: 'bat' | 'bowl' }
  | { type: 'BOWLER_PICKED'; matchId: string; playerId: number }
  | { type: 'BATTER_IN'; matchId: string; playerId: number }
  | { type: 'BALL'; matchId: string; ball: BallResult }
  | { type: 'OVER_ENDED'; matchId: string; over: number; runs: number; wickets: number }
  | { type: 'IMPACT_USED'; matchId: string; seat: number; outId: number; inId: number }
  | { type: 'RAIN'; matchId: string; oversLost: number; newTarget: number | null }
  | { type: 'INNINGS_ENDED'; matchId: string; runs: number; wickets: number }
  | { type: 'MATCH_ENDED'; matchId: string; winner: number; summary: string }
  | { type: 'GAME_FINISHED'; awards: Awards }
  | { type: 'SEAT_AWAY'; seat: number; away: boolean };

export interface StepResult {
  state: GameState; // the same reference when nothing changed
  events: GameEvent[];
  error?: { code: string; message: string }; // set when the command was rejected
}

/** Public API, exported from index.ts:
 *  createGame(setup): GameState
 *  step(state, command, now): StepResult            pure, never throws on bad commands
 *  nextWakeAt(state): number | null                 when to send the next TICK
 *  viewFor(state, seat | null): GameView
 *  rulesFor(format, overrides?): Rules
 *  poolFor(rules, teams, rng): number[]
 *  PLAYERS, getPlayer(id), TEAM_COLORS, TEAM_EMBLEMS, DISCLAIMER
 *  validateTeamName(raw): { ok: true, name } | { ok: false, reason }
 *  nextBid(view), canBid(view, seat): { ok, reason? }
 *  maxBid(view, seat): number
 *  validateLineup(view, seat, order): { ok, reason? }
 *  suggestLineup(view, seat): number[]
 *  eligibleBowlers(view, matchId), eligibleBatters(view, matchId): number[]
 *  impactOptions(view, matchId, seat): { outId, inIds }[]
 *  matchupHint(intent, delivery): 'bat' | 'bowl' | 'even'
 *  formatMoney(lakhs): string, formatOvers(balls): string
 */
