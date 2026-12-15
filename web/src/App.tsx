import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ConfirmDialog, ProfilePage, type SettingDefinition, Shell, Spinner, useSetting } from '@freeappstore/sdk/ui';
import { ChatList } from './ChatList';
import { ChatScreen } from './ChatScreen';
import { fas } from './fas';
import { FONT_SETTINGS, Fonts } from './fonts';
import { IconButton } from './IconButton';
import { chatTitle, findPerson, type Person } from './model';
import { Models } from './Models';
import { phone } from './on-device';
import { supported } from './quick';
import { PersonForm } from './PersonForm';
import type { Engine, ListSide, Voice } from './settings';
import { ChatsProvider, useChats } from './store';
import { UpdateBar } from './UpdateBar';

const ABOUT = 'Chinese Chat helps you talk with people in Chinese. Conversations are saved only on this device. What you type, and what the microphone hears while listening is on, is sent to Google only if you choose Google in Settings, or to OpenAI only if you choose OpenAI, with your own key. Otherwise everything stays on this device. Speech recognition is by SenseVoice from FunAudioLLM; on-device translation is by Opus-MT from Helsinki-NLP and, the better one, Tencent Hy-MT3 and the better voice is Kokoro (all Apache 2.0). Word choices and meanings are from CC-CEDICT and wordfreq (CC BY-SA 4.0), and Tatoeba sentences (CC BY 2.0).';

/** Settings is the app's own page, so that it can hold the models. */
const SETTINGS_PATH = '/settings';

const SETTINGS: SettingDefinition[] = [
  {
    key: 'engine',
    type: 'select',
    label: 'Translation and listening',
    default: 'quick' satisfies Engine,
    description: `The free choices run on this device, and nothing you say leaves it. Instant translation needs Chrome or Edge on a computer; elsewhere a 226 MB translator downloads once and translates after a pause in typing.${phone ? '' : ' “Better” downloads 1.1 GB once, refines each phrase after a few seconds and needs a computer too.'} Google is free and good on any device, but what you type and what is heard goes to Google to be translated. OpenAI is paid and uses your own key.`,
    // The better translator is more than a phone can hold, so a phone is not offered it.
    options: [
      { value: 'quick' satisfies Engine, label: supported ? 'Free: instant' : 'Free: on this device' },
      ...(phone ? [] : [{ value: 'better' satisfies Engine, label: 'Free: instant, then better' }]),
      { value: 'google' satisfies Engine, label: 'Free: Google (online)' },
      { value: 'openai' satisfies Engine, label: 'OpenAI with my own key' },
    ],
  },
  {
    key: 'voice',
    type: 'select',
    label: 'Voice',
    default: 'device' satisfies Voice,
    description: 'Reads Chinese aloud when you tap a phrase. The better voice is free and downloads 127 MB once, on phones too.',
    options: [
      { value: 'device' satisfies Voice, label: 'This device’s voice' },
      { value: 'better' satisfies Voice, label: 'Better voice' },
    ],
  },
  {
    key: 'list',
    type: 'select',
    label: 'List of people',
    default: 'left' satisfies ListSide,
    description: 'Which side of the conversation it is on. On a phone they are separate screens.',
    options: [
      { value: 'left' satisfies ListSide, label: 'On the left' },
      { value: 'right' satisfies ListSide, label: 'On the right' },
    ],
  },
  ...FONT_SETTINGS,
];

export default function App() {
  return <ChatsProvider><UpdateBar /><Screens /></ChatsProvider>;
}

function Screens() {
  const { chats, status, create, update, remove } = useChats();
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
  /** Where Settings goes back to. */
  const returnTo = useRef('/');
  if (path !== SETTINGS_PATH) returnTo.current = path;

  const wanted = /^\/c\/([\w-]{1,64})$/.exec(path)?.[1];
  const chat = chats.find((c) => c.id === wanted);
  const chatId = chat || status === 'loading' ? wanted : undefined; // deleted ones lead back to the list

  const savePerson = (person: Person) => {
    setForm(null);
    if (form === 'edit') return update(chatId!, (current) => ({ ...current, ...person }));
    const known = findPerson(chats, person);
    // Starting again with someone already known keeps their details, apart from a newly written note
    // and a name they did not have yet.
    if (known) {
      update(known.id, (current) => ({
        ...current,
        name: current.name || person.name,
        nameZh: current.nameZh || person.nameZh,
        about: person.about || current.about,
      }));
    }
    open(known?.id ?? create(person));
  };

  return (
    <Shell
      app={fas}
      appName="Chinese Chat"
      nav={[{ label: 'Conversations', href: '/' }]}
      renderNav={() => (
        <nav aria-label="Main" className="flex min-w-0 flex-1 items-center">
          {path === SETTINGS_PATH ? (
            <>
              <IconButton name="back" label="Back" onClick={() => navigate(returnTo.current)} />
              <span className="px-2 text-[16px] font-bold">Settings</span>
            </>
          ) : chatId ? (
            <>
              <span className="md:hidden"><IconButton name="back" label="All conversations" onClick={() => navigate('/')} /></span>
              <button type="button" disabled={!chat} onClick={() => setForm('edit')} aria-label={`${chatTitle(chat)}. Edit person.`} className="flex h-11 min-w-0 flex-col justify-center px-2 text-start leading-tight">
                <span className="max-w-full truncate text-[16px] font-bold">{chatTitle(chat)}</span>
                {chat?.about && <span className="max-w-full truncate text-[12px] text-muted">{chat.about}</span>}
              </button>
            </>
          ) : <span className="px-2 text-[16px] font-bold">Conversations</span>}
        </nav>
      )}
      onNavigate={navigate}
      profileHref={SETTINGS_PATH}
      headerAppearance={false}
      about={ABOUT}
      signIn
      settings={SETTINGS}
      statusBar={!chatId}
      headerActions={(
        <>
          {chat && <IconButton name="edit" label="Rename conversation" onClick={() => setForm('edit')} />}
          {chat && <IconButton name="trash" label="Delete conversation" onClick={() => setDeleting(true)} />}
          <IconButton name="plus" label="New conversation" onClick={() => setForm('new')} />
        </>
      )}
    >
      <Fonts />
      {path === SETTINGS_PATH ? (
        <ProfilePage app={fas} appName="Chinese Chat" about={ABOUT} signIn settings={SETTINGS}><Models /></ProfilePage>
      ) : (
        <Panes>
          {/* On a computer everyone stays listed beside the open conversation; on a phone it is one or the other. */}
          <aside aria-label="Conversations" className={`md:sticky md:top-[49px] md:block md:h-[calc(100dvh-49px)] md:w-80 md:shrink-0 md:overflow-y-auto md:border-line md:border-e md:group-data-[list=right]:order-last md:group-data-[list=right]:border-s md:group-data-[list=right]:border-e-0 ${chatId ? 'hidden' : ''}`}>
            <ChatList openId={chatId} onOpen={open} onNew={() => setForm('new')} />
          </aside>
          <div className="min-w-0 flex-1">
            {chat ? <ChatScreen key={chat.id} chat={chat} onNavigate={navigate} /> : status === 'loading' ? <div className="grid place-items-center p-12"><Spinner /></div> : (
              <>
                <h1 className="sr-only" tabIndex={-1} data-fas-page-heading="">Conversations</h1>
                {chats.length > 0 && <p className="hidden p-16 text-center text-muted md:block">Choose a conversation, or start a new one.</p>}
              </>
            )}
          </div>
        </Panes>
      )}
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

/** The list of people and the conversation. Inside the shell, which is what provides the settings. */
function Panes({ children }: { children: ReactNode }) {
  const [list] = useSetting<ListSide>('list');
  return <div data-list={list} className="group md:flex">{children}</div>;
}
