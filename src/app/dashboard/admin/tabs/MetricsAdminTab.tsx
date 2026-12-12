'use client'

// Panel admin → Métricas: cómo van todos los clientes (dinero, planes,
// actividad, uso y add-ons). Lee admin_metrics_overview()
// (database/admin_metricas.sql) y se refresca sola cada 5 minutos.

import { useQuery } from '@tanstack/react-query'
import { AlertCircle, RefreshCw } from 'lucide-react'
import IAnswerLoader from '../../../../components/IAnswerLoader'
import { supabase } from '../../../../lib/supabase'
import {
  channelName, formatMxn, messageSplit, monthLabel, pct, type AdminMetrics,
} from '../../../../lib/adminMetrics'

const REFRESH_MS = 5 * 60_000

export default function MetricsAdminTab() {
  const { data, error, isLoading, isFetching, refetch, dataUpdatedAt } = useQuery({
    queryKey: ['admin-metrics'],
    queryFn: async (): Promise<AdminMetrics> => {
      const { data, error } = await supabase.rpc('admin_metrics_overview')
      if (error) throw error
      return data as AdminMetrics
    },
    refetchInterval: REFRESH_MS,
    refetchIntervalInBackground: false,
  })

  if (isLoading) {
    return <div className="py-20 flex justify-center"><IAnswerLoader size={36} label="Cargando métricas..." /></div>
  }
  if (error || !data) {
    return (
      <p className="py-10 text-sm text-rose-600 flex items-center gap-2">
        <AlertCircle size={16} /> No se pudieron cargar las métricas. ¿Ya se corrió admin_metricas.sql en esta base?
      </p>
    )
  }

  const k = data.kpis
  const conversion = pct(k.trials_converted, k.trials_ended)
  const handoffRate = pct(k.handoffs_30d, k.conversations_30d)
  const mensajes = messageSplit(data.messages_30d)

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          Actualizado {new Date(dataUpdatedAt).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })} · se refresca cada 5 minutos
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw size={13} className={isFetching ? 'animate-spin' : ''} /> Actualizar
        </button>
      </div>

      {/* ─── Dinero y cuentas ─── */}
      <section>
        <SectionTitle>Dinero y cuentas</SectionTitle>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Kpi label="MRR estimado" value={formatMxn(k.mrr_cents)} hint="Precios de lista sin IVA: planes activos (el anual entre 12) y add-ons recurrentes." hero />
          <Kpi label="Pagando" value={k.companies_active} hint={`${k.companies_past_due} con pago atrasado`} />
          <Kpi label="En prueba" value={k.companies_trialing} hint={`${k.signups_30d} altas en 30 días`} />
          <Kpi
            label="Prueba → pago"
            value={conversion === null ? '—' : `${conversion}%`}
            hint={`${k.trials_converted} de ${k.trials_ended} pruebas terminadas`}
          />
        </div>
      </section>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card title="Empresas por plan" subtitle="Pagando y en prueba">
          <BarList
            rows={data.by_plan.map(p => ({
              key: p.slug,
              label: p.name,
              value: p.active + p.trialing,
              detail: `${p.active} pagando · ${p.trialing} en prueba${p.mrr_cents ? ` · ${formatMxn(p.mrr_cents)}/mes` : ''}`,
            }))}
            empty="Todavía no hay empresas pagando o en prueba."
          />
        </Card>
        <Card title="Altas por mes" subtitle="Empresas nuevas y cuántas de ellas pagan hoy">
          <MonthBars rows={data.signups_by_month} />
        </Card>
      </div>

      {/* ─── Actividad ─── */}
      <section>
        <SectionTitle>Actividad (últimos 30 días)</SectionTitle>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Kpi label="Empresas activas" value={k.active_companies_30d} hint={`${k.active_companies_7d} en los últimos 7 días · recibieron mensajes`} />
          <Kpi label="Conversaciones" value={k.conversations_30d.toLocaleString('es-MX')} hint={`${mensajes.clientes.toLocaleString('es-MX')} mensajes de clientes`} />
          <Kpi
            label="Respuestas de la IA"
            value={mensajes.iaPct === null ? '—' : `${mensajes.iaPct}%`}
            hint={`${mensajes.ia.toLocaleString('es-MX')} de la IA · ${mensajes.equipo.toLocaleString('es-MX')} del equipo`}
          />
          <Kpi
            label="Pasan a humano"
            value={handoffRate === null ? '—' : `${handoffRate}%`}
            hint={`${k.handoffs_30d} solicitudes de humano`}
          />
        </div>
      </section>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card title="Canales" subtitle="Mensajes de clientes en 30 días">
          <BarList
            rows={data.channels_30d.map(c => ({ key: c.channel, label: channelName(c.channel), value: c.messages }))}
            empty="Sin mensajes en los últimos 30 días."
          />
        </Card>
        <Card title="Industrias" subtitle="Empresas pagando o en prueba">
          <BarList
            rows={data.by_industry.map(i => ({ key: i.name, label: i.name, value: i.companies }))}
            empty="Sin empresas."
          />
        </Card>
      </div>

      {/* ─── Add-ons y uso ─── */}
      <div className="grid lg:grid-cols-2 gap-6">
        <Card title="Add-ons recurrentes" subtitle="Activos hoy">
          <BarList
            rows={data.addons.map(a => ({
              key: a.id,
              label: a.name,
              value: a.companies,
              detail: `${a.companies} ${a.companies === 1 ? 'empresa' : 'empresas'} · ${formatMxn(a.mrr_cents)}/mes`,
            }))}
            empty="Nadie tiene add-ons recurrentes activos."
          />
        </Card>
        <Card title="Paquetes comprados" subtitle="Últimos 90 días">
          <BarList
            rows={data.packs_90d.map(p => ({
              key: p.id,
              label: p.name,
              value: p.purchases,
              detail: `${p.purchases} ${p.purchases === 1 ? 'compra' : 'compras'} · ${formatMxn(p.revenue_cents)}`,
            }))}
            empty="No se han comprado paquetes en 90 días."
          />
        </Card>
      </div>

      <p className="text-sm text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
        <strong className="text-slate-900">{k.near_limit}</strong>{' '}
        {k.near_limit === 1 ? 'empresa lleva' : 'empresas llevan'} 80% o más de algún límite de su plan en este periodo.
        El detalle por empresa está en la pestaña Uso.
      </p>
    </div>
  )
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">{children}</h2>
}

function Kpi({ label, value, hint, hero = false }: { label: string; value: string | number; hint?: string; hero?: boolean }) {
  return (
    <div className={`rounded-2xl border p-4 ${hero ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-200'}`}>
      <p className={`text-xs font-bold ${hero ? 'text-white/80' : 'text-slate-500'}`}>{label}</p>
      <p className={`mt-1 text-2xl font-black tabular-nums ${hero ? 'text-white' : 'text-slate-900'}`}>{value}</p>
      {hint && <p className={`mt-1 text-[11px] leading-snug ${hero ? 'text-white/75' : 'text-slate-500'}`}>{hint}</p>}
    </div>
  )
}

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5">
      <p className="text-sm font-bold text-slate-900">{title}</p>
      {subtitle && <p className="text-xs text-slate-500 mb-4">{subtitle}</p>}
      {children}
    </div>
  )
}

/** Barras horizontales de una sola serie; el valor va escrito al lado. */
function BarList({ rows, empty }: { rows: { key: string; label: string; value: number; detail?: string }[]; empty: string }) {
  if (rows.length === 0) return <p className="text-sm text-slate-400">{empty}</p>
  const max = Math.max(1, ...rows.map(r => r.value))
  return (
    <ul className="space-y-3">
      {rows.map(r => (
        <li key={r.key} title={r.detail ?? `${r.label}: ${r.value.toLocaleString('es-MX')}`}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="font-medium text-slate-700 truncate">{r.label}</span>
            <span className="font-bold text-slate-900 tabular-nums">{r.value.toLocaleString('es-MX')}</span>
          </div>
          <div className="mt-1 h-2 bg-slate-100 rounded-full overflow-hidden">
            <div className="h-full rounded-full bg-indigo-600" style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} />
          </div>
          {r.detail && <p className="mt-0.5 text-[11px] text-slate-500">{r.detail}</p>}
        </li>
      ))}
    </ul>
  )
}

/** Altas por mes: barra de altas con la parte que hoy paga marcada encima. */
function MonthBars({ rows }: { rows: AdminMetrics['signups_by_month'] }) {
  const max = Math.max(1, ...rows.map(r => r.signups))
  return (
    <div>
      <div className="flex items-end gap-3 h-40">
        {rows.map(r => (
          <div
            key={r.month}
            className="flex-1 h-full flex flex-col justify-end items-center"
            title={`${monthLabel(r.month)}: ${r.signups} altas, ${r.paying_now} pagan hoy`}
          >
            <span className="mb-1 text-xs font-bold text-slate-900 tabular-nums">{r.signups}</span>
            <div
              className="w-full max-w-10 rounded-t-[4px] bg-indigo-200 flex flex-col justify-end overflow-hidden"
              style={{ height: `${(r.signups / max) * 100}%`, minHeight: r.signups ? 4 : 0 }}
            >
              {r.paying_now > 0 && (
                <div className="w-full bg-indigo-600 border-t-2 border-white" style={{ height: `${(r.paying_now / r.signups) * 100}%` }} />
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="flex gap-3 mt-2 border-t border-slate-200 pt-1.5">
        {rows.map(r => (
          <span key={r.month} className="flex-1 text-center text-[11px] text-slate-500">{monthLabel(r.month)}</span>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-4 text-[11px] text-slate-600">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-indigo-200" /> Altas</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-indigo-600" /> Pagan hoy</span>
      </div>
    </div>
  )
}
