"""Builds web/src/meanings.txt, the English shown for a Chinese word that is tapped.

Usage: pip install wordfreq
       python3 scripts/build-meanings.py cedict_1_0_ts_utf-8_mdbg.txt.gz
Definitions: CC-CEDICT (MDBG, CC BY-SA 4.0). Word frequencies: wordfreq (CC BY-SA 4.0).
Each line is a word, then for each of its readings, main one first, a tab, the syllables, = and the meanings.
"""
import collections
import gzip
import pathlib
import re
import sys

from wordfreq import get_frequency_dict

RARE = 4e-7  # words of several characters less frequent than this are left out
LONGEST = 90
frequency = get_frequency_dict('zh', 'large')

readings = collections.defaultdict(lambda: collections.defaultdict(list))
for line in gzip.open(sys.argv[1], 'rt', encoding='utf8'):
    entry = re.match(r'\S+ ([一-鿿]+) \[([^]]+)\] /(.+)/$', line.strip())
    if not entry or (len(entry[1]) > 1 and frequency.get(entry[1], 0) < RARE):
        continue
    senses = [d for d in entry[3].split('/') if not re.match(r'(CL:|((old|archaic|Japanese|erhua) )?variant of|Taiwan pr)', d)]
    # "see 臺灣|台湾[Tai2 wan1]" keeps only the simplified word.
    senses = [re.sub(r'[^\s|(]+\||\s*\(Taiwan pr\. *\)', '', re.sub(r'\[[^]]*\]', '', d)).strip() for d in senses]
    # Long remarks go, unless they are all there is.
    senses = [re.sub(r'\s*\([^)]{30,}\)\s*', ' ', d).strip() or d for d in senses]
    readings[entry[1]][entry[2].lower().replace('u:', 'v').replace(' ', '')] += [d for d in senses if d]

lines = []
for word, said in sorted(readings.items()):
    parts = []
    for sound, senses in sorted(said.items(), key=lambda item: -len(item[1])):
        short = ''
        for sense in sorted(dict.fromkeys(senses), key=lambda d: d.startswith('surname')):
            if short and len(short) + len(sense) > LONGEST:
                break
            short += ('; ' if short else '') + sense
        if short:
            parts.append(f'{sound}={short}')
    if parts:
        lines.append('\t'.join([word, *parts]))
pathlib.Path(__file__).parent.parent.joinpath('web/src/meanings.txt').write_text('\n'.join(lines), encoding='utf8')
print(len(lines), 'words')
