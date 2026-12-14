import { useEffect, useState } from 'react';
import { ConfirmDialog, type SettingDefinition, Shell } from '@freeappstore/sdk/ui';
import { ChatList } from './ChatList';
import { ChatScreen, IconButton } from './ChatScreen';
import { fas } from './fas';
import { chatTitle, findPerson, type Person } from './model';
import { PersonForm } from './PersonForm';
import { ChatsProvider, useChats } from './store';

const ABOUT = 'Chinese Chat helps you talk with people in Chinese. Conversations are saved only on this device. What you type, and what the microphone hears while listening is on, is sent to OpenAI with your own key. With “Translate on this device” on, translation stays on this device and only listening uses OpenAI. On-device translation is by Tencent Hy-MT3 (Apache 2.0).';

const SETTINGS: SettingDefinition[] = [
  { key: 'onDevice', type: 'toggle', default: false, label: 'Translate on this device', description: 'Free and private, with no key. Downloads 1.1 GB once. Needs a computer with Chrome or Edge.' },
];

export default function App() {
  return <ChatsProvider><Screens /></ChatsProvider>;
}

function Screens() {
  const { chats, update, remove } = useChats();
  const [path, setPath] = useState(() => window.location.pathname);
  const [form, setForm] = useState<'new' | 'edit' | null>(null);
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
  const open = (id: string) => navigate(`/c/${id}`);

  const chatId = /^\/c\/([\w-]{1,64})$/.exec(path)?.[1];
  const chat = chats.find((c) => c.id === chatId);

  const savePerson = (person: Person) => {
    const id = form === 'edit' ? chatId! : findPerson(chats, person.name!)?.id ?? crypto.randomUUID();
    update(id, (current) => ({
      ...current,
      // Starting again with someone already known keeps their details, apart from a newly written note.
      name: form === 'edit' ? person.name : current.name ?? person.name,
      about: form === 'edit' ? person.about : person.about || current.about,
    }));
    setForm(null);
    if (form === 'new') open(id);
  };

  return (
    <Shell
      app={fas}
      appName="Chinese Chat"
      nav={[{ label: 'Conversations', href: '/' }]}
      renderNav={() => (
        <nav aria-label="Main" className="flex min-w-0 flex-1 items-center">
          {chatId ? (
            <>
              <span className="md:hidden"><IconButton name="back" label="All conversations" onClick={() => navigate('/')} /></span>
              <button type="button" onClick={() => setForm('edit')} aria-label={`${chatTitle(chat)}. Edit person.`} className="flex h-11 min-w-0 flex-col justify-center px-2 text-start leading-tight">
                <span className="max-w-full truncate text-[16px] font-bold">{chatTitle(chat)}</span>
                {chat?.about && <span className="max-w-full truncate text-[12px] text-muted">{chat.about}</span>}
              </button>
            </>
          ) : <span className="px-2 text-[16px] font-bold">Conversations</span>}
        </nav>
      )}
      onNavigate={navigate}
      about={ABOUT}
      signIn
      settings={SETTINGS}
      statusBar={!chatId}
      headerActions={(
        <>
          {chat && <IconButton name="trash" label="Delete conversation" onClick={() => setDeleting(true)} />}
          <IconButton name="plus" label="New conversation" onClick={() => setForm('new')} />
        </>
      )}
    >
      <div className="md:flex">
        {/* On a computer everyone stays listed beside the open conversation; on a phone it is one or the other. */}
        <aside aria-label="Conversations" className={`md:sticky md:top-[49px] md:block md:h-[calc(100dvh-49px)] md:w-80 md:shrink-0 md:overflow-y-auto md:border-e md:border-line ${chatId ? 'hidden' : ''}`}>
          <ChatList openId={chatId} onOpen={open} onNew={() => setForm('new')} />
        </aside>
        <div className="min-w-0 flex-1">
          {chatId ? <ChatScreen key={chatId} chatId={chatId} onNavigate={navigate} /> : (
            <>
              <h1 className="sr-only" tabIndex={-1} data-fas-page-heading="">Conversations</h1>
              {chats.length > 0 && <p className="hidden p-16 text-center text-muted md:block">Choose a conversation, or start a new one.</p>}
            </>
          )}
        </div>
      </div>
      {form && <PersonForm person={form === 'edit' ? chat ?? {} : undefined} onSave={savePerson} onClose={() => setForm(null)} />}
      <ConfirmDialog
        open={deleting}
        title={`Delete everything with ${chatTitle(chat)}?`}
        message="It is only saved on this device, so it cannot be brought back."
        confirmLabel="Delete"
        variant="danger"
        onCancel={() => setDeleting(false)}
        onConfirm={() => { setDeleting(false); remove(chatId!); navigate('/'); }}
      />
    </Shell>
  );
}
