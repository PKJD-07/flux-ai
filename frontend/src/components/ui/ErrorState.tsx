import { Button } from './Button';

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border border-critical bg-critical-soft px-6 py-10 text-center">
      <p className="text-sm text-ink">{message}</p>
      <Button variant="surface" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
