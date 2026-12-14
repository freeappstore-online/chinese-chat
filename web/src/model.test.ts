import { expect, it } from 'vitest';
import { addMessage, draftMessage, editMessage, findPerson, isMandarin, searchChats, timeBeside } from './model';

it('keeps Mandarin and drops everything else the microphone hears', () => {
  expect(isMandarin('你好，你叫什么名字？')).toBe(true);
  expect(isMandarin('我在 Google 工作')).toBe(true);
  expect(isMandarin('Nice to meet you')).toBe(false);
  expect(isMandarin('How do you say 你好 in a shop?')).toBe(false);
  expect(isMandarin('日本語を話します')).toBe(false);
  expect(isMandarin('。')).toBe(false);
});

it('puts what was typed or heard on its own side', () => {
  expect(draftMessage('me', 'hello')).toMatchObject({ zh: '', en: 'hello' });
  expect(draftMessage('them', '你好')).toMatchObject({ zh: '你好', en: '' });
});

it('orders messages by when they were said', () => {
  const chat = [draftMessage('them', '二', 2), draftMessage('them', '一', 1)].reduce(addMessage, { id: 'c', updated: 0, messages: [] });
  expect(chat.messages.map((m) => m.zh)).toEqual(['一', '二']);
});

it('finds a person by name and anything said with them', () => {
  const chats = [
    { id: 'a', name: 'Wang Li', updated: 1, messages: [draftMessage('them', '我喜欢火锅')] },
    { id: 'b', name: 'Mei', about: 'neighbour', updated: 2, messages: [draftMessage('me', 'See you on Sunday')] },
  ];
  expect(findPerson(chats, ' wang li ')?.id).toBe('a');
  expect(findPerson(chats, 'Wang')).toBeUndefined();
  expect(searchChats(chats, '火锅').map((c) => c.id)).toEqual(['a']);
  expect(searchChats(chats, 'sunday').map((c) => c.id)).toEqual(['b']);
  expect(searchChats(chats, ' ')).toHaveLength(2);
});

it('adds a message between two others', () => {
  const messages = [draftMessage('me', 'one', 1), draftMessage('me', 'three', 2)];
  const chat = { id: 'c', updated: 0, messages };
  const place = (at: number) => addMessage(chat, draftMessage('me', 'new', at)).messages.map((m) => m.en);
  expect(place(timeBeside(messages, messages[0]!.id, 'after'))).toEqual(['one', 'new', 'three']);
  expect(place(timeBeside(messages, messages[0]!.id, 'before'))).toEqual(['new', 'one', 'three']);
  expect(place(timeBeside(messages, messages[1]!.id, 'after'))).toEqual(['one', 'three', 'new']);
});

it('translates an edited message again unless both languages were edited', () => {
  const message = { ...draftMessage('me', 'hello'), zh: '你好' };
  expect(editMessage(message, '你好', 'goodbye')).toMatchObject({ zh: '', en: 'goodbye' });
  expect(editMessage(message, '再见', 'hello')).toMatchObject({ zh: '再见', en: '' });
  expect(editMessage(message, '再见', 'goodbye')).toMatchObject({ zh: '再见', en: 'goodbye' });
});
