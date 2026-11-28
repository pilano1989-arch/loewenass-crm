import { Landmark, Wallet } from 'lucide-react';

type HomeShortcutProps = {
  kind: 'budget' | 'retirement';
  label: string;
  value: string;
  description?: string;
  onOpen: () => void;
};

export default function CustomerHomeShortcut({ kind, label, value, description, onOpen }: HomeShortcutProps) {
  const Icon = kind === 'budget' ? Wallet : Landmark;
  return (
    <button type="button" className="home-shortcut" data-kind={kind} onClick={onOpen}>
      <span className="shortcut-icon" aria-hidden="true"><Icon /></span>
      <span className="shortcut-copy">
        <span className="shortcut-label">{label}</span>
        <strong>{value}</strong>
        {description && <span className="shortcut-description">{description}</span>}
      </span>
    </button>
  );
}
