'use client'

// ============================================================================
// src/app/dashboard/campaigns/page.tsx
// ----------------------------------------------------------------------------
// Campañas de publicidad por WhatsApp: elegir una plantilla de marketing
// aprobada, llenar sus variables, filtrar destinatarios y enviar. Meta cobra
// cada mensaje al cliente; iAnswer solo pone un límite mensual de envíos, que
// se valida en /api/campaigns.
// ============================================================================

import { useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import toast from 'react-hot-toast'
import {
  Megaphone, Send, Users, Loader2, AlertCircle,
  FileText, RefreshCw, Image as ImageIcon, Plug, Lock,
} from 'lucide-react'
import CampaignHistory, { CAMPAIGN_HISTORY_KEY } from '../../../components/campaigns/CampaignHistory'
import HeaderMediaInput from '../../../components/whatsapp/HeaderMediaInput'
import { FieldError, fieldBorderClass } from '../../../components/FormFieldState'
import MetaBillingConsent from '../../../components/whatsapp/MetaBillingConsent'
import PageHeader from '../../../components/PageHeader'
import { useCampaignsLocked } from '../../../hooks/useCampaignAccess'
import { useIsAdmin } from '../../../hooks/useIsAdmin'
import IAnswerLoader from '../../../components/IAnswerLoader'
import { useWorkspace } from '../../../components/WorkspaceContext'
import {
  CAMPAIGN_STAGES, campaignNameError, fillVars, templateFieldErrors, templateParamsError, whatsappManagerTemplatesUrl,
  type CampaignTemplate, type TemplateParams,
} from '../../../lib/campaigns'

interface Usage { used: number; limit: number; remaining: number; period_end?: string }
interface Tag { id: string; name: string; color: string }
const MEDIA_LABEL: Record<string, string> = { IMAGE: 'imagen', VIDEO: 'video', DOCUMENT: 'documento' }

interface Overview {
  usage: Usage
  tags: Tag[]
  whatsapp_connected: boolean
  waba_id: string | null
  meta_billing_accepted?: boolean
}
interface SendResult { sent: number; failed: number; first_error: string | null; usage: Usage }

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', headers: { 'Content-Type': 'application/json' }, ...init })
  const json = await res.json().catch(() => null)
  if (!json?.success) throw new Error(json?.error || 'No se pudo completar la solicitud')
  return json as T
}

const templateKey = (t: { name: string; language: string }) => `${t.name}::${t.language}`

export default function CampaignsPage() {
  const locked = useCampaignsLocked()
  const isAdmin = useIsAdmin()

  if (locked && isAdmin !== true) return <CampaignsLocked />
  return (
    <>
      {locked && (
        <div className="-mx-4 md:-mx-8 -mt-4 md:-mt-6 px-4 md:px-8 py-2.5 bg-amber-50 border-b border-amber-200 flex items-center gap-2 text-xs font-bold text-amber-900">
          <Lock size={14} className="text-amber-700 shrink-0" />
          El plan de esta cuenta no incluye Campañas. La ves porque eres admin.
        </div>
      )}
      <div className={locked ? 'pt-4 md:pt-6' : ''}>
        <CampaignsContent />
      </div>
    </>
  )
}

// Campañas viene en el plan Pro (quien todavía tiene saldo de un paquete
// comprado antes también entra, hasta que se le acabe o venza).
function CampaignsLocked() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl shadow-sm p-8 text-center animate-rise-in motion-reduce:animate-none">
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-(--ia-accent)/10 text-(--ia-accent) mb-4">
          <Megaphone size={22} />
        </span>
        <h1 className="text-xl font-black text-slate-900 tracking-tight">Campañas viene en el plan Pro</h1>
        <p className="text-sm text-slate-500 font-medium leading-relaxed mt-2">
          Manda promociones a tus contactos por WhatsApp. Meta cobra cada mensaje directamente a tu cuenta de WhatsApp Business.
        </p>
        <div className="mt-6">
          <Link
            href="/dashboard/plans"
            className="inline-flex w-full items-center justify-center gap-2 px-6 py-3 rounded-xl bg-(--ia-accent) text-white text-sm font-bold hover:brightness-110 transition"
          >
            Ver planes
          </Link>
        </div>
      </div>
    </div>
  )
}

function CampaignsContent() {
  const funnels = useWorkspace(s => s.funnels)

  const qc = useQueryClient()

  const [name, setName] = useState('')
  const [selectedKey, setSelectedKey] = useState('')
  const [params, setParams] = useState<TemplateParams>({})
  const [tagIds, setTagIds] = useState<string[]>([])
  const [stages, setStages] = useState<string[]>([])
  const [confirming, setConfirming] = useState(false)
  // Campos que ya se tocaron: solo esos muestran si están bien o mal.
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const touch = (key: string) => setTouched(t => (t[key] ? t : { ...t, [key]: true }))

  const overviewQuery = useQuery({
    queryKey: ['campaigns-overview'],
    queryFn: () => apiJson<Overview>('/api/campaigns'),
  })
  const whatsappConnected = overviewQuery.data?.whatsapp_connected ?? false
  const managerUrl = whatsappManagerTemplatesUrl(overviewQuery.data?.waba_id)

  const templatesQuery = useQuery({
    queryKey: ['campaign-templates'],
    queryFn: async () => (await apiJson<{ templates: CampaignTemplate[] }>('/api/campaigns/templates')).templates,
    enabled: whatsappConnected,
    retry: false,
  })
  const templates = templatesQuery.data ?? []

  const audienceQuery = useQuery({
    queryKey: ['campaign-audience', tagIds, stages],
    queryFn: () => apiJson<{ recipients: number; usage: Usage }>('/api/campaigns', {
      method: 'POST',
      body: JSON.stringify({ dry_run: true, audience: { tag_ids: tagIds, stages } }),
    }),
    enabled: overviewQuery.isSuccess,
    placeholderData: keepPreviousData,
  })
  const recipients = audienceQuery.data?.recipients ?? null
  const counting = audienceQuery.isFetching
  const usage = audienceQuery.data?.usage ?? overviewQuery.data?.usage ?? null

  const template = templates.find(t => templateKey(t) === selectedKey) ?? null

  const sendMutation = useMutation({
    mutationFn: () => apiJson<SendResult>('/api/campaigns', {
      method: 'POST',
      body: JSON.stringify({
        name: name.trim(),
        template_name: template!.name,
        template_language: template!.language,
        params,
        audience: { tag_ids: tagIds, stages },
      }),
    }),
    onSuccess: result => {
      if (result.sent > 0 && result.failed === 0) {
        toast.success(`Campaña enviada a ${result.sent} ${result.sent === 1 ? 'contacto' : 'contactos'}`)
      } else if (result.sent > 0) {
        toast.success(`Enviada a ${result.sent}. ${result.failed} no se pudieron enviar y no cuentan en tu límite.`)
      } else {
        toast.error(`Meta no aceptó ningún envío${result.first_error ? `: ${result.first_error}` : ''}`)
      }
      setName('')
      setParams({})
      setSelectedKey('')
      setConfirming(false)
      setTouched({})
      void qc.invalidateQueries({ queryKey: ['campaigns-overview'] })
      void qc.invalidateQueries({ queryKey: [CAMPAIGN_HISTORY_KEY] })
      void qc.invalidateQueries({ queryKey: ['campaign-audience'] })
    },
    onError: (e: Error) => toast.error(e.message),
  })
  const sending = sendMutation.isPending

  const selectTemplate = (key: string) => {
    setSelectedKey(key)
    setParams({})
    setConfirming(false)
    setTouched(t => ({ name: !!t.name, template: true }))
  }

  const setVar = (part: 'header' | 'body', key: string, value: string) =>
    setParams(p => ({ ...p, [part]: { ...(p[part] ?? {}), [key]: value } }))

  const toggle = (list: string[], value: string) =>
    list.includes(value) ? list.filter(v => v !== value) : [...list, value]

  const remaining = usage?.remaining ?? 0
  const overLimit = recipients !== null && recipients > remaining
  const paramsError = template ? templateParamsError(template, params) : 'Elige una plantilla'
  const nameError = campaignNameError(name)
  // Sin plantillas no hay nada que elegir: el aviso sale sin esperar a que se toque.
  const noTemplates = !templatesQuery.isFetching && !templatesQuery.error && templates.length === 0
  const templateError = noTemplates
    ? (whatsappConnected ? 'No tienes plantillas de Meta.' : 'Conecta tu WhatsApp para ver tus plantillas.')
    : template ? null : 'Elige una plantilla.'
  const fieldErrors = template ? templateFieldErrors(template, params) : null
  /** Error y "bien" de un campo, ya filtrados por si se tocó. */
  const fieldState = (key: string, error: string | null) => {
    const shown = touched[key] || (key === 'template' && noTemplates)
    return { error: shown ? error : null, valid: !!shown && error === null }
  }

  const blocker =
    !whatsappConnected ? 'Conecta WhatsApp para mandar campañas' :
    usage && usage.limit === 0 ? 'Las campañas vienen en el plan Pro' :
    nameError ? nameError :
    paramsError ? paramsError :
    recipients === 0 ? 'No hay contactos que cumplan el filtro' :
    overLimit ? `Esta campaña necesita ${recipients} mensajes y te quedan ${remaining} en este periodo` :
    null

  const preview = template
    ? {
        header: template.headerText ? fillVars(template.headerText, params.header) : null,
        body: fillVars(template.bodyText, params.body),
      }
    : null

  const send = () => { if (template) sendMutation.mutate() }

  if (overviewQuery.isLoading) {
    return (
      <div className="h-[calc(100vh-120px)] flex items-center justify-center">
        <IAnswerLoader size={40} label="Cargando campañas..." />
      </div>
    )
  }
  if (overviewQuery.isError) {
    return (
      <div className="pb-20">
        <PageHeader title="Campañas" />
        <p className="text-sm text-rose-600 flex items-center gap-1.5"><AlertCircle size={16} /> {overviewQuery.error.message}</p>
      </div>
    )
  }

  const tags = overviewQuery.data?.tags ?? []
  const templatesLoading = templatesQuery.isFetching
  const templatesError = templatesQuery.error?.message ?? null
  const loadTemplates = () => { void templatesQuery.refetch() }

  const pct = usage && usage.limit > 0 ? Math.min(100, Math.round((usage.used / usage.limit) * 100)) : 0

  if (whatsappConnected && overviewQuery.data?.meta_billing_accepted === false) {
    return (
      <div className="pb-20">
        <PageHeader title="Campañas" />
        <MetaBillingConsent onAccepted={() => void qc.invalidateQueries({ queryKey: ['campaigns-overview'] })} />
      </div>
    )
  }

  return (
    <div className="pb-20">
      <PageHeader
        title="Campañas"
      />

      {/* ─── Uso del periodo ─── */}
      <div className="mb-6 bg-white border border-slate-200 rounded-2xl p-5">
        <div className="flex items-center justify-between gap-4 mb-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Megaphone size={18} />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">Envíos de este periodo</p>
              <p className="text-xs text-slate-500">
                {usage?.period_end
                  ? `Se reinicia el ${new Date(usage.period_end).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })}`
                  : 'Se reinicia cada mes en tu fecha de corte'}
              </p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-2xl font-black text-slate-900">{(usage?.used ?? 0).toLocaleString('es-MX')}</p>
            <p className="text-xs text-slate-500">de {(usage?.limit ?? 0).toLocaleString('es-MX')} al mes</p>
          </div>
        </div>
        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
          <div className={`h-full rounded-full ${pct >= 90 ? 'bg-rose-500' : 'bg-indigo-500'}`} style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-3 text-[11px] text-slate-500">
          Meta cobra cada mensaje directamente a tu cuenta de WhatsApp Business. El límite mensual cuida la calidad de tu número.
        </p>
        {usage && usage.limit > 0 && usage.remaining === 0 && (
          <p className="mt-3 rounded-xl bg-indigo-50 border border-indigo-100 p-3 text-xs text-indigo-900">
            Llegaste al límite de envíos de este periodo. Podrás mandar más campañas cuando se reinicie.
          </p>
        )}
      </div>

      {!whatsappConnected && (
        <div className="mb-6 bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3">
          <Plug size={18} className="text-amber-700 shrink-0 mt-0.5" />
          <p className="text-sm text-amber-900">
            WhatsApp no está conectado. <Link href="/dashboard/connectivity" className="font-bold underline">Conéctalo en Conectividad</Link> para mandar campañas.
          </p>
        </div>
      )}

      <div className="grid lg:grid-cols-[1fr_340px] gap-6 mb-10">
        {/* ─── Formulario ─── */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-6">
          <div>
            <label htmlFor="campaign-name" className="block text-xs font-bold text-slate-700 mb-1.5">Nombre de la campaña</label>
            <input
              id="campaign-name"
              value={name}
              onChange={e => setName(e.target.value)}
              onBlur={() => touch('name')}
              maxLength={120}
              aria-invalid={!!fieldState('name', nameError).error}
              className={`w-full px-3 py-2 text-sm rounded-xl outline-none transition-colors ${fieldBorderClass(fieldState('name', nameError).error, fieldState('name', nameError).valid)}`}
            />
            <FieldError error={fieldState('name', nameError).error} />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="campaign-template" className="block text-xs font-bold text-slate-700">Plantilla de marketing</label>
              {whatsappConnected && (
                <button
                  type="button"
                  onClick={loadTemplates}
                  disabled={templatesLoading}
                  className="text-xs font-bold text-indigo-600 hover:underline flex items-center gap-1 disabled:opacity-50"
                >
                  <RefreshCw size={12} className={templatesLoading ? 'animate-spin' : ''} /> Actualizar
                </button>
              )}
            </div>
            {templatesError ? (
              <p className="text-xs text-rose-600 flex items-center gap-1.5"><AlertCircle size={14} /> {templatesError}</p>
            ) : templatesLoading ? (
              <p className="text-xs text-slate-500 flex items-center gap-1.5"><Loader2 size={14} className="animate-spin" /> Cargando plantillas de Meta…</p>
            ) : (
              <select
                id="campaign-template"
                value={selectedKey}
                onChange={e => selectTemplate(e.target.value)}
                onBlur={() => touch('template')}
                disabled={!whatsappConnected || templates.length === 0}
                aria-invalid={!!fieldState('template', templateError).error}
                className={`w-full px-3 py-2 text-sm rounded-xl bg-white outline-none transition-colors disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed ${fieldBorderClass(fieldState('template', templateError).error, fieldState('template', templateError).valid)}`}
              >
                <option value="">{templates.length === 0 ? 'Sin plantillas' : 'Elige una plantilla'}</option>
                {templates.map(t => (
                  <option key={templateKey(t)} value={templateKey(t)} disabled={!!t.unsupported}>
                    {t.name} ({t.language}){t.unsupported ? ` · ${t.unsupported}` : ''}
                  </option>
                ))}
              </select>
            )}
            <FieldError error={fieldState('template', templateError).error} />
            {!templatesError && !templatesLoading && (noTemplates && whatsappConnected ? (
              <p className="mt-1.5 text-xs text-slate-500">
                Créalas en{' '}
                <a
                  href={managerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-indigo-600 hover:underline"
                >
                  WhatsApp Manager de Meta
                </a>
                {' '}con la categoría Marketing y espera a que las aprueben.
              </p>
            ) : (
              <p className="mt-1.5 text-xs text-slate-500">
                Las plantillas se crean y aprueban en{' '}
                <a
                  href={managerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-indigo-600 hover:underline"
                >
                  WhatsApp Manager de Meta
                </a>
                {whatsappConnected ? ', con la categoría Marketing.' : ', después de conectar tu número.'}
              </p>
            ))}
          </div>

          {template && (template.headerFormat && MEDIA_LABEL[template.headerFormat] || template.headerVars.length > 0 || template.bodyVars.length > 0) && (
            <div className="space-y-3">
              <p className="text-xs font-bold text-slate-700">Contenido</p>
              {template.headerFormat && MEDIA_LABEL[template.headerFormat] && (
                <HeaderMediaInput
                  key={selectedKey}
                  format={template.headerFormat as 'IMAGE' | 'VIDEO' | 'DOCUMENT'}
                  url={params.header_media_url ?? ''}
                  onChange={url => { setParams(p => ({ ...p, header_media_url: url })); if (url) touch('media') }}
                  onBlur={() => touch('media')}
                  {...fieldState('media', fieldErrors?.media ?? null)}
                />
              )}
              {template.headerVars.map(v => (
                <VarInput key={`h-${v}`} label={`Encabezado {{${v}}}`} value={params.header?.[v] ?? ''} onChange={val => setVar('header', v, val)} onBlur={() => touch(`h:${v}`)} {...fieldState(`h:${v}`, fieldErrors?.header[v] ?? null)} />
              ))}
              {template.bodyVars.map(v => (
                <VarInput key={`b-${v}`} label={`Mensaje {{${v}}}`} value={params.body?.[v] ?? ''} onChange={val => setVar('body', v, val)} onBlur={() => touch(`b:${v}`)} {...fieldState(`b:${v}`, fieldErrors?.body[v] ?? null)} />
              ))}
              <p className="text-[11px] text-slate-500">Estos valores son los mismos para todos los destinatarios.</p>
            </div>
          )}

          <div>
            <p className="text-xs font-bold text-slate-700 mb-1">Destinatarios</p>
            <p className="text-[11px] text-slate-500 mb-3">Sin filtros se manda a todos tus contactos de WhatsApp que no se dieron de baja.</p>

            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">Etapa</p>
            <div className="flex flex-wrap gap-2 mb-4">
              {CAMPAIGN_STAGES.map(s => (
                <Chip key={s} active={stages.includes(s)} onClick={() => setStages(prev => toggle(prev, s))}>
                  {funnels?.[s] || s}
                </Chip>
              ))}
            </div>

            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">Etiquetas</p>
            {tags.length === 0 ? (
              <p className="text-xs text-slate-500">No tienes etiquetas. <Link href="/dashboard/tags" className="font-bold text-indigo-600 hover:underline">Crear etiquetas</Link></p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {tags.map(t => (
                  <Chip key={t.id} active={tagIds.includes(t.id)} color={t.color} onClick={() => setTagIds(prev => toggle(prev, t.id))}>
                    {t.name}
                  </Chip>
                ))}
              </div>
            )}

            <div className="mt-4 flex items-center gap-2 text-sm text-slate-700">
              <Users size={16} className="text-slate-400" />
              {counting || recipients === null
                ? <span className="flex items-center gap-1.5 text-slate-500"><Loader2 size={14} className="animate-spin" /> Contando…</span>
                : <span><strong>{recipients}</strong> {recipients === 1 ? 'contacto recibirá' : 'contactos recibirán'} la campaña</span>}
            </div>
            {recipients === 0 && !counting && (
              <p className="mt-2 text-xs font-semibold text-rose-600 flex items-start gap-1.5">
                <AlertCircle size={14} className="shrink-0 mt-px" />
                Ningún contacto cumple estos filtros. Quita alguno para llegar a más contactos.
              </p>
            )}
            {overLimit && !counting && (
              <p className="mt-2 text-xs text-rose-600 flex items-start gap-1.5">
                <AlertCircle size={14} className="shrink-0 mt-px" />
                Te quedan {remaining} mensajes en este periodo. Usa filtros para llegar a menos contactos o cambia de plan.
              </p>
            )}
          </div>

          <div className="pt-4 border-t border-slate-100">
            {confirming ? (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm text-slate-700 flex-1 min-w-[200px]">
                  Se mandará <strong>{template?.name}</strong> a <strong>{recipients}</strong> contactos. No se puede deshacer.
                </p>
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  disabled={sending}
                  className="px-4 py-2 text-sm font-bold text-slate-600 rounded-xl hover:bg-slate-100 disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={send}
                  disabled={sending || !!blocker}
                  className="px-4 py-2 text-sm font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2"
                >
                  {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                  {sending ? 'Enviando…' : 'Confirmar envío'}
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setConfirming(true)}
                  disabled={!!blocker || counting}
                  title={blocker ?? undefined}
                  className="ml-auto px-4 py-2 text-sm font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2"
                >
                  <Send size={16} /> Enviar campaña
                </button>
              </div>
            )}
          </div>
        </div>

        {/* ─── Vista previa ─── */}
        <div className="bg-[#efeae2] border border-slate-200 rounded-2xl p-5 h-fit">
          <p className="text-xs font-bold text-slate-600 mb-3 flex items-center gap-1.5"><FileText size={14} /> Vista previa</p>
          {template && preview ? (
            <div className="bg-white rounded-xl rounded-tl-none shadow-sm p-3 text-sm text-slate-800 space-y-2">
              {template.headerFormat && MEDIA_LABEL[template.headerFormat] && (
                <div className="h-28 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 text-xs gap-1.5">
                  <ImageIcon size={16} /> {MEDIA_LABEL[template.headerFormat]}
                </div>
              )}
              {preview.header && <p className="font-bold">{preview.header}</p>}
              <p className="whitespace-pre-wrap">{preview.body}</p>
              {template.footerText && <p className="text-xs text-slate-400">{template.footerText}</p>}
              {template.buttons.length > 0 && (
                <div className="pt-2 border-t border-slate-100 space-y-1">
                  {template.buttons.map((b, i) => (
                    <p key={i} className="text-center text-sm font-medium text-sky-600">{b}</p>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500">Elige una plantilla para ver cómo llegará el mensaje.</p>
          )}
        </div>
      </div>

      <CampaignHistory />
    </div>
  )
}

function VarInput({ label, value, onChange, onBlur, error, valid }: {
  label: string
  value: string
  onChange: (v: string) => void
  onBlur: () => void
  error: string | null
  valid: boolean
}) {
  return (
    <div>
      <label className="block text-xs text-slate-600 mb-1">
        {label}
        <input
          value={value}
          onChange={e => onChange(e.target.value)}
          onBlur={onBlur}
          aria-invalid={!!error}
          className={`mt-1 w-full px-3 py-2 text-sm text-slate-900 rounded-xl outline-none transition-colors ${fieldBorderClass(error, valid)}`}
        />
      </label>
      <FieldError error={error} />
    </div>
  )
}

function Chip({ active, color, onClick, children }: { active: boolean; color?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors flex items-center gap-1.5 ${
        active ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
      }`}
    >
      {color && <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />}
      {children}
    </button>
  )
}
