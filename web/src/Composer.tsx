import { type KeyboardEvent, type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { getPreference, removePreference, setPreference } from '@freeappstore/sdk/persist';
import { NeedsKeyError, type Translation } from './ai';
import { type Choice, choiceAt, chooseWords, joined, loadWords, splitWords, type Picks, type Piece, type Words } from './choices';
import { Icon } from './Icon';
import { Meanings, useSelection } from './Meanings';
import { isMandarin, type Message, type Speaker, type Typed, typedFor } from './model';
import { choosePinyin, loadSounds, nextWords, readPinyin, type Sounds } from './pinyin';
import { Preview } from './Preview';
import { DRAFTS } from './store';
import type { Translate } from './useTranslators';
import { optionFor, WordOptions } from './WordOptions';

/** OpenAI and the bigger model wait for a pause in typing; the browser's translator keeps up with every key. */
const TYPING_PAUSE_MS = 500;
const DRAFT = 'draft';
const isString = (value: unknown): value is string => typeof value === 'string';

type Props = {
  chatId: string;
  name?: string;
  messages: Message[];
  translators: Translate[];
  instant: boolean;
  needsKey: () => void;
  input: RefObject<HTMLTextAreaElement | null>;
  /** A message to change, typed again from what was typed for it. Mount a new Composer for each. */
  editing?: Message;
  onPlay: (zh: string) => void;
  /** The microphone button. */
  children: ReactNode;
  /** A phrase to add (or the edited one), the translators to run on it in turn, and what was typed for it. */
  onSend: (who: Speaker, text: string, translators: Translate[], typed?: Typed) => void;
};

/** The text box, with the translation and the words to choose from above it while typing. */
export function Composer({ chatId, name, messages, translators, instant, needsKey, input, editing, onPlay, children, onSend }: Props) {
  const [draft, setDraft] = useState(() => {
    if (editing) return typedFor(editing).text;
    const saved = getPreference(DRAFTS, chatId, isString);
    return (saved.ok && saved.value) || '';
  });
  const text = draft.trim();
  const [who, setWho] = useState<Speaker>(editing?.who ?? 'me');
  const recent = useRef(messages);
  recent.current = messages;

  // The new message waits while one is edited.
  useEffect(() => {
    if (editing) return;
    if (draft) setPreference(DRAFTS, chatId, draft);
    else removePreference(DRAFTS, chatId);
  }, [chatId, draft, editing]);

  // Other Chinese for each typed word: the same meaning for English, the same sound for pinyin.
  const [lists, setLists] = useState<{ words: Words; sounds: Sounds } | null>(null);
  const [picks, setPicks] = useState<Picks>(() => (editing ? typedFor(editing).picks : {}));
  const [readAs, setReadAs] = useState<'pinyin' | 'english' | null>(null);
  const typing = !!text;
  // From the start, not the first key: a short pinyin phrase must not be sent as English before they are here.
  useEffect(() => {
    if (!lists) Promise.all([loadWords(), loadSounds()]).then(([words, sounds]) => setLists({ words, sounds }), () => {});
  }, [lists, typing]);
  useEffect(() => { if (!typing) { setPicks({}); setReadAs(null); } }, [typing]);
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
        if (stale.signal.aborted) return; // typing went on
        setPreview(null);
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
  useEffect(clear, [clear, text, shown.length]); // typing, or taking a word apart, moves the words about
  const choice = pieces.find((p) => p.choice?.key === clicked)?.choice ?? choiceAt(pieces, cursor - indent);

  // Once a word is picked by its number (hai3), the words that often come after it, until another is clicked.
  const last = fromPinyin?.at(-1);
  const following = useMemo(() => {
    if (!last?.choice || clicked || cursor !== draft.length || !/\p{L}[1-9]$/u.test(draft)) return undefined;
    const words = nextWords(lists!.sounds, last.zh);
    if (words.length === 0) return undefined;
    const next: Choice = { key: 'next', word: last.zh, start: cursor, end: cursor, options: words.map((w) => w.zh), picked: '' };
    return { next, typed: new Map(words.map((w) => [w.zh, w.typed])) };
  }, [clicked, cursor, draft, last, lists]);
  const pickNext = (option: string) => {
    const more = draft + following!.typed.get(option)!;
    setDraft(more);
    setCursor(more.length);
    input.current?.focus();
  };

  // On a touch screen this would bring up the keyboard.
  const focus = () => { if (matchMedia('(pointer: fine)').matches) input.current?.focus(); };
  const pick = (option: string) => {
    setPicks((all) => ({ ...all, [choice!.key]: option }));
    focus();
  };
  const takeApart = ({ key, apart }: Choice) => {
    setPicks(({ [key]: _, ...others }) => ({ ...others, ...apart }));
    setClicked(Object.keys(apart!)[0]!);
    focus();
  };

  const send = () => {
    if (!text) return;
    const made = latest.current?.text === said && latest.current.who === who ? latest.current.result : null;
    const runs: Translate[] = made ? [() => made, ...translators.slice(1)] : translators;
    const [first] = runs;
    const picked = lists && !fromPinyin && Object.keys(picks).length > 0 && !isMandarin(text);
    // Picked words are what the person wants to say, so no better translator replaces them.
    const typed = text !== said || Object.keys(picks).length > 0 ? { text, picks } : undefined;
    onSend(who, said, picked && first ? [async (...about) => {
      const translation = await first(...about);
      return { ...translation, zh: joined(chooseWords(lists.words, text, translation.zh, picks)) };
    }] : runs, typed);
    latest.current = null;
    setPreview(null);
    setDraft('');
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); return send(); }
    // Nothing is picked among the words that come next, so Shift+1 stays an exclamation mark (hao3!); Option+1 picks.
    if (following && e.shiftKey && e.code === 'Digit1') return;
    const shown = following?.next ?? choice;
    const option = shown && optionFor(e, shown);
    if (!option) return;
    e.preventDefault();
    if (following) pickNext(option);
    else pick(option);
  };

  return (
    <>
      {/* Pressing anything here leaves the cursor, and a phone's keyboard, where they are. */}
      <div onMouseDown={(e) => e.preventDefault()}>
        {text && shown.length > 0 && (
          <Preview
            words={shown}
            english={preview && isMandarin(said) && isMandarin(preview.text) ? preview.en : undefined}
            active={choice?.key}
            selected={selection?.at ?? []}
            onWord={(piece, at) => { if (piece.choice) setClicked(piece.choice.key); toggle(DRAFT, at); focus(); }}
            onPlay={(zh) => { onPlay(zh); focus(); }}
          />
        )}
        {text && selection && <Meanings words={shown.map((piece) => piece.zh)} at={selection.at} onPlay={(zh) => { onPlay(zh); focus(); }} onClear={clear} />}
        {text && pinyin && (asPinyin || pinyin.entire) && (
          <button type="button" onClick={() => { setReadAs(asPinyin ? 'english' : 'pinyin'); setPicks({}); focus(); }} className="min-h-11 px-2 text-sm font-semibold text-accent">
            {asPinyin ? 'This is English, not pinyin' : 'This is pinyin, not English'}
          </button>
        )}
        {text && following && <WordOptions choice={following.next} about={`What often comes after ${following.next.word}`} onPick={pickNext} onTakeApart={takeApart} />}
        {text && !following && choice && <WordOptions choice={choice} onPick={pick} onTakeApart={takeApart} />}
      </div>
      <form className="sticky bottom-0 flex items-end gap-2 bg-paper" onSubmit={(e) => { e.preventDefault(); send(); }}>
        {children}
        <button
          type="button"
          aria-label={`Typing for ${who === 'me' ? 'me' : 'them'}. Switch.`}
          onClick={() => setWho(who === 'me' ? 'them' : 'me')}
          // On a phone there is no room for it: a new message is mine, and its menu changes who said it.
          className={`h-11 w-20 shrink-0 rounded-full text-sm font-bold max-md:hidden ${who === 'me' ? 'bg-accent-soft' : 'border border-line-strong bg-panel'}`}
        >
          <span className="block truncate px-2">{who === 'me' ? 'Me' : name || 'Them'}</span>
        </button>
        <textarea
          ref={input}
          aria-label={who === 'me' ? 'What you want to say' : 'What they said'}
          placeholder={who === 'me' ? 'English or pinyin…' : `What ${name || 'they'} said…`}
          rows={1}
          value={draft}
          onChange={(e) => { setDraft(e.target.value); moveTo(e.target.selectionStart); }}
          onSelect={(e) => moveTo(e.currentTarget.selectionStart)}
          onKeyDown={onKeyDown}
          enterKeyHint="send"
          className="field-sizing-content max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-3xl border border-line-strong bg-paper px-4 py-2 text-ink max-md:max-h-[40dvh] max-md:min-h-20 max-md:rounded-2xl"
        />
        <button type="submit" aria-label={editing ? 'Save' : 'Send'} disabled={!text} className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-paper disabled:opacity-40">
          <Icon name={editing ? 'check' : 'send'} />
        </button>
      </form>
    </>
  );
}
