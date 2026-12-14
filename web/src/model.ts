export type Speaker = 'me' | 'them';

/** One thing said. A side that is still empty has not been translated yet. */
export type Message = { id: string; who: Speaker; zh: string; en: string; at: number };
export type Chat = { id: string; updated: number; messages: Message[] };

const han = (text: string) => text.match(/\p{Script=Han}/gu)?.length ?? 0;

/**
 * Whether a transcript is Mandarin. The microphone also hears the user's own English, and a
 * sentence with an English name or two in it is still Mandarin.
 */
export function isMandarin(text: string): boolean {
  if (/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(text)) return false;
  const latinWords = text.match(/\p{Script=Latin}+/gu)?.length ?? 0;
  return han(text) > 0 && han(text) >= latinWords;
}

/** A new message holding only what was typed or heard; the other side is filled in by translation. */
export function draftMessage(who: Speaker, text: string, at = Date.now()): Message {
  const zh = isMandarin(text);
  return { id: crypto.randomUUID(), who, zh: zh ? text : '', en: zh ? '' : text, at };
}

/** Adds a message in the order things were said: speech can finish transcribing out of order. */
export function addMessage(chat: Chat, message: Message): Chat {
  const messages = [...chat.messages, message].sort((a, b) => a.at - b.at);
  return { ...chat, messages, updated: Date.now() };
}

export function isChat(value: unknown): value is Chat {
  const chat = value as Chat | null;
  return typeof chat === 'object' && chat !== null && typeof chat.id === 'string' && Array.isArray(chat.messages);
}
