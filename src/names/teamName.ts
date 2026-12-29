import { BRANDS, INSIDE, WHOLE } from './words.js';

const unrot = (list: string): string[] =>
  list.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97)).split(' ');
const inside = unrot(INSIDE);
const whole = new Set([...unrot(WHOLE), ...inside]);
const brands = new Set(BRANDS.split(' '));

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b' };
const squeeze = (s: string) => s.replace(/(.)\1+/g, '$1');

function hash(s: string): string {
  let h = 0x811c9dc5;
  for (const c of s) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193);
  return (h >>> 0).toString(36);
}

/** words of the name, with spelled-out letters ("f u c k") glued back together */
function wordsOf(text: string): string[] {
  const out: string[] = [];
  let run = '';
  for (const w of text.split(/[^\p{L}\p{N}]+/u).filter(Boolean)) {
    if (w.length === 1) run += w;
    else {
      if (run) out.push(run);
      run = '';
      out.push(w);
    }
  }
  if (run) out.push(run);
  return out;
}

function isRude(lower: string): boolean {
  const leet = lower.replace(/[013-578]/g, (d) => LEET[d]);
  return [lower, leet].some((text) => {
    const words = wordsOf(text);
    return words.some((w) => {
      // stretched letters ("fuuuck") only count against the unambiguous list
      return whole.has(w) || inside.some((bad) => w.includes(bad) || (squeeze(w) !== w && squeeze(w) === squeeze(bad)));
    });
  });
}

function isBrand(lower: string): boolean {
  const words = lower.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    let joined = '';
    for (let j = i; j < words.length; j++) {
      joined += words[j];
      if (brands.has(hash(joined))) return true;
    }
  }
  return brands.has(hash(wordsOf(lower).join('')));
}

export type NameCheck = { ok: true; name: string } | { ok: false; reason: string };

export function validateTeamName(raw: string): NameCheck {
  if (typeof raw !== 'string' || raw.length > 200) return { ok: false, reason: 'Enter a name' };
  const name = raw.normalize('NFKC').replace(/\s+/g, ' ').trim();
  const length = [...name].length;
  if (length < 3 || length > 20) return { ok: false, reason: 'Use 3 to 20 characters' };
  if (!/^[\p{L}\p{M}\p{N} '&.-]+$/u.test(name)) return { ok: false, reason: "Only letters, numbers, spaces and ' & . -" };
  if (!/\p{L}/u.test(name)) return { ok: false, reason: 'Include at least one letter' };
  // accents are dropped so they cannot hide a word
  const lower = name.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
  if (isRude(lower)) return { ok: false, reason: 'Please choose a friendlier name' };
  if (isBrand(lower)) return { ok: false, reason: 'That name belongs to a real league or team' };
  return { ok: true, name };
}
