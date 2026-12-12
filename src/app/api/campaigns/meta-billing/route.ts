// La empresa confirma que agregó su método de pago en Meta y acepta que Meta
// le cobra cada plantilla que mande (campañas y mensajes después de 24 h).
// Queda registrado quién y cuándo (companies.meta_billing_accepted_*).

import { NextResponse } from 'next/server'
import { requireActiveCompany } from '../../../../lib/apiAuth'
import { adminClient } from '../../../../lib/campaignsServer'
import { errorMessage } from '../../../../lib/campaigns'

export async function POST(request: Request) {
  const auth = await requireActiveCompany()
  if (!auth.ok) return auth.response
  const { userId, companyId } = auth

  const body = await request.json().catch(() => null) as { accepted?: unknown } | null
  if (body?.accepted !== true) {
    return NextResponse.json({ success: false, error: 'Marca la casilla para aceptar las condiciones de cobro de Meta' }, { status: 400 })
  }

  try {
    const { error } = await adminClient()
      .from('companies')
      .update({ meta_billing_accepted_at: new Date().toISOString(), meta_billing_accepted_by: userId })
      .eq('id', companyId)
    if (error) throw error
    return NextResponse.json({ success: true })
  } catch (e) {
    console.error('[meta-billing]', errorMessage(e, 'error desconocido'))
    return NextResponse.json({ success: false, error: 'No se pudo guardar tu confirmación. Intenta de nuevo en un momento.' }, { status: 500 })
  }
}
