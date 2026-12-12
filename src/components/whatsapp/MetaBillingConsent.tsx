'use client'

// Método de pago en Meta: Meta le cobra cada plantilla (campañas y mensajes
// después de 24 h) a la cuenta de WhatsApp Business del cliente, no a iAnswer.
// La tarjeta solo se puede agregar en Meta; aquí se explica cómo y el cliente
// confirma que lo entendió (/api/campaigns/meta-billing).
//   * MetaBillingCards + MetaBillingCheck: paso del FirstStepsWizard.
//   * MetaBillingConsent: lo mismo en Campañas y en plantillas del chat, para
//     quien se saltó ese paso o subió a Pro después.

import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { CreditCard, ExternalLink, Loader2, Receipt } from 'lucide-react'
import CheckCard from '../CheckCard'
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

/** Los dos pasos (tarjeta en Meta y tarifa). compact: uno debajo del otro, para modales angostos. */
export function MetaBillingCards({ compact = false }: { compact?: boolean }) {
  const card = `rounded-2xl border-2 border-slate-100 flex flex-col ${compact ? 'p-5' : 'p-6'}`
  const icon = 'h-11 w-11 rounded-xl bg-(--ia-accent)/10 text-(--ia-accent) flex items-center justify-center mb-4'
  return (
    <div className={`grid grid-cols-1 gap-4 ${compact ? '' : 'md:grid-cols-2'}`}>
      <div className={card}>
        <span className={icon}><CreditCard size={20} /></span>
        <p className="text-[10px] font-bold text-(--ia-accent) uppercase tracking-widest">Paso 1</p>
        <p className="font-black text-slate-900 mt-1">Agrega tu tarjeta en Meta</p>
        <p className="text-sm text-slate-500 font-medium mt-1.5 flex-1">
          En Facturación de Meta elige tu cuenta de WhatsApp Business, configura país y moneda, y agrega una tarjeta.
          Sin esto, Meta acepta tus plantillas pero no las entrega.
        </p>
        <a
          href={META_BILLING_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-5 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border-2 border-transparent bg-(--ia-accent) text-white text-sm font-bold hover:brightness-110 transition"
        >
          Abrir Facturación de Meta <ExternalLink size={14} />
        </a>
      </div>

      <div className={card}>
        <span className={icon}><Receipt size={20} /></span>
        <p className="text-[10px] font-bold text-(--ia-accent) uppercase tracking-widest">Paso 2</p>
        <p className="font-black text-slate-900 mt-1">Revisa cuánto cuesta</p>
        <p className="mt-2 flex items-baseline gap-1.5 flex-wrap">
          <span className="text-3xl font-black text-slate-900 tracking-tight">{precioMarketing()}</span>
          <span className="text-sm text-slate-500 font-medium">MXN por mensaje de marketing en México</span>
        </p>
        <p className="text-sm text-slate-500 font-medium mt-1.5 flex-1">
          La tarifa la fija Meta y puede cambiar. Responder a tus clientes dentro de las 24 h no tiene costo.
        </p>
        <a
          href={META_PRICING_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-5 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border-2 border-slate-200 text-slate-700 text-sm font-bold hover:bg-slate-50 transition"
        >
          Ver tarifas de Meta <ExternalLink size={14} />
        </a>
      </div>
    </div>
  )
}

export function MetaBillingCheck({ checked, onChange, className }: { checked: boolean; onChange: (v: boolean) => void; className?: string }) {
  return (
    <CheckCard checked={checked} onChange={onChange} className={className}>
      Entiendo que la tarjeta la agrego en Meta solo para que Meta me cobre directamente los mensajes de marketing que envíe.
      iAnswer no cobra estos mensajes ni ve mis datos de pago.
    </CheckCard>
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
    <div className={compact ? '' : 'bg-white border border-slate-200 rounded-3xl shadow-sm p-6 sm:p-8 max-w-3xl'}>
      <h2 className={`${compact ? 'text-lg' : 'text-2xl'} font-black text-slate-900 tracking-tight`}>Antes de mandar plantillas</h2>
      <p className="text-sm text-slate-500 font-medium mt-1.5 mb-6">
        Meta cobra cada plantilla que envías (campañas y mensajes a clientes que no te han escrito en 24 h) directamente
        a tu cuenta de WhatsApp Business. Por eso la tarjeta se agrega en Meta, no en iAnswer.
      </p>

      <MetaBillingCards compact={compact} />
      <MetaBillingCheck className="mt-4" checked={checked} onChange={setChecked} />

      <button
        type="button"
        onClick={() => accept.mutate()}
        disabled={!checked || accept.isPending}
        className="mt-5 w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-(--ia-accent) text-white text-sm font-bold hover:brightness-110 transition disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {accept.isPending && <Loader2 size={15} className="animate-spin" />}
        Activar envío de plantillas
      </button>
    </div>
  )
}
