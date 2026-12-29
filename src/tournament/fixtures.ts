import { shuffle, type Rng } from '../rng.js';
import type { Fixture, TournamentKind } from '../types.js';

const fixture = (round: number, index: number, label: string, extra: Partial<Fixture>): Fixture => ({
  id: `r${round}m${index}`, round, label, home: null, away: null, status: 'waiting', winner: null, summary: null, ...extra,
});

function knockout(seats: number[]): Fixture[] {
  let size = 2;
  while (size < seats.length) size *= 2;
  // standard bracket order, so byes go to the top of the draw and never meet each other
  let order = [1, 2];
  while (order.length < size) order = order.flatMap((s) => [s, order.length * 2 + 1 - s]);
  type Slot = { seat: number } | { from: string } | null;
  let slots: Slot[] = order.map((s) => (s <= seats.length ? { seat: seats[s - 1] } : null));
  const out: Fixture[] = [];
  for (let round = 0; slots.length > 1; round++) {
    const next: Slot[] = [];
    const stage = slots.length === 2 ? 'Final' : slots.length === 4 ? 'Semi-final' : 'Quarter-final';
    let index = 0;
    for (let i = 0; i < slots.length; i += 2) {
      const [a, b] = [slots[i], slots[i + 1]];
      if (!a || !b) {
        next.push(a ?? b);
        continue;
      }
      const f = fixture(round, index, stage === 'Final' ? stage : `${stage} ${index + 1}`, {
        ...('seat' in a ? { home: a.seat } : { homeFrom: a.from }),
        ...('seat' in b ? { away: b.seat } : { awayFrom: b.from }),
      });
      out.push(f);
      next.push({ from: f.id });
      index++;
    }
    slots = next;
  }
  return out;
}

/** circle method, then a final between the top two */
function league(seats: number[]): Fixture[] {
  const ring: (number | null)[] = seats.length % 2 ? [...seats, null] : [...seats];
  const out: Fixture[] = [];
  let match = 1;
  const rounds = ring.length - 1;
  for (let round = 0; round < rounds; round++) {
    let index = 0;
    for (let i = 0; i < ring.length / 2; i++) {
      const home = ring[i];
      const away = ring[ring.length - 1 - i];
      if (home === null || away === null) continue;
      out.push(fixture(round, index++, `Match ${match++}`, { home, away }));
    }
    ring.splice(1, 0, ring.pop()!);
  }
  out.push(fixture(rounds, 0, 'Final', {}));
  return out;
}

export function buildFixtures(kind: TournamentKind, teams: number, rng: Rng): Fixture[] {
  const seats = shuffle(rng, Array.from({ length: teams }, (_, i) => i));
  return kind === 'league' ? league(seats) : knockout(seats);
}
