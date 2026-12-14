import { memo, type ReactNode, useEffect, useState } from 'react';
import { splitWords } from './choices';
import { isMandarin } from './model';

type Syllables = typeof import('pinyin-pro').pinyin;
let loaded: Syllables | undefined;

type Props = {
  text: string;
  className?: string;
  /** Makes each word a button, called with its place among the words. */
  onWord?: (at: number) => void;
  /** The places of the selected words. */
  selected?: number[];
};

/** Chinese with pinyin over each character. The pinyin dictionary loads on first use. */
export const Hanzi = memo(function Hanzi({ text, className = '', onWord, selected }: Props) {
  const [pinyin, setPinyin] = useState<Syllables | undefined>(() => loaded);
  useEffect(() => {
    if (loaded) return;
    let live = true;
    // Without the dictionary (offline before its first use) the characters still show.
    import('pinyin-pro').then((m) => { loaded = m.pinyin; if (live) setPinyin(() => loaded); }, () => {});
    return () => { live = false; };
  }, []);

  // Read as a whole, since how a character is said depends on the ones around it.
  const characters: { origin: string; shown: ReactNode }[] = pinyin
    ? pinyin(text, { type: 'all' }).map((c, i) => ({
      origin: c.origin,
      shown: c.isZh
        ? <ruby key={i} className="px-[0.06em]">{c.origin}<rt className="pinyin font-normal text-muted">{c.pinyin}</rt></ruby>
        : <span key={i}>{c.origin}</span>,
    }))
    : [...text].map((origin) => ({ origin, shown: origin }));

  let next = 0;
  /** Each word as a button, kept on one line with the punctuation after it. */
  const words = (press: (at: number) => void) => {
    const groups: ReactNode[][] = [];
    splitWords(text).forEach((word, at) => {
      const own: ReactNode[] = [];
      for (let length = 0; length < word.length && next < characters.length; next++) {
        own.push(characters[next]!.shown);
        length += characters[next]!.origin.length;
      }
      const chosen = !!selected?.includes(at);
      const shown = isMandarin(word) ? (
        <button key={at} type="button" aria-label={`What ${word} means`} aria-pressed={chosen} onClick={() => press(at)} className={`rounded ${chosen ? 'bg-accent text-paper [&_rt]:text-paper' : 'hover:bg-line'}`}>{own}</button>
      ) : <span key={at}>{own}</span>;
      if (/^\p{P}+$/u.test(word) && groups.length > 0) groups.at(-1)!.push(shown);
      else groups.push([shown]);
    });
    return groups.map((group, i) => (group.length > 1 ? <span key={i} className="whitespace-nowrap">{group}</span> : group));
  };

  return (
    <span lang="zh-CN" className={`chinese ${className}`}>
      {onWord ? words(onWord) : characters.map((c) => c.shown)}
    </span>
  );
});
