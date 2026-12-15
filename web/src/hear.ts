import type { Handlers, Listener } from './listen';
import { isMandarin } from './model';
import { SPEECH_CACHE } from './model-worker';
import { onDevice } from './on-device';
import type { Heard } from './speech.worker';
import { TurnDetector } from './turns';

const RATE = 16_000;
const BLOCK_MS = 50; // capture.js
/** Sound kept from just before someone starts, so the first syllable is not lost. */
const LEAD_BLOCKS = 8;
/** How much new sound is worth recognising again while someone is still talking. */
const REFRESH_BLOCKS = 10;
/** SenseVoice takes up to 30 seconds at a time. */
const MAX_BLOCKS = 25_000 / BLOCK_MS;

/** The speech recogniser. It takes 16 kHz sound. */
export const speech = onDevice<Float32Array, Heard>({
  name: 'speech',
  spawn: () => new Worker(new URL('./speech.worker.ts', import.meta.url), { type: 'module' }),
  kept: [{ cache: SPEECH_CACHE, complete: (url) => url.endsWith('model.int8.onnx'), ours: () => true }],
});

function recognise(blocks: Float32Array[]): Promise<Heard> {
  const samples = new Float32Array(blocks.length * blocks[0]!.length);
  blocks.forEach((block, i) => samples.set(block, i * block.length));
  return speech.run(samples, { transfer: [samples.buffer] });
}

/** Listens on this device: nothing the microphone hears leaves it. Reports Mandarin only. */
export async function hear({ onPartial, onFinal, onLost }: Handlers): Promise<Listener> {
  await speech.load(); // before the microphone opens: the first time this takes minutes
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const audio = new AudioContext({ sampleRate: RATE });
  const turns = new TurnDetector();
  let blocks: Float32Array[] = [];
  let began = 0;
  let recognised = 0;
  let busy = false;
  let closed = false;
  /** The words shown for this turn so far, kept if the whole turn comes back with nothing. */
  let shown = '';

  const close = () => {
    if (closed) return;
    closed = true;
    for (const track of stream.getTracks()) track.stop();
    void audio.close();
  };
  const lost = (error: Error) => { if (!closed) { close(); onPartial(''); onLost(error.message); } };
  // SenseVoice's language guess is not to be trusted for a whole phrase: a learner's or a phone's Mandarin can
  // come back tagged as Cantonese while every character is right. Only English is the user's own voice.
  const mandarin = ({ text, language }: Heard) => (language !== 'en' && isMandarin(text) ? text : '');

  const finish = () => {
    const turn = blocks;
    const at = began;
    const before = shown;
    blocks = [];
    recognised = 0;
    shown = '';
    recognise(turn).then((heard) => {
      if (!blocks.length || !turns.talking) onPartial('');
      const text = mandarin(heard) || before;
      if (text) onFinal(text, at);
    }, lost);
  };

  try {
    await audio.audioWorklet.addModule('/capture.js');
    await audio.resume();
  } catch (error) {
    close();
    throw error;
  }

  const capture = new AudioWorkletNode(audio, 'capture', { channelCount: 1, channelCountMode: 'explicit' });
  audio.createMediaStreamSource(stream).connect(capture);
  let now = 0;
  capture.port.onmessage = ({ data: block }: MessageEvent<Float32Array>) => {
    if (closed) return;
    now += BLOCK_MS;
    blocks.push(block);
    const wasTalking = turns.talking;
    const ended = turns.tick(Math.sqrt(block.reduce((sum, s) => sum + s * s, 0) / block.length), now);
    if (!wasTalking && turns.talking) began = Date.now();
    if (ended) return finish();
    if (!turns.talking) { blocks = blocks.slice(-LEAD_BLOCKS); return; }
    if (blocks.length >= MAX_BLOCKS) { finish(); began = Date.now(); return; }
    if (busy || blocks.length - recognised < REFRESH_BLOCKS) return;
    busy = true;
    recognised = blocks.length;
    const turn = began;
    recognise(blocks).then((heard) => {
      busy = false;
      const text = mandarin(heard);
      // Words already shown stay until there are others: nothing new is no reason to take them away.
      if (!closed && turns.talking && turn === began && text) onPartial((shown = text));
    }, lost);
  };
  stream.getAudioTracks()[0]!.onended = () => lost(new Error('The microphone was turned off.'));

  return {
    stop() {
      if (closed) return;
      close();
      if (turns.talking && blocks.length) finish();
      else onPartial('');
    },
    mute(muted) {
      for (const track of stream.getTracks()) track.enabled = !muted;
    },
  };
}
