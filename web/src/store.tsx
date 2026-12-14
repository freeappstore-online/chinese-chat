import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { deleteRecord, type LocalStore, openStore, putRecord, removePreference } from '@freeappstore/sdk/persist';
import { type Chat, isChat, type Person } from './model';

// Conversations live on this device only (IndexedDB, one record each).
type Store = {
  chats: Chat[];
  status: 'loading' | 'ready' | 'unsaved';
  /** Starts a chat and returns its id. */
  create: (person: Person) => string;
  /** Changes a chat and saves it. One deleted in the meantime stays deleted. */
  update: (id: string, change: (chat: Chat) => Chat) => void;
  remove: (id: string) => void;
};

const Context = createContext<Store | null>(null);

/** What one tab tells the others, so that none of them saves over a newer conversation. */
type Shared = { saved: Chat } | { removed: string };

export const DRAFTS = 'chinese-chat.drafts';

export function ChatsProvider({ children }: { children: ReactNode }) {
  const [chats, setChats] = useState<Chat[]>([]);
  const [status, setStatus] = useState<Store['status']>('loading');
  const store = useRef<LocalStore | null>(null);
  // Translations and speech finish outside React's render, so changes build on this and not on state.
  const latest = useRef(new Map<string, Chat>());

  const publish = useCallback(() => {
    setChats([...latest.current.values()].sort((a, b) => b.updated - a.updated));
  }, []);

  const tabs = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    const channel = new BroadcastChannel('chinese-chat');
    channel.onmessage = ({ data }: MessageEvent<Shared>) => {
      if ('saved' in data) latest.current.set(data.saved.id, data.saved);
      else latest.current.delete(data.removed);
      publish();
    };
    tabs.current = channel;
    return () => channel.close();
  }, [publish]);

  useEffect(() => {
    let live = true;
    void (async () => {
      const opened = await openStore({ namespace: 'chinese-chat', version: 1 });
      if (!live) return;
      if (!opened.ok) return setStatus('unsaved');
      store.current = opened.value;
      const saved: unknown[] = await opened.value.database.getAll('records');
      if (!live) return;
      for (const chat of saved.filter(isChat)) if (!latest.current.has(chat.id)) latest.current.set(chat.id, chat);
      publish();
      setStatus('ready');
    })().catch(() => live && setStatus('unsaved'));
    return () => { live = false; };
  }, [publish]);

  const save = useCallback((chat: Chat) => {
    latest.current.set(chat.id, chat);
    publish();
    tabs.current?.postMessage({ saved: chat } satisfies Shared);
    if (store.current) void putRecord(store.current, chat.id, chat).then((r) => { if (!r.ok) setStatus('unsaved'); });
  }, [publish]);

  const create = useCallback<Store['create']>((person) => {
    const id = crypto.randomUUID();
    save({ ...person, id, updated: Date.now(), messages: [] });
    return id;
  }, [save]);

  const update = useCallback<Store['update']>((id, change) => {
    const chat = latest.current.get(id);
    if (chat) save(change(chat));
  }, [save]);

  const remove = useCallback<Store['remove']>((id) => {
    latest.current.delete(id);
    publish();
    removePreference(DRAFTS, id);
    tabs.current?.postMessage({ removed: id } satisfies Shared);
    if (store.current) void deleteRecord(store.current, id).then((r) => { if (!r.ok) setStatus('unsaved'); });
  }, [publish]);

  const value = useMemo(() => ({ chats, status, create, update, remove }), [chats, status, create, update, remove]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useChats(): Store {
  const store = useContext(Context);
  if (!store) throw new Error('useChats must be used inside <ChatsProvider>');
  return store;
}
