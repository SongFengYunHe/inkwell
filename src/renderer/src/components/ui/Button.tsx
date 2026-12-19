import type { ButtonHTMLAttributes } from 'react'
import { cn } from './cn'
import { Spinner } from './States'

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost'
export type ButtonSize = 'sm' | 'md'

/*
 * 四级按钮（主/次/危险/幽灵）唯一实现。
 * M16：全部收口到设计令牌（ink-primary / ink-border / ink-surface…），不写死色值。
 */
const VARIANT: Record<ButtonVariant, string> = {
  primary:
    'border border-transparent bg-ink-primary text-ink-on-primary shadow-card hover:bg-ink-primary-hover',
  secondary: 'border border-ink-border bg-ink-surface text-ink-text hover:border-ink-border-strong hover:bg-ink-surface-2',
  danger: 'border border-transparent bg-ink-danger-solid text-white hover:bg-ink-danger-solid-hover',
  ghost: 'border border-transparent text-ink-muted hover:bg-ink-surface-2 hover:text-ink-text'
}

const SIZE: Record<ButtonSize, string> = {
  sm: 'h-8 gap-1.5 px-3 text-xs',
  md: 'h-9 gap-2 px-4 text-sm'
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  className,
  disabled,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'transition-ink inline-flex shrink-0 items-center justify-center rounded-control font-medium whitespace-nowrap',
        'focus-visible:ring-2 focus-visible:ring-ink-primary/45 focus-visible:outline-none',
        'disabled:cursor-not-allowed disabled:opacity-40',
        VARIANT[variant],
        SIZE[size],
        className
      )}
      {...rest}
    >
      {loading && <Spinner />}
      {children}
    </button>
  )
}
