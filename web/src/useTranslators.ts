import { useEffect, useMemo } from 'react';
import { useSetting } from '@freeappstore/sdk/ui';
import { type Translation, translate } from './ai';
import { useAccess } from './access';
import { translateGoogle } from './google';
import { local, translateLocal } from './local';
import { phone } from './on-device';
import type { Message, Person, Speaker } from './model';
import { quick, startQuick, supported, translateQuick } from './quick';
import { small, translateSmall } from './small';
import type { Engine } from './settings';

export type Translate = (who: Speaker, text: string, before: Message[], signal?: AbortSignal) => Promise<Translation>;

/** The translators that can be used right now, quickest first: each later one improves on the one before. */
export function useTranslators({ name, nameZh, about }: Person) {
  const [chosen] = useSetting<Engine>('engine');
  // A phone is not offered the better translator; one chosen there before still translates instantly.
  const engine: Engine = phone && chosen === 'better' ? 'quick' : chosen;
  const { access, needsKey } = useAccess();
  const quickReady = quick.use() === 'ready';
  const localReady = local.use().status === 'ready';
  const smallReady = small.use().status === 'ready';

  useEffect(() => { if (engine === 'better') local.load({ auto: true }).catch(() => {}); }, [engine]); // Notices shows why not
  // Without the browser's translator (phones, Safari, Firefox), the free choice is the small one.
  useEffect(() => { if ((engine === 'quick' || engine === 'better') && !supported) small.load({ auto: true }).catch(() => {}); }, [engine]);

  // The browser starts its translator only from a click or a key press, so take the first ones.
  useEffect(() => {
    if (engine === 'openai' || engine === 'google' || quickReady) return;
    document.addEventListener('keydown', startQuick);
    document.addEventListener('click', startQuick);
    startQuick(); // enough by itself once the language files are there
    return () => { document.removeEventListener('keydown', startQuick); document.removeEventListener('click', startQuick); };
  }, [engine, quickReady]);

  const translators = useMemo<Translate[]>(() => {
    if (engine === 'openai') return access === 'ok' ? [(who, text, before, signal) => translate(who, text, before, { name, nameZh, about }, signal)] : [];
    if (engine === 'google') return [(_, text, __, signal) => translateGoogle(text, signal)];
    const list: Translate[] = [];
    if (quickReady) list.push((_, text, __, signal) => translateQuick(text, signal));
    else if (smallReady) list.push((_, text, __, signal) => translateSmall(text, signal));
    if (engine === 'better' && localReady) list.push((_, text, before, signal) => translateLocal(text, before, { name, nameZh, about }, signal));
    return list;
  }, [about, access, engine, localReady, name, nameZh, quickReady, smallReady]);

  /** Whether the first translator costs nothing and keeps up with every key. */
  return { engine, access, needsKey, translators, instant: (engine === 'quick' || engine === 'better') && quickReady };
}

/**
 * The free translator that works now, for the extras (a name, a selected phrase, what is being heard):
 * the browser's, Google when chosen, or the one on this device. Never OpenAI, which costs.
 */
export function useFreeTranslate(): ((text: string, signal?: AbortSignal) => Promise<Translation>) | undefined {
  const [engine] = useSetting<Engine>('engine');
  const quickReady = quick.use() === 'ready';
  const smallReady = small.use().status === 'ready';
  if (quickReady) return translateQuick;
  if (engine === 'google') return translateGoogle;
  if (smallReady) return translateSmall;
  return undefined;
}
