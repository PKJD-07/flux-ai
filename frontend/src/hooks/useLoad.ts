import { useCallback, useEffect, useState } from 'react';

// Runs an API call, and again whenever `load` changes, so wrap it in useCallback.
// The last data stays on screen while the next one loads, and `stale` says so.
export function useLoad<T>(load: () => Promise<{ data: T }>) {
  const [result, setResult] = useState<{ data: T; from: typeof load } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true; // a slow, older answer must not replace a newer one
    setError(null);
    load()
      .then((res) => {
        if (current) setResult({ data: res.data, from: load });
      })
      .catch((err) => {
        if (current) setError(err instanceof Error ? err.message : 'Something went wrong');
      });
    return () => {
      current = false;
    };
  }, [load, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  // The data on screen still answers the previous question
  const stale = result !== null && result.from !== load;

  return { data: result?.data ?? null, error, stale, reload };
}
