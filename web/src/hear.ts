import { useSyncExternalStore } from 'react';
import type { Handlers, Listener } from './listen';
import type { Reply, Request } from './speech.worker';
import { TurnDetector } from './turns';

const RATE = 16_000;
const BLOCK_MS = 50; // capture.js
/** Sound kept from just before someone starts, so the first syllable is not lost. */
const LEAD_BLOCKS = 8;
/** How much new sound is worth recognising again while someone is still talking. */
const REFRESH_BLOCKS = 10;
/** SenseVoice takes up to 30 seconds at a time. */
const MAX_BLOCKS = 25_000 / BLOCK_MS;

/** How far the speech model has downloaded, or null when it is not downloading. */
let percent: number | null = null;
const listeners = new Set<() => void>();
const setPercent = (next: number | null) => { percent = next; for (const listener of listeners) listener(); };
export const useSpeechDownload = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => percent);

type Heard = { text: string; language: string };
let worker: Worker | undefined;
let ready: Promise<void> | undefined;
let nextId = 0;
const waiting = new Map<number, { resolve: (heard: Heard) => void; reject: (error: Error) => void }>();

/** Starts the speech model, downloading it the first time (240 MB). */
function start(): Promise<void> {
  return (ready ??= new Promise((resolve, reject) => {
    worker = new Worker(new URL('./speech.worker.ts', import.meta.url), { type: 'module' });
    const fail = (message: string) => {
      const error = new Error(message);
      worker?.terminate();
      ready = undefined;
      setPercent(null);
      for (const request of waiting.values()) request.reject(error);
      waiting.clear();
      reject(error);
    };
    worker.onerror = () => fail('Speech recognition stopped working.');
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      if (data.type === 'progress') setPercent(data.percent);
      else if (data.type === 'ready') { setPercent(null); resolve(); }
      else if (data.type === 'failed') fail(data.message);
      else { waiting.get(data.id)?.resolve(data); waiting.delete(data.id); }
    };
    void navigator.storage?.persist?.();
    worker.postMessage({ type: 'load' } satisfies Request);
  }));
}

function recognise(blocks: Float32Array[]): Promise<Heard> {
  const samples = new Float32Array(blocks.length * blocks[0]!.length);
  blocks.forEach((block, i) => samples.set(block, i * block.length));
  return new Promise((resolve, reject) => {
    const id = nextId++;
    waiting.set(id, { resolve, reject });
    worker!.postMessage({ type: 'recognise', id, samples } satisfies Request, [samples.buffer]);
  });
}

/** Listens on this device: nothing the microphone hears leaves it. Reports Mandarin only. */
export async function hear({ onPartial, onFinal, onLost }: Handlers): Promise<Listener> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const audio = new AudioContext({ sampleRate: RATE });
  const turns = new TurnDetector();
  let blocks: Float32Array[] = [];
  let began = 0;
  let recognised = 0;
  let busy = false;
  let closed = false;

  const close = () => {
    if (closed) return;
    closed = true;
    for (const track of stream.getTracks()) track.stop();
    void audio.close();
  };
  const lost = (error: Error) => { if (!closed) { close(); onPartial(''); onLost(error.message); } };
  const mandarin = ({ text, language }: Heard) => (language === 'zh' ? text : '');

  const finish = () => {
    const turn = blocks;
    const at = began;
    blocks = [];
    recognised = 0;
    recognise(turn).then((heard) => {
      if (!blocks.length || !turns.talking) onPartial('');
      const text = mandarin(heard);
      if (text) onFinal(text, at);
    }, lost);
  };

  try {
    await start();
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
    if (blocks.length >= MAX_BLOCKS) return finish();
    if (busy || blocks.length - recognised < REFRESH_BLOCKS) return;
    busy = true;
    recognised = blocks.length;
    const turn = began;
    recognise(blocks).then((heard) => {
      busy = false;
      if (!closed && turns.talking && turn === began) onPartial(mandarin(heard));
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
