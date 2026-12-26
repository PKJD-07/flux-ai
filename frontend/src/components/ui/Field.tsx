import { forwardRef, InputHTMLAttributes, ReactNode, useId } from 'react';

export const controlClass =
  'w-full rounded-md border border-line-em bg-surface-el px-3.5 py-2.5 font-mono text-sm text-ink placeholder:text-muted hover:border-line-strong aria-[invalid=true]:border-critical disabled:opacity-50';

// The label and error message around an input or select
export function FieldShell({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
        {label}
      </label>
      {children}
      {error && <p id={`${id}-error`} className="mt-1.5 text-xs text-critical">{error}</p>}
    </div>
  );
}

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
}

export const Field = forwardRef<HTMLInputElement, FieldProps>(
  ({ label, error, id, className = '', ...props }, ref) => {
    const generatedId = useId();
    const inputId = id ?? generatedId;

    return (
      <FieldShell id={inputId} label={label} error={error}>
        <input
          ref={ref}
          id={inputId}
          className={`${controlClass} ${className}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${inputId}-error` : undefined}
          {...props}
        />
      </FieldShell>
    );
  }
);

Field.displayName = 'Field';
