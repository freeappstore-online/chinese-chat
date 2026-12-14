import { type KeyboardEvent, type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { getPreference, removePreference, setPreference } from '@freeappstore/sdk/persist';
import { NeedsKeyError, type Translation } from './ai';
import { choiceAt, chooseWords, loadWords, type Picks, type Piece, type Words } from './choices';
import { Hanzi } from './Hanzi';
import { Icon } from './Icon';
import { isMandarin, type Message, type Speaker } from './model';
import { DRAFTS } from './store';
import type { Translate } from './useTranslators';

/** OpenAI and the bigger model wait for a pause in typing; the browser's translator keeps up with every key. */
const TYPING_PAUSE_MS = 500;
const isString = (value: unknown): value is string => typeof value === 'string';
const joined = (pieces: Piece[]) => pieces.map((piece) => piece.zh).join('');

type Props = {
  chatId: string;
  name?: string;
  messages: Message[];
  translators: Translate[];
  instant: boolean;
  needsKey: () => void;
  input: RefObject<HTMLTextAreaElement | null>;
  /** The microphone button. */
  children: ReactNode;
  /** A phrase to add, and the translators to run on it in turn. */
  onSend: (who: Speaker, text: string, translators: Translate[]) => void;
};

/** The text box, with the translation and the words to choose from above it while typing. */
export function Composer({ chatId, name, messages, translators, instant, needsKey, input, children, onSend }: Props) {
  const [draft, setDraft] = useState(() => {
    const saved = getPreference(DRAFTS, chatId, isString);
    return (saved.ok && saved.value) || '';
  });
  const text = draft.trim();
  const [who, setWho] = useState<Speaker>('me');
  const recent = useRef(messages);
  recent.current = messages;

  useEffect(() => {
    if (draft) setPreference(DRAFTS, chatId, draft);
    else removePreference(DRAFTS, chatId);
  }, [chatId, draft]);

  // The translation of what is in the box. Sending takes it over.
  const latest = useRef<{ text: string; who: Speaker; result: Promise<Translation> } | null>(null);
  const [preview, setPreview] = useState<(Translation & { text: string }) | null>(null);
  useEffect(() => {
    const run = translators[0];
    if (!text) return setPreview(null);
    if (!run) return;
    const stale = new AbortController();
    const timer = setTimeout(() => {
      const result = run(who, text, recent.current, stale.signal);
      latest.current = { text, who, result };
      result.then((translation) => {
        if (latest.current?.result === result) setPreview({ text, ...translation });
      }, (error: unknown) => {
        if (latest.current?.result === result) latest.current = null; // sending tries again
        if (error instanceof NeedsKeyError) needsKey();
      });
    }, instant ? 0 : TYPING_PAUSE_MS);
    return () => {
      clearTimeout(timer);
      if (latest.current) stale.abort();
    };
  }, [instant, needsKey, text, translators, who]);

  // Typing English: other Chinese words for each word, following the cursor.
  const [words, setWords] = useState<Words | null>(null);
  const [picks, setPicks] = useState<Picks>({});
  const [cursor, setCursor] = useState(draft.length);
  const indent = draft.length - draft.trimStart().length;
  const typing = !!text;
  useEffect(() => { if (typing) loadWords().then(setWords, () => {}); else setPicks({}); }, [typing]);
  const pieces = useMemo<Piece[]>(() => {
    if (!preview) return [];
    return words && !isMandarin(preview.text) ? chooseWords(words, preview.text, preview.zh, picks) : [{ zh: preview.zh }];
  }, [picks, preview, words]);
  const choice = choiceAt(pieces, cursor - indent);

  const pick = (option: string | undefined) => {
    if (choice && option) setPicks((all) => ({ ...all, [choice.word]: option }));
    input.current?.focus();
  };
  const goTo = (end: number) => {
    input.current?.focus();
    input.current?.setSelectionRange(indent + end, indent + end);
    setCursor(indent + end);
  };

  const send = () => {
    if (!text) return;
    const made = latest.current?.text === text && latest.current.who === who ? latest.current.result : null;
    const runs: Translate[] = made ? [() => made, ...translators.slice(1)] : translators;
    const [first] = runs;
    const picked = words && Object.keys(picks).length > 0 && !isMandarin(text);
    // Picked words are what the person wants to say, so no better translator replaces them.
    onSend(who, text, picked && first ? [async (...about) => {
      const translation = await first(...about);
      return { ...translation, zh: joined(chooseWords(words, text, translation.zh, picks)) };
    }] : runs);
    latest.current = null;
    setPreview(null);
    setDraft('');
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); return send(); }
    if (!choice) return;
    const { options, picked } = choice;
    const number = /^Digit([1-9])$/.exec(e.code)?.[1];
    if (number && (e.altKey || e.shiftKey)) {
      const option = options[Number(number) - 1];
      // Shift+1 is an exclamation mark, and the first option is there already unless another was picked.
      if (!option || (number === '1' && option === picked && !e.altKey)) return;
      e.preventDefault();
      pick(option);
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      pick(options[(options.indexOf(picked) + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length]);
    }
  };

  return (
    <>
      {text && preview && (
        <div className="max-h-[30dvh] overflow-y-auto overscroll-contain px-2 pb-2">
          <p className="flex flex-wrap items-end">
            {pieces.map((piece, i) => (piece.choice ? (
              <button
                key={i}
                type="button"
                aria-label={`Change ${piece.zh} (${piece.choice.word})`}
                aria-pressed={piece.choice.word === choice?.word}
                onClick={() => goTo(piece.choice!.end)}
                className={`border-b-2 ${piece.choice.word === choice?.word ? 'border-accent bg-accent-soft' : 'border-line-strong'}`}
              >
                <Hanzi text={piece.zh} />
              </button>
            ) : <Hanzi key={i} text={piece.zh} className="border-b-2 border-transparent" />))}
          </p>
          {isMandarin(text) && <span className="english block">{preview.en}</span>}
        </div>
      )}
      {text && choice && (
        <div className="px-2 pb-2">
          <p className="pb-1 text-sm text-muted">“{choice.word}”: Shift + number or ↑ ↓ to choose. Click another word above to change it.</p>
          <ul aria-label={`Chinese for “${choice.word}”`} className="flex max-h-[30dvh] flex-wrap gap-1 overflow-y-auto">
            {choice.options.map((option, i) => (
              <li key={option}>
                <button
                  type="button"
                  aria-pressed={option === choice.picked}
                  onClick={() => pick(option)}
                  className={`flex min-h-11 items-center gap-2 rounded border px-2 ${option === choice.picked ? 'border-accent bg-accent-soft' : 'border-line bg-panel'}`}
                >
                  <span className="font-bold text-accent">{i + 1}</span>
                  <Hanzi text={option} className="pt-1" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
        {children}
        <button
          type="button"
          aria-label={`Typing for ${who === 'me' ? 'me' : 'them'}. Switch.`}
          onClick={() => setWho(who === 'me' ? 'them' : 'me')}
          className={`h-11 w-20 shrink-0 rounded-full text-sm font-bold ${who === 'me' ? 'bg-accent-soft' : 'border border-line-strong bg-panel'}`}
        >
          <span className="block truncate px-2">{who === 'me' ? 'Me' : name || 'Them'}</span>
        </button>
        <textarea
          ref={input}
          aria-label={who === 'me' ? 'What you want to say' : 'What they said'}
          placeholder={who === 'me' ? 'What you say…' : `What ${name || 'they'} said…`}
          rows={1}
          value={draft}
          onChange={(e) => { setDraft(e.target.value); setCursor(e.target.selectionStart); }}
          onSelect={(e) => setCursor(e.currentTarget.selectionStart)}
          onKeyDown={onKeyDown}
          enterKeyHint="send"
          className="field-sizing-content max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-3xl border border-line-strong bg-paper px-4 py-2 text-ink"
        />
        <button type="submit" aria-label="Send" disabled={!text} className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-paper disabled:opacity-40">
          <Icon name="send" />
        </button>
      </form>
    </>
  );
}
