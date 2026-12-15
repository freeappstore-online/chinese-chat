import type { Choice } from './choices';
import { Hanzi } from './Hanzi';

/** The numbered Chinese words to choose from for one typed word: on a phone, one row to swipe. */
export function WordOptions({ choice, about, onPick, onTakeApart }: { choice: Choice; about?: string; onPick: (option: string) => void; onTakeApart: (choice: Choice) => void }) {
  return (
    <div className="px-2 pb-2">
      <p className="pb-1 text-sm text-muted">
        <span className="pointer-coarse:hidden">{about ?? `“${choice.word}”`}: Shift + number or ↑ ↓ to choose. Click another word above to change it.</span>
        {choice.apart && <button type="button" onClick={() => onTakeApart(choice)} className="min-h-11 px-2 font-semibold text-accent">Choose each character</button>}
      </p>
      <ul aria-label={about ?? `Chinese for “${choice.word}”`} className="flex gap-1 overflow-x-auto md:max-h-[30dvh] md:flex-wrap md:overflow-y-auto">
        {choice.options.map((option, i) => (
          <li key={option} className="shrink-0">
            <button
              type="button"
              ref={option === choice.picked ? (button) => button?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) : undefined}
              aria-pressed={option === choice.picked}
              onClick={() => onPick(option)}
              className={`flex min-h-11 items-center gap-2 rounded border px-2 ${option === choice.picked ? 'border-accent bg-accent-soft' : 'border-line bg-panel'}`}
            >
              {i < 9 && <span className="font-bold text-accent pointer-coarse:hidden">{i + 1}</span>}
              <Hanzi text={option} className="pt-1" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The option a key press asks for: Shift or Option with its number, or the arrows. */
export function optionFor(e: { key: string; code: string; shiftKey: boolean; altKey: boolean }, { options, picked }: Choice): string | undefined {
  const number = /^Digit([1-9])$/.exec(e.code)?.[1];
  if (number && (e.altKey || e.shiftKey)) {
    const option = options[Number(number) - 1];
    // Shift+1 is an exclamation mark, and the first option is there already unless another was picked.
    return number === '1' && option === picked && !e.altKey ? undefined : option;
  }
  if (e.shiftKey || e.altKey || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return undefined;
  return options[(options.indexOf(picked) + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length];
}
