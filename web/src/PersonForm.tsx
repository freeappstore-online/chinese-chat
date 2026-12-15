import { type KeyboardEvent, useEffect, useMemo, useState } from 'react';
import { Modal } from '@freeappstore/sdk/ui';
import { joined, loadWords, type Picks, type Piece, type Words } from './choices';
import { Hanzi } from './Hanzi';
import { isMandarin, type Person } from './model';
import { choosePinyin, loadSounds, readPinyin, type Sounds } from './pinyin';
import { useFreeTranslate } from './useTranslators';
import { optionFor, WordOptions } from './WordOptions';

const FIELD = 'min-h-11 w-full rounded border border-line-strong bg-paper px-3 py-2 text-ink';
const LATIN = /\p{Script=Latin}/u;

/** The characters for a name in pinyin, each chosen by itself, as a name is not made of words. Numbers pick, as when typing. */
function nameCharacters({ sounds, words }: { sounds: Sounds; words: Words }, text: string, picks: Picks): Piece[] | undefined {
  const pinyin = readPinyin(sounds, words, text);
  if (!pinyin?.entire) return undefined;
  const apart: Picks = Object.assign({}, ...choosePinyin(sounds, pinyin, {}).map((piece) => piece.choice?.apart ?? {}));
  return choosePinyin(sounds, pinyin, { ...apart, ...picks });
}

/** A Chinese name in pinyin, the family name first by itself: 王小明 is Wang Xiaoming. */
async function inPinyin(zh: string): Promise<string> {
  const { pinyin } = await import('pinyin-pro');
  const [family = '', ...given] = pinyin(zh, { toneType: 'none', type: 'array', surname: 'head' });
  const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
  return [capital(family), capital(given.join(''))].filter(Boolean).join(' ');
}

/** Asks who a conversation is with. Mount it per use, so it starts from the current details. */
/**
 * The name in a translated "My name is …": said in a sentence, a name is written as it sounds
 * (Grace: 格蕾丝), not translated as a word (优雅).
 */
const nameIn = (zh: string) => /^(?:我叫|我的名字是|我名叫)(.+?)[。.]?$/u.exec(zh.trim())?.[1]?.trim() ?? '';

export function PersonForm({ person, onSave, onClose }: { person?: Person; onSave: (person: Person) => void; onClose: () => void }) {
  const [name, setName] = useState(person?.name ?? '');
  const [nameZh, setNameZh] = useState(person?.nameZh ?? '');
  const [about, setAbout] = useState(person?.about ?? '');
  const typed = { name: name.trim(), nameZh: nameZh.trim() };

  // The Chinese name from pinyin typed for it, or else from the English name.
  const [lists, setLists] = useState<{ sounds: Sounds; words: Words } | null>(null);
  useEffect(() => { Promise.all([loadSounds(), loadWords()]).then(([sounds, words]) => setLists({ sounds, words }), () => {}); }, []);
  const source = LATIN.test(typed.nameZh) ? typed.nameZh : typed.nameZh ? '' : typed.name;
  const [picks, setPicks] = useState<Picks>({});
  const [active, setActive] = useState<string | null>(null);
  const characters = useMemo(() => (lists && source ? nameCharacters(lists, source, picks) : undefined), [lists, picks, source]);
  const choices = characters?.flatMap((piece) => piece.choice ?? []) ?? [];
  const choice = choices.find((c) => c.key === active) ?? choices[0];
  const pick = (option: string) => setPicks((all) => ({ ...all, [choice!.key]: option }));
  const onKeyDown = (e: KeyboardEvent) => {
    const option = choice && optionFor(e, choice);
    if (!option) return;
    e.preventDefault();
    pick(option);
  };

  // A name that is not pinyin (Serge) is translated, and the English name is the pinyin of the Chinese one.
  // Each kept with the name it is for, so that one for a name since changed is never shown or saved.
  const translateFree = useFreeTranslate();
  const [translated, setTranslated] = useState({ from: '', to: '' });
  const [romanised, setRomanised] = useState({ from: '', to: '' });
  const translate = lists && source && !characters ? source : '';
  const romanise = !typed.name && isMandarin(typed.nameZh) ? typed.nameZh : '';
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      if (translate && translateFree) translateFree(`My name is ${translate}.`).then(({ zh }) => { if (live) setTranslated({ from: translate, to: nameIn(zh) }); }, () => {});
      if (romanise) inPinyin(romanise).then((en) => { if (live) setRomanised({ from: romanise, to: en }); }, () => {});
    }, 300);
    return () => { live = false; clearTimeout(timer); };
  }, [romanise, translate, translateFree]);
  const suggestedZh = characters ? joined(characters) : translate && translated.from === translate ? translated.to : '';
  const suggestedName = romanise && romanised.from === romanise ? romanised.to : '';

  // Pinyin typed for the Chinese name is saved as its characters, and an empty English name as the pinyin
  // of the Chinese one. Characters guessed from the English name are only a suggestion: Mei is not 没.
  const save = () => onSave({ name: typed.name || suggestedName, nameZh: (LATIN.test(typed.nameZh) && suggestedZh) || typed.nameZh, about: about.trim() });

  return (
    <Modal open title={person ? 'Edit person' : 'New conversation'} onClose={onClose}>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <fieldset className="flex flex-col gap-1">
          <legend className="pb-1 font-semibold">Who are you talking to?</legend>
          <label className="flex flex-col gap-1">
            Name in English
            <input data-autofocus required={!typed.nameZh} pattern=".*\S.*" title="Enter a name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={onKeyDown} placeholder="Wang Li" className={FIELD} />
          </label>
          {suggestedName && <Suggestion text={suggestedName} onUse={() => setName(suggestedName)} />}
          <label className="mt-2 flex flex-col gap-1">
            Name in Chinese
            <input lang="zh-CN" maxLength={60} value={nameZh} onChange={(e) => setNameZh(e.target.value)} onKeyDown={onKeyDown} placeholder="王丽" aria-describedby="name-zh-hint" className={FIELD} />
          </label>
          <span id="name-zh-hint" className="text-sm text-muted">Characters, or pinyin to choose them from.</span>
          {suggestedZh && (
            <div className="mt-1 rounded border border-line bg-panel p-2">
              <div className="flex flex-wrap items-end gap-1">
                {characters ? characters.map((piece, i) => (piece.choice ? (
                  <button
                    key={i}
                    type="button"
                    aria-label={`Choose another character for ${piece.choice.word}`}
                    aria-pressed={piece.choice.key === choice?.key}
                    onClick={() => setActive(piece.choice!.key)}
                    className={`border-b-2 ${piece.choice.key === choice?.key ? 'border-accent' : 'border-line-strong'}`}
                  >
                    <Hanzi text={piece.zh} />
                  </button>
                ) : <Hanzi key={i} text={piece.zh} />)) : <Hanzi text={suggestedZh} />}
                <span className="ms-auto"><Suggestion text={suggestedZh} zh onUse={() => setNameZh(suggestedZh)} /></span>
              </div>
              {choice && <WordOptions choice={choice} onPick={pick} onTakeApart={() => {}} />}
            </div>
          )}
        </fieldset>
        <label className="flex flex-col gap-1 font-semibold">
          About them (optional)
          <textarea rows={3} maxLength={500} value={about} onChange={(e) => setAbout(e.target.value)} placeholder="My neighbour, from Chengdu. Has a daughter called Mei." className={`${FIELD} font-normal`} />
          <span className="text-sm font-normal text-muted">Also used to translate names and tone better.</span>
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="min-h-11 rounded-full px-4">Cancel</button>
          <button type="submit" className="min-h-11 rounded-full bg-accent px-6 font-bold text-paper">{person ? 'Save' : 'Start'}</button>
        </div>
      </form>
    </Modal>
  );
}

function Suggestion({ text, zh, onUse }: { text: string; zh?: boolean; onUse: () => void }) {
  return (
    <button type="button" onClick={onUse} className="min-h-11 self-start px-1 text-start text-sm font-semibold text-accent">
      Use <span lang={zh ? 'zh-CN' : undefined}>{text}</span>
    </button>
  );
}
