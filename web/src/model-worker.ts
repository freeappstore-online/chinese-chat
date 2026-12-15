// The worker's side of a model that runs on this device. `on-device.ts` is the page's side.

/** Where the models' files are kept. The page reads these too, so this file imports nothing heavy. */
export const TRANSFORMERS_CACHE = 'transformers-cache';
export const SPEECH_CACHE = 'speech-model-v1';
export const VOICE_CACHE = 'voice-model-v1';
export const VOICE_MODEL = 'onnx-community/Kokoro-82M-v1.1-zh-ONNX';
/** What the small translator is asked: a phrase, and the language to put it in. */
export type SmallInput = { text: string; to: 'zh' | 'en' };
// Opus-MT from Helsinki-NLP (Apache-2.0), 8-bit: about 113 MB each way. Pinned: a new revision downloads them again.
export const SMALL_MODELS = {
  zh: { model: 'Xenova/opus-mt-en-zh', revision: '046f55aec303cdee3e0318604406d4df20f1e8ea' },
  en: { model: 'Xenova/opus-mt-zh-en', revision: '39d480d52a9ea3065a1f117adfe4dbc55de10e6f' },
};

export type Request<Input> = { type: 'load' } | { type: 'run'; id: number; input: Input } | { type: 'cancel'; id: number };
export type Reply<Output> =
  | { type: 'progress'; percent: number }
  | { type: 'ready' }
  | { type: 'failed'; message: string }
  | { type: 'done'; id: number; output: Output }
  | { type: 'error'; id: number; message: string };

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Loads a model when asked, then runs requests one at a time. */
export function serve<Input, Output>({ load, run }: {
  load: (onProgress: (percent: number) => void) => Promise<void>;
  run: (input: Input, signal: AbortSignal) => Promise<Output>;
}): void {
  const post = (reply: Reply<Output>) => self.postMessage(reply);
  const requests = new Map<number, AbortController>();
  let queue: Promise<void> = Promise.resolve();

  const start = async () => {
    let shown = -1;
    try {
      await load((exact) => {
        const percent = Math.floor(exact);
        if (percent !== shown) post({ type: 'progress', percent: (shown = percent) });
      });
      post({ type: 'ready' });
    } catch (error) {
      post({ type: 'failed', message: reason(error) });
    }
  };
  const answer = async (id: number, input: Input, { signal }: AbortController) => {
    try {
      if (!signal.aborted) {
        const output = await run(input, signal);
        if (!signal.aborted) post({ type: 'done', id, output });
      }
    } catch (error) {
      post({ type: 'error', id, message: reason(error) });
    } finally {
      requests.delete(id);
    }
  };

  self.onmessage = ({ data }: MessageEvent<Request<Input>>) => {
    if (data.type === 'cancel') return requests.get(data.id)?.abort();
    if (data.type === 'load') { queue = queue.then(start); return; }
    const request = new AbortController();
    requests.set(data.id, request);
    queue = queue.then(() => answer(data.id, data.input, request));
  };
}

/** Downloads a file once and then serves the browser's copy, so the model also works offline. */
export async function keep(cacheName: string, url: string, onProgress?: (percent: number) => void): Promise<ArrayBuffer> {
  const cache = await caches.open(cacheName);
  const saved = await cache.match(url);
  if (saved) return saved.arrayBuffer();
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`The download did not work (${response.status}).`);
  const total = Number(response.headers.get('content-length'));
  let received = 0;
  const counted = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, out) {
      received += chunk.length;
      if (total) onProgress?.((received / total) * 100);
      out.enqueue(chunk);
    },
  }));
  // Straight into the cache, so the file is in memory once, when it is read back: on a phone two
  // copies of a big model are enough to run out.
  try {
    await cache.put(url, new Response(counted));
    const kept = await cache.match(url);
    if (kept) return await kept.arrayBuffer();
  } catch { /* a full disk must not stop this session from working */ }
  return (await fetch(url)).arrayBuffer();
}

/** What this computer's graphics chip can do; the bigger models need one. */
export async function graphics(): Promise<{ features: Set<string> }> {
  // Not in every TypeScript lib yet.
  const { gpu } = navigator as { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } };
  const adapter = await gpu?.requestAdapter();
  if (!adapter) throw new Error('This browser has no WebGPU, which this needs. Use a current Chrome or Edge on a computer.');
  return adapter;
}
