'use client'

// Casilla grande con borde: se marca toda la tarjeta y se pinta con el color
// de la industria. La usan el FirstStepsWizard y la confirmación de Meta.

import type { ReactNode } from 'react'
import { Check } from 'lucide-react'

export default function CheckCard({ checked, onChange, children, className = '' }: {
  checked: boolean
  onChange: (v: boolean) => void
  children: ReactNode
  className?: string
}) {
  return (
    <label
      className={`flex items-start gap-3 p-5 rounded-2xl border-2 cursor-pointer transition-colors ${
        checked ? 'border-(--ia-accent) bg-(--ia-accent)/5' : 'border-slate-200 hover:border-slate-300'
      } ${className}`}
    >
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} className="sr-only peer" />
      <span
        aria-hidden
        className={`mt-0.5 h-5 w-5 shrink-0 rounded-md border-2 flex items-center justify-center transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-(--ia-accent)/40 ${
          checked ? 'bg-(--ia-accent) border-(--ia-accent) text-white' : 'border-slate-300 bg-white'
        }`}
      >
        {checked && <Check size={14} strokeWidth={3} />}
      </span>
      <span className="text-sm text-slate-700 font-medium leading-relaxed">{children}</span>
    </label>
  )
}
