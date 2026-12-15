import { TRANSFORMERS_CACHE, VOICE_CACHE, VOICE_MODEL } from './model-worker';
import { onDevice } from './on-device';

const RATE = 24_000;
const deviceSpeaks = 'speechSynthesis' in window;
if (deviceSpeaks) speechSynthesis.getVoices(); // the list arrives a moment after it is first asked for

/** The better voice, which turns the sounds of a phrase (`zhuyin.ts`) into audio. */
export const betterVoice = onDevice<string, Float32Array>({
  name: 'voice',
  spawn: () => new Worker(new URL('./voice.worker.ts', import.meta.url), { type: 'module' }),
  kept: [
    { cache: TRANSFORMERS_CACHE, complete: (url) => url.includes(VOICE_MODEL) && url.endsWith('model_quantized.onnx'), ours: (url) => url.includes(VOICE_MODEL) },
    { cache: VOICE_CACHE, complete: (url) => url.endsWith('.bin'), ours: () => true },
  ],
});

/** The best Mandarin voice on this device. macOS lists its robotic ones (Eddy, Flo…) first. */
function deviceVoice(): SpeechSynthesisVoice | undefined {
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.replace('_', '-') === 'zh-CN');
  // Online voices send the phrase away, so they are only for a device with no voice of its own.
  const own = voices.filter((v) => v.localService);
  return own.find((v) => /premium|enhanced/i.test(v.name)) ?? own.find((v) => /t[iī]ng-?t[iī]ng|婷婷/i.test(v.name)) ?? own[0] ?? voices[0];
}

/** What the better voice said last: making it takes seconds, replaying it none. */
const spoken = new Map<string, Float32Array>();
const MOST_SPOKEN = 50;

/** The phrase in the better voice, or null when that voice can't say it. */
async function inBetterVoice(zh: string): Promise<Float32Array | null> {
  const saved = spoken.get(zh);
  if (saved) return saved;
  try {
    const { zhuyin } = await import('./zhuyin');
    const sounds = zhuyin(zh);
    if (!sounds) return null;
    const audio = await betterVoice.run(sounds);
    spoken.set(zh, audio);
    if (spoken.size > MOST_SPOKEN) spoken.delete(spoken.keys().next().value!);
    return audio;
  } catch {
    return null;
  }
}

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

  const audio = better && betterVoice.ready ? await inBetterVoice(zh) : null;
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
  if (!deviceSpeaks) return done();
  const utterance = new SpeechSynthesisUtterance(zh);
  utterance.lang = 'zh-CN';
  utterance.rate = 0.9;
  utterance.voice = deviceVoice() ?? null;
  utterance.onend = utterance.onerror = done;
  silence = () => speechSynthesis.cancel();
  speechSynthesis.speak(utterance);
}
