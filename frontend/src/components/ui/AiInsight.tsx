import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { aiApi } from '../../services/api';
import { useLoad } from '../../hooks/useLoad';

// The most important insight for the month. It loads on its own, because the AI can be slow.
export function AiInsight({ month, year }: { month: number; year: number }) {
  const load = useCallback(() => aiApi.insights(month, year), [month, year]);
  const { data } = useLoad(load);
  const insight = data?.[0];
  if (!insight) return null; // the page works without it

  return (
    <Link
      to="/ask-flux"
      // Ask Flux opens on this insight, with its follow-up question filled in
      state={{ insight: { description: insight.description, question: insight.question } }}
      className="group flex flex-col gap-2 rounded-3xl bg-surface px-5 py-5 transition-colors hover:bg-surface-hi sm:flex-row sm:gap-4 sm:px-7"
    >
      <span className="shrink-0 text-sm font-semibold text-ink">{insight.ai ? 'AI insight' : 'Insight'}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm leading-relaxed text-ink">{insight.description}</span>
        <span className="mt-1.5 block text-sm text-accent">Ask Flux about this →</span>
      </span>
    </Link>
  );
}
