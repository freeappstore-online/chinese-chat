import { Icon } from './Icon';

export function IconButton({ name, label, onClick }: { name: Parameters<typeof Icon>[0]['name']; label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:text-ink">
      <Icon name={name} size={20} />
    </button>
  );
}
