import { useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import { Link, Navigate, useParams } from 'react-router-dom';
import { personalLine } from '../components/learn/figures';
import { LESSONS, type Lesson as LessonData } from '../components/learn/lessons';
import { Button } from '../components/ui/Button';
import { captionClass } from '../components/ui/Panel';
import { isDemo } from '../demo/demoMode';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';
import { learnApi } from '../services/api';

// Styles for what the Markdown turns into
const proseClass =
  'text-[15px] leading-relaxed text-ink-2 [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-ink ' +
  '[&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5 [&_ol]:mt-3 [&_ol]:list-decimal ' +
  '[&_ol]:space-y-1 [&_ol]:pl-5 [&_strong]:text-ink [&_a]:text-accent [&_a]:underline';

function DoneButton({ slug }: { slug: string }) {
  const load = useCallback(() => learnApi.done(), []);
  const { data, error: loadError, reload } = useLoad(load);
  const { saving, error, run } = useSave();

  if (isDemo) return <p className="text-sm text-ink-2">Sign in to mark lessons as done.</p>;
  if (loadError) return <Button variant="surface" onClick={reload}>Could not load your progress. Try again</Button>;
  if (!data) return null;
  const done = data.includes(slug);

  return (
    <div>
      <Button variant={done ? 'surface' : 'accent'} loading={saving} onClick={() => run(() => learnApi.mark(slug, !done), reload)}>
        {done ? 'Done ✓ (undo)' : 'Mark as done'}
      </Button>
      {error && <p role="alert" className="mt-2 text-sm text-critical">{error}</p>}
    </div>
  );
}

function LessonContent({ lesson, next }: { lesson: LessonData; next?: LessonData }) {
  const load = useCallback(async () => ({ data: await personalLine(lesson.figure) }), [lesson]);
  // If the figure cannot be loaded, the line is simply left out
  const { data: line } = useLoad(load);

  return (
    <article className="max-w-2xl">
      <Link to="/learn" className={`hover:text-ink ${captionClass}`}>← All lessons</Link>
      <h1 className="mt-3 font-display text-[clamp(28px,5vw,44px)] font-bold leading-tight tracking-tight text-ink">
        {lesson.title}
      </h1>
      {line && <p className="mt-4 rounded-lg border border-line-em bg-accent-soft px-4 py-3 text-sm text-ink">{line}</p>}
      <div className={`mt-4 ${proseClass}`}>
        <ReactMarkdown>{lesson.body}</ReactMarkdown>
      </div>
      <p className="mt-6 text-xs text-muted">Educational only, not financial advice.</p>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5">
        <DoneButton slug={lesson.slug} />
        {next && (
          <Link to={`/learn/${next.slug}`} className="text-sm text-accent underline">
            Next: {next.title} →
          </Link>
        )}
      </div>
    </article>
  );
}

export default function Lesson() {
  const { slug } = useParams();
  const index = LESSONS.findIndex((lesson) => lesson.slug === slug);
  if (index < 0) return <Navigate to="/learn" replace />;
  // A new key, so one lesson's figure never shows on the next
  return <LessonContent key={slug} lesson={LESSONS[index]} next={LESSONS[index + 1]} />;
}
