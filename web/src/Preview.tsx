import { type Piece, joined } from './choices';
import { Hanzi } from './Hanzi';
import { IconButton } from './IconButton';
import { isMandarin } from './model';

type Props = {
  /** The Chinese, word by word. */
  words: Piece[];
  /** What it means, when Chinese or pinyin was typed. */
  english?: string;
  /** The word whose choices are on show. */
  active?: string;
  /** The places of the words tapped to see what they mean. */
  selected: number[];
  onWord: (piece: Piece, at: number) => void;
  onPlay: (zh: string) => void;
};

/** The phrase being typed, in Chinese. Clicking it plays it; clicking a word also shows its meaning and its choices. */
export function Preview({ words, english, active, selected, onWord, onPlay }: Props) {
  const play = () => onPlay(joined(words));
  return (
    <div className="max-h-[30dvh] overflow-y-auto overscroll-contain px-2 pb-2">
      <div className="flex items-end">
        <div className="flex min-w-0 cursor-pointer flex-wrap items-end" onClick={play}>
          {words.map((piece, i) => (isMandarin(piece.zh) ? (
            <button
              key={i}
              type="button"
              aria-label={`What ${piece.zh} means${piece.choice ? ` (${piece.choice.word})` : ''}`}
              aria-pressed={selected.includes(i)}
              onClick={(e) => {
                if (selected.length > 0) e.stopPropagation(); // selecting more words does not play it again
                onWord(piece, i);
              }}
              className={`border-b-2 ${selected.includes(i) ? 'bg-accent-soft' : ''} ${!piece.choice ? 'border-transparent' : piece.choice.key === active ? 'border-accent' : 'border-line-strong'}`}
            >
              <Hanzi text={piece.zh} />
            </button>
          ) : <Hanzi key={i} text={piece.zh} className="border-b-2 border-transparent" />))}
        </div>
        <IconButton name="play" label="Play before sending" onClick={play} />
      </div>
      {english && <span className="english block">{english}</span>}
    </div>
  );
}
