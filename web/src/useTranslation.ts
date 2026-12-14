import { useCallback, useEffect, useRef, useState } from 'react';
import type { Message } from './model';
import type { Translate } from './useTranslators';

type Change = (id: string, edit: (message: Message) => Message) => void;

/** Fills in the other language of saved messages. What was typed or heard is already kept if this fails. */
export function useTranslation({ messages, translators, change, onError }: { messages: Message[]; translators: Translate[]; change: Change; onError: (error: unknown) => void }) {
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const current = useRef({ messages, translators });
  current.current = { messages, translators };

  /** Runs the translators on a message in turn, each improving on the one before. False when one failed. */
  const complete = useCallback(async (message: Message, runs = current.current.translators): Promise<boolean> => {
    const said = message.zh || message.en;
    const before = current.current.messages.filter((m) => m.at < message.at);
    let last = message;
    setPending((ids) => new Set(ids).add(message.id));
    try {
      for (const run of runs) {
        const { zh, en } = await run(message.who, said, before);
        // Mandarin stays as it was heard or typed, and a message edited meanwhile stays as edited.
        const next = { zh: message.zh || zh, en };
        const { zh: oldZh, en: oldEn } = last;
        change(message.id, (m) => (m.zh === oldZh && m.en === oldEn ? { ...m, ...next } : m));
        last = { ...last, ...next };
      }
      return true;
    } catch (error) {
      onError(error);
      return false;
    } finally {
      setPending((ids) => new Set([...ids].filter((id) => id !== message.id)));
    }
  }, [change, onError]);

  // Messages saved before a translator was running are filled in once it is: one by one, so that a
  // translator that does not work is reported once and not for each of them.
  const canTranslate = translators.length > 0;
  useEffect(() => {
    if (!canTranslate) return;
    let live = true;
    void (async () => {
      for (const { id } of current.current.messages.filter((m) => !(m.zh && m.en))) {
        const message = current.current.messages.find((m) => m.id === id);
        if (!live) return;
        if (message && !(message.zh && message.en) && !await complete(message)) return;
      }
    })();
    return () => { live = false; };
  }, [canTranslate, complete]);

  return { pending, complete };
}
