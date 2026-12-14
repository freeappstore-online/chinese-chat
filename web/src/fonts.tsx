import { useEffect } from 'react';
import { type SettingDefinition, useSetting } from '@freeappstore/sdk/ui';

const LATIN = {
  sans: { label: 'Sans', stack: 'Manrope, system-ui, sans-serif' },
  serif: { label: 'Serif', stack: 'ui-serif, Georgia, serif' },
  display: { label: 'Display', stack: 'Fraunces, Georgia, serif' },
  mono: { label: 'Monospace', stack: 'ui-monospace, Menlo, Consolas, monospace' },
};
const CHINESE = {
  sans: { label: 'Sans (Heiti)', stack: '"PingFang SC", "Microsoft YaHei", "Noto Sans SC", "Noto Sans CJK SC", sans-serif' },
  serif: { label: 'Serif (Songti)', stack: '"Songti SC", SimSun, "Noto Serif SC", "Noto Serif CJK SC", serif' },
  kai: { label: 'Brush (Kaiti)', stack: '"Kaiti SC", STKaiti, KaiTi, serif' },
};
/** Each part of a phrase has its own size and typeface. */
const PARTS: { id: string; label: string; size: number; fonts: Record<string, { label: string; stack: string }> }[] = [
  { id: 'chinese', label: 'Chinese', size: 24, fonts: CHINESE },
  { id: 'pinyin', label: 'Pinyin', size: 12, fonts: LATIN },
  { id: 'english', label: 'English', size: 16, fonts: LATIN },
];

export const FONT_SETTINGS: SettingDefinition[] = PARTS.flatMap(({ id, label, size, fonts }): SettingDefinition[] => [
  { key: `${id}Size`, type: 'slider', label: `${label} size`, min: 10, max: 64, step: 1, default: size },
  { key: `${id}Font`, type: 'select', label: `${label} font`, default: 'sans', options: Object.entries(fonts).map(([value, font]) => ({ value, label: font.label })) },
]);

/** Passes the chosen sizes and typefaces to the `chinese`, `pinyin` and `english` classes in index.css. */
export function Fonts() {
  return PARTS.map((part) => <Font key={part.id} {...part} />);
}

function Font({ id, fonts }: (typeof PARTS)[number]) {
  const [size] = useSetting<number>(`${id}Size`);
  const [font] = useSetting<string>(`${id}Font`);
  useEffect(() => {
    const { style } = document.documentElement;
    style.setProperty(`--${id}-size`, `${size / 16}rem`); // rem keeps the app's own text size setting working
    style.setProperty(`--${id}-font`, fonts[font]!.stack);
  }, [font, fonts, id, size]);
  return null;
}
