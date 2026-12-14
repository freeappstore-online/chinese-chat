import { InterruptableStoppingCriteria, pipeline, type TextGenerationPipeline } from '@huggingface/transformers';

// Tencent Hy-MT3-1.8B (Apache-2.0), converted for the browser. Pinned: the files are kept by the
// browser under this revision, so changing it downloads about 1.1 GB again.
const MODEL = 'jiangzhuo9357/Hy-MT3-1.8B-ONNX';
const REVISION = '5bc389db67150da9941357d756d684b56cb1b53e';

export type Request = { type: 'load' } | { type: 'translate'; id: number; prompt: string } | { type: 'cancel'; id: number };
export type Reply =
  | { type: 'progress'; percent: number }
  | { type: 'ready' }
  | { type: 'failed'; message: string }
  | { type: 'done'; id: number; text: string }
  | { type: 'error'; id: number; message: string };

const post = (reply: Reply) => self.postMessage(reply);
const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

const stopper = new InterruptableStoppingCriteria();
const cancelled = new Set<number>();
let generator: TextGenerationPipeline;
let running: number | null = null;
let queue: Promise<void> = Promise.resolve();

async function load() {
  // Not in every TypeScript lib yet.
  const gpu = (navigator as { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu;
  const adapter = await gpu?.requestAdapter();
  if (!adapter) throw new Error('This browser can’t run the translator: it has no WebGPU. Use a current Chrome or Edge, or choose another translation in Settings.');
  let shown = -1;
  generator = await pipeline('text-generation', MODEL, {
    revision: REVISION,
    device: 'webgpu',
    dtype: adapter.features.has('shader-f16') ? 'q4f16' : 'q4',
    progress_callback: (info) => {
      if (info.status !== 'progress_total') return;
      const percent = Math.floor(info.progress);
      if (percent !== shown) post({ type: 'progress', percent: (shown = percent) });
    },
  });
}

async function run(id: number, prompt: string) {
  if (cancelled.delete(id)) return;
  running = id;
  stopper.reset();
  try {
    const output = await generator([{ role: 'user', content: prompt }], { max_new_tokens: 512, do_sample: false, stopping_criteria: stopper });
    const reply = (output as unknown as { generated_text: { content: string }[] }[])[0]!.generated_text.at(-1)!;
    if (!cancelled.delete(id)) post({ type: 'done', id, text: reply.content.trim() });
  } catch (error) {
    post({ type: 'error', id, message: reason(error) });
  } finally {
    running = null;
  }
}

self.onmessage = ({ data }: MessageEvent<Request>) => {
  if (data.type === 'load') load().then(() => post({ type: 'ready' }), (error) => post({ type: 'failed', message: reason(error) }));
  else if (data.type === 'translate') queue = queue.then(() => run(data.id, data.prompt)); // one at a time
  else {
    cancelled.add(data.id);
    if (running === data.id) stopper.interrupt();
  }
};
