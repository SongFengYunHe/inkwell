import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { cn } from './cn'

const FIELD_CLASS =
  'transition-ink w-full rounded-control border border-ink-border bg-ink-surface px-3 py-2 text-sm text-ink-text outline-none placeholder:text-ink-subtle hover:border-ink-border-strong focus:border-ink-primary focus:ring-2 focus:ring-ink-primary/15 disabled:cursor-not-allowed disabled:opacity-50'

/**
 * 兼容常量（M13 之前各页沿用）。
 * 保留是为了「先收口、后替换」不引入回归；新代码请直接用 <Button>/<Input>/<Labeled>。
 * M16：常量样式同步切到新令牌，旧页面按钮 / 输入框随设计系统一起更新。
 * @deprecated 使用 <Button variant="primary"> 代替
 */
export const BUTTON_PRIMARY =
  'transition-ink inline-flex h-9 items-center justify-center gap-2 rounded-control border border-transparent bg-ink-primary px-4 text-sm font-medium text-ink-on-primary shadow-card hover:bg-ink-primary-hover focus-visible:ring-2 focus-visible:ring-ink-primary/45 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40'

/** @deprecated 使用 <Button variant="secondary"> 代替 */
export const BUTTON_GHOST =
  'transition-ink inline-flex h-9 items-center justify-center gap-2 rounded-control border border-ink-border bg-ink-surface px-3 text-sm text-ink-text hover:border-ink-border-strong hover:bg-ink-surface-2 focus-visible:ring-2 focus-visible:ring-ink-primary/45 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40'

/** @deprecated 使用 <Input>/<Textarea> 代替 */
export const INPUT_CLASS = FIELD_CLASS

export interface LabeledProps {
  label: string
  hint?: string
  htmlFor?: string
  children: ReactNode
}

/** 统一字段容器：标签 + 可选提示 + 控件 */
export function Labeled({ label, hint, htmlFor, children }: LabeledProps) {
  return (
    <label className="flex flex-col gap-1.5" htmlFor={htmlFor}>
      <span className="text-xs font-medium text-ink-muted">
        {label}
        {hint && <span className="ml-2 font-normal text-ink-subtle">{hint}</span>}
      </span>
      {children}
    </label>
  )
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(FIELD_CLASS, className)} {...rest} />
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(FIELD_CLASS, 'leading-6', className)} {...rest} />
}

export function Select({ className, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(FIELD_CLASS, className)} {...rest} />
}
