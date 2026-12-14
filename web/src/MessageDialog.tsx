import { useState } from 'react';
import { Modal, useToast } from '@freeappstore/sdk/ui';
import { Hanzi } from './Hanzi';
import { IconButton } from './IconButton';
import { MessageForm } from './MessageForm';
import type { Message } from './model';

type Props = {
  message: Message;
  onClose: () => void;
  onPlay: (zh: string) => void;
  onEdit: (message: Message) => void;
  onAddBeside: (side: 'before' | 'after') => void;
  onDelete: () => void;
};

/** One phrase on its own: large, and with everything that can be done to it. */
export function MessageDialog({ message, onClose, onPlay, onEdit, onAddBeside, onDelete }: Props) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  return (
    <Modal open onClose={onClose} ariaLabel={editing ? 'Edit message' : 'Message'}>
      {editing ? <MessageForm message={message} onClose={() => setEditing(false)} onSave={(edited) => { setEditing(false); onEdit(edited); }} /> : (
        <div className="large flex flex-col gap-4">
          {message.zh && <Hanzi text={message.zh} />}
          {message.en && <p className="english">{message.en}</p>}
          <div className="flex flex-wrap border-t md:gap-1 border-line pt-2">
            {message.zh && <IconButton name="play" label="Play in Chinese" onClick={() => onPlay(message.zh)} />}
            <IconButton name="edit" label="Edit" onClick={() => setEditing(true)} />
            <IconButton name="above" label="Add a message before this" onClick={() => onAddBeside('before')} />
            <IconButton name="below" label="Add a message after this" onClick={() => onAddBeside('after')} />
            <IconButton name="copy" label="Copy" onClick={() => {
              navigator.clipboard.writeText(message.zh || message.en).then(() => toast.show('Copied'), () => toast.show('This browser did not allow copying.', { variant: 'error' }));
            }} />
            <IconButton
              name="swap"
              label={message.who === 'me' ? 'They said this' : 'I said this'}
              onClick={() => onEdit({ ...message, who: message.who === 'me' ? 'them' : 'me' })}
            />
            <IconButton name="trash" label="Delete message" onClick={onDelete} />
          </div>
        </div>
      )}
    </Modal>
  );
}
