// A grey block where content is still loading. Give it a size with className.
export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-surface-hi ${className}`} aria-hidden="true" />;
}
