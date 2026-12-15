import { type Choice, type Picks, type Piece, isEnglish, type Words } from './choices';
import { once } from './once';

type Word = { zh: string; tones: string; cost: number };
/** Words by how they sound without tones, and the words that often follow each one. */
export type Sounds = { words: Map<string, Word[]>; after: Map<string, Map<string, number>> };
/**
 * One typed syllable. Its tone is empty unless it was typed too. A number after it (hai3) picks that
 * option for the word made by the syllables typed since the last number (nihao2), or else for this one.
 */
type Syllable = { sound: string; tone: string; start: number; end: number; number?: number; span?: number };
/** Typed pinyin, in order: syllables to turn into Chinese, and everything else as it is. */
export type Pinyin = { parts: (Syllable | string)[]; certain: boolean; entire: boolean };

/** How much a word costs when it was never seen after the one before it. */
const UNSEEN = 8;
const LONGEST = 4;
const PUNCTUATION: Record<string, string> = { ',': '，', '.': '。', '?': '？', '!': '！', ':': '：', ';': '；' };
const TONES: Record<string, string> = { '\u0304': '1', '\u0301': '2', '\u030c': '3', '\u0300': '4' };

/** The lists behind typed pinyin (see scripts/build-sounds.py). */
export const loadSounds = once(async () => {
  const [sounds, pairs] = await Promise.all([import('./sounds.txt?raw'), import('./pairs.txt?raw')]);
  return parseSounds(sounds.default, pairs.default);
});

export function parseSounds(sounds: string, pairs: string): Sounds {
  const lines = (text: string) => text.split('\n').map((line) => line.split('\t') as [string, string]);
  return {
    words: new Map(lines(sounds).map(([sound, words]) => [sound, words.split(' ').map((word) => {
      const [, tones = '', zh = '', cost] = /^(\d+)(\D+)(\d+)$/.exec(word)!;
      return { zh, tones, cost: Number(cost) };
    })])),
    after: new Map(lines(pairs).map(([word, rest]) => [word, new Map(rest.split(' ').map((next) => {
      const [, zh = '', cost] = /^(\D+)(\d+)$/.exec(next)!;
      return [zh, Number(cost)];
    }))])),
  };
}

/** Splits a run of letters (nihao, hai3shi1, nǐhǎo) into as few syllables as possible, with any letters left over. */
function syllables(sounds: Sounds, run: string, start: number): { found: Syllable[]; rest: string } {
  // Each letter keeps its place in what was typed, with tone marks taken off it.
  const letters = [...run.normalize('NFC')].flatMap((typed, at) => {
    const [letter = '', ...marks] = typed.toLowerCase().normalize('NFD');
    return [{ letter: marks.includes('\u0308') ? 'v' : letter, tone: marks.map((m) => TONES[m] ?? '').join(''), at }];
  });
  const best: Syllable[][] = [[]];
  for (let end = 1; end <= letters.length; end++) {
    for (let from = Math.max(0, end - 7); from < end; from++) {
      const before = best[from];
      const part = letters.slice(from, end);
      const spelled = part.map((l) => l.letter).join('');
      const [, sound = '', digit = ''] = /^'?([a-z]+)([1-9]?)$/.exec(spelled) ?? [];
      if (!before || !sounds.words.has(sound) || (best[end] && best[end].length <= before.length + 1)) continue;
      const syllable: Syllable = { sound, tone: part.map((l) => l.tone).join(''), start: start + letters[from]!.at, end: start + end };
      if (digit) syllable.number = Number(digit);
      best[end] = [...before, syllable];
    }
  }
  const reached = best.length - 1;
  let since = 0;
  const found = best[reached]!.map((s) => {
    since++;
    if (!s.number) return s;
    const span = since;
    since = 0;
    return { ...s, span };
  });
  return { found, rest: run.slice(reached) };
}

/** Reads typed text as pinyin, or undefined when none of it is. */
export function readPinyin(sounds: Sounds, words: Words, text: string): Pinyin | undefined {
  const parts: Pinyin['parts'] = [];
  let pinyin = 0;
  let other = 0;
  let toned = false;
  let entire = true;
  let at = 0;
  for (const { 0: run, index } of text.matchAll(/\p{Script=Latin}[\p{Script=Latin}\p{M}'1-9]*/gu)) {
    parts.push(text.slice(at, index));
    at = index + run.length;
    const { found, rest } = syllables(sounds, run, index);
    const english = isEnglish(words, run.toLowerCase());
    // The last word is still being typed, so the start of a syllable there is no reason to give up on the rest.
    const unfinished = rest && at === text.length && (found.length > 1 || parts.length > 1) && [...sounds.words.keys()].some((s) => s.startsWith(rest.toLowerCase()));
    if (!rest || (unfinished && !english)) {
      parts.push(...found, rest);
      if (found.length > 0 && !english) pinyin++;
      toned ||= found.some((s) => s.tone || s.number);
    } else {
      parts.push(run); // a name, or English
      entire = false;
      other += english ? 3 : 1;
    }
  }
  parts.push(text.slice(at));
  if (!parts.some((p) => typeof p !== 'string')) return undefined;
  return { parts: parts.filter((p) => p !== ''), certain: toned || pinyin > other, entire };
}

/**
 * Names the syllables from one place to another: how many times the first was said before, then all of them.
 * So a pick stays with its word when something is typed in front of it.
 */
function keyOf(said: Syllable[], from: number, to: number): string {
  const first = said[from]!.sound;
  return `${said.slice(0, from).filter((s) => s.sound === first).length} ${soundOf(said, from, to)}`;
}

const soundOf = (said: Syllable[], from: number, to: number) => said.slice(from, to).map((s) => s.sound).join(' ');

/** The likeliest Chinese for syllables in a row, around the words already picked, which `key` names. */
function convert(sounds: Sounds, said: Syllable[], key: (from: number, to: number) => string, picks: Picks): { zh: string; from: number; to: number; options: string[] }[] {
  type Step = { cost: number; from: number; before: string; options: Word[] };
  const steps: Map<string, Step>[] = [new Map([['^', { cost: 0, from: 0, before: '', options: [] }]])];
  /** The words for these syllables, in the order they are numbered. */
  const optionsFor = (from: number, to: number) => {
    const all = sounds.words.get(soundOf(said, from, to)) ?? [];
    const toned = all.filter((w) => said.slice(from, to).every((s, i) => !s.tone || s.tone === w.tones[i]));
    return toned.length > 0 || to - from > 1 ? toned : all;
  };
  const pinned: { from: number; to: number; zh: string }[] = [];
  for (let from = 0; from < said.length; from++) {
    for (let to = from + 1; to <= Math.min(said.length, from + LONGEST); to++) {
      const zh = picks[key(from, to)];
      if (zh) pinned.push({ from, to, zh });
    }
  }
  // A typed number, unless a word was picked there since.
  for (let to = 1; to <= said.length; to++) {
    const { number, span = 1 } = said[to - 1]!;
    if (!number) continue;
    for (const from of [to - span, to - 1]) {
      const zh = optionsFor(from, to)[number - 1]?.zh;
      if (!zh) continue;
      if (!pinned.some((p) => p.from < to && from < p.to)) pinned.push({ from, to, zh });
      break;
    }
  }

  for (let to = 1; to <= said.length; to++) {
    const here = new Map<string, Step>();
    steps.push(here);
    for (let from = Math.max(0, to - LONGEST); from < to; from++) {
      const [pin, other] = pinned.filter((p) => p.from < to && from < p.to);
      // A picked word may start a longer one (jin5 tian: 今天), so what is typed after it reads as it would without the pick.
      if (other || (pin && (pin.from !== from || pin.to > to))) continue;
      const options = optionsFor(from, to);
      for (const { zh, cost } of pin ? options.filter((w) => w.zh.startsWith(pin.zh)) : options) {
        for (const [before, step] of steps[from]!) {
          const total = step.cost + Math.min(cost + UNSEEN, (sounds.after.get(before)?.get(zh) ?? Infinity) + 1);
          if (total < (here.get(zh)?.cost ?? Infinity)) here.set(zh, { cost: total, from, before, options });
        }
      }
    }
  }

  const made: ReturnType<typeof convert> = [];
  let to = said.length;
  let zh = [...steps[to]!].sort(([, a], [, b]) => a.cost - b.cost)[0]?.[0];
  while (to > 0 && zh) {
    const { from, before, options } = steps[to]!.get(zh)!;
    made.unshift({ zh, from, to, options: options.map((o) => o.zh) });
    to = from;
    zh = before;
  }
  return made;
}

/** The Chinese for typed pinyin, each word with the others that sound the same. */
export function choosePinyin(sounds: Sounds, { parts }: Pinyin, picks: Picks): Piece[] {
  const pieces: Piece[] = [];
  const all = parts.filter((part) => typeof part !== 'string');
  let count = 0;
  for (let i = 0; i < parts.length;) {
    const part = parts[i]!;
    if (typeof part === 'string') {
      // Chinese has no spaces; those between two words left as they are stay.
      const literal = part.trim() ? part : '';
      if (literal) pieces.push({ zh: literal.replace(/([,.?!:;])\s*/g, (_, mark: string) => PUNCTUATION[mark]!) });
      i++;
      continue;
    }
    const said: Syllable[] = [];
    for (; i < parts.length; i++) {
      const next = parts[i]!;
      if (typeof next !== 'string') said.push(next);
      else if (next.trim()) break;
    }
    const before = count;
    const key = (from: number, to: number) => keyOf(all, before + from, before + to);
    for (const { zh, from, to, options } of convert(sounds, said, key, picks)) {
      const choice: Choice = { key: key(from, to), word: soundOf(said, from, to), start: said[from]!.start, end: said[to - 1]!.end, options, picked: zh };
      if (to - from > 1) choice.apart = Object.fromEntries([...zh].map((character, n) => [key(from + n, from + n + 1), character]));
      pieces.push({ zh, choice });
    }
    count += said.length;
  }
  return pieces;
}

const numbered = new WeakMap<Sounds, Map<string, { sound: string; number: number }>>();

/** How to type each word with a number: its sound, and its place among the words that sound the same. */
function numberedWords(sounds: Sounds) {
  let found = numbered.get(sounds);
  if (found) return found;
  found = new Map();
  for (const [sound, words] of sounds.words) {
    words.slice(0, 9).forEach(({ zh }, i) => {
      if ((found!.get(zh)?.number ?? Infinity) > i + 1) found!.set(zh, { sound, number: i + 1 });
    });
  }
  numbered.set(sounds, found);
  return found;
}

/** The words that most often follow this one, each with the pinyin and number that type it (shi4, shi'hou2). */
export function nextWords(sounds: Sounds, zh: string): { zh: string; typed: string }[] {
  const typing = numberedWords(sounds);
  const next: { zh: string; typed: string }[] = [];
  for (const [word] of [...sounds.after.get(zh) ?? []].sort(([, a], [, b]) => a - b)) {
    const way = typing.get(word);
    if (!way) continue;
    // An apostrophe where a syllable starts with a vowel (xi'an), and only spellings that read back as these syllables.
    const typed = way.sound.replace(/ (?=[aeo])/g, "'").replaceAll(' ', '') + way.number;
    const { found, rest } = syllables(sounds, typed, 0);
    if (rest || found.map((s) => s.sound).join(' ') !== way.sound) continue;
    next.push({ zh: word, typed });
    if (next.length === 9) break;
  }
  return next;
}
