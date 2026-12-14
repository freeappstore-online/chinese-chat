import { pinyin } from 'pinyin-pro';

// The sound symbols Kokoro's Chinese voices were trained on: zhuyin, with one character for each
// compound final (misaki's v1.1 Chinese notation). The tone number follows each syllable.
const INITIALS: Record<string, string> = {
  b: 'ㄅ', p: 'ㄆ', m: 'ㄇ', f: 'ㄈ', d: 'ㄉ', t: 'ㄊ', n: 'ㄋ', l: 'ㄌ', g: 'ㄍ', k: 'ㄎ', h: 'ㄏ', j: 'ㄐ', q: 'ㄑ', x: 'ㄒ',
  zh: 'ㄓ', ch: 'ㄔ', sh: 'ㄕ', r: 'ㄖ', z: 'ㄗ', c: 'ㄘ', s: 'ㄙ',
};
const FINALS: Record<string, string> = {
  a: 'ㄚ', o: 'ㄛ', e: 'ㄜ', ie: 'ㄝ', ai: 'ㄞ', ei: 'ㄟ', ao: 'ㄠ', ou: 'ㄡ', an: 'ㄢ', en: 'ㄣ', ang: 'ㄤ', eng: 'ㄥ', er: 'ㄦ',
  i: 'ㄧ', u: 'ㄨ', v: 'ㄩ', ve: '月', ia: '压', ian: '言', iang: '阳', iao: '要', in: '阴', ing: '应', iong: '用', iu: '又',
  ong: '中', ua: '穵', uai: '外', uan: '万', uang: '王', ui: '为', un: '文', ueng: '瓮', uo: '我', van: '元', vn: '云',
};
/** Syllables with no initial are spelled with y or w. */
const BARE: Record<string, string> = {
  yi: 'i', ya: 'ia', ye: 'ie', yao: 'iao', you: 'iu', yan: 'ian', yin: 'in', yang: 'iang', ying: 'ing', yong: 'iong', yo: 'o',
  yu: 'v', yue: 've', yuan: 'van', yun: 'vn',
  wu: 'u', wa: 'ua', wo: 'uo', wai: 'uai', wei: 'ui', wan: 'uan', wen: 'un', wang: 'uang', weng: 'ueng',
};
const PUNCTUATION: Record<string, string> = { '，': ',', '、': ',', '。': '.', '！': '!', '？': '?', '；': ';', '：': ':' };

function syllable(sound: string): string {
  const [, initial = '', rest = ''] = /^(zh|ch|sh|[bpmfdtnlgkhjqxrzcs])?([a-z]+)$/.exec(sound) ?? [];
  let final = BARE[sound] ?? rest;
  if (/^[jqx]$/.test(initial)) final = final.replace(/^u/, 'v'); // written u, said ü
  if (final === 'i' && /^(zh|ch|sh|r)$/.test(initial)) return `${INITIALS[initial]}十`;
  if (final === 'i' && /^[zcs]$/.test(initial)) return `${INITIALS[initial]}ㄭ`;
  return (INITIALS[initial] ?? '') + (FINALS[final] ?? '');
}

/** How to say `text`, or null when it has letters or digits in it: the voice only knows Chinese. */
export function zhuyin(text: string): string | null {
  if (/[a-z0-9]/i.test(text)) return null;
  const said = pinyin(text, { toneType: 'num', v: true, type: 'array' });
  return said.map((sound, i) => {
    const [, letters, tone] = /^([a-z]+)([0-4])$/.exec(sound) ?? [];
    if (!letters) return PUNCTUATION[sound] ?? (/^[,.!?;:]$/.test(sound) ? sound : '');
    // A third tone before another third tone is said as a second: 你好 is "ní hǎo".
    const spoken = tone === '3' && said[i + 1]?.endsWith('3') ? '2' : tone === '0' ? '5' : tone;
    return syllable(letters) + spoken;
  }).join('');
}
