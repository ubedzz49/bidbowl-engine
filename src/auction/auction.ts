import { isCpuTeam, type Ctx } from '../context.js';
import { ensure } from '../errors.js';
import { getPlayer } from '../players.js';
import { shuffle } from '../rng.js';
import type { Lot, Team } from '../types.js';
import { autoFill } from './autofill.js';
import { valuation } from './cpuBidder.js';
import { canAcquire } from './eligibility.js';
import { nextPrice } from './money.js';

const planKey = (seat: number) => `auction:${seat}`;

export function seatCanBid(c: Ctx, team: Team, lot: Lot): boolean {
  return canAcquire(c.s, team, getPlayer(lot.playerId), nextPrice(lot)).ok;
}

/** still able to take this lot further */
const inContention = (c: Ctx, team: Team, lot: Lot): boolean =>
  team.seat !== lot.leader && !lot.passed.includes(team.seat) && seatCanBid(c, team, lot);

function planCpu(c: Ctx, team: Team, lot: Lot): void {
  const key = planKey(team.seat);
  if (!isCpuTeam(team) || !inContention(c, team, lot)) {
    delete c.s.cpuPlans[key];
    return;
  }
  const max = c.s.cpuPlans[key]?.max ?? valuation(c.s.rules, team, getPlayer(lot.playerId), c.s.auction.remaining, c.s.teams.length, c.rng);
  const left = Math.max(2, lot.endsAt - c.now);
  c.s.cpuPlans[key] = { at: c.now + Math.min(500 + Math.floor(c.rng() ** 4 * 2000), left - 1), max };
}

function clearPlans(c: Ctx): void {
  for (const t of c.s.teams) delete c.s.cpuPlans[planKey(t.seat)];
}

/** Puts the next player that somebody can buy under the hammer, or ends the auction. */
export function openNextLot(c: Ctx): void {
  const a = c.s.auction;
  clearPlans(c);
  for (;;) {
    const id = a.queue.shift();
    a.remaining = a.queue.length;
    if (id === undefined) {
      const short = c.s.teams.some((t) => t.squad.length < c.s.rules.squadMin);
      if (a.round === 'main' && short && a.unsold.length) {
        a.round = 'accelerated';
        a.queue = shuffle(c.rng, a.unsold);
        a.unsold = [];
        a.remaining = a.queue.length;
        c.events.push({ type: 'ROUND_CHANGED', round: 'accelerated' });
        continue;
      }
      endAuction(c);
      return;
    }
    const quick = a.round === 'accelerated' ? 0.6 : 1;
    const lot: Lot = {
      playerId: id, bid: null, leader: null, history: [], passed: [],
      endsAt: c.now + Math.round(c.s.rules.ms.lotOpen * quick), status: 'open',
    };
    if (!c.s.teams.some((t) => seatCanBid(c, t, lot))) {
      a.unsold.push(id);
      a.log.push({ playerId: id, seat: null, price: null });
      continue;
    }
    a.lot = lot;
    c.events.push({ type: 'LOT_OPENED', playerId: id });
    for (const t of c.s.teams) planCpu(c, t, lot);
    return;
  }
}

export function hammer(c: Ctx): void {
  const a = c.s.auction;
  const lot = a.lot!;
  clearPlans(c);
  lot.endsAt = c.now + c.s.rules.ms.lotResult;
  if (lot.leader === null) {
    lot.status = 'unsold';
    a.unsold.push(lot.playerId);
    a.log.push({ playerId: lot.playerId, seat: null, price: null });
    c.events.push({ type: 'LOT_UNSOLD', playerId: lot.playerId });
    return;
  }
  lot.status = 'sold';
  const team = c.s.teams[lot.leader];
  team.purse -= lot.bid!;
  team.squad.push({ playerId: lot.playerId, price: lot.bid!, auto: false });
  a.log.push({ playerId: lot.playerId, seat: team.seat, price: lot.bid });
  c.events.push({ type: 'LOT_SOLD', seat: team.seat, price: lot.bid!, playerId: lot.playerId });
}

/** Ends the lot early when nobody else is able or willing to go on. */
export function closeIfSettled(c: Ctx): void {
  const lot = c.s.auction.lot!;
  if (lot.status === 'open' && !c.s.teams.some((t) => inContention(c, t, lot))) hammer(c);
}

export function placeBid(c: Ctx, seat: number, amount: number): void {
  const lot = c.s.auction.lot;
  ensure(lot && lot.status === 'open' && c.now < lot.endsAt, 'LOT_CLOSED', 'No lot is open');
  const team = c.s.teams[seat];
  ensure(lot.leader !== seat, 'ALREADY_LEADING', 'You already hold the highest bid');
  ensure(amount === nextPrice(lot), 'STALE_BID', 'The price has moved');
  const check = canAcquire(c.s, team, getPlayer(lot.playerId), amount);
  ensure(check.ok, 'CANNOT_BID', check.reason ?? 'You cannot bid');
  lot.bid = amount;
  lot.leader = seat;
  lot.history.push({ seat, amount });
  lot.passed = lot.passed.filter((s) => s !== seat);
  lot.endsAt = c.now + Math.round(c.s.rules.ms.lotBid * (c.s.auction.round === 'accelerated' ? 0.6 : 1));
  c.events.push({ type: 'BID_PLACED', seat, amount, playerId: lot.playerId });
  for (const t of c.s.teams) planCpu(c, t, lot);
  closeIfSettled(c);
}

export function passLot(c: Ctx, seat: number): void {
  const lot = c.s.auction.lot;
  ensure(lot && lot.status === 'open' && c.now < lot.endsAt, 'LOT_CLOSED', 'No lot is open');
  ensure(lot.leader !== seat, 'ALREADY_LEADING', 'You hold the highest bid');
  ensure(!lot.passed.includes(seat), 'ALREADY_PASSED', 'You already passed');
  lot.passed.push(seat);
  delete c.s.cpuPlans[planKey(seat)];
  c.events.push({ type: 'SEAT_PASSED', seat });
  closeIfSettled(c);
}

function cpuAct(c: Ctx, team: Team): void {
  const lot = c.s.auction.lot!;
  const plan = c.s.cpuPlans[planKey(team.seat)];
  delete c.s.cpuPlans[planKey(team.seat)];
  if (!inContention(c, team, lot)) return;
  const price = nextPrice(lot);
  if (price <= (plan.max ?? 0)) {
    placeBid(c, team.seat, price);
    // keep the private ceiling for the next round of bidding
    const again = c.s.cpuPlans[planKey(team.seat)];
    if (!again && c.s.auction.lot === lot && lot.status === 'open') c.s.cpuPlans[planKey(team.seat)] = { at: lot.endsAt, max: plan.max };
  } else passLot(c, team.seat);
}

export function auctionWakeAt(c: Ctx['s']): number | null {
  const lot = c.auction.lot;
  if (!lot) return null;
  let at = lot.endsAt;
  if (lot.status === 'open') {
    for (const t of c.teams) {
      const plan = c.cpuPlans[planKey(t.seat)];
      if (plan && plan.at < at) at = plan.at;
    }
  }
  return at;
}

export function tickAuction(c: Ctx): void {
  const lot = c.s.auction.lot!;
  if (c.now >= lot.endsAt) {
    if (lot.status === 'open') hammer(c);
    else openNextLot(c);
    return;
  }
  if (lot.status !== 'open') return;
  const due = c.s.teams
    .filter((t) => (c.s.cpuPlans[planKey(t.seat)]?.at ?? Infinity) <= c.now)
    .sort((a, b) => c.s.cpuPlans[planKey(a.seat)].at - c.s.cpuPlans[planKey(b.seat)].at);
  if (due.length) cpuAct(c, due[0]);
}

/** A seat dropped or came back during a lot. */
export function auctionSeatChanged(c: Ctx, seat: number): void {
  const lot = c.s.auction.lot;
  if (!lot || lot.status !== 'open') return;
  planCpu(c, c.s.teams[seat], lot);
}

function endAuction(c: Ctx): void {
  c.s.auction.lot = null;
  c.s.auction.queue = [];
  c.s.auction.remaining = 0;
  clearPlans(c);
  const filled = autoFill(c.s.rules, c.s.teams, c.rng);
  c.events.push({ type: 'AUCTION_ENDED', autoFilled: filled });
}

/** Resolves the rest of the auction at once, every seat bidding like a computer. */
export function autoAuction(c: Ctx): void {
  while (c.s.auction.lot) {
    const lot = c.s.auction.lot;
    if (lot.status === 'open') {
      const player = getPlayer(lot.playerId);
      const limits = c.s.teams.map((t) => ({
        seat: t.seat,
        max: valuation(c.s.rules, t, player, c.s.auction.remaining, c.s.teams.length, c.rng),
      }));
      for (;;) {
        const price = nextPrice(lot);
        const takers = limits.filter((l) => l.seat !== lot.leader && l.max >= price && seatCanBid(c, c.s.teams[l.seat], lot));
        if (!takers.length) break;
        const seat = takers[Math.floor(c.rng() * takers.length)].seat;
        lot.bid = price;
        lot.leader = seat;
        lot.history.push({ seat, amount: price });
      }
      hammer(c);
    }
    openNextLot(c);
  }
}
