import React from 'react';
import { useLocalization } from '@shared/context/localization';
import { useLargeAmountInput } from '@stores/settingsStore';

export interface FormFieldProps {
  id?: string;
  name: string;
  type?: 'text' | 'number' | 'date' | 'email' | 'tel' | 'url' | 'password';
  label: string;
  value: string | number | null | undefined;
  onChange: (
    event: React.ChangeEvent<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >
  ) => void;
  required?: boolean;
  placeholder?: string;
  min?: number | string;
  max?: number | string;
  step?: number | string;
  isValid?: boolean;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  autoComplete?: string;
  inputRef?: React.Ref<HTMLInputElement>;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  autoFocus?: boolean;
  /** Wraps long text onto several lines and grows with its content. */
  multiline?: boolean;
}

const AutoGrowTextarea = ({
  value,
  onKeyDown,
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => {
  const ref = React.useRef<HTMLTextAreaElement>(null);

  const resize = React.useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    const border = el.offsetHeight - el.clientHeight;
    el.style.height = `${el.scrollHeight + border}px`;
  }, []);

  React.useLayoutEffect(resize, [resize, value]);

  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      resize();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [resize]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault();
          e.currentTarget.form?.requestSubmit();
        }
      }}
      className={`${className ?? ''} block resize-none overflow-hidden`}
      {...props}
    />
  );
};

const FormField: React.FC<FormFieldProps> = ({
  id,
  name,
  type = 'text',
  label,
  value,
  onChange,
  required = false,
  placeholder,
  min,
  max,
  step,
  isValid,
  ariaLabel,
  disabled = false,
  className = '',
  autoComplete,
  inputRef,
  inputMode,
  autoFocus,
  multiline = false,
}) => {
  const { t } = useLocalization();
  const largeAmountInput = useLargeAmountInput();
  const fieldId = id || name;

  // Ensure value is never null - convert null/undefined to empty string
  const safeValue = value == null ? '' : value;
  const resolvedClassName = largeAmountInput
    ? className
    : className
        .split(/\s+/)
        .filter((token) => token && token !== 'amount-hero')
        .join(' ');

  return (
    <div className={`form-group ${required ? 'required' : ''} ${resolvedClassName}`}>
      <label htmlFor={fieldId}>{label}</label>
      <div className="input-wrapper">
        {multiline ? (
          <AutoGrowTextarea
            id={fieldId}
            name={name}
            value={safeValue}
            onChange={onChange}
            required={required}
            placeholder={placeholder}
            disabled={disabled}
            aria-label={ariaLabel || label}
            autoComplete={autoComplete}
            autoFocus={autoFocus}
            className={`form-input ${isValid ? 'valid' : ''}`}
          />
        ) : (
        <input
          id={fieldId}
          ref={inputRef}
          type={type}
          name={name}
          value={safeValue}
          onChange={onChange}
          required={required}
          placeholder={placeholder}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          aria-label={ariaLabel || label}
          autoComplete={autoComplete}
          inputMode={inputMode}
          autoFocus={autoFocus}
          className={`form-input ${isValid ? 'valid' : ''}`}
        />
        )}
      </div>
    </div>
  );
};

export default FormField;
