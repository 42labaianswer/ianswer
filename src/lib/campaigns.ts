// Campañas de publicidad por WhatsApp: plantillas de marketing aprobadas en el
// WABA del cliente. Aquí vive lo que comparten la ruta /api/campaigns y la
// pantalla: qué plantillas se pueden mandar, sus variables y cómo se arma el
// mensaje para la Cloud API. El límite mensual vive en la base
// (database/add_campaigns.sql).

export type TemplateHeaderFormat = 'TEXT' | 'IMAGE' | 'VIDEO' | 'DOCUMENT' | 'LOCATION'

export interface MetaTemplateComponent {
  type: 'HEADER' | 'BODY' | 'FOOTER' | 'BUTTONS'
  format?: TemplateHeaderFormat
  text?: string
  buttons?: Array<{ type: string; text?: string; url?: string }>
}

export interface MetaTemplate {
  id?: string
  name: string
  language: string
  status: string
  category: string
  parameter_format?: 'POSITIONAL' | 'NAMED'
  components: MetaTemplateComponent[]
}

/** Lo que la pantalla necesita de cada plantilla. */
export interface CampaignTemplate {
  name: string
  language: string
  /** Categoría de Meta: MARKETING o UTILITY. */
  category: string
  named: boolean
  headerFormat: TemplateHeaderFormat | null
  headerText: string | null
  headerVars: string[]
  bodyText: string
  bodyVars: string[]
  footerText: string | null
  buttons: string[]
  /** Motivo por el que no se puede mandar desde iAnswer, o null si se puede. */
  unsupported: string | null
}

/** Valores que el usuario llena una vez por campaña. */
export interface TemplateParams {
  header?: Record<string, string>
  header_media_url?: string
  body?: Record<string, string>
}

export interface CampaignAudience {
  tag_ids?: string[]
  stages?: string[]
}

/** Mensaje legible de un error de JS o de Supabase. */
export function errorMessage(e: unknown, fallback: string): string {
  if (e && typeof e === 'object' && 'message' in e && typeof e.message === 'string' && e.message) return e.message
  return fallback
}

/**
 * Plantillas en WhatsApp Manager. Con el WABA de la empresa abre esa cuenta;
 * sin él Meta abre la última que el usuario tenía seleccionada, que puede ser
 * otra (p. ej. su cuenta personal).
 */
export function whatsappManagerTemplatesUrl(wabaId?: string | null): string {
  const base = 'https://business.facebook.com/latest/whatsapp_manager/message_templates'
  return wabaId ? `${base}?asset_id=${encodeURIComponent(wabaId)}` : base
}

export const CAMPAIGN_STAGES = ['new_lead', 'hot_lead', 'payment', 'customer'] as const

const VAR_RE = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g

export function templateVars(text: string | null | undefined): string[] {
  if (!text) return []
  const vars: string[] = []
  for (const m of text.matchAll(VAR_RE)) {
    if (!vars.includes(m[1])) vars.push(m[1])
  }
  return vars
}

export function fillVars(text: string, values: Record<string, string> | undefined): string {
  return text.replace(VAR_RE, (whole, key: string) => values?.[key]?.trim() || whole)
}

const MEDIA_FORMATS: TemplateHeaderFormat[] = ['IMAGE', 'VIDEO', 'DOCUMENT']

export function toCampaignTemplate(t: MetaTemplate): CampaignTemplate {
  const header = t.components.find(c => c.type === 'HEADER')
  const body = t.components.find(c => c.type === 'BODY')
  const footer = t.components.find(c => c.type === 'FOOTER')
  const buttons = t.components.find(c => c.type === 'BUTTONS')?.buttons ?? []

  let unsupported: string | null = null
  if (header?.format === 'LOCATION') {
    unsupported = 'Tiene encabezado de ubicación'
  }
  for (const b of buttons) {
    const tipo = b.type?.toUpperCase()
    if (tipo === 'URL' && templateVars(b.url).length > 0) unsupported = 'Tiene un botón con enlace variable'
    else if (tipo && !['QUICK_REPLY', 'URL', 'PHONE_NUMBER'].includes(tipo)) unsupported = 'Tiene un botón que iAnswer aún no maneja'
  }

  return {
    name: t.name,
    language: t.language,
    category: t.category,
    named: t.parameter_format === 'NAMED',
    headerFormat: header?.format ?? null,
    headerText: header?.format === 'TEXT' ? header.text ?? null : null,
    headerVars: header?.format === 'TEXT' ? templateVars(header.text) : [],
    bodyText: body?.text ?? '',
    bodyVars: templateVars(body?.text),
    footerText: footer?.text ?? null,
    buttons: buttons.map(b => b.text || '').filter(Boolean),
    unsupported,
  }
}

/** Mensaje de error si faltan datos para mandar la plantilla; null si está completa. */
export function templateParamsError(t: CampaignTemplate, p: TemplateParams): string | null {
  if (t.unsupported) return `La plantilla no se puede usar: ${t.unsupported.toLowerCase()}.`
  if (t.headerFormat && MEDIA_FORMATS.includes(t.headerFormat)) {
    const url = p.header_media_url?.trim() || ''
    if (!/^https:\/\/\S+$/i.test(url)) return 'Falta el archivo del encabezado (o un enlace https).'
  }
  for (const v of t.headerVars) {
    if (!p.header?.[v]?.trim()) return `Falta el valor de {{${v}}} en el encabezado.`
  }
  for (const v of t.bodyVars) {
    if (!p.body?.[v]?.trim()) return `Falta el valor de {{${v}}} en el mensaje.`
  }
  return null
}

function textParams(vars: string[], values: Record<string, string> | undefined, named: boolean) {
  return vars.map(v => named
    ? { type: 'text', parameter_name: v, text: values?.[v]?.trim() || '' }
    : { type: 'text', text: values?.[v]?.trim() || '' })
}

/** Cuerpo de POST /{phone_id}/messages para mandar la plantilla a `to`. */
export function buildTemplateMessage(t: CampaignTemplate, p: TemplateParams, to: string) {
  const components: Array<{ type: 'header' | 'body'; parameters: Array<Record<string, unknown>> }> = []
  if (t.headerFormat && MEDIA_FORMATS.includes(t.headerFormat)) {
    const kind = t.headerFormat.toLowerCase()
    components.push({ type: 'header', parameters: [{ type: kind, [kind]: { link: p.header_media_url!.trim() } }] })
  } else if (t.headerVars.length > 0) {
    components.push({ type: 'header', parameters: textParams(t.headerVars, p.header, t.named) })
  }
  if (t.bodyVars.length > 0) {
    components.push({ type: 'body', parameters: textParams(t.bodyVars, p.body, t.named) })
  }
  return {
    messaging_product: 'whatsapp',
    to,
    type: 'template',
    template: {
      name: t.name,
      language: { code: t.language },
      ...(components.length > 0 ? { components } : {}),
    },
  }
}

/** Texto que se guarda en el historial de Mensajes. */
export function renderTemplateText(t: CampaignTemplate, p: TemplateParams): string {
  return [
    t.headerText ? fillVars(t.headerText, p.header) : null,
    fillVars(t.bodyText, p.body),
    t.footerText,
  ].filter(Boolean).join('\n\n')
}

/**
 * Archivos que acepta Meta en el encabezado de una plantilla. El tope de
 * tamaño es el menor entre el de Meta y el del bucket whatsapp-media (20 MB).
 */
export const HEADER_MEDIA_FILES: Record<'IMAGE' | 'VIDEO' | 'DOCUMENT', { accept: string[]; maxMb: number; label: string }> = {
  IMAGE: { accept: ['image/jpeg', 'image/png'], maxMb: 5, label: 'JPG o PNG' },
  VIDEO: { accept: ['video/mp4', 'video/3gpp'], maxMb: 16, label: 'MP4' },
  DOCUMENT: { accept: ['application/pdf'], maxMb: 20, label: 'PDF' },
}

/** Motivo por el que el archivo no sirve para ese encabezado, o null si sirve. */
export function headerMediaFileError(format: TemplateHeaderFormat | null, file: { type: string; size: number }): string | null {
  if (format !== 'IMAGE' && format !== 'VIDEO' && format !== 'DOCUMENT') return 'Esta plantilla no lleva archivo en el encabezado.'
  const rule = HEADER_MEDIA_FILES[format]
  if (!rule.accept.includes(file.type)) return `El archivo debe ser ${rule.label}.`
  if (file.size > rule.maxMb * 1024 * 1024) return `El archivo pesa más de ${rule.maxMb} MB.`
  return null
}

// Errores de Meta más comunes al mandar plantillas, en palabras del cliente.
// https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes
const META_ERRORS: Record<string, string> = {
  '131042': 'Tu cuenta de WhatsApp Business no tiene moneda o tarjeta configurada en Meta.',
  '131053': 'Meta no pudo usar el archivo del encabezado.',
  '131026': 'El número no tiene WhatsApp o no puede recibir el mensaje.',
  '131049': 'Meta no lo entregó para no saturar al contacto con publicidad.',
  '131050': 'El contacto pidió no recibir mensajes de marketing.',
  '131056': 'Demasiados mensajes al mismo número en poco tiempo.',
  '130472': 'Meta no lo entregó porque el contacto está en una prueba de WhatsApp.',
  '132000': 'Los datos de la plantilla no coinciden con sus variables.',
  '132001': 'La plantilla no existe o no está aprobada en ese idioma.',
  '132012': 'El formato de los datos de la plantilla no es válido.',
}

/** Motivo legible de un envío fallido a partir del error guardado. */
export function metaErrorMessage(error: string | null | undefined): string {
  const text = (error || '').trim()
  if (!text) return 'Meta no entregó el mensaje.'
  const code = text.match(/(?:^|#|\()(1[3-9]\d{4})\b/)?.[1]
  return (code && META_ERRORS[code]) || text
}

/** Tarifa de Meta por mensaje de marketing en México (MXN), como referencia para el cliente. Consultada el 11/12/2026. */
export const META_MARKETING_PRICE_MXN = 0.7298
export const META_PRICING_URL =
  'https://whatsappbusiness.com/es-la/products/platform-pricing/?country=M%C3%A9xico&currency=Peso%20mexicano%20(MXN)&category=Marketing'
export const META_BILLING_URL = 'https://business.facebook.com/billing_hub/accounts'

/**
 * Patrón ilike para buscar campañas, o null si no hay nada que buscar. Quita
 * los caracteres que rompen el filtro or() de PostgREST o que serían comodines.
 */
export function campaignSearchPattern(q: string): string | null {
  const limpio = q.replace(/[%_*,().\\"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
  return limpio ? `*${limpio}*` : null
}

export interface TemplateFieldErrors {
  media: string | null
  header: Record<string, string | null>
  body: Record<string, string | null>
}

/** Error de cada campo de la plantilla, para marcarlo en el formulario. */
export function templateFieldErrors(t: CampaignTemplate, p: TemplateParams): TemplateFieldErrors {
  let media: string | null = null
  if (t.headerFormat && MEDIA_FORMATS.includes(t.headerFormat)) {
    const url = p.header_media_url?.trim() || ''
    if (!url) media = 'Sube el archivo del encabezado.'
    else if (!/^https:\/\/\S+$/i.test(url)) media = 'El enlace debe empezar con https:// y no llevar espacios.'
  }
  const vars = (list: string[], values: Record<string, string> | undefined) =>
    Object.fromEntries(list.map(v => [v, values?.[v]?.trim() ? null : `Escribe el valor de {{${v}}}.`]))
  return { media, header: vars(t.headerVars, p.header), body: vars(t.bodyVars, p.body) }
}

export function campaignNameError(name: string): string | null {
  const n = name.trim()
  if (!n) return 'Ponle un nombre a la campaña.'
  if (n.length < 3) return 'El nombre es muy corto.'
  return null
}
