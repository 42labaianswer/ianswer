// Estado visual de un campo de formulario (mismo patrón que el
// FirstStepsWizard): borde índigo al enfocarlo, índigo si ya está bien y rojo
// con el motivo si no. El estado se muestra hasta que el campo se tocó.

import { AlertCircle } from 'lucide-react'

export function fieldBorderClass(error: string | null | undefined, valid: boolean): string {
  if (error) return 'border-2 border-rose-400 focus:border-rose-500'
  if (valid) return 'border-2 border-(--ia-accent)'
  return 'border-2 border-slate-200 focus:border-(--ia-accent)'
}

export function FieldError({ id, error }: { id?: string; error: string | null | undefined }) {
  if (!error) return null
  return (
    <p id={id} className="mt-1.5 text-xs font-semibold text-rose-600 flex items-start gap-1.5">
      <AlertCircle size={13} className="shrink-0 mt-px" /> {error}
    </p>
  )
}
