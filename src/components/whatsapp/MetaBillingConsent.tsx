'use client'

// Método de pago en Meta: Meta le cobra cada plantilla (campañas y mensajes
// después de 24 h) a la cuenta de WhatsApp Business del cliente, no a iAnswer.
// La tarjeta solo se puede agregar en Meta; aquí se explica cómo y el cliente
// confirma que lo entendió (/api/campaigns/meta-billing).
//   * MetaBillingSteps + MetaBillingCheckbox: paso del FirstStepsWizard.
//   * MetaBillingConsent: lo mismo en Campañas y en plantillas del chat, para
//     quien se saltó ese paso o subió a Pro después.

import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { CreditCard, ExternalLink, Loader2 } from 'lucide-react'
import { META_BILLING_URL, META_MARKETING_PRICE_MXN, META_PRICING_URL } from '../../lib/campaigns'

export async function saveMetaBillingAccepted(): Promise<void> {
  const res = await fetch('/api/campaigns/meta-billing', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accepted: true }),
  })
  const json = await res.json().catch(() => null)
  if (!json?.success) throw new Error(json?.error || 'No se pudo guardar la confirmación')
}

const precioMarketing = () =>
  META_MARKETING_PRICE_MXN.toLocaleString('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function MetaBillingSteps() {
  return (
    <ol className="space-y-3 text-sm text-slate-700">
      <li>
        <p className="font-bold text-slate-900">1. Agrega tu tarjeta en Meta</p>
        <p className="mt-0.5 text-slate-600">
          En Facturación de Meta elige tu cuenta de WhatsApp Business, configura país y moneda, y agrega una tarjeta.
          Sin esto, Meta rechaza los mensajes de marketing.
        </p>
        <a href={META_BILLING_URL} target="_blank" rel="noopener noreferrer" className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:underline">
          Abrir Facturación de Meta <ExternalLink size={13} />
        </a>
      </li>
      <li>
        <p className="font-bold text-slate-900">2. Revisa cuánto cuesta</p>
        <p className="mt-0.5 text-slate-600">
          Como referencia, en México Meta cobra {precioMarketing()} por cada mensaje de marketing. La tarifa la fija Meta y puede cambiar.
          Responder a tus clientes dentro de las 24 h no tiene costo.
        </p>
        <a href={META_PRICING_URL} target="_blank" rel="noopener noreferrer" className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:underline">
          Ver tarifas de Meta <ExternalLink size={13} />
        </a>
      </li>
    </ol>
  )
}

export function MetaBillingCheckbox({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer">
      <input
        type="checkbox"
        checked={checked}
        onChange={e => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 accent-slate-900"
      />
      <span className="text-sm text-slate-700 leading-relaxed">
        Entiendo que la tarjeta la agrego en Meta solo para que Meta me cobre directamente los mensajes de marketing que envíe.
        iAnswer no cobra estos mensajes ni ve mis datos de pago.
      </span>
    </label>
  )
}

export default function MetaBillingConsent({ onAccepted, compact = false }: { onAccepted: () => void; compact?: boolean }) {
  const [checked, setChecked] = useState(false)

  const accept = useMutation({
    mutationFn: saveMetaBillingAccepted,
    onSuccess: () => {
      toast.success('Listo, ya puedes mandar plantillas')
      onAccepted()
    },
    onError: (e: Error) => toast.error(e.message),
  })

  return (
    <div className={compact ? '' : 'bg-white border border-slate-200 rounded-2xl shadow-sm p-6 max-w-2xl'}>
      <div className="flex items-start gap-3">
        <span className="h-10 w-10 shrink-0 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
          <CreditCard size={18} />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-black text-slate-900">Antes de mandar plantillas</h2>
          <p className="text-sm text-slate-600 mt-1 leading-relaxed">
            Meta cobra cada plantilla que envías (campañas y mensajes a clientes que no te han escrito en 24 h)
            directamente a tu cuenta de WhatsApp Business. iAnswer no cobra estos mensajes.
          </p>
        </div>
      </div>

      <div className="mt-5"><MetaBillingSteps /></div>
      <div className="mt-5"><MetaBillingCheckbox checked={checked} onChange={setChecked} /></div>

      <button
        type="button"
        onClick={() => accept.mutate()}
        disabled={!checked || accept.isPending}
        className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {accept.isPending && <Loader2 size={15} className="animate-spin" />}
        Activar envío de plantillas
      </button>
    </div>
  )
}
