import { useEffect, useState } from 'react';
import { ConfirmDialog, Shell } from '@freeappstore/sdk/ui';
import { ChatList } from './ChatList';
import { ChatScreen, IconButton } from './ChatScreen';
import { fas } from './fas';
import { ChatsProvider, useChats } from './store';

const ABOUT = 'Chinese Chat helps you talk with people in Chinese. Conversations are saved only on this device. What you type, and what the microphone hears while listening is on, is sent to OpenAI with your own key to be translated.';

export default function App() {
  return <ChatsProvider><Screens /></ChatsProvider>;
}

function Screens() {
  const { chats, remove } = useChats();
  const [path, setPath] = useState(() => window.location.pathname);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const sync = () => setPath(window.location.pathname);
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  const navigate = (href: string) => {
    window.history.pushState(null, '', href);
    setPath(window.location.pathname);
  };
  const create = () => navigate(`/c/${crypto.randomUUID()}`);

  const chatId = /^\/c\/([\w-]{1,64})$/.exec(path)?.[1];

  return (
    <Shell
      app={fas}
      appName="Chinese Chat"
      onNavigate={navigate}
      about={ABOUT}
      signIn
      statusBar={!chatId}
      headerActions={chatId ? (
        <>
          <IconButton name="back" label="All conversations" onClick={() => navigate('/')} />
          {chats.some((c) => c.id === chatId) && <IconButton name="trash" label="Delete conversation" onClick={() => setDeleting(true)} />}
          <IconButton name="plus" label="New conversation" onClick={create} />
        </>
      ) : <IconButton name="plus" label="New conversation" onClick={create} />}
    >
      {chatId
        ? <ChatScreen key={chatId} chatId={chatId} onNavigate={navigate} />
        : <ChatList onOpen={(id) => navigate(`/c/${id}`)} onNew={create} />}
      <ConfirmDialog
        open={deleting}
        title="Delete this conversation?"
        message="It is only saved on this device, so it cannot be brought back."
        confirmLabel="Delete"
        variant="danger"
        onCancel={() => setDeleting(false)}
        onConfirm={() => { setDeleting(false); remove(chatId!); navigate('/'); }}
      />
    </Shell>
  );
}
