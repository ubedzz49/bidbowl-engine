/** Read-only helpers for clients. They work on a view (or the full state). */
import { canAcquire, maxPrice, type Check } from './auction/eligibility.js';
import { nextPrice } from './auction/money.js';
import { bowlerChoices } from './match/bowling.js';
import { impactError } from './match/impact.js';
import { waitingBatters } from './match/innings.js';
import { getPlayer } from './players.js';
import { bestXi, checkXi } from './squad/lineup.js';
import type { GameView } from './types.js';

export function nextBid(view: GameView): number {
  return view.auction.lot ? nextPrice(view.auction.lot) : 0;
}

export function canBid(view: GameView, seat: number): Check {
  const lot = view.auction.lot;
  const team = view.teams[seat];
  if (!team || !lot || lot.status !== 'open') return { ok: false, reason: 'No lot is open' };
  if (lot.leader === seat) return { ok: false, reason: 'You already hold the highest bid' };
  return canAcquire(view, team, getPlayer(lot.playerId), nextPrice(lot));
}

export function maxBid(view: GameView, seat: number): number {
  const lot = view.auction.lot;
  const team = view.teams[seat];
  return lot && team ? maxPrice(view, team, getPlayer(lot.playerId)) : 0;
}

export function validateLineup(view: GameView, seat: number, order: number[]): Check {
  const squad = view.teams[seat]?.squad;
  if (!squad) return { ok: false, reason: 'No such team' };
  if (!Array.isArray(order) || !order.every((id) => squad.some((e) => e.playerId === id))) return { ok: false, reason: 'Only players from your squad' };
  return checkXi(view.rules, order.map(getPlayer));
}

export function suggestLineup(view: GameView, seat: number): number[] {
  return bestXi(view.rules, view.teams[seat]?.squad.map((e) => e.playerId) ?? []);
}

export function eligibleBowlers(view: GameView, matchId: string): number[] {
  const m = view.matches[matchId];
  const inn = m?.innings[m.current];
  const xi = inn && m.lineups[inn.bowlingSeat];
  return inn && xi && !inn.done ? bowlerChoices(view.rules, inn, xi) : [];
}

export function eligibleBatters(view: GameView, matchId: string): number[] {
  const m = view.matches[matchId];
  const inn = m?.innings[m.current];
  return inn && !inn.done ? waitingBatters(inn) : [];
}

export function impactOptions(view: GameView, matchId: string, seat: number): { outId: number; inIds: number[] }[] {
  const m = view.matches[matchId];
  const xi = m?.lineups[seat];
  if (!m || !xi) return [];
  const bench = view.teams[seat].squad.map((e) => e.playerId).filter((id) => !xi.includes(id));
  return xi
    .map((outId) => ({ outId, inIds: bench.filter((inId) => !impactError(view, m, seat, outId, inId)) }))
    .filter((o) => o.inIds.length > 0);
}
