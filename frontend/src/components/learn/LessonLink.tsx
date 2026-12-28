import { Link } from 'react-router-dom';

// A link from a page to the lesson that explains it
export function LessonLink({ slug, children }: { slug: string; children: string }) {
  return (
    <Link to={`/learn/${slug}`} className="inline-block text-sm text-accent underline">
      Learn: {children} →
    </Link>
  );
}
