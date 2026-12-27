import { useState } from 'react';

// The busy and error state around one save
export function useSave() {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>, done: () => void) => {
    setSaving(true);
    setError(null);
    try {
      await action();
      done();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work');
    } finally {
      setSaving(false);
    }
  };

  return { saving, error, run, clear: () => setError(null) };
}
