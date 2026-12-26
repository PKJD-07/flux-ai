import { forwardRef, SelectHTMLAttributes, useId } from 'react';
import { controlClass, FieldShell } from './Field';

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  error?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, error, id, className = '', children, ...props }, ref) => {
    const generatedId = useId();
    const selectId = id ?? generatedId;

    return (
      <FieldShell id={selectId} label={label} error={error}>
        <select
          ref={ref}
          id={selectId}
          className={`${controlClass} ${className}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${selectId}-error` : undefined}
          {...props}
        >
          {children}
        </select>
      </FieldShell>
    );
  }
);

Select.displayName = 'Select';
