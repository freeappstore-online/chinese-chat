import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parseWords, type Picks } from './choices';
import { choosePinyin, parseSounds, readPinyin } from './pinyin';

const file = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');
const words = parseWords(file('./words.txt'));
const sounds = parseSounds(file('./sounds.txt'), file('./pairs.txt'));
const read = (text: string) => readPinyin(sounds, words, text);
const pieces = (text: string, picks: Picks = {}) => choosePinyin(sounds, read(text)!, picks);
const zh = (text: string, picks?: Picks) => pieces(text, picks).map((p) => p.zh).join('');

it('turns pinyin into Chinese, with or without spaces and tones', () => {
  expect(['wo', 'Wo', 'wo hen lei', 'nihao', 'nǐ hǎo', 'ni3hao3', 'ni jiao shen me ming zi?', 'nv er', 'wo jiao Serge'].map((t) => zh(t)))
    .toEqual(['我', '我', '我很累', '你好', '你好', '你好', '你叫什么名字？', '女儿', '我叫Serge']);
});

it('offers what sounds the same and keeps what was picked', () => {
  expect(pieces('ta')[0]!.choice!.options.slice(0, 3)).toEqual(['他', '她', '它']);
  expect(pieces('wo')[0]!.choice!.options).toContain('握');
  expect(zh('ta hen hao', { '0 ta': '她' })).toBe('她很好');
  const name = pieces('wang li')[0]!.choice!;
  expect(zh('wang li', { ...name.apart, '0 wang': '王', '0 li': '丽' })).toBe('王丽');
  expect(zh('jin tian ta hen hao', { '0 ta': '她' })).toBe('今天她很好'); // typed in front of it later
});

it('tells pinyin from English', () => {
  const certain = (text: string) => read(text)?.certain ?? false;
  expect(['wo', 'ni hao', 'wo xiang h', 'wo men', 'ta shi wo de peng you', 'wo jiao Serge', 'hé'].filter((t) => !certain(t))).toEqual([]);
  expect(['he', 'women', 'can you dance', 'I am tired', 'Ask Zhang Wei', 'change', 'she can sing', 'Hello'].filter(certain)).toEqual([]);
  expect(read('he')?.entire).toBe(true);
});
