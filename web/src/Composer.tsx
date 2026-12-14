import { type KeyboardEvent, type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { getPreference, removePreference, setPreference } from '@freeappstore/sdk/persist';
import { NeedsKeyError, type Translation } from './ai';
import { type Choice, choiceAt, chooseWords, loadWords, splitWords, type Picks, type Piece, type Words } from './choices';
import { Hanzi } from './Hanzi';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { Meanings, useSelection } from './Meanings';
import { choosePinyin, loadSounds, readPinyin, type Sounds } from './pinyin';
import { isMandarin, type Message, type Speaker } from './model';
import { DRAFTS } from './store';
import type { Translate } from './useTranslators';

/** OpenAI and the bigger model wait for a pause in typing; the browser's translator keeps up with every key. */
const TYPING_PAUSE_MS = 500;
const DRAFT = 'draft';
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
  onPlay: (zh: string) => void;
  /** The microphone button. */
  children: ReactNode;
  /** A phrase to add, and the translators to run on it in turn. */
  onSend: (who: Speaker, text: string, translators: Translate[]) => void;
};

/** The text box, with the translation and the words to choose from above it while typing. */
export function Composer({ chatId, name, messages, translators, instant, needsKey, input, onPlay, children, onSend }: Props) {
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

  // Other Chinese for each typed word: the same meaning for English, the same sound for pinyin.
  const [lists, setLists] = useState<{ words: Words; sounds: Sounds } | null>(null);
  const [picks, setPicks] = useState<Picks>({});
  const [readAs, setReadAs] = useState<'pinyin' | 'english' | null>(null);
  const typing = !!text;
  useEffect(() => {
    if (typing) Promise.all([loadWords(), loadSounds()]).then(([words, sounds]) => setLists({ words, sounds }), () => {});
    else { setPicks({}); setReadAs(null); }
  }, [typing]);
  const pinyin = useMemo(() => (lists && text && !isMandarin(text) ? readPinyin(lists.sounds, lists.words, text) : undefined), [lists, text]);
  const asPinyin = !!pinyin && (readAs ? readAs === 'pinyin' : pinyin.certain);
  const fromPinyin = useMemo(() => (asPinyin ? choosePinyin(lists!.sounds, pinyin, picks) : null), [asPinyin, lists, picks, pinyin]);
  /** What is being said: the box as it is, or the Chinese its pinyin stands for. */
  const said = fromPinyin ? joined(fromPinyin) : text;

  // The translation of what is in the box. Sending takes it over.
  const latest = useRef<{ text: string; who: Speaker; result: Promise<Translation> } | null>(null);
  const [preview, setPreview] = useState<(Translation & { text: string }) | null>(null);
  useEffect(() => {
    const run = translators[0];
    if (!said) return setPreview(null);
    if (!run) return;
    const stale = new AbortController();
    const timer = setTimeout(() => {
      const result = run(who, said, recent.current, stale.signal);
      latest.current = { text: said, who, result };
      result.then((translation) => {
        if (latest.current?.result === result) setPreview({ text: said, ...translation });
      }, (error: unknown) => {
        if (latest.current?.result === result) latest.current = null; // sending tries again
        if (error instanceof NeedsKeyError) needsKey();
      });
    }, instant ? 0 : TYPING_PAUSE_MS);
    return () => {
      clearTimeout(timer);
      if (latest.current) stale.abort();
    };
  }, [instant, needsKey, said, translators, who]);

  // The choices on show follow the cursor, until another word is clicked.
  const [cursor, setCursor] = useState(draft.length);
  const indent = draft.length - draft.trimStart().length;
  const [clicked, setClicked] = useState<string | null>(null);
  const moveTo = (position: number) => {
    if (position === cursor) return;
    setCursor(position);
    setClicked(null);
  };
  const pieces = useMemo<Piece[]>(() => {
    if (fromPinyin) return fromPinyin;
    if (!preview) return [];
    return lists && !isMandarin(preview.text) ? chooseWords(lists.words, preview.text, preview.zh, picks) : [{ zh: preview.zh }];
  }, [fromPinyin, lists, picks, preview]);
  // The words that can be tapped: those with choices, and the ones in between.
  const shown = useMemo<Piece[]>(() => pieces.flatMap((piece) => (piece.choice ? [piece] : splitWords(piece.zh).map((zh) => ({ zh })))), [pieces]);
  const { selection, toggle, clear } = useSelection();
  useEffect(clear, [clear, text]); // typing moves the words about
  const choice = pieces.find((p) => p.choice?.key === clicked)?.choice ?? choiceAt(pieces, cursor - indent);

  const pick = (option: string | undefined) => {
    if (choice && option) setPicks((all) => ({ ...all, [choice.key]: option }));
    input.current?.focus();
  };
  /** Plays the phrase as it would be sent. Selecting more words does not play it again. */
  const play = () => {
    onPlay(joined(pieces));
    input.current?.focus();
  };
  const takeApart = ({ key, apart }: Choice) => {
    setPicks(({ [key]: _, ...others }) => ({ ...others, ...apart }));
    setClicked(Object.keys(apart!)[0]!);
    input.current?.focus();
  };

  const send = () => {
    if (!text) return;
    const made = latest.current?.text === said && latest.current.who === who ? latest.current.result : null;
    const runs: Translate[] = made ? [() => made, ...translators.slice(1)] : translators;
    const [first] = runs;
    const picked = lists && !fromPinyin && Object.keys(picks).length > 0 && !isMandarin(text);
    // Picked words are what the person wants to say, so no better translator replaces them.
    onSend(who, said, picked && first ? [async (...about) => {
      const translation = await first(...about);
      return { ...translation, zh: joined(chooseWords(lists.words, text, translation.zh, picks)) };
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
      {text && pieces.length > 0 && (
        <div className="max-h-[30dvh] overflow-y-auto overscroll-contain px-2 pb-2">
          {/* Clicking the phrase plays it; on a word, it shows what it means and the choices for it too. The button is for the keyboard. */}
          <div className="flex cursor-pointer flex-wrap items-end" onClick={play}>
            {shown.map((piece, i) => (isMandarin(piece.zh) ? (
              <button
                key={i}
                type="button"
                aria-label={`What ${piece.zh} means${piece.choice ? ` (${piece.choice.word})` : ''}`}
                aria-pressed={!!selection?.at.includes(i)}
                onClick={(e) => {
                  if (selection) { e.stopPropagation(); input.current?.focus(); }
                  if (piece.choice) setClicked(piece.choice.key);
                  toggle(DRAFT, i);
                }}
                className={`border-b-2 ${selection?.at.includes(i) ? 'bg-accent-soft' : ''} ${!piece.choice ? 'border-transparent' : piece.choice.key === choice?.key ? 'border-accent' : 'border-line-strong'}`}
              >
                <Hanzi text={piece.zh} />
              </button>
            ) : <Hanzi key={i} text={piece.zh} className="border-b-2 border-transparent" />))}
            <IconButton name="play" label="Play before sending" onClick={() => {}} />
          </div>
          {preview && isMandarin(said) && isMandarin(preview.text) && <span className="english block">{preview.en}</span>}
        </div>
      )}
      {text && selection && <Meanings words={shown.map((piece) => piece.zh)} at={selection.at} onClear={clear} />}
      {text && pinyin && (asPinyin || pinyin.entire) && (
        <button type="button" onClick={() => { setReadAs(asPinyin ? 'english' : 'pinyin'); setPicks({}); input.current?.focus(); }} className="min-h-11 px-2 text-sm font-semibold text-accent">
          {asPinyin ? 'This is English, not pinyin' : 'This is pinyin, not English'}
        </button>
      )}
      {text && choice && (
        <div className="px-2 pb-2">
          <p className="pb-1 text-sm text-muted">“{choice.word}”: Shift + number or ↑ ↓ to choose. Click another word above to change it.
            {choice.apart && <button type="button" onClick={() => takeApart(choice)} className="min-h-11 px-2 font-semibold text-accent">Choose each character</button>}
          </p>
          <ul aria-label={`Chinese for “${choice.word}”`} className="flex max-h-[30dvh] flex-wrap gap-1 overflow-y-auto">
            {choice.options.map((option, i) => (
              <li key={option}>
                <button
                  type="button"
                  ref={option === choice.picked ? (button) => button?.scrollIntoView({ block: 'nearest' }) : undefined}
                  aria-pressed={option === choice.picked}
                  onClick={() => pick(option)}
                  className={`flex min-h-11 items-center gap-2 rounded border px-2 ${option === choice.picked ? 'border-accent bg-accent-soft' : 'border-line bg-panel'}`}
                >
                  {i < 9 && <span className="font-bold text-accent">{i + 1}</span>}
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
          placeholder={who === 'me' ? 'English, pinyin or 中文…' : `What ${name || 'they'} said…`}
          rows={1}
          value={draft}
          onChange={(e) => { setDraft(e.target.value); moveTo(e.target.selectionStart); }}
          onSelect={(e) => moveTo(e.currentTarget.selectionStart)}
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
