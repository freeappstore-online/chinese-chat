import { useSyncExternalStore } from 'react';
import type { Translation } from './ai';
import type { Reply, Request } from './local.worker';
import { isMandarin, type Message, type Person } from './model';

/** The translator that runs on this device: not loaded, on its way, usable, or unable to run. */
export type LocalState = { status: 'idle' | 'ready' } | { status: 'loading'; percent: number } | { status: 'failed'; message: string };

let state: LocalState = { status: 'idle' };
let worker: Worker | undefined;
let nextId = 0;
const waiting = new Map<number, { resolve: (text: string) => void; reject: (error: unknown) => void }>();
const listeners = new Set<() => void>();

function set(next: LocalState) {
  state = next;
  for (const listener of listeners) listener();
}

const send = (request: Request) => worker!.postMessage(request);

function fail(message: string) {
  worker?.terminate();
  worker = undefined;
  for (const { reject } of waiting.values()) reject(new Error(message));
  waiting.clear();
  set({ status: 'failed', message });
}

/** Downloads the model the first time, then starts it from the copy the browser kept. */
export function loadLocal(): void {
  if (worker) return;
  set({ status: 'loading', percent: 0 });
  void navigator.storage?.persist?.(); // ask the browser not to clear the download
  worker = new Worker(new URL('./local.worker.ts', import.meta.url), { type: 'module' });
  worker.onerror = () => fail('The translator on this device stopped working.');
  worker.onmessage = ({ data }: MessageEvent<Reply>) => {
    switch (data.type) {
      case 'progress': return set({ status: 'loading', percent: data.percent });
      case 'ready': return set({ status: 'ready' });
      case 'failed': return fail(data.message);
    }
    const request = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.type === 'done') request?.resolve(data.text);
    else request?.reject(new Error(data.message));
  };
  send({ type: 'load' });
}

export function useLocalState(): LocalState {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => state);
}

/** Hy-MT3's own prompts: the plain one, or the one that takes the conversation as background. */
export function localPrompt(text: string, recent: Message[], { name, about }: Person): string {
  const target = isMandarin(text) ? '英语' : '中文';
  const who = [name, about].filter(Boolean).join('，');
  const background = [who && `对方：${who}`, ...recent.slice(-4).map((m) => m.zh || m.en)].filter(Boolean).join('\n');
  return background
    ? `【背景信息】\n${background}\n\n请结合背景信息将以下文本翻译为${target}。\n\n【待翻译文本】\n${text}`
    : `将以下文本翻译为${target}，注意只需要输出翻译后的结果，不要额外解释：\n\n${text}`;
}

export async function translateLocal(text: string, recent: Message[], person: Person, signal?: AbortSignal): Promise<Translation> {
  if (state.status !== 'ready') throw new Error('The translator on this device is not ready yet.');
  const id = nextId++;
  const translated = await new Promise<string>((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    signal?.addEventListener('abort', () => {
      if (!waiting.delete(id)) return;
      send({ type: 'cancel', id });
      reject(signal.reason);
    });
    send({ type: 'translate', id, prompt: localPrompt(text, recent, person) });
  });
  return isMandarin(text) ? { zh: text, en: translated } : { zh: translated, en: text };
}
