import type { BallResult, FormatId, Rules } from './types.js';

const MS: Rules['ms'] = {
  lotOpen: 7000, lotBid: 5000, lotResult: 1800, lineup: 40000, toss: 8000, pick: 8000,
  ball: 5000, ballAnim: 3000, overBreak: 3000, inningsBreak: 8000, matchResult: 6000,
};

const COMMON = { powerplayOvers: 2, tournament: 'knockout', clock: 'live', ms: MS } as const;

const PRESETS: Record<FormatId, Rules> = {
  blitz: {
    ...COMMON, format: 'blitz', overs: 5, xiSize: 7, squadMin: 7, squadMax: 9,
    maxOverseasSquad: 4, maxOverseasXi: 3, minBowlersXi: 3, minBowlersSquad: 3, maxOversPerBowler: 2,
    deathFromOver: 5, purse: 5000, rain: false, impactSub: false,
  },
  classic: {
    ...COMMON, format: 'classic', overs: 10, xiSize: 11, squadMin: 11, squadMax: 14,
    maxOverseasSquad: 6, maxOverseasXi: 4, minBowlersXi: 5, minBowlersSquad: 5, maxOversPerBowler: 2,
    powerplayOvers: 3, deathFromOver: 8, purse: 9000, rain: false, impactSub: true,
  },
  marathon: {
    ...COMMON, format: 'marathon', overs: 20, xiSize: 11, squadMin: 13, squadMax: 16,
    maxOverseasSquad: 6, maxOverseasXi: 4, minBowlersXi: 5, minBowlersSquad: 5, maxOversPerBowler: 4,
    powerplayOvers: 6, deathFromOver: 16, purse: 9000, rain: true, impactSub: true,
  },
};

export function rulesFor(format: FormatId, overrides: Partial<Rules> = {}): Rules {
  const base = PRESETS[format] ?? PRESETS.blitz;
  return { ...base, ...overrides, ms: { ...base.ms, ...overrides.ms } };
}

/** Time clients get to show a ball: a dot is quick, running three or a run out needs longer. */
export function ballTime(rules: Rules, b: Pick<BallResult, 'runs' | 'wicket'> | undefined): number {
  const runs = b?.runs ?? 0;
  const k = b?.wicket === 'runout' ? 1.45 + 0.35 * Math.min(2, runs) : b?.wicket || runs >= 4 ? 1.35 : [1, 1.25, 1.75, 2.2][runs] ?? 1;
  return Math.round(rules.ms.ballAnim * k);
}
