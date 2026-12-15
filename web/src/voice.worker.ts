import { StyleTextToSpeech2Model, Tensor } from '@huggingface/transformers';
import { keep, serve, TRANSFORMERS_CACHE, VOICE_CACHE as CACHE, VOICE_MODEL as MODEL } from './model-worker';

// Kokoro 82M v1.1 Chinese (Apache-2.0), 8-bit: 127 MB, and it runs without a graphics chip, so on
// phones too. Pinned: a new revision downloads it again.
const REVISION = '6cc0f0d2ebe369a68b0df87c2b65c1af8c0ac3e3';
const VOICE = 'zf_001';
/** A voice has one style of this size for each length of phrase, up to the longest the model takes. */
const STYLE = 256;
const LONGEST = 510;

const file = (path: string) => keep(CACHE, `https://huggingface.co/${MODEL}/resolve/${REVISION}/${path}`);

let model: StyleTextToSpeech2Model;
let styles: Float32Array;
let ids: Record<string, number>;

async function load(onProgress: (percent: number) => void) {
  // The 340 MB full-size model this used before.
  const kept = await caches.open(TRANSFORMERS_CACHE);
  await Promise.all((await kept.keys()).filter((r) => r.url.includes(MODEL) && r.url.endsWith('/onnx/model.onnx')).map((r) => kept.delete(r)));
  const [voice, tokenizer, loaded] = await Promise.all([
    file(`voices/${VOICE}.bin`),
    file('tokenizer.json'),
    StyleTextToSpeech2Model.from_pretrained(MODEL, {
      revision: REVISION,
      device: 'wasm',
      dtype: 'q8',
      progress_callback: (info) => { if (info.status === 'progress_total') onProgress(info.progress); },
    }),
  ]);
  styles = new Float32Array(voice);
  ids = (JSON.parse(new TextDecoder().decode(tokenizer)) as { model: { vocab: Record<string, number> } }).model.vocab;
  model = loaded as StyleTextToSpeech2Model;
}

async function speak(sounds: string): Promise<Float32Array> {
  const tokens = [...sounds].map((c) => ids[c]).filter((id) => id !== undefined).slice(0, LONGEST);
  const style = (Math.max(tokens.length, 1) - 1) * STYLE;
  const { waveform } = await model({
    input_ids: new Tensor('int64', BigInt64Array.from([0, ...tokens, 0], BigInt), [1, tokens.length + 2]),
    style: new Tensor('float32', styles.slice(style, style + STYLE), [1, STYLE]),
    speed: new Tensor('float32', [0.9], [1]),
  }) as { waveform: Tensor };
  return Float32Array.from(waveform.data as Float32Array);
}

serve<string, Float32Array>({ load, run: speak });
