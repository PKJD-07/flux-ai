import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { LESSONS } from '../components/learn/lessons';
import { Badge } from '../components/ui/Badge';
import { PageHeader } from '../components/ui/PageHeader';
import { captionClass } from '../components/ui/Panel';
import { useLoad } from '../hooks/useLoad';
import { learnApi } from '../services/api';

export default function Learn() {
  const load = useCallback(() => learnApi.done(), []);
  // The lessons can be read even if the ticks cannot be loaded
  const { data: done, error } = useLoad(load);
  const count = LESSONS.filter((lesson) => done?.includes(lesson.slug)).length;

  return (
    <>
      <PageHeader
        label="Planning"
        title="Learn"
        caption={done ? `${count} of ${LESSONS.length} done` : undefined}
      />
      {error && <p role="alert" className="mb-4 text-sm text-critical">Could not load which lessons are done. {error}</p>}
      <ol className="grid gap-3 md:grid-cols-2">
        {LESSONS.map((lesson, i) => (
          <li key={lesson.slug}>
            <Link
              to={`/learn/${lesson.slug}`}
              className="flex h-full items-center justify-between gap-3 rounded-xl border border-line bg-surface p-5 transition-colors hover:border-line-em hover:bg-surface-hi"
            >
              <span className="min-w-0">
                <span className={`block ${captionClass}`}>Lesson {i + 1}</span>
                <span className="mt-1 block font-display text-lg font-semibold text-ink">{lesson.title}</span>
              </span>
              {done?.includes(lesson.slug) && <Badge tone="income">Done</Badge>}
            </Link>
          </li>
        ))}
      </ol>
      <p className="mt-5 text-xs text-muted">Educational only, not financial advice.</p>
    </>
  );
}
