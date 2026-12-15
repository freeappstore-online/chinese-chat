import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parseWords, type Picks } from './choices';
import { choosePinyin, nextWords, parseSounds, readPinyin } from './pinyin';

const file = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');
const words = parseWords(file('./words.txt'));
const sounds = parseSounds(file('./sounds.txt'), file('./pairs.txt'));
const read = (text: string) => readPinyin(sounds, words, text);
const pieces = (text: string, picks: Picks = {}) => choosePinyin(sounds, read(text)!, picks);
const zh = (text: string, picks?: Picks) => pieces(text, picks).map((p) => p.zh).join('');

it('turns pinyin into Chinese, with or without spaces and tones', () => {
  expect(['wo', 'Wo', 'wo hen lei', 'nihao', 'nǐ hǎo', 'ni jiao shen me ming zi?', 'nv er', 'wo jiao Serge'].map((t) => zh(t)))
    .toEqual(['我', '我', '我很累', '你好', '你好', '你叫什么名字？', '女儿', '我叫Serge']);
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

it('picks the option a number names, for the word typed since the last number', () => {
  const options = (text: string) => pieces(text)[0]!.choice!.options;
  expect(zh('hai3')).toBe(options('hai')[2]);
  const two = [...sounds.words].find(([sound, list]) => sound.split(' ').length === 2 && list.length > 2)!;
  expect(zh(`${two[0].replace(' ', '')}2`)).toBe(two[1][1]!.zh);
  expect(zh('nihao2')).toBe(`你${options('hao')[1]}`); // ni hao has one word, so the number is for hao
  expect(zh('ta2 hen hao')).toBe(`${options('ta')[1]}很好`);
  expect(zh('ta2', { '0 ta': '他' })).toBe('他'); // picked from the list since
  expect(read('hai3')?.certain).toBe(true);
  expect(zh('ni jin5 tian mei')).toBe('你今天没'); // the picked word can start a longer one
});

it('suggests what comes next, typed as pinyin with a number', () => {
  const next = nextWords(sounds, '我');
  expect(next.length).toBeGreaterThan(3);
  for (const { zh: word, typed } of next) expect(zh(`wo3${typed}`)).toBe(`${zh('wo3')}${word}`);
});
