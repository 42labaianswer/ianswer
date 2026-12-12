// Historial de campañas de la empresa, de la más reciente a la más vieja, de
// 20 en 20 (?offset=) y con búsqueda por nombre de campaña o de plantilla
// (?q=). Incluye por qué no se entregaron los envíos fallidos de cada una.

import { NextResponse } from 'next/server'
import { requireActiveCompany } from '../../../../lib/apiAuth'
import { adminClient } from '../../../../lib/campaignsServer'
import { campaignSearchPattern, errorMessage, metaErrorMessage } from '../../../../lib/campaigns'

const CAMPAIGN_HISTORY_PAGE_SIZE = 20

export async function GET(request: Request) {
  const auth = await requireActiveCompany()
  if (!auth.ok) return auth.response
  const { supabase, companyId } = auth

  const url = new URL(request.url)
  const offset = Math.max(0, Number.parseInt(url.searchParams.get('offset') ?? '0', 10) || 0)
  const pattern = campaignSearchPattern(url.searchParams.get('q') ?? '')

  try {
    let query = supabase
      .from('campaigns')
      .select('id, name, template_name, status, total_recipients, sent_count, failed_count, created_at, finished_at')
      .eq('company_id', companyId)
      .order('created_at', { ascending: false })
      // Uno de más para saber si hay otra página sin contar toda la tabla.
      .range(offset, offset + CAMPAIGN_HISTORY_PAGE_SIZE)
    if (pattern) query = query.or(`name.ilike.${pattern},template_name.ilike.${pattern}`)

    const { data, error } = await query
    if (error) throw error
    const rows = data ?? []
    const campaigns = rows.slice(0, CAMPAIGN_HISTORY_PAGE_SIZE)

    // Meta puede rechazar después de aceptar el envío: se agrupan los motivos
    // en palabras del cliente.
    const failure_reasons: Record<string, { reason: string; count: number }[]> = {}
    const ids = campaigns.filter((c: { failed_count: number }) => c.failed_count > 0).map((c: { id: string }) => c.id)
    if (ids.length > 0) {
      const { data: fallidos } = await adminClient()
        .from('campaign_recipients')
        .select('campaign_id, error')
        .eq('company_id', companyId)
        .eq('status', 'failed')
        .in('campaign_id', ids)
      for (const f of fallidos ?? []) {
        const list = (failure_reasons[f.campaign_id] ??= [])
        const reason = metaErrorMessage(f.error)
        const item = list.find(r => r.reason === reason)
        if (item) item.count++
        else list.push({ reason, count: 1 })
      }
    }

    return NextResponse.json({ success: true, campaigns, failure_reasons, has_more: rows.length > CAMPAIGN_HISTORY_PAGE_SIZE })
  } catch (e) {
    return NextResponse.json({ success: false, error: errorMessage(e, 'No se pudo cargar el historial') }, { status: 500 })
  }
}
