import { NextResponse } from 'next/server'
import { requireActiveCompany } from '../../../../lib/apiAuth'
import { GRAPH, postGraphMessage } from '../../../../lib/metaGraph'
import {
  buildTemplateMessage, errorMessage, renderTemplateText, templateParamsError,
  type TemplateParams,
} from '../../../../lib/campaigns'
import {
  adminClient, getCampaignUsage, getWhatsAppCredentials, isCampaignLimitDbError,
  listApprovedTemplates,
  getMetaBillingAccepted, META_BILLING_REQUIRED_ERROR,
} from '../../../../lib/campaignsServer'

// ============================================================================
// src/app/api/messages/template/route.ts
// ----------------------------------------------------------------------------
// Plantilla aprobada a un solo cliente desde el chat de Mensajes. Es la única
// forma de escribirle cuando pasaron más de 24 h desde su último mensaje, y se
// puede usar con el bot atendiendo o en atención humana: no cambia quién
// responde después.
//
// GET  → plantillas de marketing y de utilidad aprobadas + saldo del periodo.
// POST → { contact_id, template_name, template_language, params }
//
// Gasta del mismo saldo que Campañas (campaign_messages): se aparta 1 antes de
// enviar y se devuelve si Meta lo rechaza.
// ============================================================================

const CATEGORIAS = ['MARKETING', 'UTILITY']

function json(status: number, body: Record<string, unknown>) {
  return NextResponse.json(body, { status })
}

export async function GET() {
  const auth = await requireActiveCompany()
  if (!auth.ok) return auth.response
  const { companyId } = auth

  try {
    const admin = adminClient()
    const [usage, creds, metaBillingAccepted] = await Promise.all([
      getCampaignUsage(admin, companyId),
      getWhatsAppCredentials(admin, companyId),
      getMetaBillingAccepted(admin, companyId),
    ])
    if (!creds) return json(200, { success: true, whatsapp_connected: false, waba_id: null, templates: [], usage, meta_billing_accepted: metaBillingAccepted })
    const templates = await listApprovedTemplates(creds, CATEGORIAS)
    return json(200, { success: true, whatsapp_connected: true, waba_id: creds.wabaId ?? null, templates, usage, meta_billing_accepted: metaBillingAccepted })
  } catch (e) {
    return json(500, { success: false, error: errorMessage(e, 'No se pudieron cargar las plantillas') })
  }
}

export async function POST(request: Request) {
  const auth = await requireActiveCompany()
  if (!auth.ok) return auth.response
  const { companyId } = auth

  let body: Record<string, unknown>
  try {
    body = (await request.json()) ?? {}
  } catch {
    return json(400, { success: false, error: 'Solicitud inválida' })
  }

  const contactId = typeof body.contact_id === 'string' ? body.contact_id : ''
  const templateName = typeof body.template_name === 'string' ? body.template_name : ''
  const templateLanguage = typeof body.template_language === 'string' ? body.template_language : ''
  const params = (body.params && typeof body.params === 'object' ? body.params : {}) as TemplateParams
  if (!contactId) return json(400, { success: false, error: 'Falta el cliente' })
  if (!templateName || !templateLanguage) return json(400, { success: false, error: 'Elige una plantilla' })

  const admin = adminClient()

  try {
    const { data: contacto } = await admin
      .from('contacts')
      .select('id, external_id, platform, opted_out')
      .eq('company_id', companyId)
      .eq('id', contactId)
      .maybeSingle()
    if (!contacto) return json(404, { success: false, error: 'No se encontró el cliente' })
    if (contacto.platform && contacto.platform !== 'whatsapp') {
      return json(400, { success: false, error: 'Las plantillas solo se pueden mandar por WhatsApp' })
    }
    if (contacto.opted_out) {
      return json(400, { success: false, error: 'Este cliente pidió no recibir mensajes de marketing' })
    }
    const telefono = String(contacto.external_id || '').replace(/\D/g, '')
    if (!telefono) return json(400, { success: false, error: 'El cliente no tiene un número de WhatsApp válido' })

    const creds = await getWhatsAppCredentials(admin, companyId)
    if (!creds) return json(400, { success: false, error: 'WhatsApp no está conectado. Revísalo en Conectividad.' })
    if (!(await getMetaBillingAccepted(admin, companyId))) {
      return json(403, { success: false, error: META_BILLING_REQUIRED_ERROR })
    }

    // La plantilla se vuelve a leer de Meta: no se confía en la del navegador.
    const template = (await listApprovedTemplates(creds, CATEGORIAS, templateName))
      .find(t => t.language === templateLanguage)
    if (!template) return json(400, { success: false, error: 'La plantilla ya no está aprobada en tu cuenta de WhatsApp' })
    const paramsError = templateParamsError(template, params)
    if (paramsError) return json(400, { success: false, error: paramsError })

    // ── Apartar 1 del saldo ───────────────────────────────────────────────
    const { data: reserva, error: reservaError } = await admin.rpc('reserve_campaign_messages', {
      p_company_id: companyId,
      p_count: 1,
    })
    if (reservaError) {
      if (isCampaignLimitDbError(reservaError)) return json(403, { success: false, error: reservaError.message })
      throw reservaError
    }
    const periodStart = (reserva as { period_start: string }).period_start

    // ── Envío ─────────────────────────────────────────────────────────────
    const envio = await postGraphMessage(
      `${GRAPH}/${creds.phoneId}/messages`,
      creds.token,
      buildTemplateMessage(template, params, telefono),
    )
    if (!envio.ok) {
      await admin.rpc('release_campaign_messages', { p_company_id: companyId, p_period_start: periodStart, p_count: 1 })
      return json(400, { success: false, error: envio.error })
    }

    // ── Registrar en el historial ─────────────────────────────────────────
    const { error: errorHistorial } = await admin.from('messages').insert({
      company_id: companyId,
      patient_id: contacto.external_id,
      content: renderTemplateText(template, params),
      sender: 'admin',
      message_type: 'text',
      channel: 'whatsapp',
      whatsapp_mid: envio.messageId,
      template_name: template.name,
    })
    // El mensaje ya salió por Meta; si no se pudo guardar solo se registra.
    if (errorHistorial) console.error('[messages/template] no se guardó en el historial:', errorHistorial.message)

    await admin
      .from('contacts')
      .update({ last_outbound_at: new Date().toISOString() })
      .eq('company_id', companyId)
      .eq('id', contacto.id)

    const usage = await getCampaignUsage(admin, companyId)
    return json(200, { success: true, message_id: envio.messageId, usage })
  } catch (e) {
    return json(500, { success: false, error: errorMessage(e, 'Error inesperado al enviar la plantilla') })
  }
}
