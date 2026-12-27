import { useCallback, useMemo } from 'react';
import { categoryApi } from '../services/api';
import { useLoad } from './useLoad';

// Deleted categories too, so old transactions keep their names
export function useCategoryNames(): Record<string, string> {
  const load = useCallback(() => categoryApi.list(true), []);
  const { data } = useLoad(load);
  return useMemo(() => Object.fromEntries((data ?? []).map((c) => [c.id, c.name])), [data]);
}
