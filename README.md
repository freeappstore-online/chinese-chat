# Chinese Chat

Talk with people in Chinese: https://chinese-chat.freeappstore.online

- **Type** in English (or Chinese, or pinyin). The Chinese, with pinyin, appears as you type.
- **Listen**: what the other person says in Mandarin is added to the conversation and translated. Other languages, including your own English, are ignored.
- **Play** a message aloud, or tap it to show it large.
- Conversations are saved only on the device (IndexedDB).

Translation and speech recognition use the signed-in user's own OpenAI key through the FreeAppStore proxy, which needs this rule once:

```bash
fas proxy allow "https://api.openai.com/" --user-key --methods POST --app chinese-chat
```

`web/src/ai.ts` holds the OpenAI calls, `listen.ts` the live microphone session and `turns.ts` the end-of-sentence detection.

```bash
pnpm install && pnpm dev
pnpm typecheck && pnpm test && pnpm build
```
