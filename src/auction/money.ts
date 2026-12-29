import { getPlayer } from '../players.js';
import type { Lot } from '../types.js';

export const bidStep = (price: number): number => (price < 100 ? 5 : price < 200 ? 10 : price < 500 ? 25 : 50);

export function nextPrice(lot: Lot): number {
  return lot.bid === null ? getPlayer(lot.playerId).basePrice : lot.bid + bidStep(lot.bid);
}
