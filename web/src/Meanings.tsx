import { useCallback, useEffect, useRef, useState } from 'react';
import { Hanzi } from './Hanzi';
import { IconButton } from './IconButton';
import { loadDictionary, meaningOf, phrases } from './dictionary';
import { useFreeTranslate } from './useTranslators';

/** The words tapped in one phrase, by their places in it. */
export type Selection = { id: string; at: number[] };

/** Selecting words, in one phrase at a time. Esc clears them. */
export function useSelection() {
  const [selection, setSelection] = useState<Selection | null>(null);
  const latest = useRef(selection);
  latest.current = selection;
  const clear = useCallback(() => setSelection(null), []);
  /** Selects a word or takes it out again. True when it is the first in its phrase. */
  const toggle = useCallback((id: string, at: number): boolean => {
    const before = latest.current?.id === id ? latest.current.at : [];
    const after = before.includes(at) ? before.filter((place) => place !== at) : [...before, at];
    setSelection(after.length > 0 ? { id, at: after } : null);
    return before.length === 0;
  }, []);

  const selecting = !!selection;
  useEffect(() => {
    if (!selecting) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.isComposing) clear(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [clear, selecting]);

  return { selection, toggle, clear };
}

type Row = { zh: string; en: string };

/** What the selected words mean: each by itself, and those next to each other together. Each can be played. */
export function Meanings({ words, at, onPlay, onClear }: { words: string[]; at: number[]; onPlay: (zh: string) => void; onClear: () => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const translateFree = useFreeTranslate();
  const wanted = JSON.stringify([words, at]);
  useEffect(() => {
    let live = true;
    const [words, at] = JSON.parse(wanted) as [string[], number[]];
    // While the translator is still downloading the dictionary answers alone.
    const translated = async (zh: string) => (translateFree ? translateFree(zh).then(({ en }) => en, () => '') : '');
    const find = async (): Promise<Row[]> => {
      const [dictionary, { pinyin }] = await Promise.all([loadDictionary(), import('pinyin-pro')]);
      const syllables = pinyin(words.join(''), { toneType: 'num', v: true, type: 'array' });
      const single = [...at].sort((a, b) => a - b).map(async (place) => {
        const zh = words[place]!;
        const start = words.slice(0, place).join('').length;
        return { zh, en: meaningOf(dictionary, zh, syllables.slice(start, start + zh.length)) ?? await translated(zh) };
      });
      const together = phrases(words, at).map(async (zh) => ({ zh, en: await translated(zh) }));
      return [...(await Promise.all(together)).filter((row) => row.en), ...await Promise.all(single)];
    };
    find().then((found) => { if (live) setRows(found); }, () => { if (live) setRows([{ zh: '', en: 'The dictionary could not be loaded.' }]); });
    return () => { live = false; };
  }, [translateFree, wanted]);

  return (
    <div role="status" className="my-1 flex items-start gap-2 rounded border border-line bg-panel ps-3">
      <dl className="grid max-h-[30dvh] min-w-0 flex-1 grid-cols-[auto_auto_1fr] items-center gap-x-3 overflow-y-auto py-1 [--chinese-size:22px]">
        {rows.map(({ zh, en }, i) => (
          <div key={i} className="contents">
            <dt><Hanzi text={zh} /></dt>
            <dd>{zh && <IconButton name="play" label={`Play ${zh}`} onClick={() => onPlay(zh)} />}</dd>
            <dd className="english pb-1">{en || 'No meaning found.'}</dd>
          </div>
        ))}
      </dl>
      <IconButton name="close" label="Clear the selected words (Esc)" onClick={onClear} />
    </div>
  );
}
