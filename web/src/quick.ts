import { useSyncExternalStore } from 'react';
import type { Translation } from './ai';
import { isMandarin } from './model';

// The browser's own translator (Chrome and Edge on computers): free, on this device, and quick
// enough to follow typing. Not in TypeScript's DOM types yet.
type Language = 'en' | 'zh';
type BrowserTranslator = { translate(text: string, options?: { signal?: AbortSignal }): Promise<string> };
declare const Translator: {
  create(options: { sourceLanguage: Language; targetLanguage: Language }): Promise<BrowserTranslator>;
};

export const quickSupported = 'Translator' in globalThis;

/** `waiting`: the browser only starts the translator from a click or a key press. */
export type QuickState = 'unsupported' | 'waiting' | 'downloading' | 'ready';
let state: QuickState = quickSupported ? 'waiting' : 'unsupported';
const listeners = new Set<() => void>();
const set = (next: QuickState) => { state = next; for (const listener of listeners) listener(); };
export const useQuickState = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);

const translators: Partial<Record<Language, Promise<BrowserTranslator>>> = {};

function from(source: Language): Promise<BrowserTranslator> {
  if (translators[source]) return translators[source];
  // With the language files already there it starts in a moment; taking longer means a download.
  const slow = setTimeout(() => set('downloading'), 1500);
  return (translators[source] = Translator.create({ sourceLanguage: source, targetLanguage: source === 'en' ? 'zh' : 'en' })
    .catch((error: unknown) => { delete translators[source]; throw error; })
    .finally(() => { clearTimeout(slow); if (state === 'downloading') set('waiting'); }));
}

/**
 * Starts both directions. Each first start uses up one click or key press, so this runs on every
 * one until both are going. The language files download once, for the whole browser.
 */
export function startQuick(): void {
  if (!quickSupported || state === 'ready') return;
  from('en').then(() => from('zh')).then(() => set('ready'), () => {});
}

export async function translateQuick(text: string, signal?: AbortSignal): Promise<Translation> {
  const translate = async (source: Language) => (await from(source)).translate(text, { signal });
  return isMandarin(text) ? { zh: text, en: await translate('zh') } : { zh: await translate('en'), en: text };
}
