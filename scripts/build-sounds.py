"""Builds what typed pinyin is turned into Chinese with: sounds.txt and pairs.txt in web/src.

Usage: pip install wordfreq jieba opencc-python-reimplemented
       python3 scripts/build-sounds.py cedict_1_0_ts_utf-8_mdbg.txt.gz cmn_sentences.tsv.bz2
Readings: CC-CEDICT (MDBG, CC BY-SA 4.0). Word frequencies: wordfreq (CC BY-SA 4.0).
Everyday sentences: Tatoeba (CC BY 2.0).
sounds.txt: syllables without tones, a tab, then the words said like that, each as tones, word, cost.
pairs.txt: a word (^ starts a sentence), a tab, then the words that often follow it, each with its cost.
A cost is -10 times the base 10 logarithm of the probability, so lower is likelier.
"""
import bz2
import collections
import gzip
import math
import pathlib
import re
import sys

import jieba
from opencc import OpenCC
from wordfreq import get_frequency_dict

cedict, tatoeba = sys.argv[1:]
MOST = 40
RARE = 63  # words of several characters that cost more than this are left out
SELDOM = 4  # pairs seen less often than this are left out
here = pathlib.Path(__file__).parent.parent / 'web/src'
cost = lambda probability: round(-10 * math.log10(probability))
frequency = get_frequency_dict('zh', 'large')

readings = collections.defaultdict(list)
for line in gzip.open(cedict, 'rt', encoding='utf8'):
    entry = re.match(r'\S+ ([一-鿿]+) \[([^]]+)\] /(.+)/$', line.strip())
    if not entry or entry[1] not in frequency:
        continue
    senses = [d for d in entry[3].split('/') if not re.match(r'(old |archaic |Japanese )?variant of', d)]
    if senses:
        readings[entry[1]].append((len(senses), entry[2].lower().replace('u:', 'v')))

sounds = collections.defaultdict(dict)
for word, said in readings.items():
    for rank, pinyin in enumerate(dict.fromkeys(p for _, p in sorted(said, reverse=True))):
        tones = re.sub(r'\D', '', pinyin)
        sound = re.sub(r'\d', '', pinyin)
        if len(tones) == len(word) and re.search('[aeiouv]', sound):
            # A word is unlikely to be meant by one of its rarer readings.
            sounds[sound].setdefault(word, (cost(frequency[word] / 20**rank), tones))
lines = []
for sound, words in sorted(sounds.items()):
    best = sorted(((w, at) for w, at in words.items() if len(w) == 1 or at[0] <= RARE), key=lambda item: item[1])[:MOST]
    if not best:
        continue
    lines.append(f"{sound}\t{' '.join(f'{tones}{word}{price}' for word, (price, tones) in best)}")
here.joinpath('sounds.txt').write_text('\n'.join(lines), encoding='utf8')
print(len(lines), 'sounds')

simplified = OpenCC('t2s')
seen, pairs = collections.Counter(), collections.Counter()
for line in bz2.open(tatoeba, 'rt', encoding='utf8'):
    sentence = simplified.convert(line.split('\t')[2].strip())
    words = ['^', *(w for w in jieba.cut(sentence) if re.match('[一-鿿]', w))]
    seen.update(words)
    pairs.update(zip(words, words[1:]))
after = collections.defaultdict(list)
for (word, following), count in pairs.most_common():
    if count >= SELDOM:
        after[word].append(f'{following}{cost((count - 0.6) / (seen[word] + 5))}')
here.joinpath('pairs.txt').write_text('\n'.join(f"{word}\t{' '.join(rest)}" for word, rest in sorted(after.items())), encoding='utf8')
print(len(after), 'words with pairs')
