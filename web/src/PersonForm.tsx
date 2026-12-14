import { useState } from 'react';
import { Modal } from '@freeappstore/sdk/ui';
import type { Person } from './model';

const FIELD = 'min-h-11 w-full rounded border border-line-strong bg-paper px-3 py-2 text-ink';

/** Asks who a conversation is with. Mount it per use, so it starts from the current details. */
export function PersonForm({ person, onSave, onClose }: { person?: Person; onSave: (person: Person) => void; onClose: () => void }) {
  const [name, setName] = useState(person?.name ?? '');
  const [about, setAbout] = useState(person?.about ?? '');
  return (
    <Modal open title={person ? 'Edit person' : 'New conversation'} onClose={onClose}>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); onSave({ name: name.trim(), about: about.trim() }); }}>
        <label className="flex flex-col gap-1 font-semibold">
          Who are you talking to?
          <input data-autofocus required pattern=".*\S.*" title="Enter a name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Wang Li" className={`${FIELD} font-normal`} />
        </label>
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
