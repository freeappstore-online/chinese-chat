import type { Translation } from './ai';
import { isMandarin } from './model';

/**
 * Google Translate's free endpoint, the one its own web widget uses: no key, and good on any device.
 * Only when chosen in Settings, since what is translated goes to Google.
 */
export async function translateGoogle(text: string, signal?: AbortSignal): Promise<Translation> {
  const mandarin = isMandarin(text);
  const [from, to] = mandarin ? ['zh-CN', 'en'] : ['en', 'zh-CN'];
  const response = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=${from}&tl=${to}&dt=t&q=${encodeURIComponent(text)}`, { signal });
  if (!response.ok) throw new Error(`Google Translate did not answer (${response.status}).`);
  const [segments] = (await response.json()) as [[string][]];
  const translated = segments.map(([part]) => part).join('').trim();
  return mandarin ? { zh: text, en: translated } : { zh: translated, en: text };
}
