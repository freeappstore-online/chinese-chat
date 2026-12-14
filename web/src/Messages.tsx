import { Fragment, memo, type ReactNode } from 'react';
import { Hanzi } from './Hanzi';
import type { Selection } from './Meanings';
import { IconButton } from './IconButton';
import type { Message } from './model';

const DAY = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

type Props = {
  messages: Message[];
  /** The messages being translated. */
  pending: ReadonlySet<string>;
  canTranslate: boolean;
  /** The words tapped to see what they mean. */
  selection: Selection | null;
  onWord: (message: Message, at: number) => void;
  onOpen: (message: Message) => void;
  onPlay: (zh: string) => void;
  onTranslate: (message: Message) => void;
};

/** Everything said, under a heading for each day. Memoised, so typing stays quick in a long conversation. */
export const Messages = memo(function Messages({ messages, pending, canTranslate, selection, onWord, onOpen, onPlay, onTranslate }: Props) {
  let shown = '';
  return (
    <ol className="flex flex-col gap-2" aria-live="polite">
      {messages.map((m) => {
        const day = DAY.format(m.at);
        const heading = day !== shown;
        shown = day;
        return (
          <Fragment key={m.id}>
            {heading && <li className="py-2 text-center text-sm text-muted">{day}</li>}
            <li className={`flex items-end gap-1 ${m.who === 'me' ? 'flex-row-reverse' : ''}`}>
              <div className="min-w-0 max-w-[85%]">
                <Bubble mine={m.who === 'me'}>
                  {m.zh && <Hanzi text={m.zh} className="block" selected={selection?.id === m.id ? selection.at : undefined} onWord={(at) => onWord(m, at)} />}
                  {m.en && <button type="button" onClick={() => onOpen(m)} aria-label={`Open and play: ${m.en}`} className="english block text-start">{m.en}</button>}
                  {pending.has(m.id) && <span className="text-sm text-muted">Translating…</span>}
                </Bubble>
              </div>
              <IconButton name="more" label="Edit, delete or add beside" onClick={() => onOpen(m)} />
              {m.zh && <IconButton name="play" label="Play in Chinese" onClick={() => onPlay(m.zh)} />}
              {canTranslate && !pending.has(m.id) && !(m.zh && m.en) && (
                <button type="button" onClick={() => onTranslate(m)} className="min-h-11 px-2 text-sm font-semibold text-accent">Translate</button>
              )}
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
});

export function Bubble({ mine, children }: { mine: boolean; children: ReactNode }) {
  return <span className={`block rounded-2xl px-4 py-2 ${mine ? 'rounded-ee-sm bg-accent-soft' : 'rounded-es-sm border border-line bg-panel'}`}>{children}</span>;
}
