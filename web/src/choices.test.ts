import { expect, it } from 'vitest';
import { applyPicks, choicesFor, parseWords } from './choices';

const words = parseWords('chili\t辣椒 辣子\ntired\t劳累 累 疲惫\nhot pepper\t辣椒 尖椒');

it('offers other words for the one being typed', () => {
  expect(choicesFor(words, 'Tired', '疲劳')).toEqual({ word: 'tired', options: ['疲劳', '劳累', '累', '疲惫'] });
  expect(choicesFor(words, 'No chili,', '不要辣椒')).toEqual({ word: 'chili', options: ['辣椒', '辣子'] });
  expect(choicesFor(words, 'No hot peppers', '不要辣椒')?.options).toEqual(['辣椒', '尖椒']);
  expect(choicesFor(words, 'No salt', '不要盐')).toBeNull();
});

it('keeps a picked word while the rest of the phrase is typed', () => {
  expect(applyPicks(words, 'chili', '辣椒', { chili: '辣子' })).toBe('辣子');
  expect(applyPicks(words, 'No chili please', '请不要辣椒', { chili: '辣子' })).toBe('请不要辣子');
  expect(applyPicks(words, 'No salt', '不要盐', { chili: '辣子' })).toBe('不要盐');
});
