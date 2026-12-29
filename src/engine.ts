import { auctionSeatChanged, auctionWakeAt, autoAuction, openNextLot, passLot, placeBid, tickAuction } from './auction/auction.js';
import { poolFor } from './auction/pool.js';
import { TEAM_COLORS, TEAM_EMBLEMS } from './constants.js';
import { isCpuTeam, type Ctx } from './context.js';
import { draftMatch, draftState } from './draft.js';
import { CommandError, ensure, fail } from './errors.js';
import { matchCommand, matchSeatChanged, simulate, tickMatch } from './match/match.js';
import { rngOn } from './rng.js';
import { advance, enterSquads, recordIfFinished, startIfAllReady, startMatch, startTournament } from './tournament/tournament.js';
import type { Command, GameSetup, GameState, StepResult } from './types.js';
import { checkShape } from './validate.js';

const context = (s: GameState, now: number): Ctx => ({ s, now, rng: rngOn(s), events: [], sim: null });

export function createGame(setup: GameSetup): GameState {
  const n = setup.seats.length;
  if (n < 2 || n > 8) throw new Error('A game needs 2 to 8 seats');
  const s: GameState = {
    v: 1,
    rngState: setup.seed | 0,
    rules: { ...setup.rules, ms: { ...setup.rules.ms } },
    manualMatches: setup.manualMatches,
    phase: 'auction',
    phaseDeadline: null,
    teams: setup.seats.map((t, seat) => ({
      seat,
      name: t.name,
      color: t.color ?? TEAM_COLORS[seat],
      emblem: t.emblem ?? TEAM_EMBLEMS[seat],
      control: t.control,
      away: false,
      cpuStyle: t.cpuStyle ?? (['balanced', 'aggressive', 'thrifty'] as const)[seat % 3],
      purse: setup.rules.purse,
      squad: [],
    })),
    auction: { round: 'main', queue: [], remaining: 0, unsold: [], lot: null, log: [] },
    fixtures: [],
    table: [],
    matches: {},
    totals: [],
    awards: null,
    cpuPlans: {},
  };
  const c = context(s, setup.now);
  s.auction.queue = poolFor(s.rules, n, setup.random ?? c.rng);
  s.auction.remaining = s.auction.queue.length;
  openNextLot(c);
  return s;
}

export function nextWakeAt(s: GameState): number | null {
  if (s.phase === 'auction') return auctionWakeAt(s);
  if (s.phase === 'squads') return s.phaseDeadline;
  if (s.phase !== 'tournament') return null;
  let at: number | null = null;
  for (const f of s.fixtures) {
    const d = s.matches[f.id]?.deadline;
    if (d != null && !s.matches[f.id].closed && (at === null || d < at)) at = d;
  }
  return at;
}

function afterAuction(c: Ctx): void {
  if (c.s.phase === 'auction' && !c.s.auction.lot) enterSquads(c);
}

function afterMatch(c: Ctx, id: string): void {
  recordIfFinished(c, id);
  advance(c);
}

function tick(c: Ctx): void {
  const s = c.s;
  if (s.phase === 'auction') {
    tickAuction(c);
    afterAuction(c);
  } else if (s.phase === 'squads') {
    startTournament(c);
  } else {
    for (const f of [...s.fixtures]) {
      const m = s.matches[f.id];
      if (!m || m.closed || m.deadline === null || m.deadline > c.now) continue;
      tickMatch(c, draftMatch(s, f.id));
      afterMatch(c, f.id);
    }
  }
}

function setAway(c: Ctx, seat: number, away: boolean): void {
  const team = c.s.teams[seat];
  ensure(team.control === 'human', 'NOT_HUMAN', 'That seat is played by the computer');
  ensure(team.away !== away, 'NO_CHANGE', 'Already so');
  team.away = away;
  c.events.push({ type: 'SEAT_AWAY', seat, away });
  if (c.s.phase === 'auction') {
    auctionSeatChanged(c, seat);
  } else if (c.s.phase === 'squads') {
    startIfAllReady(c);
    if (c.s.phase === 'squads' && c.s.teams.every(isCpuTeam)) c.s.phaseDeadline ??= c.now + c.s.rules.ms.lineup;
  } else {
    for (const f of [...c.s.fixtures]) {
      const m = c.s.matches[f.id];
      if (!m || m.closed || (m.home !== seat && m.away !== seat)) continue;
      matchSeatChanged(c, draftMatch(c.s, f.id));
      afterMatch(c, f.id);
    }
  }
}

function run(c: Ctx, cmd: Command): void {
  const s = c.s;
  if (cmd.type === 'TICK') return tick(c);
  if (cmd.type === 'SET_AWAY') return setAway(c, cmd.seat, cmd.away);
  ensure(s.phase !== 'finished', 'GAME_OVER', 'The game is over');
  if ('seat' in cmd) {
    const team = s.teams[cmd.seat];
    ensure(team.control === 'human', 'NOT_HUMAN', 'That seat is played by the computer');
    ensure(!team.away, 'SEAT_AWAY', 'This seat is marked away');
  }
  switch (cmd.type) {
    case 'BID':
    case 'PASS':
    case 'AUTO_AUCTION':
      ensure(s.phase === 'auction', 'WRONG_PHASE', 'The auction is over');
      if (cmd.type === 'BID') placeBid(c, cmd.seat, cmd.amount);
      else if (cmd.type === 'PASS') passLot(c, cmd.seat);
      else {
        ensure(s.rules.clock === 'relaxed', 'NOT_ALLOWED', 'Not in an online game');
        autoAuction(c);
      }
      return afterAuction(c);
    case 'READY':
      ensure(s.phase === 'squads', 'WRONG_PHASE', 'Not on the squads screen');
      ensure(!s.ready?.includes(cmd.seat), 'ALREADY_READY', 'Already ready');
      (s.ready ??= []).push(cmd.seat);
      return startIfAllReady(c);
    default: {
      ensure(s.phase === 'tournament', 'WRONG_PHASE', 'No matches right now');
      const f = s.fixtures.find((x) => x.id === cmd.matchId);
      ensure(f, 'NO_MATCH', 'No such match');
      if (cmd.type === 'START_MATCH') {
        ensure(s.manualMatches && f.status === 'ready', 'NOT_READY', 'That match cannot be started');
        startMatch(c, f.id);
        return advance(c);
      }
      const simulating = cmd.type === 'SIM_MATCH' || cmd.type === 'SIM_INNINGS';
      if (simulating) {
        const playing = [f.home, f.away].some((x) => x !== null && !isCpuTeam(s.teams[x]));
        ensure(s.rules.clock === 'relaxed' || !playing, 'NOT_ALLOWED', 'Not in an online game');
      }
      if (cmd.type === 'SIM_MATCH' && f.status === 'ready') startMatch(c, f.id);
      const live = s.matches[f.id];
      if (!live) fail('NOT_STARTED', 'That match has not started');
      ensure(!live.closed, 'MATCH_OVER', 'That match is over');
      const m = draftMatch(s, f.id);
      if (simulating) simulate(c, m, cmd.type === 'SIM_INNINGS');
      else {
        if ('seat' in cmd) ensure(cmd.seat === m.home || cmd.seat === m.away, 'NOT_YOUR_MATCH', 'You are not in this match');
        matchCommand(c, m, cmd);
      }
      return afterMatch(c, f.id);
    }
  }
}

export function step(state: GameState, command: Command, now: number): StepResult {
  try {
    ensure(Number.isFinite(now), 'BAD_TIME', 'Bad clock');
    const cmd = checkShape(state, command);
    if (cmd.type === 'TICK') {
      const at = nextWakeAt(state);
      if (at === null || at > now) return { state, events: [] };
    }
    const c = context(draftState(state), now);
    run(c, cmd);
    return { state: c.s, events: c.events };
  } catch (e) {
    const code = e instanceof CommandError ? e.code : 'INTERNAL';
    return { state, events: [], error: { code, message: e instanceof Error ? e.message : 'Command failed' } };
  }
}
