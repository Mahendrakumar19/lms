'use client';

import { ReactNode, forwardRef, ButtonHTMLAttributes, InputHTMLAttributes, TextareaHTMLAttributes, useState, useRef, useEffect, useId, type KeyboardEvent } from 'react';

// ============================================
// DESIGN TOKENS
// ============================================

export const colors = {
  // Primary brand
  primary: {
    50: '#eff6ff',
    100: '#dbeafe',
    200: '#bfdbfe',
    300: '#93c5fd',
    400: '#60a5fa',
    500: '#3b82f6',
    600: '#2563eb',
    700: '#1d4ed8',
    800: '#1e40af',
    900: '#1e3a8a',
    950: '#172554',
  },
  // Success/Emerald
  success: {
    50: '#f0fdf4',
    100: '#dcfce7',
    200: '#bbf7d0',
    300: '#86efac',
    400: '#4ade80',
    500: '#22c55e',
    600: '#16a34a',
    700: '#15803d',
    800: '#166534',
    900: '#14532d',
  },
  // Warning/Amber
  warning: {
    50: '#fffbeb',
    100: '#fef3c7',
    200: '#fde68a',
    300: '#fcd34d',
    400: '#fbbf24',
    500: '#f59e0b',
    600: '#d97706',
    700: '#b45309',
    800: '#92400e',
    900: '#78350f',
  },
  // Danger/Rose
  danger: {
    50: '#fff1f2',
    100: '#ffe4e6',
    200: '#fecdd3',
    300: '#fda4af',
    400: '#fb7185',
    500: '#f43f5e',
    600: '#e11d48',
    700: '#be123c',
    800: '#9f1239',
    900: '#881337',
  },
  // Neutral/Slate - mapped to white background with black text palette
  neutral: {
    50: '#ffffff',
    100: '#f5f5f5',
    200: '#e5e5e5',
    300: '#d4d4d4',
    400: '#a3a3a3',
    500: '#737373',
    600: '#525252',
    700: '#404040',
    800: '#262626',
    900: '#171717',
    950: '#0f0f0f',
  },
  // Surface
  surface: {
    0: '#ffffff',
    50: '#ffffff',
    100: '#fafafa',
    200: '#f5f5f5',
  },
  // Text - all on white background
  text: {
    primary: '#000000',
    secondary: '#000000',
    tertiary: '#000000',
    muted: '#000000',
    inverse: '#000000',
    link: '#2563eb',
  },
  // Border
  border: {
    light: '#e5e5e5',
    default: '#e5e5e5',
    strong: '#a3a3a3',
    primary: '#3b82f6',
    success: '#22c55e',
  },
  // Proctor
  proctor: {
    active: '#22c55e',
    warning: '#f59e0b',
    violation: '#f43f5e',
    disconnected: '#94a3b8',
  },
} as const;

export const spacing = {
  0: '0',
  1: '0.25rem',
  2: '0.5rem',
  3: '0.75rem',
  4: '1rem',
  5: '1.25rem',
  6: '1.5rem',
  8: '2rem',
  10: '2.5rem',
  12: '3rem',
  16: '4rem',
  20: '5rem',
  24: '6rem',
} as const;

export const radius = {
  none: '0',
  sm: '0.375rem',
  md: '0.5rem',
  lg: '0.75rem',
  xl: '1rem',
  '2xl': '1.5rem',
  full: '9999px',
} as const;

export const shadows = {
  none: 'none',
  sm: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
  md: '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
  lg: '0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)',
  xl: '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)',
  inner: 'inset 0 2px 4px 0 rgb(0 0 0 / 0.05)',
  focus: '0 0 0 3px rgb(59 130 246 / 0.4)',
} as const;

export const transitions = {
  fast: '150ms cubic-bezier(0.4, 0, 0.2, 1)',
  normal: '200ms cubic-bezier(0.4, 0, 0.2, 1)',
  slow: '300ms cubic-bezier(0.4, 0, 0.2, 1)',
} as const;

export const typography = {
  fontFamily: {
    sans: '"Inter", "Segoe UI", system-ui, -apple-system, sans-serif',
    mono: '"JetBrains Mono", "Fira Code", monospace',
  },
  fontSize: {
    xs: ['0.75rem', { lineHeight: '1rem' }],
    sm: ['0.875rem', { lineHeight: '1.25rem' }],
    base: ['1rem', { lineHeight: '1.5rem' }],
    lg: ['1.125rem', { lineHeight: '1.75rem' }],
    xl: ['1.25rem', { lineHeight: '1.75rem' }],
    '2xl': ['1.5rem', { lineHeight: '2rem' }],
    '3xl': ['1.875rem', { lineHeight: '2.25rem' }],
    '4xl': ['2.25rem', { lineHeight: '2.5rem' }],
    '5xl': ['3rem', { lineHeight: '1' }],
  },
  fontWeight: {
    normal: '400',
    medium: '500',
    semibold: '600',
    bold: '700',
    extrabold: '800',
    black: '900',
  },
} as const;

export const breakpoints = {
  sm: '640px',
  md: '768px',
  lg: '1024px',
  xl: '1280px',
  '2xl': '1536px',
} as const;

export const zIndex = {
  hide: -1,
  base: 0,
  dropdown: 1000,
  sticky: 1100,
  modal: 1300,
  popover: 1400,
  tooltip: 1500,
  toast: 1600,
} as const;

// ============================================
// UTILITY FUNCTIONS
// ============================================

export function cn(...classes: (string | undefined | null | false)[]): string {
  return classes.filter(Boolean).join(' ');
}

export function variant(base: string, variants: Record<string, string>, selected: string | undefined): string {
  return cn(base, selected && variants[selected]);
}

// ============================================
// BASE COMPONENTS
// ============================================

// Button
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'success' | 'info' | 'warning';
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  loading?: boolean;
  fullWidth?: boolean;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', loading = false, fullWidth = false, disabled, children, icon, ...props }, ref) => {
    const baseStyles = 'inline-flex items-center justify-center font-semibold rounded-xl transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed';

    const variantStyles = {
      primary: 'bg-blue-600 text-white hover:bg-blue-500 active:bg-blue-700 focus-visible:ring-blue-500 shadow-sm',
      secondary: 'bg-white text-black border border-neutral-200 hover:border-neutral-300 focus-visible:ring-neutral-500',
      outline: 'bg-transparent text-blue-600 border-2 border-blue-600 hover:bg-blue-50 active:bg-blue-100 focus-visible:ring-blue-500',
      ghost: 'bg-transparent text-black/70 hover:bg-neutral-100 focus-visible:ring-neutral-500',
      danger: 'bg-rose-600 text-white hover:bg-rose-500 active:bg-rose-700 focus-visible:ring-rose-500 shadow-sm',
      success: 'bg-emerald-600 text-white hover:bg-emerald-500 active:bg-emerald-700 focus-visible:ring-emerald-500 shadow-sm',
      info: 'bg-blue-600 text-white hover:bg-blue-500 active:bg-blue-700 focus-visible:ring-blue-500 shadow-sm',
      warning: 'bg-amber-500 text-white hover:bg-amber-400 active:bg-amber-600 focus-visible:ring-amber-500 shadow-sm',
    };

    const sizeStyles = {
      xs: 'px-2 py-1 text-xs gap-1',
      sm: 'px-3 py-1.5 text-sm gap-1.5',
      md: 'px-4 py-2 text-base gap-2',
      lg: 'px-6 py-3 text-lg gap-2.5',
      xl: 'px-8 py-4 text-xl gap-3',
    };

    return (
      <button
        ref={ref}
        data-ui-button={variant}
        data-ui-size={size}
        className={cn(
          baseStyles,
          variantStyles[variant],
          sizeStyles[size],
          fullWidth && 'w-full',
          className
        )}
        disabled={disabled || loading}
        {...props}
      >
        {loading && (
          <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" fill="none" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
        )}
        {icon && <span className="mr-1.5">{icon}</span>}
        {children}
      </button>
    );
  }
);

Button.displayName = 'Button';

// Input
export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'prefix'> {
  label?: string;
  error?: string;
  helperText?: string;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  prefix?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, helperText, leftIcon, rightIcon, prefix, id, ...props }, ref) => {
    const inputId = id || `input-${Math.random().toString(36).slice(2, 9)}`;
    const errorId = `${inputId}-error`;
    const helperId = `${inputId}-helper`;

    const hasLeadingElement = !!leftIcon || !!prefix;

    return (
      <div className="w-full">
        {label && (
          <label htmlFor={inputId} className="block text-sm font-medium text-black mb-1.5">
            {label}
          </label>
        )}
        <div className="relative">
          {leftIcon && (
            <div className="absolute left-3 top-1/2 -translate-y-1/2 text-black/50 pointer-events-none">
              {leftIcon}
            </div>
          )}
          {prefix && (
            <div className="absolute left-3 top-1/2 -translate-y-1/2 text-black/50 pointer-events-none">
              {prefix}
            </div>
          )}
          <input
            ref={ref}
            id={inputId}
            className={cn(
              'w-full rounded-xl border bg-white text-black placeholder-black/40 transition-all duration-200',
              'focus:outline-none focus:ring-2 focus:ring-offset-0',
              hasLeadingElement ? 'pl-10' : 'pl-4',
              rightIcon ? 'pr-10' : 'pr-4',
              'py-2.5',
              error
                ? 'border-danger-500 focus:ring-[var(--color-danger-500)] focus:border-danger-500'
                : 'border-neutral-300 focus:ring-[var(--color-primary-500)] focus:border-primary-500 hover:border-neutral-400',
              className
            )}
            aria-invalid={error ? 'true' : 'false'}
            aria-describedby={error ? errorId : helperText ? helperId : undefined}
            {...props}
          />
          {rightIcon && (
            <div className="absolute right-3 top-1/2 -translate-y-1/2 text-black/50 pointer-events-none">
              {rightIcon}
            </div>
          )}
        </div>
        {error && (
          <p id={errorId} className="mt-1.5 text-sm text-danger-600 flex items-center gap-1" role="alert">
            <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" /></svg>
            {error}
          </p>
        )}
        {helperText && !error && (
          <p id={helperId} className="mt-1.5 text-sm text-black/60">{helperText}</p>
        )}
      </div>
    );
  }
);

Input.displayName = 'Input';

// Select
export interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'label' | 'error' | 'helperText' | 'options' | 'placeholder'> {
  label?: string;
  error?: string;
  helperText?: string;
  options: { value: string; label: string }[];
  placeholder?: string;
  value?: string;
  onChange?: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  className?: string;
  id?: string;
  disabled?: boolean;
  required?: boolean;
  readOnly?: boolean;
  name?: string;
  autoComplete?: string;
  multiple?: boolean;
  size?: number;
  autoFocus?: boolean;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, label, error, helperText, id, options, placeholder, value, onChange, ...props }, ref) => {
    const inputId = id || `select-${Math.random().toString(36).slice(2, 9)}`;
    const errorId = `${inputId}-error`;
    const helperId = `${inputId}-helper`;

    return (
      <div className="w-full">
        {label && (
          <label htmlFor={inputId} className="block text-sm font-medium text-black mb-1.5">
            {label}
          </label>
        )}
        <select
          ref={ref}
          id={inputId}
          value={value}
          onChange={onChange}
          className={cn(
            'w-full rounded-xl border bg-white text-black placeholder-black/40 transition-all duration-200',
            'focus:outline-none focus:ring-2 focus:ring-offset-0 px-4 py-3',
            error
              ? 'border-danger-500 focus:ring-[var(--color-danger-500)] focus:border-danger-500'
              : 'border-neutral-300 focus:ring-[var(--color-primary-500)] focus:border-primary-500 hover:border-neutral-400',
            className
          )}
          aria-invalid={error ? 'true' : 'false'}
          aria-describedby={error ? errorId : helperText ? helperId : undefined}
          {...props}
        >
          {placeholder && <option value="" disabled>{placeholder}</option>}
          {options.map(opt => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
        {error && (
          <p id={errorId} className="mt-1.5 text-sm text-danger-600 flex items-center gap-1" role="alert">
            <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" /></svg>
            {error}
          </p>
        )}
        {helperText && !error && (
          <p id={helperId} className="mt-1.5 text-sm text-black/60">{helperText}</p>
        )}
      </div>
    );
  }
);

Select.displayName = 'Select';

// Textarea
export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  helperText?: string;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, label, error, helperText, id, ...props }, ref) => {
    const inputId = id || `textarea-${Math.random().toString(36).slice(2, 9)}`;
    const errorId = `${inputId}-error`;
    const helperId = `${inputId}-helper`;

    return (
      <div className="w-full">
        {label && (
          <label htmlFor={inputId} className="block text-sm font-medium text-black mb-1.5">
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={inputId}
          className={cn(
            'w-full rounded-xl border bg-white text-black placeholder-black/40 transition-all duration-200 resize-y min-h-[100px]',
            'focus:outline-none focus:ring-2 focus:ring-offset-0 px-4 py-3',
            error
              ? 'border-danger-500 focus:ring-[var(--color-danger-500)] focus:border-danger-500'
              : 'border-neutral-300 focus:ring-[var(--color-primary-500)] focus:border-primary-500 hover:border-neutral-400',
            className
          )}
          aria-invalid={error ? 'true' : 'false'}
          aria-describedby={error ? errorId : helperText ? helperId : undefined}
          {...props}
        />
        {error && (
          <p id={errorId} className="mt-1.5 text-sm text-danger-600 flex items-center gap-1" role="alert">
            <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" /></svg>
            {error}
          </p>
        )}
        {helperText && !error && (
          <p id={helperId} className="mt-1.5 text-sm text-black/60">{helperText}</p>
        )}
      </div>
    );
  }
);

Textarea.displayName = 'Textarea';

// Card - Modern with highlighted border
export interface CardProps {
  children?: ReactNode;
  className?: string;
  style?: React.CSSProperties;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  hover?: boolean;
  bordered?: boolean;
  highlighted?: boolean;
  variant?: 'default' | 'filled' | 'outlined';
}

export function Card({ children, className, style, padding = 'md', hover = false, bordered = true, highlighted = false, variant = 'default' }: CardProps) {
  const paddingStyles = {
    none: '',
    sm: 'p-4',
    md: 'p-6',
    lg: 'p-8',
  };

  const variantStyles = {
    default: 'bg-white border-neutral-200',
    filled: 'bg-neutral-50 border-neutral-200',
    outlined: 'bg-transparent border-neutral-300',
  };

  return (
    <div
      data-ui-card={variant}
      data-ui-padding={padding}
      data-ui-highlighted={highlighted || undefined}
      className={cn(
        'rounded-xl transition-all duration-200',
        bordered && 'border',
        variantStyles[variant],
        highlighted && 'border-primary-300 shadow-sm',
        hover && 'hover:shadow-md hover:border-primary-300',
        paddingStyles[padding],
        className
      )}
      style={style}
    >
      {children}
    </div>
  );
}

// Badge
export interface BadgeProps {
  children?: ReactNode;
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'info' | 'primary';
  size?: 'xs' | 'sm' | 'md' | 'lg';
  dot?: boolean;
  className?: string;
}

export function Badge({ children, variant = 'default', size = 'md', dot = false, className }: BadgeProps) {
  const variantStyles = {
    default: 'bg-neutral-100 text-neutral-700 border border-neutral-200',
    success: 'bg-success-50 text-success-700 border border-success-200',
    warning: 'bg-warning-50 text-warning-700 border border-warning-200',
    danger: 'bg-danger-50 text-danger-700 border border-danger-200',
    info: 'bg-primary-50 text-primary-700 border border-primary-200',
    primary: 'bg-primary-600 text-white border border-primary-600',
  };

  const sizeStyles = {
    xs: 'px-1.5 py-0 text-[10px] gap-0.5',
    sm: 'px-2 py-0.5 text-xs gap-1',
    md: 'px-2.5 py-1 text-sm gap-1.5',
    lg: 'px-3 py-1.5 text-base gap-2',
  };

  return (
    <span className={cn('inline-flex items-center font-medium rounded-full border', variantStyles[variant], sizeStyles[size], className)}>
      {dot && <span className={cn('w-1.5 h-1.5 rounded-full', variant === 'primary' ? 'bg-white' : `bg-${variant}-500`)} />}
      {children}
    </span>
  );
}

// Alert
export interface AlertProps {
  children?: ReactNode;
  variant?: 'info' | 'success' | 'warning' | 'danger';
  title?: string;
  dismissible?: boolean;
  onDismiss?: () => void;
  onClose?: () => void;
  className?: string;
}

export function Alert({ children, variant = 'info', title, dismissible, onDismiss, onClose, className }: AlertProps) {
  const variantStyles = {
    info: 'bg-primary-50 border-primary-200 text-primary-800',
    success: 'bg-success-50 border-success-200 text-success-800',
    warning: 'bg-warning-50 border-warning-200 text-warning-800',
    danger: 'bg-danger-50 border-danger-200 text-danger-800',
  };

  const iconMap = {
    info: <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" /></svg>,
    success: <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" /></svg>,
    warning: <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" /></svg>,
    danger: <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" /></svg>,
  };

  const content = title && !children ? title : children;

  // Support both onDismiss and onClose for backward compatibility
  const handleClose = onClose || onDismiss;

  return (
    <div className={cn('relative rounded-xl border p-4 flex gap-3', variantStyles[variant], className)} role="alert">
      <div className="flex-shrink-0">{iconMap[variant]}</div>
      <div className="flex-1 min-w-0">
        {title && !children && <h4 className="font-semibold text-base mb-1 text-black">{title}</h4>}
        <div className="text-sm text-black">{content}</div>
      </div>
      {dismissible && handleClose && (
        <button
          onClick={handleClose}
          className="flex-shrink-0 p-1 rounded-lg hover:bg-black/5 transition-colors"
          aria-label="Dismiss"
        >
          <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
        </button>
      )}
    </div>
  );
}

// Progress Bar
export interface ProgressBarProps {
  value: number;
  max?: number;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'primary' | 'success' | 'warning' | 'danger';
  showLabel?: boolean;
  label?: string;
  className?: string;
}

export function ProgressBar({ value, max = 100, size = 'md', variant = 'primary', showLabel = false, label, className }: ProgressBarProps) {
  const percentage = Math.min(Math.max((value / max) * 100, 0), 100);

  const sizeStyles = {
    sm: 'h-1.5',
    md: 'h-2.5',
    lg: 'h-4',
    xl: 'h-5',
  };

  const variantStyles = {
    primary: 'bg-primary-600',
    success: 'bg-success-600',
    warning: 'bg-warning-500',
    danger: 'bg-danger-500',
  };

  return (
    <div className={cn('w-full', className)}>
      {(showLabel || label) && (
        <div className="flex justify-between text-sm font-medium text-black mb-1.5">
          <span>{label || `${Math.round(percentage)}%`}</span>
          {showLabel && <span>{Math.round(percentage)}%</span>}
        </div>
      )}
      <div className={cn('w-full bg-neutral-200 rounded-full overflow-hidden', sizeStyles[size])}>
        <div
          className={cn('h-full rounded-full transition-all duration-500 ease-out', variantStyles[variant])}
          style={{ width: `${percentage}%` }}
          role="progressbar"
          aria-valuenow={value}
          aria-valuemin={0}
          aria-valuemax={max}
          aria-label={label || 'Progress'}
        />
      </div>
    </div>
  );
}

// Spinner
export interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

export function Spinner({ size = 'md', className }: SpinnerProps) {
  const sizeStyles = {
    sm: 'h-4 w-4',
    md: 'h-8 w-8',
    lg: 'h-12 w-12',
    xl: 'h-16 w-16',
  };

  return (
    <svg className={cn('animate-spin text-primary-600', sizeStyles[size], className)} viewBox="0 0 24 24" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" fill="none" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  );
}

// Avatar
export interface AvatarProps {
  src?: string;
  alt?: string;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  className?: string;
}

export function Avatar({ src, alt, name, size = 'md', className }: AvatarProps) {
  const sizeStyles = {
    xs: 'h-6 w-6 text-xs',
    sm: 'h-8 w-8 text-sm',
    md: 'h-10 w-10 text-base',
    lg: 'h-12 w-12 text-lg',
    xl: 'h-16 w-16 text-xl',
    '2xl': 'h-24 w-24 text-2xl',
  };

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  const bgColors = [
    'bg-primary-100 text-primary-700',
    'bg-success-100 text-success-700',
    'bg-warning-100 text-warning-700',
    'bg-danger-100 text-danger-700',
    'bg-purple-100 text-purple-700',
    'bg-pink-100 text-pink-700',
    'bg-indigo-100 text-indigo-700',
    'bg-teal-100 text-teal-700',
  ];

  const colorIndex = name ? name.charCodeAt(0) % bgColors.length : 0;

  if (src) {
    return (
      <img
        src={src}
        alt={alt || name || 'Avatar'}
        className={cn('rounded-full object-cover', sizeStyles[size], className)}
      />
    );
  }

  return (
    <div
      className={cn(
        'rounded-full flex items-center justify-center font-semibold select-none',
        sizeStyles[size],
        bgColors[colorIndex],
        className
      )}
      aria-label={name || 'User avatar'}
    >
      {name ? getInitials(name) : '?'}
    </div>
  );
}

// Divider
export interface DividerProps {
  children?: ReactNode;
  orientation?: 'horizontal' | 'vertical';
  className?: string;
}

export function Divider({ children, orientation = 'horizontal', className }: DividerProps) {
  if (orientation === 'vertical') {
    return <div className={cn('w-px h-full bg-neutral-200', className)} aria-hidden="true" />;
  }

  if (children) {
    return (
      <div className={cn('flex items-center gap-4', className)} role="separator">
        <div className="flex-1 h-px bg-neutral-200" />
        <span className="text-sm text-black/60 whitespace-nowrap">{children}</span>
        <div className="flex-1 h-px bg-neutral-200" />
      </div>
    );
  }

  return <hr className={cn('border-neutral-200', className)} aria-hidden="true" />;
}

// Table Column Definition
export interface TableColumn<T> {
  key: string;
  header: string;
  render?: (row: T, index: number) => ReactNode;
  className?: string;
  width?: string;
}

// Data-driven Table Props
export interface DataTableProps<T> {
  columns: TableColumn<T>[];
  data: T[];
  keyExtractor?: (row: T) => string;
  striped?: boolean;
  hoverable?: boolean;
  emptyMessage?: string;
  className?: string;
}

// Compound Table Child Props
interface TableHeadProps {
  children?: ReactNode;
  className?: string;
}
interface TableBodyProps {
  children?: ReactNode;
  className?: string;
}
interface TableRowProps {
  children: ReactNode;
  className?: string;
}
interface TableHeadingProps {
  children?: ReactNode;
  className?: string;
  width?: string;
}
interface TableCellProps {
  children?: ReactNode;
  className?: string;
  align?: 'left' | 'right' | 'center';
}

// Compound Table Component - supports both patterns
function Table<T = unknown>(
  props: DataTableProps<T> | { className?: string; children?: React.ReactNode }
): React.ReactElement | null {
  // Data-driven API: <Table columns={...} data={...} />
  if ('columns' in props && 'data' in props) {
    const { columns, data, keyExtractor, striped = true, hoverable = true, emptyMessage = 'No data available', className } = props as DataTableProps<T>;

    return (
      <div data-ui-table className={cn('overflow-x-auto rounded-xl border border-neutral-200', className)}>
        <table className="w-full text-sm" role="table">
          <thead className="bg-white border-b border-neutral-200">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={cn('px-4 py-3 text-left font-semibold text-black', col.className)}
                  style={{ width: col.width }}
                  scope="col"
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200">
            {data.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-12 text-center text-black/60">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              data.map((row, rowIndex) => {
                const key = keyExtractor ? keyExtractor(row) : String(rowIndex);
                return (
                  <tr
                    key={key}
                    className={cn(
                      striped && rowIndex % 2 === 1 && 'bg-white',
                      hoverable && 'hover:bg-neutral-100'
                    )}
                  >
                    {columns.map((col) => (
                      <td key={col.key} className={cn('px-4 py-3 text-black', col.className)}>
                        {col.render ? col.render(row, rowIndex) : String((row as any)[col.key] || '')}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    );
  }

  // Compound API: <Table><Table.Head>...<Table.Body>...</Table.Body></Table>
  const { className, children } = props as { className?: string; children?: React.ReactNode };
  return (
    <div data-ui-table className={cn('overflow-x-auto rounded-xl border border-neutral-200', className)}>
      <table className="w-full text-left border-collapse">
        {children}
      </table>
    </div>
  );
}

// Sub-components for compound API
Table.Head = ({ children, className }: TableHeadProps) => (
  <thead className={cn('bg-white border-b border-neutral-200', className)}>
    {children}
  </thead>
);

Table.Body = ({ children, className }: TableBodyProps) => (
  <tbody className={cn('divide-y divide-neutral-200', className)}>
    {children}
  </tbody>
);

Table.Row = ({ children, className }: TableRowProps) => (
  <tr className={cn(className)}>{children}</tr>
);

Table.Heading = ({ children, className, width }: TableHeadingProps) => (
  <th className={cn('px-4 py-3 text-left font-semibold text-black', className)} style={{ width }}>
    {children}
  </th>
);

Table.Cell = ({ children, className }: TableCellProps) => (
  <td className={cn('px-4 py-3 text-black', className)}>
    {children}
  </td>
);

export { Table };

// ConfirmDialog component
export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  confirmButtonProps?: React.ButtonHTMLAttributes<HTMLButtonElement>;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  danger = false,
  confirmButtonProps
}: ConfirmDialogProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="confirm-dialog-title">
      <div
        className="fixed inset-0 bg-black/50 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative w-full max-w-md bg-white rounded-2xl shadow-xl p-6">
        <h2 id="confirm-dialog-title" className="text-lg font-bold text-black">{title}</h2>
        <p className="mt-2 text-sm text-black/70">{message}</p>
        <div className="mt-6 flex justify-end gap-3">
          <Button
            variant="secondary"
            size="sm"
            onClick={onClose}
          >
            {cancelText}
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            size="sm"
            onClick={onConfirm}
            {...confirmButtonProps}
          >
            {confirmText}
          </Button>
        </div>
      </div>
    </div>
  );
}

// Modal
export interface ModalProps {
  open?: boolean;
  isOpen?: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  closeOnOverlayClick?: boolean;
  showCloseButton?: boolean;
}

export function Modal({ open, isOpen: controlledIsOpen, onClose, title, description, children, size = 'md', closeOnOverlayClick = true, showCloseButton = true }: ModalProps) {
  const isOpen = open ?? controlledIsOpen ?? false;
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isOpen) return;
    const panel = panelRef.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (panel && !panel.contains(previous)) (panel.querySelector<HTMLElement>('[data-dialog-initial-focus]') ?? panel).focus();
    return () => previous?.focus();
  }, [isOpen]);

  const handleKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
    }
    if (event.key !== 'Tab') return;
    const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]'
    )).filter(element => element.getClientRects().length > 0);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || (event.shiftKey ? event.target === first || event.target === event.currentTarget : event.target === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  };
  if (!isOpen) return null;

  const sizeStyles = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    full: 'max-w-4xl',
  };

  return (
    <div className="fixed inset-0 z-[1300] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby={title ? titleId : undefined} aria-describedby={description ? descriptionId : undefined}>
      <div
        className="fixed inset-0 bg-black/50 transition-opacity"
        onClick={closeOnOverlayClick ? onClose : undefined}
        aria-hidden="true"
      />
      <div data-ui-dialog ref={panelRef} tabIndex={-1} onKeyDown={handleKeys} className={cn('relative max-h-[calc(100dvh-2rem)] w-full overflow-y-auto rounded-2xl bg-white shadow-xl focus:outline-none', sizeStyles[size])}>
        {(title || showCloseButton) && (
          <div data-ui-dialog-header className="flex items-start justify-between p-6 border-b border-neutral-200">
            <div>
              {title && <h2 id={titleId} className="text-lg font-bold text-black">{title}</h2>}
              {description && <p id={descriptionId} className="mt-1 text-sm text-black/60">{description}</p>}
            </div>
            {showCloseButton && (
              <button
                onClick={onClose}
                className="p-1 rounded-lg text-black/60 hover:text-black hover:bg-neutral-100 transition-colors"
                aria-label="Close modal"
              >
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            )}
          </div>
        )}
        <div data-ui-dialog-content className="p-6">{children}</div>
      </div>
    </div>
  );
}

// Tooltip
export interface TooltipProps {
  content: ReactNode;
  children?: ReactNode;
  position?: 'top' | 'bottom' | 'left' | 'right';
  delay?: number;
}

export function Tooltip({ content, children, position = 'top', delay = 200 }: TooltipProps) {
  const [isVisible, setIsVisible] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = () => {
    timeoutRef.current = setTimeout(() => setIsVisible(true), delay);
  };

  const hide = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    setIsVisible(false);
  };

  const positionStyles = {
    top: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
    bottom: 'top-full left-1/2 -translate-x-1/2 mt-2',
    left: 'right-full top-1/2 -translate-y-1/2 mr-2',
    right: 'left-full top-1/2 -translate-y-1/2 ml-2',
  };

  const arrowStyles = {
    top: 'top-full left-1/2 -translate-x-1/2 border-t-black',
    bottom: 'bottom-full left-1/2 -translate-x-1/2 border-b-black',
    left: 'left-full top-1/2 -translate-y-1/2 border-l-black',
    right: 'right-full top-1/2 -translate-y-1/2 border-r-black',
  };

  return (
    <div className="relative inline-flex" onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>
      {children}
      {isVisible && (
        <div
          className={cn(
            'absolute z-50 px-3 py-2 text-sm text-black bg-white rounded-lg shadow-lg border border-neutral-200 whitespace-nowrap animate-fade-in',
            positionStyles[position]
          )}
          role="tooltip"
        >
          {content}
          <div className={cn('absolute w-0 h-0 border-4 border-transparent', position === 'top' ? 'border-b-white' : position === 'bottom' ? 'border-t-white' : position === 'left' ? 'border-r-white' : 'border-l-white')} />
        </div>
      )}
    </div>
  );
}

// Tabs
export interface TabItem {
  key: string;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  badge?: string | number;
  children?: ReactNode;
}

export interface TabsProps {
  items: TabItem[];
  activeKey: string;
  onChange: (key: string) => void;
  variant?: 'line' | 'pills' | 'enclosed';
  className?: string;
  children?: ReactNode;
}

export interface TypedTabsProps<T extends string> {
  items: TabItem[];
  activeKey: T;
  onChange: (key: T) => void;
  variant?: 'line' | 'pills' | 'enclosed';
  className?: string;
  children?: ReactNode;
}

export function Tabs({ items, activeKey, onChange, variant = 'line', className, children }: TabsProps) {
  const variantStyles = {
    line: 'border-b border-neutral-200',
    pills: 'gap-1 bg-neutral-100 p-1 rounded-xl',
    enclosed: 'bg-neutral-100 rounded-xl p-1',
  };

  const itemStyles = {
    line: (active: boolean) => cn(
      'px-4 py-3 text-sm font-medium border-b-2 -mb-px transition-colors',
      active ? 'text-primary-600 border-primary-600' : 'text-black/60 hover:text-black border-transparent'
    ),
    pills: (active: boolean) => cn(
      'px-4 py-2 text-sm font-medium rounded-lg transition-all',
      active ? 'bg-white text-black shadow-sm' : 'text-black/60 hover:text-black'
    ),
    enclosed: (active: boolean) => cn(
      'px-4 py-2 text-sm font-medium rounded-lg transition-all',
      active ? 'bg-white text-black shadow-sm' : 'text-black/60 hover:text-black'
    ),
  };

  const activeItem = items.find(item => item.key === activeKey);

  return (
    <div className={cn('flex flex-col', className)} role="tablist">
      <div data-ui-tabs className={cn('flex flex-wrap items-center gap-1', variantStyles[variant])}>
        {items.map((item) => (
          <button
            key={item.key}
            role="tab"
            aria-selected={activeKey === item.key}
            aria-disabled={item.disabled}
            onClick={() => !item.disabled && onChange(item.key)}
            disabled={item.disabled}
            className={cn(itemStyles[variant](activeKey === item.key), 'flex items-center gap-2', item.disabled && 'opacity-50 cursor-not-allowed')}
          >
            {item.icon}
            {item.label}
            {item.badge && <Badge variant="primary" size="sm">{item.badge}</Badge>}
          </button>
        ))}
      </div>
      {children || (activeItem?.children && (
        <div role="tabpanel" className="mt-4" id={`panel-${activeKey}`}>
          {activeItem.children}
        </div>
      ))}
    </div>
  );
}

// Dropdown Menu
export interface DropdownItem {
  label?: string;
  onClick?: () => void;
  icon?: ReactNode;
  disabled?: boolean;
  danger?: boolean;
  divider?: boolean;
}

export interface DropdownMenuProps {
  trigger: ReactNode;
  items: DropdownItem[];
  align?: 'left' | 'right';
  className?: string;
}

export function DropdownMenu({ trigger, items, align = 'right', className }: DropdownMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (triggerRef.current && !triggerRef.current.contains(event.target as Node) &&
          menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  return (
    <div className="relative inline-block" ref={triggerRef}>
      <div onClick={() => setIsOpen(!isOpen)} className="cursor-pointer">{trigger}</div>
      {isOpen && (
        <div
          ref={menuRef}
          className={cn(
            'absolute z-50 mt-2 min-w-[180px] bg-white rounded-xl border border-neutral-200 shadow-lg py-1 animate-fade-in',
            align === 'right' ? 'right-0' : 'left-0'
          )}
          role="menu"
        >
          {items.map((item, index) => (
            item.divider ? (
              <hr key={index} className="my-1 border-neutral-200" role="separator" />
            ) : (
              <button
                key={index}
                onClick={() => { item.onClick?.(); setIsOpen(false); }}
                disabled={item.disabled}
                className={cn(
                  'w-full px-4 py-2 text-sm text-left transition-colors flex items-center gap-3',
                  item.danger ? 'text-danger-600 hover:bg-danger-100' : 'text-black hover:bg-neutral-100',
                  item.disabled && 'opacity-50 cursor-not-allowed'
                )}
                role="menuitem"
              >
                {item.icon && <span className="h-5 w-5 flex-shrink-0">{item.icon}</span>}
                {item.label}
              </button>
            )
          ))}
        </div>
      )}
    </div>
  );
}

// Layout components
export interface ContainerProps {
  children?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  className?: string;
}

export function Container({ children, size = 'lg', className }: ContainerProps) {
  const sizeStyles = {
    sm: 'max-w-3xl',
    md: 'max-w-5xl',
    lg: 'max-w-7xl',
    xl: 'max-w-[90rem]',
    full: 'max-w-full',
  };

  return (
    <div data-ui-container className={cn('mx-auto px-4 sm:px-6 lg:px-8', sizeStyles[size], className)}>
      {children}
    </div>
  );
}

export interface PageHeaderProps {
  title: string;
  description?: string;
  action?: ReactNode;
  breadcrumb?: { label: string; href?: string }[];
  className?: string;
}

export function PageHeader({ title, description, action, breadcrumb, className }: PageHeaderProps) {
  return (
    <header data-ui-page-header className={cn('mb-6', className)}>
      {breadcrumb && breadcrumb.length > 0 && (
        <nav className="flex items-center gap-2 text-xs text-slate-500 mb-3" aria-label="Breadcrumb">
          {breadcrumb.map((item, index) => (
            <span key={index} className="flex items-center gap-2">
              {index > 0 && <svg className="h-3.5 w-3.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>}
              {item.href ? (
                <a href={item.href} className="hover:text-slate-900 transition-colors">{item.label}</a>
              ) : (
                <span className="text-slate-900 font-medium">{item.label}</span>
              )}
            </span>
          ))}
        </nav>
      )}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{title}</h1>
          {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
        </div>
        {action && <div data-ui-header-actions className="flex-shrink-0">{action}</div>}
      </div>
    </header>
  );
}

export interface SectionProps {
  children?: ReactNode;
  className?: string;
}

export function Section({ children, className }: SectionProps) {
  return <section className={cn('space-y-6', className)}>{children}</section>;
}

// Empty State
export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn('text-center py-16 px-4', className)}>
      {icon && <div className="mx-auto h-16 w-16 text-black/30 mb-4">{icon}</div>}
      <h3 className="text-lg font-semibold text-black mb-2">{title}</h3>
      {description && <p className="text-black/60 mb-6 max-w-sm mx-auto">{description}</p>}
      {action && <div className="flex justify-center">{action}</div>}
    </div>
  );
}

// Loading State
export interface LoadingStateProps {
  message?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function LoadingState({ message = 'Loading...', size = 'md', className }: LoadingStateProps) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-4 py-12', className)}>
      <Spinner size={size} />
      <p className="text-black/60">{message}</p>
    </div>
  );
}

// Error State
export interface ErrorStateProps {
  title?: string;
  message: string;
  action?: ReactNode;
  className?: string;
}

export function ErrorState({ title = 'Something went wrong', message, action, className }: ErrorStateProps) {
  return (
    <div className={cn('text-center py-12 px-4', className)}>
      <div className="mx-auto h-16 w-16 text-danger-100 rounded-full flex items-center justify-center mb-4">
        <svg className="h-8 w-8 text-danger-600" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" /></svg>
      </div>
      <h3 className="text-lg font-semibold text-black mb-2">{title}</h3>
      <p className="text-black/60 mb-6 max-w-sm mx-auto">{message}</p>
      {action && <div className="flex justify-center">{action}</div>}
    </div>
  );
}

