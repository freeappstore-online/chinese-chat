import { useCallback, useEffect, useState } from 'react';
import { fas } from './fas';

export type Access = 'checking' | 'sign-in' | 'key' | 'ok';

/** Whether this person can translate: signed in, with an OpenAI key this app may use. */
export function useAccess(): { access: Access; needsKey: () => void } {
  const [access, setAccess] = useState<Access>('checking');
  useEffect(() => {
    let live = true;
    const check = () => {
      if (!fas.auth.user) return setAccess('sign-in');
      // If the check itself fails, let the person try: a missing key is reported by the call.
      fas.keys.has('openai').catch(() => true).then((has) => { if (live) setAccess(has ? 'ok' : 'key'); });
    };
    const unsubscribe = fas.auth.onChange(check);
    // The key is added in another tab, so look again on the way back.
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { live = false; unsubscribe(); document.removeEventListener('visibilitychange', onVisible); };
  }, []);
  return { access, needsKey: useCallback(() => setAccess('key'), []) };
}
