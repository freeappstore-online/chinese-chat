import { expect, it } from 'vitest';
import { meaningOf, parseDictionary, phrases } from './dictionary';

const dictionary = parseDictionary('长\tzhang3=chief; to grow\tchang2=long\n朋友\tpeng2you5=friend');

it('gives the meaning for how a word is said', () => {
  expect(meaningOf(dictionary, '长', ['chang2'])).toBe('long');
  expect(meaningOf(dictionary, '长', ['zhang3'])).toBe('chief; to grow');
  expect(meaningOf(dictionary, '朋友', ['peng2', 'you0'])).toBe('friend');
  expect(meaningOf(dictionary, '朋朋', ['peng2', 'peng2'])).toBeUndefined();
});

it('joins words that are next to each other', () => {
  expect(phrases(['我', '今天', '很', '累'], [3, 0, 2])).toEqual(['很累']);
});
