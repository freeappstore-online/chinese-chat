import type { Reply, Request } from './model-worker';
import { createState } from './state';

/** A model that runs on this device: not loaded, on its way, usable, or unable to run. */
export type ModelState = { status: 'idle' | 'ready' } | { status: 'loading'; percent: number } | { status: 'failed'; message: string };

/** The page's side of a model in a worker (`model-worker.ts`). */
export function onDevice<Input, Output>(spawn: () => Worker) {
  const state = createState<ModelState>({ status: 'idle' });
  const waiting = new Map<number, { resolve: (output: Output) => void; reject: (error: unknown) => void }>();
  let worker: Worker | undefined;
  let loading: Promise<void> | undefined;
  let nextId = 0;
  const send = (request: Request<Input>, transfer: Transferable[] = []) => worker!.postMessage(request, transfer);

  /** Downloads the model the first time, then starts it from the copy the browser kept. */
  function load(): Promise<void> {
    return (loading ??= new Promise((resolve, reject) => {
      state.set({ status: 'loading', percent: 0 });
      void navigator.storage?.persist?.(); // ask the browser not to clear the download
      worker = spawn();
      const fail = (message: string) => {
        const error = new Error(message);
        worker?.terminate();
        loading = undefined;
        state.set({ status: 'failed', message });
        for (const request of waiting.values()) request.reject(error);
        waiting.clear();
        reject(error);
      };
      worker.onerror = () => fail('This stopped working. Try again.');
      worker.onmessage = ({ data }: MessageEvent<Reply<Output>>) => {
        switch (data.type) {
          case 'progress': return state.set({ status: 'loading', percent: data.percent });
          case 'ready': state.set({ status: 'ready' }); return resolve();
          case 'failed': return fail(data.message);
        }
        const request = waiting.get(data.id);
        waiting.delete(data.id);
        if (data.type === 'done') request?.resolve(data.output);
        else request?.reject(new Error(data.message));
      };
      send({ type: 'load' });
    }));
  }

  async function run(input: Input, { signal, transfer }: { signal?: AbortSignal; transfer?: Transferable[] } = {}): Promise<Output> {
    if (state.get().status !== 'ready') throw new Error('This is not ready yet.');
    signal?.throwIfAborted();
    const id = nextId++;
    return new Promise((resolve, reject) => {
      waiting.set(id, { resolve, reject });
      signal?.addEventListener('abort', () => {
        if (!waiting.delete(id)) return;
        send({ type: 'cancel', id });
        reject(signal.reason);
      });
      send({ type: 'run', id, input }, transfer);
    });
  }

  return { load, run, use: state.use, get ready() { return state.get().status === 'ready'; } };
}
