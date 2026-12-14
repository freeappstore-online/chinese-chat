import { useSyncExternalStore } from 'react';
import type { LocalState } from './local';
import type { Reply, Request } from './voice.worker';

const RATE = 24_000;
const deviceSpeaks = 'speechSynthesis' in window;
if (deviceSpeaks) speechSynthesis.getVoices(); // the list arrives a moment after it is first asked for

let state: LocalState = { status: 'idle' };
const listeners = new Set<() => void>();
const set = (next: LocalState) => { state = next; for (const listener of listeners) listener(); };
export const useVoiceState = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);

let worker: Worker | undefined;
let nextId = 0;
const waiting = new Map<number, (audio: Float32Array | null) => void>();

function fail(message: string) {
  worker?.terminate();
  worker = undefined;
  for (const resolve of waiting.values()) resolve(null);
  waiting.clear();
  set({ status: 'failed', message });
}

/** Downloads the better voice the first time, then starts it from the copy the browser kept. */
export function loadVoice(): void {
  if (worker) return;
  set({ status: 'loading', percent: 0 });
  void navigator.storage?.persist?.();
  worker = new Worker(new URL('./voice.worker.ts', import.meta.url), { type: 'module' });
  worker.onerror = () => fail('The better voice stopped working.');
  worker.onmessage = ({ data }: MessageEvent<Reply>) => {
    switch (data.type) {
      case 'progress': return set({ status: 'loading', percent: data.percent });
      case 'ready': return set({ status: 'ready' });
      case 'failed': return fail(data.message);
    }
    waiting.get(data.id)?.(data.audio);
    waiting.delete(data.id);
  };
  worker.postMessage({ type: 'load' } satisfies Request);
}

/** The best Mandarin voice on this device. macOS lists its robotic ones (Eddy, Flo…) first. */
function deviceVoice(): SpeechSynthesisVoice | undefined {
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.replace('_', '-') === 'zh-CN');
  return [/premium|enhanced|natural/i, /t[iī]ng-?t[iī]ng|婷婷|xiaoxiao|google/i]
    .map((name) => voices.find((v) => name.test(v.name))).find(Boolean) ?? voices[0];
}

/** What the better voice has said since the app opened: making it takes seconds, replaying it none. */
const spoken = new Map<string, Float32Array>();

let stopPlaying = () => {};
/** Stops whatever is being read aloud. */
export const hush = () => stopPlaying();

/**
 * Reads Chinese aloud: with the better voice when it is ready and knows every word, otherwise with
 * the device's own. `onDone` also runs when it is interrupted.
 */
export async function say(zh: string, better: boolean, onDone: () => void): Promise<void> {
  hush();
  let over = false;
  let silence = () => {};
  const done = () => { if (!over) { over = true; onDone(); } };
  stopPlaying = () => { silence(); done(); };

  if (better && state.status === 'ready') {
    const { zhuyin } = await import('./zhuyin');
    const sounds = zhuyin(zh);
    const audio = spoken.get(zh) ?? (sounds && !over ? await new Promise<Float32Array | null>((resolve) => {
      waiting.set(nextId, resolve);
      worker!.postMessage({ type: 'speak', id: nextId++, sounds } satisfies Request);
    }) : null);
    if (audio) spoken.set(zh, audio);
    if (over) return;
    if (audio) {
      const context = new AudioContext();
      const buffer = context.createBuffer(1, audio.length, RATE);
      buffer.getChannelData(0).set(audio);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      source.onended = () => { void context.close(); done(); };
      silence = () => source.stop();
      return source.start();
    }
  }
  if (!deviceSpeaks) return done();
  const utterance = new SpeechSynthesisUtterance(zh);
  utterance.lang = 'zh-CN';
  utterance.rate = 0.9;
  utterance.voice = deviceVoice() ?? null;
  utterance.onend = utterance.onerror = done;
  silence = () => speechSynthesis.cancel();
  speechSynthesis.speak(utterance);
}
