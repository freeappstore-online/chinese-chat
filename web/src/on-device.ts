import type { Reply, Request } from './model-worker';
import { createState } from './state';

/** A model that runs on this device: not loaded, on its way, usable, or unable to run. */
export type ModelState = { status: 'idle' | 'ready' } | { status: 'loading'; percent: number } | { status: 'failed'; message: string };

/** Where a model's files are kept: the browser cache, and which of its files make the model complete. */
type Kept = { cache: string; complete: (url: string) => boolean; ours: (url: string) => boolean };

/** Marks a model as starting, so that a page that dies on the way (out of memory) does not start it again by itself. */
const STARTING = 'chinese-chat.starting.';
/** Marks a model as removed in Settings, so that a setting that uses it does not download it again by itself. */
const REMOVED = 'chinese-chat.removed.';
const REMOVED_MESSAGE = 'It was removed from this device.';
/** A phone or tablet without a mouse or trackpad: too little memory for the biggest models. */
export const phone = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;

/** The page's side of a model in a worker (`model-worker.ts`). */
export function onDevice<Input, Output>({ name, spawn, kept, unavailable }: {
  name: string;
  spawn: () => Worker;
  kept: Kept[];
  /** Why this device can't run it, when it can't. */
  unavailable?: string;
}) {
  const crashed = localStorage.getItem(STARTING + name) !== null;
  const removed = localStorage.getItem(REMOVED + name) !== null;
  const state = createState<ModelState>(
    unavailable ? { status: 'failed', message: unavailable }
      : crashed ? { status: 'failed', message: 'It stopped while starting last time, which on a phone usually means it ran out of memory.' }
        : removed ? { status: 'failed', message: REMOVED_MESSAGE }
          : { status: 'idle' },
  );
  const waiting = new Map<number, { resolve: (output: Output) => void; reject: (error: unknown) => void }>();
  let worker: Worker | undefined;
  let loading: Promise<void> | undefined;
  let cancelLoading: ((error: Error) => void) | undefined;
  let nextId = 0;
  const send = (request: Request<Input>, transfer: Transferable[] = []) => worker!.postMessage(request, transfer);

  const stop = (error: Error) => {
    worker?.terminate();
    worker = undefined;
    loading = undefined;
    cancelLoading?.(error); // whoever waits for it (Download all, listening) hears that it stopped
    cancelLoading = undefined;
    localStorage.removeItem(STARTING + name);
    for (const request of waiting.values()) request.reject(error);
    waiting.clear();
  };

  /**
   * Downloads the model the first time, then starts it from the copy the browser kept. Started by
   * itself (`auto`), it is not tried again after it failed, was removed, or the page died while it was starting.
   */
  function load({ auto = false } = {}): Promise<void> {
    if (unavailable) return Promise.reject(new Error(unavailable));
    if (auto && state.get().status === 'failed' && !loading) return Promise.reject(new Error('Not started again by itself.'));
    return (loading ??= new Promise((resolve, reject) => {
      cancelLoading = reject;
      state.set({ status: 'loading', percent: 0 });
      localStorage.removeItem(REMOVED + name);
      localStorage.setItem(STARTING + name, String(Date.now()));
      void navigator.storage?.persist?.(); // ask the browser not to clear the download
      worker = spawn();
      const fail = (message: string) => {
        const error = new Error(message);
        stop(error);
        state.set({ status: 'failed', message });
        reject(error);
      };
      worker.onerror = () => fail('This stopped working. Try again.');
      worker.onmessage = ({ data }: MessageEvent<Reply<Output>>) => {
        switch (data.type) {
          case 'progress': return state.set({ status: 'loading', percent: data.percent });
          case 'ready':
            cancelLoading = undefined;
            localStorage.removeItem(STARTING + name);
            state.set({ status: 'ready' });
            return resolve();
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

  /** Whether the whole model is kept on this device. */
  async function stored(): Promise<boolean> {
    const found = await Promise.all(kept.map(async ({ cache, complete }) => (await (await caches.open(cache)).keys()).some((r) => complete(r.url))));
    return found.every(Boolean);
  }

  /** Stops the model and deletes its files from this device. */
  async function remove(): Promise<void> {
    stop(new Error('The model was removed.'));
    localStorage.setItem(REMOVED + name, String(Date.now()));
    state.set({ status: 'failed', message: unavailable ?? REMOVED_MESSAGE });
    await Promise.all(kept.map(async ({ cache, ours }) => {
      const files = await caches.open(cache);
      await Promise.all((await files.keys()).filter((r) => ours(r.url)).map((r) => files.delete(r)));
    }));
  }

  return { load, run, stored, remove, unavailable, use: state.use, get ready() { return state.get().status === 'ready'; } };
}
