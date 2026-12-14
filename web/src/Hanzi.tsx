import { memo, useEffect, useState } from 'react';

type Syllables = typeof import('pinyin-pro').pinyin;
let loaded: Syllables | undefined;

/** Chinese with pinyin over each character. The pinyin dictionary loads on first use. */
export const Hanzi = memo(function Hanzi({ text, className = '' }: { text: string; className?: string }) {
  const [pinyin, setPinyin] = useState<Syllables | undefined>(() => loaded);
  useEffect(() => {
    if (loaded) return;
    let live = true;
    // Without the dictionary (offline before its first use) the characters still show.
    import('pinyin-pro').then((m) => { loaded = m.pinyin; if (live) setPinyin(() => loaded); }, () => {});
    return () => { live = false; };
  }, []);

  return (
    <span lang="zh-CN" className={`chinese ${className}`}>
      {pinyin
        ? pinyin(text, { type: 'all' }).map((c, i) => c.isZh
          ? <ruby key={i} className="px-[0.06em]">{c.origin}<rt className="pinyin font-normal text-muted">{c.pinyin}</rt></ruby>
          : <span key={i}>{c.origin}</span>)
        : text}
    </span>
  );
});
