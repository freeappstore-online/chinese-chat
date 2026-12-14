import { once } from './once';

/** English words to Chinese ones, the likeliest first. */
export type Words = Map<string, string[]>;
/** Which Chinese word was picked for each choice in the phrase being typed, by its key. */
export type Picks = Record<string, string>;
/** A typed word (from `start` to `end`), English or pinyin, and the Chinese there is for it. */
export type Choice = {
  key: string;
  word: string;
  start: number;
  end: number;
  options: string[];
  picked: string;
  /** Pinyin of several syllables: the picks that let each character be chosen by itself, as for a name. */
  apart?: Picks;
};
/** A piece of the Chinese, and the choice it came from when there is one. */
export type Piece = { zh: string; choice?: Choice };

/** As many as there are number keys. */
const MOST = 9;

/** The word list (CC-CEDICT, see scripts/build-words.py) behind the choices for English. */
export const loadWords = once(async () => parseWords((await import('./words.txt?raw')).default));

export const parseWords = (text: string): Words => new Map(text.split('\n').map((line) => {
  const [english = '', chinese = ''] = line.split('\t');
  return [english, chinese.split(' ')];
}));

/** Words that only hold an English sentence together, so there is nothing to choose. */
const GRAMMAR = new Set(['a', 'an', 'the', 'to', 'of', 'is', 'am', 'are', 'be', 'was', 'were', 'do', 'does', 'it', 'and']);

const segmenter = new Intl.Segmenter('zh', { granularity: 'word' });

/** Chinese text as its words, punctuation included. */
export const splitWords = (zh: string) => [...segmenter.segment(zh)].map(({ segment }) => segment);

/** Whether this is an English word the list knows. */
export const isEnglish = (words: Words, word: string) => GRAMMAR.has(word) || !!find(words, word);

/** A word as listed, or the listed form of a plural or a verb with an ending. */
function find(words: Words, word: string): string[] | undefined {
  const forms = [word, word.replace(/s$/, ''), word.replace(/es$/, ''), word.replace(/ies$/, 'y'), word.replace(/(ed|ing)$/, ''), word.replace(/(ed|ing)$/, 'e')];
  return forms.map((form) => words.get(form)).find(Boolean);
}

/**
 * Splits the Chinese for an English phrase into pieces, with the words that can be changed and the
 * picks already made in place.
 */
export function chooseWords(words: Words, text: string, zh: string, picks: Picks): Piece[] {
  const typed = [...text.matchAll(/[\p{L}'-]+/gu)].map(({ 0: word, index }) => ({ word: word.toLowerCase(), start: index, end: index + word.length }));
  const segments = [...segmenter.segment(zh)].map(({ segment, index }) => ({ zh: segment, at: index }));
  const used: { at: number; length: number; choice: Choice }[] = [];
  const free = (at: number, length: number) => used.every((u) => at >= u.at + u.length || at + length <= u.at);

  /** Where the translator used one of these words: as a word of its own, or else as part of one (很累). */
  const locate = (listed: string[]) => {
    const whole = segments.find((s) => listed.includes(s.zh) && free(s.at, s.zh.length));
    if (whole) return whole;
    const parts = listed.map((word) => ({ zh: word, at: zh.indexOf(word) })).filter((p) => p.at >= 0 && free(p.at, p.zh.length));
    return parts.sort((a, b) => b.zh.length - a.zh.length)[0];
  };

  for (let i = 0; i < typed.length;) {
    let taken = 1;
    for (let count = Math.min(3, typed.length - i); count > 0; count--) {
      const part = typed.slice(i, i + count);
      const word = part.map((p) => p.word).join(' ');
      const listed = GRAMMAR.has(word) ? undefined : find(words, word);
      if (!listed) continue;
      const found = count === typed.length ? { zh: zh.replace(/[\p{P}\s]+$/u, ''), at: 0 } : locate(listed);
      if (!found?.zh) continue;
      const options = [...new Set([found.zh, ...listed])].slice(0, MOST);
      if (options.length > 1) {
        const picked = options.includes(picks[word] ?? '') ? picks[word]! : found.zh;
        used.push({ at: found.at, length: found.zh.length, choice: { key: word, word, start: part[0]!.start, end: part.at(-1)!.end, options, picked } });
      }
      taken = count;
      break;
    }
    i += taken;
  }

  const pieces: Piece[] = [];
  let at = 0;
  for (const { at: start, length, choice } of used.sort((a, b) => a.at - b.at)) {
    if (start > at) pieces.push({ zh: zh.slice(at, start) });
    pieces.push({ zh: choice.picked, choice });
    at = start + length;
  }
  if (at < zh.length) pieces.push({ zh: zh.slice(at) });
  return pieces;
}

/** The Chinese the pieces make up. */
export const joined = (pieces: Piece[]) => pieces.map((piece) => piece.zh).join('');

/** The choice for the word the cursor is on, or else the last one before it. */
export function choiceAt(pieces: Piece[], cursor: number): Choice | undefined {
  const choices = pieces.flatMap((p) => p.choice ?? []).sort((a, b) => a.start - b.start);
  return choices.filter((c) => c.start <= cursor).at(-1) ?? choices[0];
}
