import type { Translation } from './ai';
import { isMandarin, type Message, type Person } from './model';
import { onDevice } from './on-device';

/** The better translator that runs on this device. */
export const local = onDevice<string, string>(() => new Worker(new URL('./local.worker.ts', import.meta.url), { type: 'module' }));

/** Hy-MT3's own prompts: the plain one, or the one that takes the conversation as background. */
export function localPrompt(text: string, recent: Message[], { name, nameZh, about }: Person): string {
  const target = isMandarin(text) ? '英语' : '中文';
  const who = [name, nameZh, about].filter(Boolean).join('，');
  const background = [who && `对方：${who}`, ...recent.slice(-4).map((m) => m.zh || m.en)].filter(Boolean).join('\n');
  return background
    ? `【背景信息】\n${background}\n\n请结合背景信息将以下文本翻译为${target}。\n\n【待翻译文本】\n${text}`
    : `将以下文本翻译为${target}，注意只需要输出翻译后的结果，不要额外解释：\n\n${text}`;
}

export async function translateLocal(text: string, recent: Message[], person: Person, signal?: AbortSignal): Promise<Translation> {
  const translated = await local.run(localPrompt(text, recent, person), { signal });
  return isMandarin(text) ? { zh: text, en: translated } : { zh: translated, en: text };
}
