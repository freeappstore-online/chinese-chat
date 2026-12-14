import { Fragment, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getPreference, removePreference, setPreference } from '@freeappstore/sdk/persist';
import { Modal, SignInPrompt, Spinner, useSetting, useToast } from '@freeappstore/sdk/ui';
import { useAccess } from './access';
import { NeedsKeyError, type Translation, translate } from './ai';
import { fas } from './fas';
import { applyPicks, choicesFor, loadWords, type Picks, type Words } from './choices';
import { Hanzi } from './Hanzi';
import { Icon } from './Icon';
import { hear, useSpeechDownload } from './hear';
import { type Listener, listen } from './listen';
import { loadLocal, translateLocal, useLocalState } from './local';
import { MessageForm } from './MessageForm';
import { addMessage, chatTitle, draftMessage, isMandarin, type Message, type Speaker, timeBeside } from './model';
import { pwa } from './pwa';
import { quickSupported, startQuick, translateQuick, useQuickState } from './quick';
import { hush, loadVoice, say, useVoiceState } from './say';
import { DRAFTS, useChats } from './store';

/** Which translator and speech recogniser to use. The free ones run on this device. */
export type Engine = 'quick' | 'better' | 'openai';
/** What reads Chinese aloud: the device's own voice, or a better one that is downloaded. */
export type Voice = 'device' | 'better';
type Translate = (who: Speaker, text: string, before: Message[], signal?: AbortSignal) => Promise<Translation>;

/** OpenAI waits for a pause in typing; the browser's translator keeps up with every key. */
const TYPING_PAUSE_MS = 500;
const isString = (value: unknown): value is string => typeof value === 'string';
/** The day something was said, as a heading between messages. */
const day = (at?: number) => (at === undefined ? '' : new Date(at).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
const reason = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.');

export function ChatScreen({ chatId, onNavigate }: { chatId: string; onNavigate: (href: string) => void }) {
  const { chats, status, update } = useChats();
  const chat = chats.find((c) => c.id === chatId);
  const { name, about } = chat ?? {};
  const { access, needsKey } = useAccess();
  const toast = useToast();
  const [engine] = useSetting<Engine>('engine');
  const quick = useQuickState();
  const local = useLocalState();
  const download = useSpeechDownload();
  useEffect(() => { if (engine === 'better') loadLocal(); }, [engine]);
  const [voice] = useSetting<Voice>('voice');
  const betterVoice = useVoiceState();
  useEffect(() => { if (voice === 'better') loadVoice(); }, [voice]);

  /** The translators to use, quickest first: each later one improves on the one before. */
  const translators = useMemo<Translate[]>(() => {
    if (engine === 'openai') return access === 'ok' ? [(who, said, before, signal) => translate(who, said, before, { name, about }, signal)] : [];
    const list: Translate[] = [];
    if (quickSupported) list.push((_, said, __, signal) => translateQuick(said, signal));
    if (engine === 'better' && local.status === 'ready') list.push((_, said, before, signal) => translateLocal(said, before, { name, about }, signal));
    return list;
  }, [about, access, engine, local.status, name]);
  const canTranslate = translators.length > 0;

  // The browser starts its translator only from a click or a key press, so take the first ones.
  useEffect(() => {
    if (engine === 'openai' || quick === 'ready') return;
    document.addEventListener('keydown', startQuick);
    document.addEventListener('click', startQuick);
    startQuick(); // enough by itself once the language files are there
    return () => { document.removeEventListener('keydown', startQuick); document.removeEventListener('click', startQuick); };
  }, [engine, quick]);
  const messages = chat?.messages ?? [];
  const recent = useRef(messages);
  recent.current = messages;

  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const opened = messages.find((m) => m.id === openId);
  const [editing, setEditing] = useState(false);
  const close = () => { setOpenId(null); setEditing(false); };

  const fail = useCallback((error: unknown) => {
    if (error instanceof NeedsKeyError) needsKey();
    else toast.show(reason(error), { variant: 'error' });
  }, [needsKey, toast]);

  const change = useCallback((id: string, patch: Partial<Message>) => {
    update(chatId, (chat) => ({ ...chat, messages: chat.messages.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));
  }, [chatId, update]);

  /** Fills in a saved message's other language. What was typed or heard is already kept if this fails. */
  const complete = useCallback(async (message: Message, before: Message[], first?: Promise<Translation>) => {
    const said = message.zh || message.en;
    setPending((ids) => new Set(ids).add(message.id));
    try {
      for (const [i, run] of translators.entries()) {
        const { zh, en } = await ((i === 0 && first) || run(message.who, said, before));
        // Mandarin stays as it was heard or typed.
        change(message.id, { zh: message.zh || zh, en });
      }
    } catch (error) {
      // Before the first click the browser refuses to start its translator; it fills in after.
      if (!(error instanceof DOMException && error.name === 'NotAllowedError')) fail(error);
    } finally {
      setPending((ids) => new Set([...ids].filter((id) => id !== message.id)));
    }
  }, [change, fail, translators]);

  const add = useCallback((message: Message, first?: Promise<Translation>) => {
    const before = recent.current;
    update(chatId, (chat) => addMessage(chat, message));
    if (canTranslate && !(message.zh && message.en)) void complete(message, before, first);
  }, [canTranslate, chatId, complete, update]);

  // Every phrase is kept in both languages: ones saved before a translator was running are filled in once it is.
  const loaded = status !== 'loading';
  const running = engine === 'openai' ? access === 'ok' : quick === 'ready' || local.status === 'ready';
  const completeRef = useRef(complete);
  completeRef.current = complete;
  useEffect(() => {
    if (!running || !loaded) return;
    for (const m of recent.current) if (!(m.zh && m.en)) void completeRef.current(m, []);
  }, [loaded, running]);

  // Typing: translate what is there at each pause, and reuse that translation on send.
  const [draft, setDraft] = useState(() => {
    const saved = getPreference(DRAFTS, chatId, isString);
    return (saved.ok && saved.value) || '';
  });
  const text = draft.trim();
  const [who, setWho] = useState<Speaker>('me');
  const ready = useRef<{ text: string; who: Speaker; result: Promise<Translation> } | null>(null);
  const [preview, setPreview] = useState<(Translation & { text: string }) | null>(null);

  useEffect(() => {
    if (draft) setPreference(DRAFTS, chatId, draft);
    else removePreference(DRAFTS, chatId);
  }, [chatId, draft]);

  useEffect(() => {
    if (!text) return setPreview(null);
    const run = translators[0];
    if (!run) return;
    const stale = new AbortController();
    const timer = setTimeout(() => {
      const result = run(who, text, recent.current, stale.signal);
      ready.current = { text, who, result };
      result.then((translation) => { if (!stale.signal.aborted) setPreview({ text, ...translation }); }, (error: unknown) => {
        if (ready.current?.result === result) ready.current = null; // sending tries again
        if (error instanceof NeedsKeyError) needsKey();
      });
    }, engine === 'openai' || !quickSupported ? TYPING_PAUSE_MS : 0);
    return () => {
      clearTimeout(timer);
      // Sending takes the translation over; anything else typed since makes it useless.
      if (ready.current) stale.abort();
    };
  }, [engine, needsKey, text, translators, who]);

  // Typing English: other Chinese words for the one just typed, picked with the arrow keys.
  const [words, setWords] = useState<Words | null>(null);
  const [picks, setPicks] = useState<Picks>({});
  const typing = !!text;
  useEffect(() => { if (typing) loadWords().then(setWords, () => {}); else setPicks({}); }, [typing]);
  const english = preview && !isMandarin(preview.text) ? preview : null;
  const choices = useMemo(() => (words && english ? choicesFor(words, english.text, english.zh) : null), [english, words]);
  const picked = choices ? picks[choices.word] ?? choices.options[0]! : null;
  const previewZh = words && english ? applyPicks(words, english.text, english.zh, picks) : preview?.zh;
  const pick = (option: string) => { if (choices) setPicks((all) => ({ ...all, [choices.word]: option })); };
  const pickBeside = (step: 1 | -1) => {
    const { options } = choices!;
    pick(options[(options.indexOf(picked!) + step + options.length) % options.length]!);
  };

  /** Where the next typed message goes when it is not the end of the conversation. */
  const [place, setPlace] = useState<{ id: string; side: 'before' | 'after' } | null>(null);
  const anchor = messages.find((m) => m.id === place?.id);
  const input = useRef<HTMLTextAreaElement>(null);
  const addBeside = (side: 'before' | 'after') => {
    setPlace({ id: opened!.id, side });
    close();
    setTimeout(() => input.current?.focus()); // after the dialog has given the focus back
  };

  const send = () => {
    if (!text) return;
    const message = draftMessage(who, text, anchor && timeBeside(messages, anchor.id, place!.side));
    const changed = preview?.text === text && previewZh !== preview.zh;
    const same = ready.current?.text === text && ready.current.who === who;
    // Picked words are kept as they are, so there is nothing left to translate.
    if (changed) add({ ...message, zh: previewZh! });
    else add(message, same ? ready.current!.result : undefined);
    ready.current = null;
    setPlace(null);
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

  const showAccess = engine === 'openai';
  // What is being said shows in English too while it is still being said, when that costs nothing.
  const [partialEn, setPartialEn] = useState('');
  useEffect(() => {
    if (!partial || engine === 'openai' || !quickSupported) return setPartialEn('');
    const stale = new AbortController();
    translateQuick(partial, stale.signal).then(({ en }) => { if (!stale.signal.aborted) setPartialEn(en); }, () => {});
    return () => stale.abort();
  }, [engine, partial]);
  // A session outlives renders, so it calls whatever `add` is current.
  const addRef = useRef(add);
  addRef.current = add;

  const startListening = async () => {
    if (showAccess && (access === 'sign-in' || access === 'key')) return;
    setMic('starting');
    try {
      const started = await (engine === 'openai' ? listen : hear)({
        onPartial: (heard) => setPartial(isMandarin(heard) ? heard : ''),
        onFinal: (heard, at) => { if (isMandarin(heard)) addRef.current(draftMessage('them', heard, at)); },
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
      hush();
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
    void say(zh, voice === 'better', () => listener.current?.mute(false));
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
      <h1 className="sr-only" tabIndex={-1} data-fas-page-heading="">{chatTitle(chat)}</h1>
      {/* Dynamic: the composer grows with the draft and its preview. */}
      <div className="mx-auto w-full max-w-2xl px-3 pt-3" style={{ paddingBottom: composerHeight + 12 }}>
        {status === 'loading' && <div className="grid place-items-center p-12"><Spinner /></div>}
        {status === 'unsaved' && <p role="alert" className="mb-3 rounded bg-warning-soft p-3">This browser is not letting the app save, so this conversation will be lost when you close it.</p>}
        {status !== 'loading' && messages.length === 0 && !partial && (
          <p className="px-6 py-16 text-center text-muted">Type what either of you says, or tap the microphone to hear them.</p>
        )}
        <ol className="flex flex-col gap-2" aria-live="polite">
          {messages.map((m, i) => (
            <Fragment key={m.id}>
            {day(m.at) !== day(messages[i - 1]?.at) && <li className="py-2 text-center text-sm text-muted">{day(m.at)}</li>}
            <li className={`flex items-end gap-1 ${m.who === 'me' ? 'flex-row-reverse' : ''}`}>
              <button type="button" onClick={() => { setOpenId(m.id); if (m.zh) play(m.zh); }} aria-label={`Open and play: ${m.en || m.zh}`} className="min-w-0 max-w-[85%] text-start">
                <Bubble mine={m.who === 'me'}>
                  {m.zh && <Hanzi text={m.zh} className="block" />}
                  {m.en && <span className="english block">{m.en}</span>}
                  {pending.has(m.id) && <span className="text-sm text-muted">Translating…</span>}
                </Bubble>
              </button>
              {m.zh && <IconButton name="play" label="Play in Chinese" onClick={() => play(m.zh)} />}
              {canTranslate && !pending.has(m.id) && !(m.zh && m.en) && (
                <button type="button" onClick={() => void complete(m, [])} className="min-h-11 px-2 text-sm font-semibold text-accent">Translate</button>
              )}
            </li>
            </Fragment>
          ))}
        </ol>
        {partial && (
          <div className="mt-2 flex">
            <Bubble mine={false}>
              <Hanzi text={partial} className="block opacity-70" />
              {partialEn && <span className="english block opacity-70">{partialEn}</span>}
            </Bubble>
          </div>
        )}
      </div>

      <div ref={composer} className="fixed inset-x-0 bottom-0 z-10 md:start-80 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)] ps-[env(safe-area-inset-left)] pe-[env(safe-area-inset-right)]">
        <div className="mx-auto max-w-2xl p-2">
          {showAccess && access === 'sign-in' && <SignInPrompt app={fas} action="translate and listen" onNavigate={onNavigate} />}
          {showAccess && access === 'key' && (
            <p className="p-2">
              OpenAI translation uses your own key.{' '}
              <a href={fas.keys.manageUrl('openai')} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent underline">Add it or allow this app</a>, then come back.
            </p>
          )}
          {engine !== 'openai' && quick === 'unsupported' && (
            <p role="status" className="p-2 text-sm">For free translation, open this app in Chrome or Edge on a computer.</p>
          )}
          {engine !== 'openai' && quick === 'downloading' && (
            <p role="status" className="px-2 pb-1 text-sm text-muted">Getting the translator ready, the first time only. Your phrases are saved and will be translated in a minute or two.</p>
          )}
          {engine === 'better' && local.status === 'loading' && (
            <p role="status" className="px-2 pb-1 text-sm text-muted">{local.percent < 100 ? `Getting the better translator ready: ${local.percent}%` : 'Starting the better translator…'}</p>
          )}
          {engine === 'better' && local.status === 'failed' && (
            <p role="alert" className="px-2 pb-1 text-sm">
              {local.message}{' '}
              <button type="button" onClick={loadLocal} className="min-h-11 font-semibold text-accent underline">Try again</button>
            </p>
          )}
          {voice === 'better' && betterVoice.status === 'loading' && (
            <p role="status" className="px-2 pb-1 text-sm text-muted">{betterVoice.percent < 100 ? `Getting the better voice ready: ${betterVoice.percent}%` : 'Starting the better voice…'}</p>
          )}
          {voice === 'better' && betterVoice.status === 'failed' && (
            <p role="alert" className="px-2 pb-1 text-sm">
              {betterVoice.message} Using this device’s voice.{' '}
              <button type="button" onClick={loadVoice} className="min-h-11 font-semibold text-accent underline">Try again</button>
            </p>
          )}
          {download !== null && (
            <p role="status" className="px-2 pb-1 text-sm text-muted">Getting speech recognition ready, the first time only: {download}%</p>
          )}
              {text && preview && (
                <div className="max-h-[30dvh] overflow-y-auto overscroll-contain px-2 pb-2">
                  <Hanzi text={previewZh!} className="block" />
                  {isMandarin(text) && <span className="english block">{preview.en}</span>}
                </div>
              )}
              {text && choices && (
                <ul aria-label={`Chinese for “${choices.word}”. Up and down arrows choose.`} className="flex max-h-[30dvh] flex-wrap gap-1 overflow-y-auto px-2 pb-2">
                  {choices.options.map((option) => (
                    <li key={option}>
                      <button
                        type="button"
                        aria-pressed={option === picked}
                        onClick={() => { pick(option); input.current?.focus(); }}
                        className={`min-h-11 rounded border px-3 ${option === picked ? 'border-accent bg-accent-soft' : 'border-line bg-panel'}`}
                      >
                        <Hanzi text={option} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {anchor && (
                <p className="flex items-center gap-2 px-2 text-sm text-muted">
                  <span className="min-w-0 flex-1 truncate">Adding {place!.side} “{anchor.en || anchor.zh}”</span>
                  <button type="button" onClick={() => setPlace(null)} className="min-h-11 px-2 font-semibold text-accent">Cancel</button>
                </p>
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
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || e.shiftKey) return;
                    if (e.key === 'Enter') { e.preventDefault(); send(); }
                    if (choices && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); pickBeside(e.key === 'ArrowDown' ? 1 : -1); }
                  }}
                  enterKeyHint="send"
                  className="field-sizing-content max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-3xl border border-line-strong bg-paper px-4 py-2 text-ink"
                />
                <button type="submit" aria-label="Send" disabled={!text} className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-paper disabled:opacity-40">
                  <Icon name="send" />
                </button>
              </form>
        </div>
      </div>

      <Modal open={!!opened} onClose={close} ariaLabel={editing ? 'Edit message' : 'Message'}>
        {opened && editing && (
          <MessageForm message={opened} onClose={() => setEditing(false)} onSave={(message) => {
            change(message.id, message);
            setEditing(false);
            if (canTranslate && !(message.zh && message.en)) void complete(message, []);
          }} />
        )}
        {opened && !editing && (
          <div className="large flex flex-col gap-4">
            {opened.zh && <Hanzi text={opened.zh} />}
            {opened.en && <p className="english">{opened.en}</p>}
            <div className="flex flex-wrap gap-1 border-t border-line pt-2">
              {opened.zh && <IconButton name="play" label="Play in Chinese" onClick={() => play(opened.zh)} />}
              <IconButton name="edit" label="Edit" onClick={() => setEditing(true)} />
              <IconButton name="above" label="Add a message before this" onClick={() => addBeside('before')} />
              <IconButton name="below" label="Add a message after this" onClick={() => addBeside('after')} />
              <IconButton name="copy" label="Copy" onClick={() => {
                navigator.clipboard.writeText(opened.zh || opened.en).then(() => toast.show('Copied'), fail);
              }} />
              <IconButton
                name="swap"
                label={opened.who === 'me' ? 'They said this' : 'I said this'}
                onClick={() => change(opened.id, { who: opened.who === 'me' ? 'them' : 'me' })}
              />
              <IconButton name="trash" label="Delete message" onClick={() => {
                close();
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
