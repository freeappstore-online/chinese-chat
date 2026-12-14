/** Chinese words to what they mean in English, for each way they are said, the main one first. */
export type Dictionary = Map<string, { said: string; english: string }[]>;

let loaded: Promise<Dictionary> | undefined;
/** The dictionary (CC-CEDICT, see scripts/build-meanings.py) loads when a word is first tapped. */
export function loadDictionary(): Promise<Dictionary> {
  return (loaded ??= import('./meanings.txt?raw').then(({ default: text }) => parseDictionary(text)));
}

export const parseDictionary = (text: string): Dictionary => new Map(text.split('\n').map((line) => {
  const [word = '', ...readings] = line.split('\t');
  return [word, readings.map((reading) => {
    const at = reading.indexOf('=');
    return { said: reading.slice(0, at), english: reading.slice(at + 1) };
  })];
}));

/** What a word means, said as it is here (`syllables`, such as zhang3) when it can be said in more than one way. */
export function meaningOf(dictionary: Dictionary, word: string, syllables: string[]): string | undefined {
  const readings = dictionary.get(word);
  const said = syllables.map((s) => s.replace(/0$/, '5')).join('');
  return (readings?.find((r) => r.said === said) ?? readings?.[0])?.english;
}

/** Selected words that stand next to each other, joined up. */
export function phrases(words: string[], at: number[]): string[] {
  const runs: number[][] = [];
  for (const place of [...at].sort((a, b) => a - b)) {
    const last = runs.at(-1);
    if (last?.at(-1) === place - 1) last.push(place);
    else runs.push([place]);
  }
  return runs.filter((run) => run.length > 1).map((run) => run.map((place) => words[place]).join(''));
}
