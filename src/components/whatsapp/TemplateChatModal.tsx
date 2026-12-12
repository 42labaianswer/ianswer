'use client'

// Plantilla aprobada a un solo cliente desde el chat de Mensajes (ventana de
// 24 h cerrada). La envía /api/messages/template, que cuenta contra el mismo
// límite mensual de envíos que Campañas. Meta cobra cada plantilla al cliente.

import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { AlertCircle, FileText, Image as ImageIcon, Loader2, Lock, Send, X } from 'lucide-react'
import { useCampaignsLocked } from '../../hooks/useCampaignAccess'
import HeaderMediaInput from './HeaderMediaInput'
import MetaBillingConsent from './MetaBillingConsent'
import { useIsAdmin } from '../../hooks/useIsAdmin'
import { fillVars, templateParamsError, whatsappManagerTemplatesUrl, type CampaignTemplate, type TemplateParams } from '../../lib/campaigns'

interface Usage { used: number; limit: number; remaining: number }
interface TemplatesResponse { whatsapp_connected: boolean; waba_id: string | null; templates: CampaignTemplate[]; usage: Usage; meta_billing_accepted?: boolean }

type Categoria = 'todas' | 'MARKETING' | 'UTILITY'
const CATEGORIAS: { key: Categoria; label: string }[] = [
  { key: 'todas', label: 'Todas' },
  { key: 'MARKETING', label: 'Marketing' },
  { key: 'UTILITY', label: 'Utilidad' },
]
const CATEGORIA_LABEL: Record<string, string> = { MARKETING: 'Marketing', UTILITY: 'Utilidad' }
const MEDIA_LABEL: Record<string, string> = { IMAGE: 'imagen', VIDEO: 'video', DOCUMENT: 'documento' }

const templateKey = (t: { name: string; language: string }) => `${t.name}::${t.language}`

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', headers: { 'Content-Type': 'application/json' }, ...init })
  const json = await res.json().catch(() => null)
  if (!json?.success) throw new Error(json?.error || 'No se pudo completar la solicitud')
  return json as T
}

/** Variable que parece ser el nombre del cliente: {{1}} o una con "nombre"/"name". */
const esVariableNombre = (v: string) => v === '1' || /nombre|name/i.test(v)

export type TemplateChatModalProps = {
  contactId: string
  contactName: string | null
  onClose: () => void
  onSent: () => void
}

export default function TemplateChatModal({ contactId, contactName, onClose, onSent }: TemplateChatModalProps) {
  const locked = useCampaignsLocked()
  const isAdmin = useIsAdmin()
  const bloqueado = locked && isAdmin !== true

  const [categoria, setCategoria] = useState<Categoria>('todas')
  const [selectedKey, setSelectedKey] = useState('')
  const [params, setParams] = useState<TemplateParams>({})

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['chat-templates'],
    enabled: !bloqueado,
    staleTime: 60 * 1000,
    queryFn: () => apiJson<TemplatesResponse>('/api/messages/template'),
  })
  const templates = useMemo(() => data?.templates ?? [], [data])
  const visibles = categoria === 'todas' ? templates : templates.filter(t => t.category === categoria)
  const template = templates.find(t => templateKey(t) === selectedKey) ?? null

  const send = useMutation({
    mutationFn: () => apiJson('/api/messages/template', {
      method: 'POST',
      body: JSON.stringify({
        contact_id: contactId,
        template_name: template!.name,
        template_language: template!.language,
        params,
      }),
    }),
    onSuccess: () => {
      toast.success('Plantilla enviada.')
      onSent()
    },
    onError: (e: Error) => toast.error(e.message || 'No se pudo enviar la plantilla'),
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !send.isPending) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, send.isPending])

  const primerNombre = contactName?.trim().split(/\s+/)[0] || ''
  const selectTemplate = (t: CampaignTemplate) => {
    setSelectedKey(templateKey(t))
    const body: Record<string, string> = {}
    for (const v of t.bodyVars) if (esVariableNombre(v) && primerNombre) body[v] = primerNombre
    setParams({ body })
  }
  const setVar = (part: 'header' | 'body', key: string, value: string) =>
    setParams(p => ({ ...p, [part]: { ...(p[part] ?? {}), [key]: value } }))

  const remaining = data?.usage?.remaining ?? null
  const paramsError = template ? templateParamsError(template, params) : null
  const blocker = !template
    ? 'Elige una plantilla.'
    : paramsError
      ?? (remaining !== null && remaining <= 0 ? 'Llegaste al límite de envíos de plantillas de este periodo.' : null)

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[9999] flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-200"
      onClick={(e) => { if (e.target === e.currentTarget && !send.isPending) onClose() }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="template-chat-title"
    >
      <div className="bg-white w-full sm:max-w-xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        <div className="px-6 py-5 flex items-start gap-3 border-b border-slate-100">
          <div className="flex-1 min-w-0">
            <h2 id="template-chat-title" className="text-lg font-black text-slate-900">Enviar plantilla</h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              Plantilla aprobada por WhatsApp para {contactName?.trim() || 'este cliente'}.
            </p>
          </div>
          <button
            onClick={onClose}
            disabled={send.isPending}
            aria-label="Cerrar"
            className="h-9 w-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 disabled:opacity-40 shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {bloqueado ? (
          <div className="p-8 text-center">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-600 mb-4">
              <Lock size={22} />
            </span>
            <h3 className="text-base font-black text-slate-900">Las plantillas vienen en el plan Pro</h3>
            <p className="text-sm text-slate-500 mt-2 leading-relaxed">
              Con Pro puedes escribirle a un cliente después de 24 h con una plantilla aprobada. Meta cobra cada plantilla
              directamente a tu cuenta de WhatsApp Business.
            </p>
            <div className="mt-6 flex justify-center">
              <Link href="/dashboard/plans" className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-slate-800">
                Ver planes
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              {isLoading ? (
                <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> Cargando plantillas de Meta…</p>
              ) : error ? (
                <p className="text-sm text-rose-600 flex items-center gap-2"><AlertCircle size={16} /> {(error as Error).message}</p>
              ) : !data?.whatsapp_connected ? (
                <p className="text-sm text-slate-600">
                  Conecta tu número de WhatsApp en{' '}
                  <Link href="/dashboard/connectivity" className="font-bold underline">Conectividad</Link> para usar plantillas.
                </p>
              ) : data.meta_billing_accepted === false ? (
                <MetaBillingConsent compact onAccepted={() => void refetch()} />
              ) : templates.length === 0 ? (
                <p className="text-sm text-slate-600">
                  No tienes plantillas aprobadas. Créalas en{' '}
                  <a href={whatsappManagerTemplatesUrl(data.waba_id)} target="_blank" rel="noopener noreferrer" className="font-bold underline">
                    WhatsApp Manager de Meta
                  </a>{' '}
                  con la categoría Marketing o Utilidad y espera a que las aprueben.
                </p>
              ) : (
                <>
                  <div>
                    <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">Categoría</p>
                    <div className="flex gap-1 p-1 rounded-xl bg-slate-100">
                      {CATEGORIAS.map(c => (
                        <button
                          key={c.key}
                          type="button"
                          onClick={() => setCategoria(c.key)}
                          className={`flex-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${categoria === c.key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">Plantillas disponibles</p>
                    {visibles.length === 0 ? (
                      <p className="text-sm text-slate-500">No hay plantillas de esta categoría.</p>
                    ) : (
                      <div className="grid gap-2">
                        {visibles.map(t => {
                          const selected = templateKey(t) === selectedKey
                          return (
                            <button
                              key={templateKey(t)}
                              type="button"
                              disabled={!!t.unsupported}
                              onClick={() => selectTemplate(t)}
                              className={`w-full text-left px-3.5 py-3 rounded-xl border transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${selected ? 'border-slate-900 ring-1 ring-slate-900 bg-slate-50' : 'border-slate-200 hover:bg-slate-50'}`}
                            >
                              <span className="flex items-center justify-between gap-2">
                                <span className="text-sm font-bold text-slate-900 truncate">{t.name}</span>
                                <span className="text-[10px] font-bold text-slate-600 bg-slate-100 rounded-full px-2 py-0.5 shrink-0">
                                  {CATEGORIA_LABEL[t.category] || t.category} · {t.language}
                                </span>
                              </span>
                              <span className="block text-xs text-slate-500 mt-1 line-clamp-2">{t.bodyText}</span>
                              {t.unsupported && <span className="block text-[11px] text-amber-700 mt-1">{t.unsupported}</span>}
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>

                  {template && (template.headerFormat && MEDIA_LABEL[template.headerFormat] || template.headerVars.length > 0 || template.bodyVars.length > 0) && (
                    <div className="space-y-3">
                      <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">Contenido</p>
                      {template.headerFormat && MEDIA_LABEL[template.headerFormat] && (
                        <HeaderMediaInput
                          key={selectedKey}
                          format={template.headerFormat as 'IMAGE' | 'VIDEO' | 'DOCUMENT'}
                          url={params.header_media_url ?? ''}
                          onChange={url => setParams(p => ({ ...p, header_media_url: url }))}
                        />
                      )}
                      {template.headerVars.map(v => (
                        <VarInput key={`h-${v}`} label={`Encabezado {{${v}}}`} value={params.header?.[v] ?? ''} onChange={val => setVar('header', v, val)} />
                      ))}
                      {template.bodyVars.map(v => (
                        <VarInput key={`b-${v}`} label={`Mensaje {{${v}}}`} value={params.body?.[v] ?? ''} onChange={val => setVar('body', v, val)} />
                      ))}
                    </div>
                  )}

                  {template && (
                    <div className="bg-[#efeae2] rounded-2xl p-4">
                      <p className="text-xs font-bold text-slate-600 mb-2 flex items-center gap-1.5"><FileText size={14} /> Vista previa</p>
                      <div className="bg-white rounded-xl rounded-tl-none shadow-sm p-3 text-sm text-slate-800 space-y-2">
                        {template.headerFormat && MEDIA_LABEL[template.headerFormat] && (
                          <div className="h-24 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 text-xs gap-1.5">
                            <ImageIcon size={16} /> {MEDIA_LABEL[template.headerFormat]}
                          </div>
                        )}
                        {template.headerText && <p className="font-bold">{fillVars(template.headerText, params.header)}</p>}
                        <p className="whitespace-pre-wrap">{fillVars(template.bodyText, params.body)}</p>
                        {template.footerText && <p className="text-xs text-slate-400">{template.footerText}</p>}
                        {template.buttons.length > 0 && (
                          <div className="pt-2 border-t border-slate-100 space-y-1">
                            {template.buttons.map((b, i) => (
                              <p key={i} className="text-center text-sm font-medium text-sky-600">{b}</p>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {templates.length > 0 && (
            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/50 flex flex-wrap items-center gap-3">
              <p className="text-xs text-slate-500 flex-1 min-w-[180px]">
                {template && blocker
                  ? blocker
                  : remaining !== null
                    ? `Usa 1 mensaje de tu saldo de marketing. Te quedan ${remaining}.`
                    : 'Usa 1 mensaje de tu saldo de marketing.'}
              </p>
              <button
                onClick={onClose}
                disabled={send.isPending}
                className="px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl disabled:opacity-40"
              >
                Cancelar
              </button>
              <button
                onClick={() => send.mutate()}
                disabled={!!blocker || send.isPending}
                className="px-5 py-2.5 text-sm font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {send.isPending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                {send.isPending ? 'Enviando…' : 'Enviar plantilla'}
              </button>
            </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function VarInput({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="block">
      <span className="block text-xs text-slate-600 mb-1">{label}</span>
      <input
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-400"
      />
    </label>
  )
}
