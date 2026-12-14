import { StyleTextToSpeech2Model, Tensor } from '@huggingface/transformers';

// Kokoro 82M v1.1 Chinese (Apache-2.0). Pinned: a new revision downloads its 340 MB again.
const MODEL = 'onnx-community/Kokoro-82M-v1.1-zh-ONNX';
const REVISION = '6cc0f0d2ebe369a68b0df87c2b65c1af8c0ac3e3';
const VOICE = 'zf_001';
const CACHE = 'voice-model-v1';
/** A voice has one style of this size for each length of phrase, up to the longest the model takes. */
const STYLE = 256;
const LONGEST = 510;

export type Request = { type: 'load' } | { type: 'speak'; id: number; sounds: string };
export type Reply =
  | { type: 'progress'; percent: number }
  | { type: 'ready' }
  | { type: 'failed'; message: string }
  | { type: 'done'; id: number; audio: Float32Array };

const post = (reply: Reply, transfer: Transferable[] = []) => self.postMessage(reply, { transfer });

async function keep(path: string): Promise<Response> {
  const url = `https://huggingface.co/${MODEL}/resolve/${REVISION}/${path}`;
  const cache = await caches.open(CACHE);
  const saved = await cache.match(url);
  if (saved) return saved;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The voice could not be downloaded (${response.status}).`);
  await cache.put(url, response.clone()).catch(() => {});
  return response;
}

let model: StyleTextToSpeech2Model;
let styles: Float32Array;
let ids: Record<string, number>;

async function load() {
  let shown = -1;
  const [voice, tokenizer, loaded] = await Promise.all([
    keep(`voices/${VOICE}.bin`).then((r) => r.arrayBuffer()),
    keep('tokenizer.json').then((r) => r.json() as Promise<{ model: { vocab: Record<string, number> } }>),
    StyleTextToSpeech2Model.from_pretrained(MODEL, {
      revision: REVISION,
      device: 'webgpu',
      dtype: 'fp32',
      progress_callback: (info) => {
        if (info.status !== 'progress_total') return;
        const percent = Math.floor(info.progress);
        if (percent !== shown) post({ type: 'progress', percent: (shown = percent) });
      },
    }),
  ]);
  styles = new Float32Array(voice);
  ids = tokenizer.model.vocab;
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

let queue: Promise<unknown> = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<Request>) => {
  queue = queue.then(async () => {
    if (data.type === 'load') { await load(); return post({ type: 'ready' }); }
    const audio = await speak(data.sounds);
    post({ type: 'done', id: data.id, audio }, [audio.buffer]);
  }).catch((error: unknown) => post({ type: 'failed', message: error instanceof Error ? error.message : String(error) }));
};
