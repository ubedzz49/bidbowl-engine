import type { BatIntent, Delivery } from '../types.js';

export const INTENTS: readonly BatIntent[] = ['defend', 'rotate', 'attack', 'slog'];
export const DELIVERIES: readonly Delivery[] = ['good', 'yorker', 'bouncer', 'slower'];

/** each intent reads one delivery well and is undone by another */
export const BEATS: Record<BatIntent, Delivery> = { defend: 'bouncer', rotate: 'yorker', attack: 'good', slog: 'slower' };
export const LOSES: Record<BatIntent, Delivery> = { defend: 'yorker', rotate: 'bouncer', attack: 'slower', slog: 'good' };

export function matchupHint(intent: BatIntent, delivery: Delivery): 'bat' | 'bowl' | 'even' {
  if (BEATS[intent] === delivery) return 'bat';
  return LOSES[intent] === delivery ? 'bowl' : 'even';
}
