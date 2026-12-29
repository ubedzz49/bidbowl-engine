import { ensure } from '../../errors.js';
import { getPlayer } from '../../players.js';
import { bestXi, checkXi } from '../../squad/lineup.js';
import type { MatchState } from '../../types.js';
import { chooseToss } from '../cpuBrain.js';
import { enter } from '../flow.js';
import { newInnings } from '../innings.js';
import type { Ctx } from '../../context.js';
import type { PhaseHandler } from './types.js';

const suggest = (c: Ctx, seat: number) => bestXi(c.s.rules, c.s.teams[seat].squad.map((e) => e.playerId));

function lockLineup(c: Ctx, m: MatchState, seat: number, order: number[]): void {
  m.lineups[seat] = order;
  if (!m.lineups[m.home] || !m.lineups[m.away]) return;
  c.events.push({ type: 'LINEUPS_LOCKED', matchId: m.id });
  m.tossWinner = c.rng() < 0.5 ? m.home : m.away;
  c.events.push({ type: 'TOSS_WON', matchId: m.id, seat: m.tossWinner });
  enter(c, m, 'toss');
}

export const lineup: PhaseHandler = {
  duration: 'lineup',
  waitingOn: (_c, m) => [m.home, m.away].filter((s) => !m.lineups[s]),
  decide: (c, m, seat) => lockLineup(c, m, seat, suggest(c, seat)),
  timeout(c, m) {
    for (const seat of [m.home, m.away]) if (m.phase === 'lineup' && !m.lineups[seat]) lockLineup(c, m, seat, suggest(c, seat));
  },
  command(c, m, cmd) {
    ensure(cmd.type === 'SET_LINEUP', 'WRONG_PHASE', 'Pick your lineup first');
    ensure(!m.lineups[cmd.seat], 'ALREADY_SET', 'Lineup already locked');
    const order = cmd.order;
    ensure(Array.isArray(order) && order.length === c.s.rules.xiSize, 'BAD_LINEUP', `Pick exactly ${c.s.rules.xiSize} players`);
    const squad = c.s.teams[cmd.seat].squad;
    ensure(order.every((id) => squad.some((e) => e.playerId === id)), 'BAD_LINEUP', 'Only players from your squad');
    const check = checkXi(c.s.rules, order.map(getPlayer));
    ensure(check.ok, 'BAD_LINEUP', check.reason ?? 'Illegal lineup');
    lockLineup(c, m, cmd.seat, [...order]);
  },
};

function decideToss(c: Ctx, m: MatchState, choice: 'bat' | 'bowl'): void {
  const winner = m.tossWinner!;
  const other = winner === m.home ? m.away : m.home;
  const [first, second] = choice === 'bat' ? [winner, other] : [other, winner];
  m.tossChoice = choice;
  c.events.push({ type: 'TOSS_DECIDED', matchId: m.id, seat: winner, choice });
  m.innings = [newInnings(first, second, m.lineups[first]!, c.s.rules.overs, null)];
  m.current = 0;
  enter(c, m, 'pickBowler');
}

export const toss: PhaseHandler = {
  duration: 'toss',
  waitingOn: (_c, m) => [m.tossWinner!],
  decide: (c, m, seat) => decideToss(c, m, chooseToss(c.rng, m.lineups[seat]!)),
  timeout: (c, m) => toss.decide(c, m, m.tossWinner!),
  command(c, m, cmd) {
    ensure(cmd.type === 'TOSS_CHOICE', 'WRONG_PHASE', 'The toss is being decided');
    ensure(cmd.seat === m.tossWinner, 'NOT_YOUR_TURN', 'The other captain won the toss');
    ensure(cmd.choice === 'bat' || cmd.choice === 'bowl', 'BAD_CHOICE', 'Choose bat or bowl');
    decideToss(c, m, cmd.choice);
  },
};
