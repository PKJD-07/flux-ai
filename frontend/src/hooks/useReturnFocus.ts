import { useEffect, useRef } from 'react';

// Puts keyboard focus back on a row once its inline editor closes
export function useReturnFocus(editingId: string | null) {
  const rows = useRef(new Map<string, HTMLButtonElement>());
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (editingId) last.current = editingId;
    else if (last.current) rows.current.get(last.current)?.focus();
  }, [editingId]);

  return (id: string) => (node: HTMLButtonElement | null) => {
    if (node) rows.current.set(id, node);
  };
}
