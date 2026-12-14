# Chinese Chat

Talk with people in Chinese: https://chinese-chat.freeappstore.online

- **People**: one conversation per person, with a name and an optional note. The list stays beside the conversation on a computer, and search covers names and messages.
- **Type** for yourself or for them, in English or Chinese. The translation, with pinyin, appears as you type. Phrases typed before the translator is ready are saved and filled in later.
- **Type pinyin**: `wo hen lei` becomes 我很累 as you type, with or without spaces and tones. Every word offers the others that sound the same.
- **Choose words**: while typing English, any word in the Chinese can be changed. Click it, or put the cursor on the English one, then press Shift + its number or the up and down arrows.
- **Correct**: open a message to edit or delete it, or to add one before or after it.
- **Listen**: what the other person says in Mandarin is added to the conversation and translated. Other languages, including your own English, are ignored.
- **What a word means**: tap any Chinese word, and more beside it. The cross or Esc clears them.
- **Play** a message aloud, or tap its English to show it large, edit or delete it. Click the Chinese above the text box to hear a phrase before sending it.
- Conversations are saved only on the device (IndexedDB).

Free by default, with nothing to set up:

| | Default | Choices in Settings |
|---|---|---|
| Translate | the browser's built-in translator, on every key (`quick.ts`) | [Tencent Hy-MT3-1.8B](https://huggingface.co/tencent/Hy-MT3-1.8B), 1.1 GB, WebGPU (`local.ts`); OpenAI with the user's own key (`ai.ts`) |
| Listen | SenseVoice Small, 240 MB, on the CPU (`hear.ts`, `speech.worker.ts`, `fbank.ts`) | OpenAI (`listen.ts`) |
| Speak | the device's own voice (`say.ts`) | [Kokoro v1.1 Chinese](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh), 340 MB, WebGPU (`voice.worker.ts`, `zhuyin.ts`) |

Word choices (`choices.ts`, `words.txt`) are made by `scripts/build-words.py` from [CC-CEDICT](https://www.mdbg.net/chinese/dictionary?page=cc-cedict), CC BY-SA 4.0, ordered by jieba's word frequencies (MIT).

Meanings (`meanings.txt`) are made from CC-CEDICT by `scripts/build-meanings.py`.

Pinyin (`pinyin.ts`, `sounds.txt`, `pairs.txt`) uses lists made by `scripts/build-sounds.py` from CC-CEDICT, [wordfreq](https://github.com/rspeer/wordfreq) (CC BY-SA 4.0) and [Tatoeba](https://tatoeba.org) sentences (CC BY 2.0).

Models are downloaded once and kept by the browser. Each runs in a worker: `on-device.ts` is the page's side and `model-worker.ts` the worker's. `turns.ts` finds the end of each spoken turn. The OpenAI choice goes through the FreeAppStore proxy, which needs this rule once:

```bash
fas proxy allow "https://api.openai.com/" --user-key --methods POST --app chinese-chat
```

```bash
pnpm install && pnpm dev
pnpm typecheck && pnpm test && pnpm build
```
