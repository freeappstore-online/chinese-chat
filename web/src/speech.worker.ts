import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { FEATURES, features } from './fbank';
import { keep, serve } from './model-worker';
import { negMean, invStddev } from './normalise.json';

// SenseVoice Small (FunAudioLLM), 8-bit, as packaged by sherpa-onnx. Pinned: a new revision
// downloads its 240 MB again.
const BASE = 'https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/resolve/2365baeacb507f821a0c8120fcee3d484dba7a07/';
const CACHE = 'speech-model-v1';
const AUTO_LANGUAGE = 0;
const WITH_PUNCTUATION = 14;

/** What was said, and the language it was in (`zh`, `en`, `yue`, `ja`, `ko`). */
export type Heard = { text: string; language: string };

let session: ort.InferenceSession;
let tokens: string[];

async function load(onProgress: (percent: number) => void) {
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = await keep(CACHE, new URL(wasmUrl, self.location.href).href);
  tokens = new TextDecoder().decode(await keep(CACHE, `${BASE}tokens.txt`)).split('\n').map((line) => line.slice(0, line.lastIndexOf(' ')));
  const model = await keep(CACHE, `${BASE}model.int8.onnx`, onProgress);
  session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] });
}

async function recognise(samples: Float32Array): Promise<Heard> {
  const x = features(samples.map((s) => s * 32768));
  const frames = x.length / FEATURES;
  if (!frames) return { text: '', language: '' };
  for (let i = 0; i < x.length; i++) x[i] = (x[i]! + negMean[i % FEATURES]!) * invStddev[i % FEATURES]!;
  const int = (value: number) => new ort.Tensor('int32', Int32Array.of(value), [1]);
  const { logits } = await session.run({
    x: new ort.Tensor('float32', x, [1, frames, FEATURES]),
    x_length: int(frames),
    language: int(AUTO_LANGUAGE),
    text_norm: int(WITH_PUNCTUATION),
  });
  const scores = logits!.data as Float32Array;
  const size = logits!.dims[2]!;
  const pieces: string[] = [];
  let previous = -1;
  for (let t = 0; t < logits!.dims[1]!; t++) {
    let best = 0;
    for (let k = 1; k < size; k++) if (scores[t * size + k]! > scores[t * size + best]!) best = k;
    if (best !== 0 && best !== previous) pieces.push(tokens[best]!);
    previous = best;
  }
  // The answer starts with tags: language, mood, kind of sound, punctuation.
  const language = /^<\|(\w+)\|>$/.exec(pieces[0] ?? '')?.[1] ?? '';
  const text = pieces.filter((piece) => !/^<\|.*\|>$/.test(piece)).join('').replace(/▁/g, ' ').trim();
  return { text, language };
}

serve<Float32Array, Heard>({ load, run: recognise });
