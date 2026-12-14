"""Builds web/src/words.txt, the English to Chinese word choices offered while typing.

Usage: python3 scripts/build-words.py cedict_1_0_ts_utf-8_mdbg.txt.gz jieba_dict.txt
Definitions: CC-CEDICT (MDBG, CC BY-SA 4.0). Word frequencies: jieba's dict.txt (MIT).
Each line is an English word or phrase, a tab, then Chinese words from the likeliest down.
"""
import collections
import gzip
import pathlib
import re
import sys

cedict, jieba = sys.argv[1:]
MOST = 9
RARE = 30  # words less frequent than this are left out
REFERENCE = re.compile(r'(CL:|(old |Japanese )?variant|see |used in|surname|abbr|also written|Taiwan pr|erhua)')
UNUSUAL = re.compile(r'\((old|archaic|literary|dialect|loanword|bound form|vulgar|classical|slang|math|physics)\b')

frequency = {}
for line in open(jieba, encoding='utf8'):
    word, count, *_ = line.split(' ')
    frequency[word] = int(count)


def meanings(definition):
    """The English words in one definition, with how far each is from its main sense."""
    if REFERENCE.match(definition) or UNUSUAL.search(definition):
        return
    inside = re.findall(r'\(([a-z]+)\)', definition)
    main = re.sub(r'\([^)]*\)|\[[^]]*\]|\b(sb|sth)\b', '', definition).strip().lower()
    for text in [main, *inside]:  # "hot (spicy)" also means spicy
        text = re.sub(r'^(to be|to|a|an|the|be) ', '', text.strip())
        text = re.sub(r'\s+', ' ', re.sub(r"[^a-z' -]", '', text)).strip()
        if text and len(text.split()) <= 3:
            yield text


readings = collections.defaultdict(list)
for line in gzip.open(cedict, 'rt', encoding='utf8'):
    entry = re.match(r'\S+ (\S+) \[([^]]+)\] /(.+)/$', line.strip())
    if entry and frequency.get(entry[1], 0) >= RARE and not entry[2][0].isupper():
        readings[entry[1]].append([text for d in re.split(r'[/;]', entry[3]) for text in meanings(d.strip())])

scores = collections.defaultdict(dict)
for word, senses in readings.items():
    # The frequency is for the written word, so a rare reading's meanings come after the main one's.
    ranked = [english for reading in sorted(senses, key=len, reverse=True) for english in reading]
    for rank, english in enumerate(dict.fromkeys(ranked), 1):
        scores[english][word] = frequency[word] / rank**1.5

lines = []
for english, words in sorted(scores.items()):
    best = sorted(words, key=words.get, reverse=True)[:MOST]
    lines.append(f"{english}\t{' '.join(best)}")
pathlib.Path(__file__).parent.parent.joinpath('web/src/words.txt').write_text('\n'.join(lines), encoding='utf8')
print(len(lines), 'entries')
