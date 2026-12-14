import { useState } from 'react';
import { SearchInput, Spinner } from '@freeappstore/sdk/ui';
import { chatTitle, searchChats } from './model';
import { useChats } from './store';

const when = (at: number) => {
  const date = new Date(at);
  const today = date.toDateString() === new Date().toDateString();
  return date.toLocaleString(undefined, today ? { hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short' });
};

export function ChatList({ openId, onOpen, onNew }: { openId?: string; onOpen: (id: string) => void; onNew: () => void }) {
  const { chats, status } = useChats();
  const [query, setQuery] = useState('');
  const found = searchChats(chats, query);
  return (
    <>
      {status === 'loading' && <div className="grid place-items-center p-12"><Spinner /></div>}
      {status !== 'loading' && chats.length === 0 && (
        <div className="flex flex-col items-center gap-4 px-6 py-16 text-center">
          <p className="text-muted">Everyone you talk with, and everything you said, is kept here.</p>
          <button type="button" onClick={onNew} className="min-h-11 rounded-full bg-accent px-6 font-bold text-paper">New conversation</button>
        </div>
      )}
      {chats.length > 0 && <div className="p-2"><SearchInput value={query} onChange={setQuery} placeholder="Search people and messages" /></div>}
      {chats.length > 0 && found.length === 0 && <p className="p-6 text-center text-muted">Nothing matches “{query}”.</p>}
      <ul>
        {found.map((chat) => {
          const title = chatTitle(chat);
          const last = chat.messages.at(-1);
          return (
            <li key={chat.id}>
              <button
                type="button"
                onClick={() => onOpen(chat.id)}
                aria-current={chat.id === openId ? 'page' : undefined}
                className={`flex min-h-16 w-full items-center gap-3 border-b border-line px-3 py-2 text-start ${chat.id === openId ? 'bg-accent-soft' : 'hover:bg-panel'}`}
              >
                <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-lg font-bold text-paper">{[...title][0]?.toLocaleUpperCase()}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate font-semibold">{title}</span>
                    <time dateTime={new Date(chat.updated).toISOString()} className="shrink-0 text-sm text-muted">{when(chat.updated)}</time>
                  </span>
                  <span className="block truncate text-muted">{last ? `${last.who === 'me' ? 'You: ' : ''}${last.en || last.zh}` : chat.about || 'No messages yet'}</span>
                  {last?.zh && last.en && <span lang="zh-CN" className="block truncate text-muted">{last.zh}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
