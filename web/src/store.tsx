import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { deleteRecord, type LocalStore, openStore, putRecord, removePreference } from '@freeappstore/sdk/persist';
import { type Chat, isChat } from './model';

// Conversations live on this device only (IndexedDB, one record each).
type Store = {
  chats: Chat[];
  status: 'loading' | 'ready' | 'unsaved';
  /** Changes a chat, creating it when it does not exist yet, and saves it. */
  update: (id: string, change: (chat: Chat) => Chat) => void;
  remove: (id: string) => void;
};

const Context = createContext<Store | null>(null);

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

  useEffect(() => {
    let live = true;
    void (async () => {
      const opened = await openStore({ namespace: 'chinese-chat', version: 1 });
      if (!live) return;
      if (!opened.ok) return setStatus('unsaved');
      store.current = opened.value;
      const saved: unknown[] = await opened.value.database.getAll('records');
      if (!live) return;
      for (const chat of saved.filter(isChat)) latest.current.set(chat.id, chat);
      publish();
      setStatus('ready');
    })().catch(() => live && setStatus('unsaved'));
    return () => { live = false; };
  }, [publish]);

  const update = useCallback<Store['update']>((id, change) => {
    const chat = change(latest.current.get(id) ?? { id, updated: Date.now(), messages: [] });
    latest.current.set(id, chat);
    publish();
    if (store.current) void putRecord(store.current, id, chat).then((r) => { if (!r.ok) setStatus('unsaved'); });
  }, [publish]);

  const remove = useCallback<Store['remove']>((id) => {
    latest.current.delete(id);
    publish();
    removePreference(DRAFTS, id);
    if (store.current) void deleteRecord(store.current, id).then((r) => { if (!r.ok) setStatus('unsaved'); });
  }, [publish]);

  const value = useMemo(() => ({ chats, status, update, remove }), [chats, status, update, remove]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useChats(): Store {
  const store = useContext(Context);
  if (!store) throw new Error('useChats must be used inside <ChatsProvider>');
  return store;
}
