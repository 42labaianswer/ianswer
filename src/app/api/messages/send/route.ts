 

import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { activeSubscriptionError } from '../../../../lib/apiAuth'
import { GRAPH, postGraphMessage } from '../../../../lib/metaGraph'

// ============================================================================
// src/app/api/messages/send/route.ts
// ----------------------------------------------------------------------------
// Envía un mensaje escrito por una persona del negocio desde la bandeja de
// Mensajes, por el canal que corresponda al contacto: se detecta el canal
// (WhatsApp, Messenger o Instagram) y se envía por la Graph API
// correspondiente.
//
// Entrada: { patient_id, channel?, content, message_type?, media_url?, media_caption? }
// patient_id es el external_id del contacto (teléfono WA / PSID / IGSID), que es
// como se identifican las conversaciones en messages.patient_id.
// ============================================================================

type Canal = 'whatsapp' | 'messenger' | 'instagram'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface Payload {
  patient_id: string
  channel?: Canal
  content: string
  message_type?: 'text' | 'image' | 'audio'
  media_url?: string | null
  media_caption?: string | null
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Payload
    const { patient_id, content } = body
    const tipo = body.message_type || 'text'
    const mediaUrl = body.media_url || null
    const mediaCaption = body.media_caption || null

    if (!patient_id) {
      return NextResponse.json({ success: false, error: 'Falta el destinatario' }, { status: 400 })
    }
    if (tipo === 'text' && !content?.trim()) {
      return NextResponse.json({ success: false, error: 'El mensaje está vacío' }, { status: 400 })
    }
    if (tipo !== 'text' && !mediaUrl) {
      return NextResponse.json({ success: false, error: 'Falta el archivo a enviar' }, { status: 400 })
    }

    // ── Sesión y empresa ──────────────────────────────────────────────────
    const cookieStore = await cookies()
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          get(name: string) { return cookieStore.get(name)?.value },
          set() { /* no aplica */ },
          remove() { /* no aplica */ }
        }
      }
    )

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ success: false, error: 'No autenticado' }, { status: 401 })
    }

    const { data: profile } = await supabase
      .from('profiles').select('company_id').eq('id', user.id).maybeSingle()
    if (!profile?.company_id) {
      return NextResponse.json({ success: false, error: 'Sin empresa asociada' }, { status: 400 })
    }
    const companyId = profile.company_id

    const subscriptionError = await activeSubscriptionError(supabase, companyId)
    if (subscriptionError) {
      return NextResponse.json({ success: false, error: subscriptionError }, { status: 402 })
    }

    // ── Contacto y canal ──────────────────────────────────────────────────
    const { data: porExternalId } = await supabase
      .from('contacts')
      .select('id, external_id, platform, ai_active')
      .eq('company_id', companyId)
      .eq('external_id', patient_id)
      .limit(1)
      .maybeSingle()
    // contacts.id es uuid: compararlo con un teléfono hace fallar la consulta.
    const contacto = porExternalId || (UUID.test(patient_id)
      ? (await supabase.from('contacts').select('id, external_id, platform, ai_active')
          .eq('company_id', companyId).eq('id', patient_id).maybeSingle()).data
      : null)

    // Solo se escribe cuando el bot pasó la conversación a una persona
    // (ai_active = false); mientras el bot atiende, contesta él.
    if (contacto && contacto.ai_active !== false) {
      return NextResponse.json(
        { success: false, error: 'El bot está atendiendo esta conversación. Podrás escribir cuando el cliente pida hablar con una persona.' },
        { status: 409 }
      )
    }

    const canal: Canal = body.channel || (contacto?.platform as Canal) || 'whatsapp'
    const destinatario = contacto?.external_id || patient_id

    // ── Credenciales del canal ────────────────────────────────────────────
    let endpoint = ''
    let token = ''
    let cuerpo: any = {}

    if (canal === 'whatsapp') {
      const { data: company } = await supabase
        .from('companies')
        .select('business_phone_id, system_user_access_token')
        .eq('id', companyId).maybeSingle()

      if (!company?.business_phone_id || !company?.system_user_access_token) {
        return NextResponse.json(
          { success: false, error: 'WhatsApp no está conectado. Revísalo en Conectividad.' },
          { status: 400 }
        )
      }
      endpoint = `${GRAPH}/${company.business_phone_id}/messages`
      token = company.system_user_access_token

      if (tipo === 'text') {
        cuerpo = { messaging_product: 'whatsapp', to: destinatario, type: 'text', text: { body: content } }
      } else if (tipo === 'image') {
        cuerpo = { messaging_product: 'whatsapp', to: destinatario, type: 'image', image: { link: mediaUrl, caption: mediaCaption || undefined } }
      } else {
        cuerpo = { messaging_product: 'whatsapp', to: destinatario, type: 'audio', audio: { link: mediaUrl } }
      }
    } else {
      const { data: integracion } = await supabase
        .from('integrations')
        .select('access_token, page_id, account_id')
        .eq('company_id', companyId)
        .eq('platform', canal)
        .maybeSingle()

      if (!integracion?.access_token) {
        return NextResponse.json(
          { success: false, error: `${canal === 'messenger' ? 'Facebook' : 'Instagram'} no está conectado. Revísalo en Conectividad.` },
          { status: 400 }
        )
      }
      const origen = canal === 'instagram'
        ? (integracion.account_id || integracion.page_id)
        : integracion.page_id

      endpoint = `${GRAPH}/${origen}/messages`
      token = integracion.access_token

      if (tipo === 'text') {
        cuerpo = { recipient: { id: destinatario }, message: { text: content }, messaging_type: 'RESPONSE' }
      } else {
        cuerpo = {
          recipient: { id: destinatario },
          message: { attachment: { type: tipo === 'image' ? 'image' : 'audio', payload: { url: mediaUrl, is_reusable: false } } },
          messaging_type: 'RESPONSE'
        }
      }
    }

    // ── Envío ─────────────────────────────────────────────────────────────
    const envio = await postGraphMessage(endpoint, token, cuerpo)

    if (!envio.ok) {
      const detalle = envio.error
      const esVentana = /re-engagement|131047|24 hours|24 horas|outside (the )?(allowed )?window/i.test(detalle)
      return NextResponse.json(
        {
          success: false,
          error: esVentana
            ? 'Pasaron más de 24 horas desde el último mensaje del cliente. Meta no permite escribirle fuera de esa ventana.'
            : detalle
        },
        { status: 400 }
      )
    }

    // ── Registrar en el historial ─────────────────────────────────────────
    const { error: errorHistorial } = await supabase.from('messages').insert({
      company_id: companyId,
      patient_id: destinatario,
      content: tipo === 'text' ? content : (mediaCaption || content),
      sender: 'admin',
      message_type: tipo,
      media_url: mediaUrl,
      media_caption: mediaCaption,
      channel: canal
    })
    // El mensaje ya salió por Meta; si no se pudo guardar solo se registra.
    if (errorHistorial) console.error('[messages/send] no se guardó en el historial:', errorHistorial.message)

    if (contacto?.id) {
      await supabase
        .from('contacts')
        .update({ last_outbound_at: new Date().toISOString() })
        .eq('company_id', companyId)
        .eq('id', contacto.id)
    }

    return NextResponse.json({ success: true, canal, message_id: envio.messageId })
  } catch (e: any) {
    return NextResponse.json(
      { success: false, error: e?.message || 'Error inesperado al enviar' },
      { status: 500 }
    )
  }
}
