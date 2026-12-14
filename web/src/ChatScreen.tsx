import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { getPreference, removePreference, setPreference } from '@freeappstore/sdk/persist';
import { Modal, SignInPrompt, Spinner, useToast } from '@freeappstore/sdk/ui';
import { useAccess } from './access';
import { NeedsKeyError, type Translation, translate } from './ai';
import { fas } from './fas';
import { Hanzi } from './Hanzi';
import { Icon } from './Icon';
import { type Listener, listen } from './listen';
import { addMessage, draftMessage, isMandarin, type Message } from './model';
import { pwa } from './pwa';
import { canSpeak, say } from './say';
import { DRAFTS, useChats } from './store';

const TYPING_PAUSE_MS = 500;
const isString = (value: unknown): value is string => typeof value === 'string';
const reason = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.');

export function ChatScreen({ chatId, onNavigate }: { chatId: string; onNavigate: (href: string) => void }) {
  const { chats, status, update } = useChats();
  const { access, needsKey } = useAccess();
  const toast = useToast();
  const messages = chats.find((c) => c.id === chatId)?.messages ?? [];
  const recent = useRef(messages);
  recent.current = messages;

  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const opened = messages.find((m) => m.id === openId);

  const fail = useCallback((error: unknown) => {
    if (error instanceof NeedsKeyError) needsKey();
    else toast.show(reason(error), { variant: 'error' });
  }, [needsKey, toast]);

  const change = useCallback((id: string, patch: Partial<Message>) => {
    update(chatId, (chat) => ({ ...chat, messages: chat.messages.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));
  }, [chatId, update]);

  /** Fills in a saved message's missing side. What was typed or heard is already kept if this fails. */
  const complete = useCallback(async (message: Message, translation: Promise<Translation>) => {
    setPending((ids) => new Set(ids).add(message.id));
    try {
      const { zh, en } = await translation;
      // What they said stays as it was heard.
      change(message.id, { zh: message.who === 'them' && message.zh ? message.zh : zh, en });
    } catch (error) {
      fail(error);
    } finally {
      setPending((ids) => new Set([...ids].filter((id) => id !== message.id)));
    }
  }, [change, fail]);

  const add = useCallback((message: Message, translation?: Promise<Translation>) => {
    const before = recent.current;
    update(chatId, (chat) => addMessage(chat, message));
    void complete(message, translation ?? translate(message.who, message.zh || message.en, before));
  }, [chatId, complete, update]);

  // Typing: translate what is there at each pause, and reuse that translation on send.
  const [draft, setDraft] = useState(() => {
    const saved = getPreference(DRAFTS, chatId, isString);
    return (saved.ok && saved.value) || '';
  });
  const text = draft.trim();
  const ready = useRef<{ text: string; result: Promise<Translation> } | null>(null);
  const [preview, setPreview] = useState<{ text: string; zh: string } | null>(null);

  useEffect(() => {
    if (draft) setPreference(DRAFTS, chatId, draft);
    else removePreference(DRAFTS, chatId);
  }, [chatId, draft]);

  useEffect(() => {
    if (!text) return setPreview(null);
    if (access !== 'ok') return;
    let live = true;
    const timer = setTimeout(() => {
      const result = translate('me', text, recent.current);
      ready.current = { text, result };
      result.then(({ zh }) => { if (live) setPreview({ text, zh }); }, (error: unknown) => {
        if (ready.current?.result === result) ready.current = null; // sending tries again
        if (live && error instanceof NeedsKeyError) needsKey();
      });
    }, TYPING_PAUSE_MS);
    return () => { live = false; clearTimeout(timer); };
  }, [access, needsKey, text]);

  const send = () => {
    if (!text) return;
    add(draftMessage('me', text), ready.current?.text === text ? ready.current.result : undefined);
    ready.current = null;
    setDraft('');
  };

  // Listening.
  const [mic, setMic] = useState<'off' | 'starting' | 'on'>('off');
  const [partial, setPartial] = useState('');
  const listener = useRef<Listener | null>(null);
  const mounted = useRef(true);
  const stopListening = useCallback(() => {
    listener.current?.stop();
    listener.current = null;
    setMic('off');
  }, []);

  const startListening = async () => {
    setMic('starting');
    try {
      const started = await listen({
        onPartial: (heard) => setPartial(isMandarin(heard) ? heard : ''),
        onFinal: (heard, at) => { if (isMandarin(heard)) add(draftMessage('them', heard, at)); },
        onLost: (message) => { stopListening(); toast.show(message, { variant: 'error' }); },
      });
      if (!mounted.current || document.visibilityState === 'hidden') { started.stop(); setMic('off'); return; }
      listener.current = started;
      setMic('on');
    } catch (error) {
      setMic('off');
      if (error instanceof DOMException && error.name === 'NotAllowedError') toast.show('Allow the microphone in your browser settings to listen.', { variant: 'error' });
      else if (error instanceof DOMException && error.name === 'NotFoundError') toast.show('No microphone was found.', { variant: 'error' });
      else fail(error);
    }
  };

  useEffect(() => {
    mounted.current = true;
    // Never keep the microphone open behind another app or screen.
    const onHide = () => { if (document.visibilityState === 'hidden') stopListening(); };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      mounted.current = false;
      document.removeEventListener('visibilitychange', onHide);
      listener.current?.stop();
      listener.current = null;
      if (canSpeak) speechSynthesis.cancel();
    };
  }, [stopListening]);

  useEffect(() => {
    if (mic !== 'on') return;
    const releaseGuard = pwa.addBusyGuard(() => true);
    // Keep the screen awake: a phone that locks stops the microphone.
    const lock = navigator.wakeLock?.request('screen').catch(() => null);
    return () => { releaseGuard(); void lock?.then((l) => l?.release()); };
  }, [mic]);

  const play = (zh: string) => {
    listener.current?.mute(true); // otherwise the app hears itself
    say(zh, () => listener.current?.mute(false));
  };

  // Keep the newest words in view, above the composer whatever its height.
  const composer = useRef<HTMLDivElement>(null);
  const [composerHeight, setComposerHeight] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(() => setComposerHeight(composer.current?.offsetHeight ?? 0));
    observer.observe(composer.current!);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    window.scrollTo({ top: document.documentElement.scrollHeight });
  }, [messages.length, partial, pending, composerHeight, status]);

  return (
    <>
      <h1 className="sr-only" tabIndex={-1} data-fas-page-heading="">Conversation</h1>
      {/* Dynamic: the composer grows with the draft and its preview. */}
      <div className="mx-auto w-full max-w-2xl px-3 pt-3" style={{ paddingBottom: composerHeight + 12 }}>
        {status === 'loading' && <div className="grid place-items-center p-12"><Spinner /></div>}
        {status === 'unsaved' && <p role="alert" className="mb-3 rounded bg-warning-soft p-3">This browser is not letting the app save, so this conversation will be lost when you close it.</p>}
        {status !== 'loading' && messages.length === 0 && !partial && (
          <p className="px-6 py-16 text-center text-muted">Type what you want to say, or tap the microphone to hear what they say.</p>
        )}
        <ol className="flex flex-col gap-2" aria-live="polite">
          {messages.map((m) => (
            <li key={m.id} className={`flex items-end gap-1 ${m.who === 'me' ? 'flex-row-reverse' : ''}`}>
              <button type="button" onClick={() => setOpenId(m.id)} aria-label={`Open: ${m.en || m.zh}`} className="min-w-0 max-w-[85%] text-start">
                <Bubble mine={m.who === 'me'}>
                  {m.zh && <Hanzi text={m.zh} className="block text-2xl leading-relaxed" />}
                  {m.en && <span className="block">{m.en}</span>}
                  {pending.has(m.id) && <span className="text-sm text-muted">Translating…</span>}
                </Bubble>
              </button>
              {m.zh && canSpeak && <IconButton name="play" label="Play in Chinese" onClick={() => play(m.zh)} />}
              {!pending.has(m.id) && !(m.zh && m.en) && (
                <button type="button" onClick={() => void complete(m, translate(m.who, m.zh || m.en, []))} className="min-h-11 px-2 text-sm font-semibold text-accent">Translate</button>
              )}
            </li>
          ))}
        </ol>
        {partial && (
          <div className="mt-2 flex">
            <Bubble mine={false}><Hanzi text={partial} className="block text-2xl leading-relaxed opacity-70" /></Bubble>
          </div>
        )}
      </div>

      <div ref={composer} className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)] ps-[env(safe-area-inset-left)] pe-[env(safe-area-inset-right)]">
        <div className="mx-auto max-w-2xl p-2">
          {access === 'sign-in' && <SignInPrompt app={fas} action="translate and listen" onNavigate={onNavigate} />}
          {access === 'key' && (
            <p className="p-2">
              Translation uses your own OpenAI key.{' '}
              <a href={fas.keys.manageUrl('openai')} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent underline">Add it or allow this app</a>, then come back.
            </p>
          )}
          {access !== 'sign-in' && access !== 'key' && (
            <>
              {text && preview && (
                <div aria-live="polite" className={`max-h-[30dvh] overflow-y-auto overscroll-contain px-2 pb-2 ${preview.text === text ? '' : 'opacity-50'}`}>
                  <Hanzi text={preview.zh} className="text-xl leading-relaxed" />
                </div>
              )}
              {mic === 'on' && !partial && <p role="status" className="px-2 pb-1 text-sm text-muted">Listening for Mandarin…</p>}
              <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
                <button
                  type="button"
                  aria-label={mic === 'off' ? 'Listen to them' : 'Stop listening'}
                  aria-pressed={mic === 'on'}
                  disabled={mic === 'starting'}
                  onClick={() => (mic === 'on' ? stopListening() : void startListening())}
                  className={`grid size-11 shrink-0 place-items-center rounded-full border ${mic === 'on' ? 'border-accent bg-accent text-paper' : 'border-line-strong'}`}
                >
                  {mic === 'starting' ? <Spinner size={20} /> : <Icon name={mic === 'on' ? 'stop' : 'mic'} />}
                </button>
                <textarea
                  aria-label="What you want to say"
                  placeholder="Type in English…"
                  rows={1}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
                  }}
                  enterKeyHint="send"
                  className="field-sizing-content max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-3xl border border-line-strong bg-paper px-4 py-2 text-ink"
                />
                <button type="submit" aria-label="Send" disabled={!text} className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-paper disabled:opacity-40">
                  <Icon name="send" />
                </button>
              </form>
            </>
          )}
        </div>
      </div>

      <Modal open={!!opened} onClose={() => setOpenId(null)} ariaLabel="Message">
        {opened && (
          <div className="flex flex-col gap-4">
            {opened.zh && <Hanzi text={opened.zh} className="text-4xl leading-relaxed" />}
            {opened.en && <p className="text-lg">{opened.en}</p>}
            <div className="flex flex-wrap gap-1 border-t border-line pt-2">
              {opened.zh && canSpeak && <IconButton name="play" label="Play in Chinese" onClick={() => play(opened.zh)} />}
              <IconButton name="copy" label="Copy" onClick={() => {
                navigator.clipboard.writeText(opened.zh || opened.en).then(() => toast.show('Copied'), fail);
              }} />
              <IconButton
                name="swap"
                label={opened.who === 'me' ? 'They said this' : 'I said this'}
                onClick={() => change(opened.id, { who: opened.who === 'me' ? 'them' : 'me' })}
              />
              <IconButton name="trash" label="Delete message" onClick={() => {
                setOpenId(null);
                update(chatId, (chat) => ({ ...chat, messages: chat.messages.filter((m) => m.id !== opened.id) }));
              }} />
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

function Bubble({ mine, children }: { mine: boolean; children: ReactNode }) {
  return <span className={`block rounded-2xl px-4 py-2 ${mine ? 'rounded-ee-sm bg-accent-soft' : 'rounded-es-sm border border-line bg-panel'}`}>{children}</span>;
}

export function IconButton({ name, label, onClick }: { name: Parameters<typeof Icon>[0]['name']; label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:text-ink">
      <Icon name={name} size={20} />
    </button>
  );
}
