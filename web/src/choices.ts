/** English words to Chinese ones, the likeliest first. */
export type Words = Map<string, string[]>;
/** Which Chinese word was picked for an English one, in the phrase being typed. */
export type Picks = Record<string, string>;
/** The word being typed, and the Chinese words there are for it. The first is the translator's. */
export type Choices = { word: string; options: string[] };

const MOST = 6;

let loaded: Promise<Words> | undefined;
/** The word list (CC-CEDICT, see scripts/build-words.py) loads when typing starts. */
export function loadWords(): Promise<Words> {
  return (loaded ??= import('./words.txt?raw').then(({ default: text }) => parseWords(text)));
}

export const parseWords = (text: string): Words => new Map(text.split('\n').map((line) => {
  const [english = '', chinese = ''] = line.split('\t');
  return [english, chinese.split(' ')];
}));

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}' -]+/gu, ' ').replace(/\s+/g, ' ').trim();
const segmenter = new Intl.Segmenter('zh', { granularity: 'word' });
const bare = (zh: string) => zh.replace(/[\p{P}\s]+$/u, '');

/** A word as listed, or the listed form of a plural or a verb with an ending. */
function find(words: Words, word: string): string[] | undefined {
  const forms = [word, word.replace(/s$/, ''), word.replace(/es$/, ''), word.replace(/ies$/, 'y'), word.replace(/(ed|ing)$/, ''), word.replace(/(ed|ing)$/, 'e')];
  return forms.map((form) => words.get(form)).find(Boolean);
}

/** Where in `zh` a listed word is, if the translator used one: as a word of its own, or else as part of one (很累). */
function usedFor(zh: string, listed: string[]): { segment: string; index: number } | undefined {
  const whole = [...segmenter.segment(zh)].find(({ segment }) => listed.includes(segment));
  if (whole) return whole;
  const [segment] = listed.filter((word) => zh.includes(word)).sort((a, b) => b.length - a.length);
  return segment ? { segment, index: zh.indexOf(segment) } : undefined;
}

/** What can be picked for the last word (or words) of the English `text`, translated as `zh`. */
export function choicesFor(words: Words, text: string, zh: string): Choices | null {
  const typed = plain(text).split(' ');
  for (let count = Math.min(3, typed.length); count > 0; count--) {
    const word = typed.slice(-count).join(' ');
    const listed = find(words, word);
    if (!listed) continue;
    const first = count === typed.length ? bare(zh) : usedFor(zh, listed)?.segment;
    if (!first) continue;
    const options = [...new Set([first, ...listed])].slice(0, MOST);
    if (options.length > 1) return { word, options };
  }
  return null;
}

/** The translation with the picked words in place of the translator's. */
export function applyPicks(words: Words, text: string, zh: string, picks: Picks): string {
  const typed = plain(text);
  for (const [word, picked] of Object.entries(picks)) {
    if (typed === word) return picked;
    if (!` ${typed} `.includes(` ${word} `)) continue;
    const used = usedFor(zh, find(words, word) ?? []);
    if (used) zh = zh.slice(0, used.index) + picked + zh.slice(used.index + used.segment.length);
  }
  return zh;
}
