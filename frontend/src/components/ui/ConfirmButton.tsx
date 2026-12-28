import { useState } from 'react';
import { Button } from './Button';

// A second press does it. Leaving the button or pressing Escape cancels.
export function ConfirmButton({ label, name, onConfirm, disabled }: { label: string; name: string; onConfirm: () => void; disabled?: boolean }) {
  const [confirming, setConfirming] = useState(false);

  return (
    <Button
      variant={confirming ? 'danger' : 'surface'}
      size="sm"
      disabled={disabled}
      onClick={(e) => {
        if (!confirming) setConfirming(true);
        else if (e.detail < 2) {
          // a double-click must not confirm itself
          setConfirming(false);
          onConfirm();
        }
      }}
      onBlur={() => setConfirming(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setConfirming(false);
        if (e.repeat) e.preventDefault(); // a held key must not confirm itself
      }}
      aria-label={confirming ? `Confirm: ${label} ${name}` : `${label} ${name}`}
    >
      {confirming ? 'Confirm?' : label}
    </Button>
  );
}
