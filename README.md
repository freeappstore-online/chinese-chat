# Chinese Chat

Talk with people in Chinese: https://chinese-chat.freeappstore.online

- **People**: one conversation per person, with a name and an optional note. The list stays beside the conversation on a computer, and search covers names and messages.
- **Type** for yourself or for them, in English or Chinese. The translation, with pinyin, appears as you type. Without a key or a connection, phrases are still saved and are translated later.
- **Listen**: what the other person says in Mandarin is added to the conversation and translated. Other languages, including your own English, are ignored.
- **Play** a message aloud, or tap it to show it large.
- Conversations are saved only on the device (IndexedDB).

Translation and speech recognition use the signed-in user's own OpenAI key through the FreeAppStore proxy, which needs this rule once:

```bash
fas proxy allow "https://api.openai.com/" --user-key --methods POST --app chinese-chat
```

Settings > **Translate on this device** translates with [Tencent Hy-MT3-1.8B](https://huggingface.co/tencent/Hy-MT3-1.8B) (Apache-2.0) in the browser instead: no key, 1.1 GB downloaded once, needs WebGPU. Listening still uses OpenAI. See `local.ts` and `local.worker.ts`.

`web/src/ai.ts` holds the OpenAI calls, `listen.ts` the live microphone session and `turns.ts` the end-of-sentence detection.

```bash
pnpm install && pnpm dev
pnpm typecheck && pnpm test && pnpm build
```
