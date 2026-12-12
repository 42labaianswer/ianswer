'use client'

import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import {
  ArrowLeft, ArrowRight, Loader2, User, Phone, Mail, MapPin, AlertTriangle, CheckCircle2, Info, AlertCircle,
  CreditCard, ExternalLink, Receipt, Check
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { hasDashboardAccess } from '../lib/subscription'
import ConnectWhatsAppButton from './whatsapp/ConnectWhatsAppButton'
import AgendasTab from './AgendaTab'
import { saveMetaBillingAccepted } from './whatsapp/MetaBillingConsent'
import { META_BILLING_URL, META_MARKETING_PRICE_MXN, META_PRICING_URL } from '../lib/campaigns'
import { contactErrors, type ContactData, type ContactField } from '../lib/firstStepsValidation'
import { useCampaignsLocked } from '../hooks/useCampaignAccess'

// ============================================================================
// FirstStepsWizard — primeros pasos después de iniciar la prueba
// ----------------------------------------------------------------------------
// Se abre una sola vez, la primera vez que la cuenta entra al dashboard con la
// prueba activa. Pide lo mismo que /dashboard/settings y Conectividad:
//   1. Contacto y dirección (companies)
//   2. WhatsApp (Embedded Signup, el mismo botón de Conectividad)
//   3. Tarjeta en Meta, solo en planes con Campañas: Meta cobra los mensajes
//      de marketing a la cuenta de WhatsApp del cliente. La tarjeta se agrega
//      en Meta; aquí el cliente confirma que lo entendió.
//   4. Google Calendar (AgendasTab)
// Continuar se activa cuando el paso está completo; el de Google Calendar es
// opcional. "Salir" cierra el wizard en cualquier paso. Al terminar o al salir se llena
// companies.first_steps_completed_at (database/add_first_steps.sql) y no
// vuelve a salir. El paso actual se recuerda en el navegador para retomarlo si
// se recarga la página.
// ============================================================================

type Step = 'contact' | 'whatsapp' | 'meta_billing' | 'calendar'
const ALL_STEPS: Step[] = ['contact', 'whatsapp', 'meta_billing', 'calendar']

type CompanyRow = {
  id: string
  plan_slug: string | null
  subscription_status: string | null
  trial_ends_at: string | null
  onboarding_completed: boolean | null
  first_steps_completed_at: string | null
  doctor_name: string | null
  contact_phone: string | null
  contact_email: string | null
  address: string | null
  business_phone_id: string | null
  waba_display_phone: string | null
}

// Coexistencia: conectar un número que ya usa la app de WhatsApp Business sin
// dejar de usarla en el celular (igual que en Conectividad).
const COEXISTENCIA_ACTIVA = process.env.NEXT_PUBLIC_WA_COEXISTENCE === 'true'

const stepKey = (companyId: string) => `first-steps-step:${companyId}`

function readStoredStep(companyId: string, steps: Step[]): Step {
  try {
    const v = localStorage.getItem(stepKey(companyId)) as Step | null
    return v && steps.includes(v) ? v : steps[0]
  } catch {
    return steps[0]
  }
}

function storeStep(companyId: string, step: Step | null) {
  try {
    if (step === null) localStorage.removeItem(stepKey(companyId))
    else localStorage.setItem(stepKey(companyId), String(step))
  } catch { /* sin almacenamiento: se empieza en el primer paso */ }
}

export default function FirstStepsWizard() {
  const [closed, setClosed] = useState(false)

  const { data: company } = useQuery({
    queryKey: ['first-steps-company'],
    queryFn: async (): Promise<CompanyRow | null> => {
      // Al volver de Stripe el OnboardingWizard confirma la sesión y recarga;
      // este wizard espera a esa recarga.
      if (new URLSearchParams(window.location.search).has('checkout')) return null
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return null
      const { data: profile } = await supabase.from('profiles').select('company_id').eq('id', user.id).single()
      if (!profile?.company_id) return null
      const { data, error } = await supabase
        .from('companies')
        .select('id, plan_slug, subscription_status, trial_ends_at, onboarding_completed, first_steps_completed_at, doctor_name, contact_phone, contact_email, address, business_phone_id, waba_display_phone')
        .eq('id', profile.company_id)
        .single()
      // Sin la migración la columna no existe: el wizard simplemente no sale.
      if (error) return null
      return data as CompanyRow
    }
  })

  const shouldShow = !!company &&
    !closed &&
    !!company.onboarding_completed &&
    !company.first_steps_completed_at &&
    hasDashboardAccess({ status: company.subscription_status, trialEndsAt: company.trial_ends_at })

  if (!shouldShow || typeof window === 'undefined') return null
  return <FirstStepsDialog company={company} onDone={() => setClosed(true)} />
}

function FirstStepsDialog({ company, onDone }: { company: CompanyRow, onDone: () => void }) {
  const queryClient = useQueryClient()
  const campaignsLocked = useCampaignsLocked()
  const steps = ALL_STEPS.filter(s => s !== 'meta_billing' || !campaignsLocked)
  const [storedStep, setStep] = useState<Step>(() => readStoredStep(company.id, steps))
  const step = steps.includes(storedStep) ? storedStep : steps[0]
  const stepIndex = Math.max(0, steps.indexOf(step))
  const isLast = stepIndex === steps.length - 1
  const nextStep = steps[stepIndex + 1]
  const [metaBillingChecked, setMetaBillingChecked] = useState(false)
  const [whatsappWarningRead, setWhatsappWarningRead] = useState(false)
  const [contact, setContact] = useState<ContactData>({
    doctor_name: company.doctor_name || '',
    contact_phone: company.contact_phone || '',
    contact_email: company.contact_email || '',
    address: company.address || ''
  })
  // Un campo muestra si está bien o mal hasta que se sale de él (o ya traía dato).
  const [touched, setTouched] = useState<Record<ContactField, boolean>>({
    doctor_name: !!company.doctor_name,
    contact_phone: !!company.contact_phone,
    contact_email: !!company.contact_email,
    address: !!company.address,
  })
  const errors = contactErrors(contact)
  const contactValid = Object.values(errors).every(e => e === null)
  const touch = (f: ContactField) => setTouched(t => (t[f] ? t : { ...t, [f]: true }))
  const fieldProps = (f: ContactField) => ({
    value: contact[f],
    onChange: (v: string) => setContact(c => ({ ...c, [f]: v })),
    onBlur: () => touch(f),
    error: touched[f] ? errors[f] : null,
    valid: touched[f] && errors[f] === null,
  })
  const [isSaving, setIsSaving] = useState(false)
  const companyId = company.id
  const planSlug = company.plan_slug || 'start'

  const goTo = (next: Step) => {
    setStep(next)
    storeStep(companyId, next)
  }

  const finish = async (exitedEarly = false) => {
    setIsSaving(true)
    const { error } = await supabase
      .from('companies')
      .update({ first_steps_completed_at: new Date().toISOString() })
      .eq('id', companyId)
    setIsSaving(false)
    if (error) {
      toast.error('No se pudo guardar. Intenta de nuevo.')
      return
    }
    storeStep(companyId, null)
    if (exitedEarly) {
      toast('Puedes completar lo que falte en Configuración y Conectividad.', { icon: <Info size={16} className="text-sky-300 shrink-0" />, duration: 6000 })
    }
    onDone()
    queryClient.invalidateQueries({ queryKey: ['first-steps-company'] })
  }

  const saveContact = async () => {
    const changed = (Object.keys(contact) as (keyof typeof contact)[])
      .some(k => contact[k].trim() !== (company[k] || ''))
    if (!changed) return true
    setIsSaving(true)
    const { error } = await supabase
      .from('companies')
      .update({
        doctor_name: contact.doctor_name.trim(),
        contact_phone: contact.contact_phone.trim(),
        contact_email: contact.contact_email.trim(),
        address: contact.address.trim()
      })
      .eq('id', companyId)
    setIsSaving(false)
    if (error) {
      toast.error(`Error al guardar: ${error.message}`)
      return false
    }
    queryClient.invalidateQueries({ queryKey: ['companyProfile', companyId] })
    return true
  }

  const saveMetaBilling = async () => {
    setIsSaving(true)
    try {
      await saveMetaBillingAccepted()
      return true
    } catch (e) {
      toast.error((e as Error).message)
      return false
    } finally {
      setIsSaving(false)
    }
  }

  const stepComplete =
    step === 'contact' ? contactValid :
    step === 'whatsapp' ? !!company.business_phone_id :
    step === 'meta_billing' ? metaBillingChecked :
    true

  const handleContinue = async () => {
    if (!stepComplete) return
    if (step === 'contact' && !(await saveContact())) return
    if (step === 'meta_billing' && !(await saveMetaBilling())) return
    if (isLast) return finish()
    goTo(nextStep)
  }

  const handleWhatsAppConnected = async () => {
    toast.success('WhatsApp conectado')
    await queryClient.invalidateQueries({ queryKey: ['first-steps-company'] })
    goTo(nextStep)
  }


  return createPortal(
    <div
      className="fixed inset-0 bg-slate-950/80 backdrop-blur-xl flex items-center justify-center p-4 sm:p-6"
      style={{ zIndex: 99998 }}
    >
      <div className="bg-white rounded-[2rem] shadow-2xl shadow-slate-900/30 max-w-4xl w-full overflow-hidden flex flex-col max-h-[95vh]">

        <div className="px-8 pt-8 pb-4 border-b border-slate-100">
          <div className="flex items-center justify-between gap-4 mb-6">
            <div>
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Primeros pasos</p>
              <p className="text-lg font-black text-slate-900 tracking-tight">Deja listo tu asistente</p>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-slate-500 bg-slate-100 px-3 py-1.5 rounded-full whitespace-nowrap">
                Paso {stepIndex + 1} de {steps.length}
              </span>
              <button
                type="button"
                onClick={() => finish(true)}
                disabled={isSaving}
                className="text-xs font-bold text-[#5B2BE8] underline hover:text-[#4A22C4] disabled:opacity-60 whitespace-nowrap"
              >
                Salir
              </button>
            </div>
          </div>
          <div className="flex gap-2">
            {steps.map((n, i) => (
              <div key={n} className={`flex-1 h-1.5 rounded-full transition-all duration-500 ${i <= stepIndex ? 'bg-slate-900' : 'bg-slate-200'}`} />
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-8 py-8">

          {step === 'contact' && (
            <>
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mb-2">¿Cómo te contactan tus clientes?</h2>
              <p className="text-sm text-slate-500 font-medium mb-8">
                Tu asistente usa estos datos cuando un cliente pregunta por teléfono, correo o dirección. Puedes cambiarlos después en Configuración.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-5 gap-y-4 max-w-3xl">
                <WizardInput icon={User} label="Contacto principal" placeholder="Nombre de la persona responsable" autoComplete="name" {...fieldProps('doctor_name')} />
                <WizardInput icon={Phone} label="Teléfono público" type="tel" placeholder="Ej. +52 999 123 4567" autoComplete="tel" {...fieldProps('contact_phone')} />
                <WizardInput icon={Mail} label="Correo de contacto" type="email" placeholder="contacto@tunegocio.com" autoComplete="email" {...fieldProps('contact_email')} />
                <WizardInput icon={MapPin} label="Dirección principal" placeholder="Calle, número, colonia y ciudad" autoComplete="street-address" {...fieldProps('address')} />
              </div>
            </>
          )}

          {step === 'whatsapp' && (
            <>
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mb-2">Conecta tu WhatsApp</h2>
              <p className="text-sm text-slate-500 font-medium mb-6">
                Es el número donde tu asistente va a contestar. Se abre una ventana oficial de Meta para elegir tu cuenta y tu número.
              </p>
              {company.business_phone_id ? (
                <div className="flex items-center gap-3 p-5 rounded-2xl border-2 border-emerald-200 bg-emerald-50 max-w-xl">
                  <CheckCircle2 size={22} className="text-emerald-600 shrink-0" />
                  <div>
                    <p className="font-black text-slate-900">WhatsApp conectado</p>
                    <p className="text-sm text-slate-600 font-medium">{company.waba_display_phone || 'Número conectado'}</p>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex gap-3 p-5 rounded-2xl border border-amber-200 bg-amber-50">
                    <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                    <div className="text-sm text-amber-900 font-medium space-y-1">
                      <p className="font-bold">Antes de conectar, lee esto</p>
                      {COEXISTENCIA_ACTIVA ? (
                        <>
                          <p>Si tu número está en la app de <b>WhatsApp Business</b>, usa &quot;Conservar mi WhatsApp Business&quot;: sigues contestando desde tu celular y no pierdes tus chats.</p>
                          <p>Si está en WhatsApp normal (el personal), primero pásalo a WhatsApp Business o usa un número nuevo solo para el negocio.</p>
                        </>
                      ) : (
                        <p>Si el número ya tiene WhatsApp en un celular, hay que eliminar esa cuenta (WhatsApp → Ajustes → Cuenta → Eliminar cuenta) y se pierden sus chats y grupos. Exporta antes los chats importantes, o usa un número nuevo solo para el negocio.</p>
                      )}
                    </div>
                  </div>

                  <WizardCheck checked={whatsappWarningRead} onChange={setWhatsappWarningRead}>
                    Leí el aviso y entiendo cómo conectar mi número.
                  </WizardCheck>

                  <div className={`pt-2 grid grid-cols-1 gap-3 ${COEXISTENCIA_ACTIVA ? 'md:grid-cols-2' : ''}`}>
                    <ConnectWhatsAppButton
                      variant="primary"
                      className="[&>button]:w-full! [&>button]:h-full! [&>button]:whitespace-nowrap [&>button]:px-4! [&_svg]:shrink-0"
                      disabled={!whatsappWarningRead}
                      onSuccess={handleWhatsAppConnected}
                      onError={(msg) => toast.error(msg)}
                    />
                    {COEXISTENCIA_ACTIVA && (
                      <ConnectWhatsAppButton
                        variant="secondary"
                        coexistence
                        className="[&>button]:w-full! [&>button]:h-full! [&>button]:whitespace-nowrap [&>button]:px-4! [&_svg]:shrink-0"
                        disabled={!whatsappWarningRead}
                        label="Conservar mi WhatsApp Business"
                        onSuccess={handleWhatsAppConnected}
                        onError={(msg) => toast.error(msg)}
                      />
                    )}
                  </div>
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={() => goTo(nextStep)}
                      className="px-6 py-2.5 rounded-xl text-sm font-bold text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                    >
                      Por ahora no
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {step === 'meta_billing' && (
            <>
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mb-2">Tarjeta para tus campañas</h2>
              <p className="text-sm text-slate-500 font-medium mb-8 max-w-3xl">
                Meta cobra cada mensaje de marketing (campañas y mensajes a clientes que no te han escrito en 24 h) directamente
                a tu cuenta de WhatsApp Business. Por eso la tarjeta se agrega en Meta, no en iAnswer.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-2xl border-2 border-slate-100 p-6 flex flex-col">
                  <span className="h-11 w-11 rounded-xl bg-(--ia-accent)/10 text-(--ia-accent) flex items-center justify-center mb-4">
                    <CreditCard size={20} />
                  </span>
                  <p className="text-[10px] font-bold text-(--ia-accent) uppercase tracking-widest">Paso 1</p>
                  <p className="font-black text-slate-900 mt-1">Agrega tu tarjeta en Meta</p>
                  <p className="text-sm text-slate-500 font-medium mt-1.5 flex-1">
                    En Facturación de Meta elige tu cuenta de WhatsApp Business, configura país y moneda, y agrega una tarjeta.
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

                <div className="rounded-2xl border-2 border-slate-100 p-6 flex flex-col">
                  <span className="h-11 w-11 rounded-xl bg-(--ia-accent)/10 text-(--ia-accent) flex items-center justify-center mb-4">
                    <Receipt size={20} />
                  </span>
                  <p className="text-[10px] font-bold text-(--ia-accent) uppercase tracking-widest">Paso 2</p>
                  <p className="font-black text-slate-900 mt-1">Revisa cuánto cuesta</p>
                  <p className="mt-2 flex items-baseline gap-1.5">
                    <span className="text-3xl font-black text-slate-900 tracking-tight">
                      {META_MARKETING_PRICE_MXN.toLocaleString('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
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

              <WizardCheck className="mt-4" checked={metaBillingChecked} onChange={setMetaBillingChecked}>
                Entiendo que la tarjeta la agrego en Meta solo para que Meta me cobre directamente los mensajes de marketing que envíe.
                iAnswer no cobra estos mensajes ni ve mis datos de pago.
              </WizardCheck>
            </>
          )}

          {step === 'calendar' && (
            <>
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mb-2">Agenda con Google Calendar</h2>
              <p className="text-sm text-slate-500 font-medium mb-6">Opcional: para que tu asistente agende citas directo en tu calendario.</p>
              <AgendasTab companyId={companyId} planSlug={planSlug} />
            </>
          )}
        </div>

        <div className="px-8 py-5 border-t border-slate-100 flex items-center justify-between bg-slate-50">
          <button
            type="button"
            onClick={() => goTo(steps[stepIndex - 1])}
            disabled={stepIndex === 0 || isSaving}
            className="px-4 py-2.5 text-sm font-bold text-slate-600 hover:text-slate-900 disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-2"
          >
            <ArrowLeft size={16} /> Anterior
          </button>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleContinue}
              disabled={isSaving || !stepComplete}
              title={!stepComplete ? STEP_PENDING[step] : undefined}
              className="px-6 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl flex items-center gap-2 text-sm disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isSaving ? <Loader2 size={16} className="animate-spin" /> : null}
              {isLast ? 'Terminar' : 'Continuar'}
              {!isSaving && !isLast && <ArrowRight size={16} />}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}

const STEP_PENDING: Record<Step, string> = {
  contact: 'Completa tus datos de contacto para continuar.',
  whatsapp: 'Conecta tu WhatsApp para continuar.',
  meta_billing: 'Marca la casilla para continuar.',
  calendar: '',
}

function WizardInput({
  icon: Icon, label, value, onChange, onBlur, error, valid, type = 'text', placeholder, autoComplete,
}: {
  icon: LucideIcon
  label: string
  value: string
  onChange: (v: string) => void
  onBlur: () => void
  error: string | null
  valid: boolean
  type?: string
  placeholder?: string
  autoComplete?: string
}) {
  const id = `first-steps-${label.toLowerCase().replace(/\s+/g, '-')}`
  const border = error
    ? 'border-rose-400 focus:border-rose-500'
    : valid
      ? 'border-(--ia-accent)'
      : 'border-slate-200 focus:border-(--ia-accent)'
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="text-sm font-bold text-slate-700 flex items-center gap-2">
        <Icon size={14} className={error ? 'text-rose-500' : valid ? 'text-(--ia-accent)' : 'text-slate-400'} /> {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={type}
          value={value}
          onChange={e => onChange(e.target.value)}
          onBlur={onBlur}
          placeholder={placeholder}
          autoComplete={autoComplete}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`w-full pl-4 pr-10 py-3 bg-white border-2 rounded-xl outline-none text-sm font-medium text-slate-900 transition-colors ${border}`}
        />
        {valid && <CheckCircle2 size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-(--ia-accent)" />}
        {error && <AlertCircle size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-rose-500" />}
      </div>
      {error && <p id={`${id}-error`} className="text-xs font-semibold text-rose-600">{error}</p>}
    </div>
  )
}

function WizardCheck({ checked, onChange, children, className = '' }: {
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
