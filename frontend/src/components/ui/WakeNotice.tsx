import { useWakeStore } from '../../services/wake';

// Shown over whatever is on screen, dialogs included, while the server starts
export function WakeNotice() {
  const waking = useWakeStore((s) => s.waking);

  // The live region stays on the page, so screen readers hear the text arrive
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex justify-center px-4">
      {waking && (
        <div className="max-w-sm rounded-xl border border-line-em bg-surface-el px-4 py-3 text-center shadow-lg">
          <p className="animate-pulse text-sm font-semibold text-ink">Waking up the server…</p>
          <p className="mt-1 text-xs text-ink-2">It naps when nobody is using it. This can take about a minute.</p>
        </div>
      )}
    </div>
  );
}
