import { useState } from 'react';
import { editMessage, type Message } from './model';

const FIELD = 'min-h-11 w-full rounded border border-line-strong bg-paper px-3 py-2 font-normal text-ink';

/** Corrects a message. Changing one language translates it into the other again. */
export function MessageForm({ message, onSave, onClose }: { message: Message; onSave: (message: Message) => void; onClose: () => void }) {
  const [zh, setZh] = useState(message.zh);
  const [en, setEn] = useState(message.en);
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); onSave(editMessage(message, zh.trim(), en.trim())); }}>
      <label className="flex flex-col gap-1 font-semibold">
        English
        <textarea rows={2} value={en} onChange={(e) => setEn(e.target.value)} className={FIELD} />
      </label>
      <label className="flex flex-col gap-1 font-semibold">
        Chinese
        <textarea rows={2} lang="zh-CN" value={zh} onChange={(e) => setZh(e.target.value)} className={FIELD} />
      </label>
      <p className="text-sm text-muted">Change one and the other is translated again. Change both to keep exactly what you wrote.</p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="min-h-11 rounded-full px-4">Cancel</button>
        <button type="submit" disabled={!zh.trim() && !en.trim()} className="min-h-11 rounded-full bg-accent px-6 font-bold text-paper disabled:opacity-40">Save</button>
      </div>
    </form>
  );
}
