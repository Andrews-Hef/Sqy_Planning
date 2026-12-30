import { createContext, use, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { cn } from '../../lib/format'

const control =
  'w-full rounded-xl border border-slate-400/60 bg-white shadow-[inset_1px_2px_4px_rgb(71_76_160/0.12)] px-3 py-2 text-sm text-ink placeholder:text-slate-400 transition focus:border-(--accent) focus:outline-none focus:ring-3 focus:ring-(--accent)/15'

/** Id of the error message of the field around a control, if it has one. */
const ErrorContext = createContext<string | undefined>(undefined)

/** A label, its control, and what is wrong with it: read out when it appears, and again on the control. */
export function Field({ label, error, children, className }: { label: string; error?: string; children: ReactNode; className?: string }) {
  const errorId = useId()
  return (
    <div className={className}>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-ink">{label}</span>
        <ErrorContext value={error ? errorId : undefined}>{children}</ErrorContext>
      </label>
      {error && (
        <p id={errorId} role="alert" className="mt-1 text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  )
}

/** Tells a screen reader that the control is wrong, and why. */
function useInvalid(describedBy?: string) {
  const errorId = use(ErrorContext)
  return errorId ? { 'aria-invalid': true, 'aria-describedby': [describedBy, errorId].filter(Boolean).join(' ') } : {}
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(control, className)} {...rest} {...useInvalid(rest['aria-describedby'])} />
}

export function Select({ className, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(control, 'pr-8', className)} {...rest} {...useInvalid(rest['aria-describedby'])} />
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(control, 'min-h-20', className)} {...rest} {...useInvalid(rest['aria-describedby'])} />
}
