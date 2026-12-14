import { expect, it } from 'vitest';
import { choiceAt, chooseWords, parseWords, type Picks } from './choices';

const words = parseWords('chili\t辣椒 辣子\ntired\t劳累 累 疲惫\nhot pepper\t辣椒 尖椒\nvery\t很 非常');
const choose = (text: string, zh: string, picks: Picks = {}) => chooseWords(words, text, zh, picks);
const join = (pieces: { zh: string }[]) => pieces.map((p) => p.zh).join('');
const options = (text: string, zh: string) => choose(text, zh).flatMap((p) => (p.choice ? [p.choice.options] : []));

it('offers other words for every word it can', () => {
  expect(options('Tired', '疲劳')).toEqual([['疲劳', '劳累', '累', '疲惫']]);
  expect(options('I am very tired!', '我非常疲惫！')).toEqual([['非常', '很'], ['疲惫', '劳累', '累']]);
  expect(options('No hot peppers', '不要辣椒')).toEqual([['辣椒', '尖椒']]);
  expect(options('No salt', '不要盐')).toEqual([]);
});

it('puts picked words in place and keeps them while the phrase grows', () => {
  expect(join(choose('chili', '辣椒', { chili: '辣子' }))).toBe('辣子');
  expect(join(choose('No chili please', '请不要辣椒。', { chili: '辣子' }))).toBe('请不要辣子。');
  expect(join(choose('No salt', '不要盐', { chili: '辣子' }))).toBe('不要盐');
});

it('follows the cursor', () => {
  const pieces = choose('I am very tired', '我非常疲惫');
  expect(choiceAt(pieces, 15)?.word).toBe('tired');
  expect(choiceAt(pieces, 6)?.word).toBe('very');
  expect(choiceAt(pieces, 0)?.word).toBe('very');
});
