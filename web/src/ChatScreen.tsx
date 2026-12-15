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
import { betterVoice, hush, say } from './say';
import type { Voice } from './settings';
import { useChats } from './store';
import { useFollowEnd } from './useFollowEnd';
import { useListening } from './useListening';
import { useTranslation } from './useTranslation';
import { type Translate, useFreeTranslate, useTranslators } from './useTranslators';

export function ChatScreen({ chat, onNavigate }: { chat: Chat; onNavigate: (href: string) => void }) {
  const { status, update } = useChats();
  const { id: chatId, messages } = chat;
  const name = chat.name || chat.nameZh;
  const { engine, access, needsKey, translators, instant } = useTranslators(chat);
  const toast = useToast();

  const fail = useCallback((error: unknown) => {
    if (error instanceof NeedsKeyError) needsKey();
    else toast.show(error instanceof Error ? error.message : 'Something went wrong.', { variant: 'error' });
  }, [needsKey, toast]);

  const change = useCallback((id: string, edit: (message: Message) => Message) => {
    update(chatId, (chat) => ({ ...chat, messages: chat.messages.map((m) => (m.id === id ? edit(m) : m)) }));
  }, [chatId, update]);

  const { pending, complete } = useTranslation({ messages, translators, change, onError: fail });
  const add = (message: Message, runs: Translate[]) => {
    update(chatId, (chat) => addMessage(chat, message));
    if (runs.length > 0) void complete(message, runs);
  };

  // Listening, with what is being said in English too when that costs nothing.
  const { mic, partial, start, stop, mute } = useListening({
    engine,
    onHeard: (text, at) => add(draftMessage('them', text, at), translators),
    onError: fail,
  });
  const [partialEn, setPartialEn] = useState('');
  const translateFree = useFreeTranslate();
  useEffect(() => {
    if (!partial || !translateFree) return setPartialEn('');
    const stale = new AbortController();
    // Google and the translator on this device wait for a pause, not every word heard.
    const timer = setTimeout(() => {
      translateFree(partial, stale.signal).then(({ en }) => { if (!stale.signal.aborted) setPartialEn(en); }, () => {});
    }, instant ? 0 : 500);
    return () => { clearTimeout(timer); stale.abort(); };
  }, [instant, partial, translateFree]);

  const [voice] = useSetting<Voice>('voice');
  useEffect(() => { if (voice === 'better') betterVoice.load({ auto: true }).catch(() => {}); }, [voice]); // Notices shows why not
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
  const translateAgain = useCallback((message: Message) => void complete(message), [complete]);

  /** Where the next typed message goes when it is not the end of the conversation. */
  const [place, setPlace] = useState<{ id: string; side: 'before' | 'after' } | null>(null);
  const anchor = messages.find((m) => m.id === place?.id);
  /** The message being typed again in the composer. */
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = messages.find((m) => m.id === editingId);
  const input = useRef<HTMLTextAreaElement>(null);

  const { composer, composerHeight, follow } = useFollowEnd([messages, partial, partialEn, pending]);

  return (
    <>
      <h1 className="sr-only" tabIndex={-1} data-fas-page-heading="">{chatTitle(chat)}</h1>
      {/* Dynamic: the composer grows with the draft and its preview. */}
      <div className="mx-auto w-full max-w-2xl px-3 pt-3" style={{ paddingBottom: composerHeight + 12 }}>
        {status === 'unsaved' && <p role="alert" className="mb-3 rounded bg-warning-soft p-3">This browser is not letting the app save, so this conversation will be lost when you close it.</p>}
        {messages.length === 0 && !partial && (
          <p className="px-6 py-16 text-center text-muted">Type what either of you says, or tap the microphone to hear them.</p>
        )}
        <Messages messages={messages} pending={pending} canTranslate={translators.length > 0} selection={selection} onWord={selectWord} onOpen={open} onPlay={play} onTranslate={translateAgain} />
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
        <div className="mx-auto max-h-[calc(100dvh-49px)] max-w-2xl overflow-y-auto p-2">
          <Notices engine={engine} access={access} onNavigate={onNavigate} />
          {selected && <Meanings words={splitWords(selected.zh)} at={selection!.at} onPlay={play} onClear={clear} />}
          {(editing || anchor) && (
            <p className="flex items-center gap-2 px-2 text-sm text-muted">
              <span className="min-w-0 flex-1 truncate">
                {editing ? `Editing “${editing.en || editing.zh}”` : `Adding ${place!.side} “${anchor!.en || anchor!.zh}”`}
              </span>
              <button type="button" onClick={() => { setPlace(null); setEditingId(null); }} className="min-h-11 px-2 font-semibold text-accent">Cancel</button>
            </p>
          )}
          <Composer
            key={editing?.id ?? 'new'}
            editing={editing}
            chatId={chatId}
            name={name}
            messages={messages}
            translators={translators}
            instant={instant}
            needsKey={needsKey}
            input={input}
            onPlay={play}
            onSend={(who, text, runs, typed) => {
              if (editing) {
                clear(); // its words may have moved
                const edited = { ...draftMessage(who, text, editing.at, typed), id: editing.id };
                change(editing.id, () => edited);
                if (runs.length > 0) void complete(edited, runs);
                setEditingId(null);
                return;
              }
              if (!anchor) follow();
              add(draftMessage(who, text, anchor && timeBeside(messages, anchor.id, place!.side), typed), runs);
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
            clear(); // its words may have moved
            change(edited.id, () => edited);
            if (!(edited.zh && edited.en)) void complete(edited);
          }}
          onRewrite={() => {
            setEditingId(opened.id);
            setPlace(null);
            setOpenId(null);
            setTimeout(() => { // after the dialog has given the focus back, at the end of what was typed
              const box = input.current;
              box?.focus();
              box?.setSelectionRange(box.value.length, box.value.length);
            });
          }}
          onAddBeside={(side) => {
            setPlace({ id: opened.id, side });
            setEditingId(null);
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
