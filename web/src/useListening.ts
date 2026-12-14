import { useCallback, useEffect, useRef, useState } from 'react';
import { hear } from './hear';
import { type Listener, listen } from './listen';
import { isMandarin } from './model';
import { pwa } from './pwa';
import type { Engine } from './settings';

/** The microphone: what is being said in Mandarin, and each finished phrase. */
export function useListening({ engine, onHeard, onError }: { engine: Engine; onHeard: (text: string, at: number) => void; onError: (error: unknown) => void }) {
  const [mic, setMic] = useState<'off' | 'starting' | 'on'>('off');
  const [partial, setPartial] = useState('');
  const listener = useRef<Listener | null>(null);
  const muted = useRef(false);
  const mounted = useRef(true);
  // A session outlives renders, so it calls whatever handlers are current.
  const handlers = useRef({ onHeard, onError });
  handlers.current = { onHeard, onError };

  const stop = useCallback(() => {
    listener.current?.stop();
    listener.current = null;
    setMic('off');
  }, []);

  const start = async () => {
    setMic('starting');
    try {
      const started = await (engine === 'openai' ? listen : hear)({
        onPartial: (heard) => setPartial(isMandarin(heard) ? heard : ''),
        onFinal: (heard, at) => { if (isMandarin(heard)) handlers.current.onHeard(heard, at); },
        onLost: (message) => { stop(); handlers.current.onError(new Error(message)); },
      });
      if (!mounted.current || document.visibilityState === 'hidden') { started.stop(); setMic('off'); return; }
      started.mute(muted.current); // a phrase may be playing already
      listener.current = started;
      setMic('on');
    } catch (error) {
      setMic('off');
      const name = error instanceof DOMException ? error.name : '';
      handlers.current.onError(name === 'NotAllowedError' ? new Error('Allow the microphone in your browser settings to listen.')
        : name === 'NotFoundError' ? new Error('No microphone was found.') : error);
    }
  };

  useEffect(() => {
    mounted.current = true;
    // Never keep the microphone open behind another app or screen.
    const onHide = () => { if (document.visibilityState === 'hidden') stop(); };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      mounted.current = false;
      document.removeEventListener('visibilitychange', onHide);
      listener.current?.stop();
      listener.current = null;
    };
  }, [stop]);

  useEffect(() => {
    if (mic !== 'on') return;
    const releaseGuard = pwa.addBusyGuard(() => true);
    // Keep the screen awake: a phone that locks stops the microphone.
    const lock = navigator.wakeLock?.request('screen').catch(() => null);
    return () => { releaseGuard(); void lock?.then((l) => l?.release()); };
  }, [mic]);

  const mute = useCallback((silent: boolean) => {
    muted.current = silent;
    listener.current?.mute(silent);
  }, []);
  return { mic, partial, start, stop, mute };
}
