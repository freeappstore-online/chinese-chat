import { EmptyState, Spinner } from '@freeappstore/sdk/ui';
import { useChats } from './store';

const when = (at: number) => {
  const date = new Date(at);
  const today = date.toDateString() === new Date().toDateString();
  return date.toLocaleString(undefined, today ? { hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short' });
};

export function ChatList({ onOpen, onNew }: { onOpen: (id: string) => void; onNew: () => void }) {
  const { chats, status } = useChats();
  return (
    <div className="mx-auto w-full max-w-2xl">
      <h1 className="sr-only" tabIndex={-1} data-fas-page-heading="">Conversations</h1>
      {status === 'loading' && <div className="grid place-items-center p-12"><Spinner /></div>}
      {status !== 'loading' && chats.length === 0 && (
        <div className="flex flex-col items-center gap-4 px-6 py-16 text-center">
          <EmptyState message="Your conversations will be kept here, on this device." />
          <button type="button" onClick={onNew} className="min-h-11 rounded-full bg-accent px-6 font-bold text-paper">Start talking</button>
        </div>
      )}
      <ul>
        {chats.map((chat) => {
          const last = chat.messages.at(-1);
          return (
            <li key={chat.id}>
              <button type="button" onClick={() => onOpen(chat.id)} className="flex min-h-16 w-full items-center gap-3 border-b border-line px-4 py-3 text-start hover:bg-panel">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{chat.messages[0]?.en || chat.messages[0]?.zh || 'Conversation'}</span>
                  <span lang="zh-CN" className="block truncate text-muted">{last?.zh || last?.en}</span>
                </span>
                <time dateTime={new Date(chat.updated).toISOString()} className="shrink-0 text-sm text-muted">{when(chat.updated)}</time>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
