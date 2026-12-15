import type { Picks } from './choices';

export type Speaker = 'me' | 'them';

/** What was typed for a message, when it was not simply the message: pinyin, or words picked. Editing starts from it. */
export type Typed = { text: string; picks: Picks };
/** One thing said. A side that is still empty has not been translated yet. */
export type Message = { id: string; who: Speaker; zh: string; en: string; at: number; typed?: Typed };
/** Who a conversation is with, named in English and Chinese. The note ("my neighbour, loves hiking") also helps the translation. */
export type Person = { name?: string; nameZh?: string; about?: string };
export type Chat = Person & { id: string; updated: number; messages: Message[] };

/** The person's names, in both languages when both are known. */
export const personName = (person: Person | undefined) => [person?.name, person?.nameZh].filter(Boolean).join(' ');

export const chatTitle = (chat: Chat | undefined) => personName(chat) || chat?.messages[0]?.en || chat?.messages[0]?.zh || 'Someone new';

/** The conversation already going with this person, so a name, in either language, never starts a second history. */
export function findPerson(chats: Chat[], { name, nameZh }: Person): Chat | undefined {
  const names = (person: Person) => [person.name, person.nameZh].map((n) => n?.trim().toLocaleLowerCase()).filter(Boolean);
  const wanted = names({ name, nameZh });
  return chats.find((c) => names(c).some((n) => wanted.includes(n)));
}

/** Conversations whose person or anything said in them, in either language, contains the search. */
export function searchChats(chats: Chat[], query: string): Chat[] {
  const wanted = query.trim().toLocaleLowerCase();
  if (!wanted) return chats;
  return chats.filter((c) => [c.name, c.nameZh, c.about, ...c.messages.flatMap((m) => [m.zh, m.en])].some((text) => text?.toLocaleLowerCase().includes(wanted)));
}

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
export function draftMessage(who: Speaker, text: string, at = Date.now(), typed?: Typed): Message {
  const zh = isMandarin(text);
  return { id: crypto.randomUUID(), who, zh: zh ? text : '', en: zh ? '' : text, at, ...(typed && { typed }) };
}

/** What to edit a message from: what was typed for it, or else the side that was typed or heard. */
export const typedFor = ({ typed, who, zh, en }: Message): Typed => typed ?? { text: (who === 'me' ? en || zh : zh || en), picks: {} };

/** Adds a message in the order things were said: speech can finish transcribing out of order. */
export function addMessage(chat: Chat, message: Message): Chat {
  const messages = [...chat.messages, message].sort((a, b) => a.at - b.at);
  return { ...chat, messages, updated: Date.now() };
}

/** A time that puts a new message directly before or after one already there. */
export function timeBeside(messages: Message[], id: string, side: 'before' | 'after'): number {
  const i = messages.findIndex((m) => m.id === id);
  const { at } = messages[i]!;
  const next = messages[side === 'before' ? i - 1 : i + 1];
  return next ? (at + next.at) / 2 : at + (side === 'before' ? -1 : 1);
}

export function isChat(value: unknown): value is Chat {
  const chat = value as Chat | null;
  return typeof chat === 'object' && chat !== null && typeof chat.id === 'string' && Array.isArray(chat.messages);
}
