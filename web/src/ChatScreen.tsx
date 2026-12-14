import { useCallback, useEffect, useRef, useState } from 'react';
import { Spinner, useSetting, useToast } from '@freeappstore/sdk/ui';
import { NeedsKeyError } from './ai';
import { splitWords } from './choices';
import { Composer } from './Composer';
import { Hanzi } from './Hanzi';
import { Icon } from './Icon';
import { MessageDialog } from './MessageDialog';
import { Meanings, useSelection } from './Meanings';
import { Bubble, Messages } from './Messages';
import { addMessage, type Chat, chatTitle, draftMessage, type Message, timeBeside } from './model';
import { Notices } from './Notices';
import { translateQuick } from './quick';
import { betterVoice, hush, say } from './say';
import type { Voice } from './settings';
import { useChats } from './store';
import { useListening } from './useListening';
import { type Translate, useTranslators } from './useTranslators';

/** How near the end the page must be for new messages to keep it there. */
const NEAR_END_PX = 120;

export function ChatScreen({ chat, onNavigate }: { chat: Chat; onNavigate: (href: string) => void }) {
  const { status, update } = useChats();
  const { id: chatId, name, messages } = chat;
  const { engine, access, needsKey, translators, instant } = useTranslators(chat);
  const canTranslate = translators.length > 0;
  const toast = useToast();
  const recent = useRef(messages);
  recent.current = messages;

  const fail = useCallback((error: unknown) => {
    if (error instanceof NeedsKeyError) needsKey();
    else toast.show(error instanceof Error ? error.message : 'Something went wrong.', { variant: 'error' });
  }, [needsKey, toast]);

  const change = useCallback((id: string, edit: (message: Message) => Message) => {
    update(chatId, (chat) => ({ ...chat, messages: chat.messages.map((m) => (m.id === id ? edit(m) : m)) }));
  }, [chatId, update]);

  /** Fills in a saved message's other language. What was typed or heard is already kept if this fails. */
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const complete = useCallback(async (message: Message, runs: Translate[]) => {
    const said = message.zh || message.en;
    const before = recent.current.filter((m) => m.at < message.at);
    let last = message;
    setPending((ids) => new Set(ids).add(message.id));
    try {
      for (const run of runs) {
        const { zh, en } = await run(message.who, said, before);
        // Mandarin stays as it was heard or typed, and a message edited meanwhile stays as edited.
        const next = { zh: message.zh || zh, en };
        const { zh: oldZh, en: oldEn } = last;
        change(message.id, (m) => (m.zh === oldZh && m.en === oldEn ? { ...m, ...next } : m));
        last = { ...last, ...next };
      }
    } catch (error) {
      fail(error);
    } finally {
      setPending((ids) => new Set([...ids].filter((id) => id !== message.id)));
    }
  }, [change, fail]);

  const add = (message: Message, runs: Translate[]) => {
    update(chatId, (chat) => addMessage(chat, message));
    if (runs.length > 0) void complete(message, runs);
  };

  // Every phrase is kept in both languages: ones saved before a translator was running are filled in once it is.
  const current = useRef(translators);
  current.current = translators;
  useEffect(() => {
    if (!canTranslate) return;
    for (const m of recent.current) if (!(m.zh && m.en)) void complete(m, current.current);
  }, [canTranslate, complete]);

  // Listening, with what is being said in English too when that costs nothing.
  const { mic, partial, start, stop, mute } = useListening({
    engine,
    onHeard: (text, at) => add(draftMessage('them', text, at), translators),
    onError: fail,
  });
  const [partialEn, setPartialEn] = useState('');
  useEffect(() => {
    if (!partial || !instant) return setPartialEn('');
    const stale = new AbortController();
    translateQuick(partial, stale.signal).then(({ en }) => { if (!stale.signal.aborted) setPartialEn(en); }, () => {});
    return () => stale.abort();
  }, [instant, partial]);

  const [voice] = useSetting<Voice>('voice');
  useEffect(() => { if (voice === 'better') betterVoice.load().catch(() => {}); }, [voice]); // Notices shows why not
  useEffect(() => hush, []);
  const play = useCallback((zh: string) => {
    hush(); // the phrase before this one turns the microphone back on as it ends
    mute(true); // otherwise the app hears itself
    void say(zh, voice === 'better', () => mute(false));
  }, [mute, voice]);

  const [openId, setOpenId] = useState<string | null>(null);
  const opened = messages.find((m) => m.id === openId);
  const open = useCallback((message: Message) => { setOpenId(message.id); if (message.zh) play(message.zh); }, [play]);
  const { selection, toggle, clear } = useSelection();
  const selected = messages.find((m) => m.id === selection?.id);
  const selectWord = useCallback((message: Message, at: number) => { if (toggle(message.id, at)) play(message.zh); }, [play, toggle]);
  const translateAgain = useCallback((message: Message) => void complete(message, current.current), [complete]);

  /** Where the next typed message goes when it is not the end of the conversation. */
  const [place, setPlace] = useState<{ id: string; side: 'before' | 'after' } | null>(null);
  const anchor = messages.find((m) => m.id === place?.id);
  const input = useRef<HTMLTextAreaElement>(null);

  // Keep the newest words in view, above the composer whatever its height, unless something earlier is being read.
  const composer = useRef<HTMLDivElement>(null);
  const [composerHeight, setComposerHeight] = useState(0);
  const atEnd = useRef(true);
  useEffect(() => {
    const observer = new ResizeObserver(() => setComposerHeight(composer.current?.offsetHeight ?? 0));
    observer.observe(composer.current!);
    const onScroll = () => {
      atEnd.current = window.innerHeight + window.scrollY > document.documentElement.scrollHeight - NEAR_END_PX;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { observer.disconnect(); window.removeEventListener('scroll', onScroll); };
  }, []);
  useEffect(() => {
    if (atEnd.current) window.scrollTo({ top: document.documentElement.scrollHeight });
  }, [messages, partial, partialEn, pending, composerHeight]);

  return (
    <>
      <h1 className="sr-only" tabIndex={-1} data-fas-page-heading="">{chatTitle(chat)}</h1>
      {/* Dynamic: the composer grows with the draft and its preview. */}
      <div className="mx-auto w-full max-w-2xl px-3 pt-3" style={{ paddingBottom: composerHeight + 12 }}>
        {status === 'unsaved' && <p role="alert" className="mb-3 rounded bg-warning-soft p-3">This browser is not letting the app save, so this conversation will be lost when you close it.</p>}
        {messages.length === 0 && !partial && (
          <p className="px-6 py-16 text-center text-muted">Type what either of you says, or tap the microphone to hear them.</p>
        )}
        <Messages messages={messages} pending={pending} canTranslate={canTranslate} selection={selection} onWord={selectWord} onOpen={open} onPlay={play} onTranslate={translateAgain} />
        {partial && (
          <div className="mt-2 flex">
            <Bubble mine={false}>
              <Hanzi text={partial} className="block opacity-70" />
              {partialEn && <span className="english block opacity-70">{partialEn}</span>}
            </Bubble>
          </div>
        )}
      </div>

      <div ref={composer} className="fixed inset-x-0 bottom-0 z-10 md:start-80 md:group-data-[list=right]:start-0 md:group-data-[list=right]:end-80 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)] ps-[env(safe-area-inset-left)] pe-[env(safe-area-inset-right)]">
        <div className="mx-auto max-w-2xl p-2">
          <Notices engine={engine} access={access} onNavigate={onNavigate} />
          {selected && <Meanings words={splitWords(selected.zh)} at={selection!.at} onClear={clear} />}
          {mic === 'on' && !partial && <p role="status" className="px-2 pb-1 text-sm text-muted">Listening for Mandarin…</p>}
          {anchor && (
            <p className="flex items-center gap-2 px-2 text-sm text-muted">
              <span className="min-w-0 flex-1 truncate">Adding {place!.side} “{anchor.en || anchor.zh}”</span>
              <button type="button" onClick={() => setPlace(null)} className="min-h-11 px-2 font-semibold text-accent">Cancel</button>
            </p>
          )}
          <Composer
            chatId={chatId}
            name={name}
            messages={messages}
            translators={translators}
            instant={instant}
            needsKey={needsKey}
            input={input}
            onPlay={play}
            onSend={(who, text, runs) => {
              if (!anchor) atEnd.current = true;
              add(draftMessage(who, text, anchor && timeBeside(messages, anchor.id, place!.side)), runs);
              setPlace(null);
            }}
          >
            <button
              type="button"
              aria-label={mic === 'off' ? 'Listen to them' : mic === 'starting' ? 'Getting ready to listen' : 'Stop listening'}
              aria-pressed={mic === 'on'}
              disabled={mic === 'starting' || (engine === 'openai' && (access === 'sign-in' || access === 'key'))}
              onClick={() => (mic === 'on' ? stop() : void start())}
              className={`grid size-11 shrink-0 place-items-center rounded-full border disabled:opacity-40 ${mic === 'on' ? 'border-accent bg-accent text-paper' : 'border-line-strong'}`}
            >
              {mic === 'starting' ? <Spinner size={20} /> : <Icon name={mic === 'on' ? 'stop' : 'mic'} />}
            </button>
          </Composer>
        </div>
      </div>

      {opened && (
        <MessageDialog
          key={opened.id}
          message={opened}
          onClose={() => setOpenId(null)}
          onPlay={play}
          onEdit={(edited) => {
            change(edited.id, () => edited);
            if (!(edited.zh && edited.en)) void complete(edited, translators);
          }}
          onAddBeside={(side) => {
            setPlace({ id: opened.id, side });
            setOpenId(null);
            setTimeout(() => input.current?.focus()); // after the dialog has given the focus back
          }}
          onDelete={() => {
            setOpenId(null);
            update(chatId, (chat) => ({ ...chat, messages: chat.messages.filter((m) => m.id !== opened.id) }));
          }}
        />
      )}
    </>
  );
}
