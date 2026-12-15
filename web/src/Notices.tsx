import type { ReactNode } from 'react';
import { SignInPrompt, useSetting } from '@freeappstore/sdk/ui';
import type { Access } from './access';
import { fas } from './fas';
import { speech } from './hear';
import { local } from './local';
import type { ModelState } from './on-device';
import { quick, supported } from './quick';
import { small } from './small';
import { betterVoice } from './say';
import type { Engine, Voice } from './settings';

/** What translating, listening and speaking still need before they work, above the text box. */
export function Notices({ engine, access, onNavigate }: { engine: Engine; access: Access; onNavigate: (href: string) => void }) {
  const [voice] = useSetting<Voice>('voice');
  const quickState = quick.use();
  const localState = local.use();
  const smallState = small.use();
  const voiceState = betterVoice.use();
  const speechState = speech.use();

  return (
    <>
      {engine === 'openai' && access === 'sign-in' && <SignInPrompt app={fas} action="translate and listen" onNavigate={onNavigate} />}
      {engine === 'openai' && access === 'key' && (
        <p className="p-2">
          OpenAI translation uses your own key.{' '}
          <a href={fas.keys.manageUrl('openai')} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent underline">Add it or allow this app</a>, then come back.
        </p>
      )}
      {(engine === 'quick' || engine === 'better') && quickState === 'downloading' && <Note>Getting the translator ready…</Note>}
      {(engine === 'quick' || engine === 'better') && !supported && <Progress of="Translator" state={smallState} />}
      {engine === 'better' && <Progress of="Better translator" state={localState} />}
      {voice === 'better' && <Progress of="Better voice" state={voiceState} />}
      <Progress of="Speech recognition" state={speechState} />
    </>
  );
}

const Note = ({ children }: { children: ReactNode }) => <p role="status" className="px-2 pb-1 text-sm text-muted">{children}</p>;

/** A model on its way. One that can't start says so in Settings > Models, not here: the app carries on without it. */
function Progress({ of, state }: { of: string; state: ModelState }) {
  if (state.status !== 'loading') return null;
  return <Note>{state.percent < 100 ? `${of}: ${state.percent}%` : `${of}: starting…`}</Note>;
}
