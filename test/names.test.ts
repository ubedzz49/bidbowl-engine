import { describe, expect, it } from 'vitest';
import { formatMoney, formatOvers, PLAYERS, poolFor, rulesFor, seededRng, TEAM_COLORS, TEAM_EMBLEMS, validateTeamName } from '../src/index.js';
import { countSquad } from '../src/squad/quota.js';

const unrot = (s: string) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 84) % 26) + 97));

describe('team names', () => {
  it('tidies and accepts ordinary names, in any script', () => {
    expect(validateTeamName('  Night   Owls ')).toEqual({ ok: true, name: 'Night Owls' });
    for (const n of ['मुंबई के शेर', "O'Neil & Co.", 'Scunthorpe Stars', 'Assam Aces', 'Classic XI', 'Grass Kings', 'Cockatoos', 'The Titans']) {
      expect(validateTeamName(n).ok, n).toBe(true);
    }
  });

  it('rejects bad lengths and characters', () => {
    for (const n of ['ab', 'x'.repeat(21), '1234', 'hi<script>', '   ', 'team_1']) expect(validateTeamName(n).ok, n).toBe(false);
  });

  it('rejects swearing, including simple disguises', () => {
    // rot13 so the words are not spelled out here
    for (const word of ['shpx', 'ourapubq', 'znqnepubq', 'puhgvln', 'fuvg', 'tnaqh'].map(unrot)) {
      const spaced = [...word].join(' ').slice(0, 19);
      const leet = word.replace(/i/g, '1').replace(/a/g, '4').replace(/u/, 'uu');
      for (const name of [`${word} XI`, `${word.toUpperCase()} XI`, spaced, leet]) expect(validateTeamName(name).ok, name).toBe(false);
    }
  });

  it('rejects league and franchise names', () => {
    for (const n of ['VCY', 'Zhzonv Vaqvnaf', 'gur uhaqerq', 'My PFX Fans'].map((x) => unrot(x.toLowerCase()))) {
      expect(validateTeamName(n).ok, n).toBe(false);
    }
  });
});

describe('roster and helpers', () => {
  it('has unique players with sane numbers', () => {
    expect(PLAYERS.length).toBeGreaterThanOrEqual(130);
    expect(new Set(PLAYERS.map((p) => p.name)).size).toBe(PLAYERS.length);
    for (const p of PLAYERS) {
      expect(p.bat).toBeGreaterThanOrEqual(1);
      expect(p.bowl).toBeLessThanOrEqual(110);
      expect(p.bowlStyle === null).toBe(p.role === 'BAT' || p.role === 'WK');
    }
    expect(TEAM_COLORS).toHaveLength(10);
    expect(TEAM_EMBLEMS).toHaveLength(12);
  });

  it('builds a pool with enough of everything', () => {
    for (const format of ['blitz', 'classic', 'marathon'] as const) {
      for (const teams of [2, 5, 8]) {
        const rules = rulesFor(format);
        const ids = poolFor(rules, teams, seededRng(teams));
        const c = countSquad(ids.map((id) => PLAYERS[id - 1]));
        expect(new Set(ids).size).toBe(ids.length);
        expect(c.n).toBeGreaterThanOrEqual(teams * rules.squadMin);
        expect(c.wk).toBeGreaterThanOrEqual(teams);
        expect(c.bowlers).toBeGreaterThanOrEqual(teams * rules.minBowlersSquad);
      }
    }
  });

  it('formats money and overs', () => {
    expect([formatMoney(75), formatMoney(125), formatMoney(9000)]).toEqual(['₹75L', '₹1.25Cr', '₹90Cr']);
    expect(formatOvers(26)).toBe('4.2');
  });
});
