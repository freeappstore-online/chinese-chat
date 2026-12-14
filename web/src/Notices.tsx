import type { ReactNode } from 'react';
import { SignInPrompt, useSetting } from '@freeappstore/sdk/ui';
import type { Access } from './access';
import { fas } from './fas';
import { speech } from './hear';
import { local } from './local';
import type { ModelState } from './on-device';
import { quick } from './quick';
import { betterVoice } from './say';
import type { Engine, Voice } from './settings';

/** What translating, listening and speaking still need before they work, above the text box. */
export function Notices({ engine, access, onNavigate }: { engine: Engine; access: Access; onNavigate: (href: string) => void }) {
  const [voice] = useSetting<Voice>('voice');
  const quickState = quick.use();
  const localState = local.use();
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
      {engine !== 'openai' && quickState === 'unsupported' && <Note>For free translation, open this app in Chrome or Edge on a computer.</Note>}
      {engine !== 'openai' && quickState === 'downloading' && <Note>Getting the translator ready, the first time only. Your phrases are saved and will be translated in a minute or two.</Note>}
      {engine === 'better' && <Progress of="the better translator" state={localState} onRetry={local.load} />}
      {voice === 'better' && <Progress of="the better voice" state={voiceState} onRetry={betterVoice.load} />}
      {speechState.status === 'loading' && <Progress of="speech recognition" state={speechState} onRetry={speech.load} />}
    </>
  );
}

const Note = ({ children }: { children: ReactNode }) => <p role="status" className="px-2 pb-1 text-sm text-muted">{children}</p>;

function Progress({ of, state, onRetry }: { of: string; state: ModelState; onRetry: () => Promise<void> }) {
  if (state.status === 'loading') return <Note>{state.percent < 100 ? `Getting ${of} ready: ${state.percent}%` : `Starting ${of}…`}</Note>;
  if (state.status !== 'failed') return null;
  return (
    <p role="alert" className="px-2 pb-1 text-sm">
      Couldn’t start {of}: {state.message}{' '}
      <button type="button" onClick={() => void onRetry().catch(() => {})} className="min-h-11 font-semibold text-accent underline">Try again</button>
    </p>
  );
}
