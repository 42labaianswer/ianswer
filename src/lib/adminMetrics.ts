// Tipos y cuentas de la pestaña "Métricas" del panel admin. Los datos salen
// de admin_metrics_overview() (database/admin_metricas.sql).

export interface AdminMetricsKpis {
  mrr_cents: number
  companies_total: number
  companies_active: number
  companies_trialing: number
  companies_past_due: number
  companies_canceled: number
  trials_ended: number
  trials_converted: number
  signups_30d: number
  active_companies_7d: number
  active_companies_30d: number
  conversations_30d: number
  handoffs_30d: number
  near_limit: number
}

export interface AdminMetrics {
  generated_at: string
  kpis: AdminMetricsKpis
  by_plan: { slug: string; name: string; active: number; trialing: number; mrr_cents: number }[]
  by_industry: { name: string; companies: number }[]
  signups_by_month: { month: string; signups: number; paying_now: number }[]
  messages_30d: Record<string, number>
  channels_30d: { channel: string; messages: number }[]
  addons: { id: string; name: string; companies: number; mrr_cents: number }[]
  packs_90d: { id: string; name: string; purchases: number; revenue_cents: number }[]
}

/** Porcentaje entero, o null si no hay base para calcularlo. */
export function pct(part: number, total: number): number | null {
  if (!total || total <= 0) return null
  return Math.round((part / total) * 100)
}

export function formatMxn(cents: number): string {
  return (cents / 100).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 })
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** "2026-12" → "dic 26" */
export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number)
  if (!y || !m) return month
  return `${MESES[m - 1]} ${String(y).slice(2)}`
}

const CHANNEL_NAMES: Record<string, string> = {
  whatsapp: 'WhatsApp', instagram: 'Instagram', facebook: 'Facebook', messenger: 'Facebook', webchat: 'Chat web', widget: 'Chat web',
}
export const channelName = (c: string) => CHANNEL_NAMES[c] ?? c

/** Mensajes de 30 días agrupados en clientes, IA y equipo. */
export function messageSplit(bySender: Record<string, number>) {
  const clientes = bySender.patient ?? 0
  const ia = (bySender.asistente ?? 0) + (bySender.ai ?? 0)
  const equipo = bySender.admin ?? 0
  return { clientes, ia, equipo, respuestas: ia + equipo, iaPct: pct(ia, ia + equipo) }
}
