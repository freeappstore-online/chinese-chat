import { expect, it } from 'vitest';
import { zhuyin } from './zhuyin';

it('writes Chinese the way the voice was trained on', () => {
  expect(zhuyin('你好，我是成都人。')).toBe('ㄋㄧ2ㄏㄠ3,我3ㄕ十4ㄔㄥ2ㄉㄨ1ㄖㄣ2.');
  expect(zhuyin('去吃火锅吧')).toBe('ㄑㄩ4ㄔ十1ㄏ我3ㄍ我1ㄅㄚ5');
  expect(zhuyin('女儿知道')).toBe('ㄋㄩ3ㄦ2ㄓ十1ㄉㄠ4');
});

it('leaves phrases with letters or digits to the device voice', () => {
  expect(zhuyin('我叫Serge')).toBeNull();
});
