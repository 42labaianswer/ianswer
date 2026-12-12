'use client'

// Campañas enviadas: de 20 en 20 con "Ver más" y búsqueda por nombre de
// campaña o de plantilla (/api/campaigns/history).

import { Fragment, useEffect, useState } from 'react'
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query'
import { AlertCircle, CheckCircle2, Loader2, Search, XCircle } from 'lucide-react'

interface CampaignRow {
  id: string
  name: string
  template_name: string
  status: 'sending' | 'completed' | 'failed'
  total_recipients: number
  sent_count: number
  failed_count: number
  created_at: string
}

type FailureReasons = Record<string, { reason: string; count: number }[]>

interface HistoryPage {
  campaigns: CampaignRow[]
  failure_reasons: FailureReasons
  has_more: boolean
}

const STATUS_LABEL: Record<CampaignRow['status'], string> = {
  sending: 'Enviando',
  completed: 'Enviada',
  failed: 'Falló',
}

export const CAMPAIGN_HISTORY_KEY = 'campaigns-history'

async function fetchPage(q: string, offset: number): Promise<HistoryPage> {
  const params = new URLSearchParams({ offset: String(offset) })
  if (q) params.set('q', q)
  const res = await fetch(`/api/campaigns/history?${params}`, { cache: 'no-store' })
  const json = await res.json().catch(() => null)
  if (!json?.success) throw new Error(json?.error || 'No se pudo cargar el historial')
  return json as HistoryPage
}

function useDebounced(value: string, ms: number) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return debounced
}

export default function CampaignHistory() {
  const [search, setSearch] = useState('')
  const q = useDebounced(search.trim(), 300)

  const history = useInfiniteQuery({
    queryKey: [CAMPAIGN_HISTORY_KEY, q],
    queryFn: ({ pageParam }) => fetchPage(q, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.has_more ? pages.reduce((n, p) => n + p.campaigns.length, 0) : undefined),
    placeholderData: keepPreviousData,
    refetchOnMount: 'always',
  })

  const campaigns = history.data?.pages.flatMap(p => p.campaigns) ?? []
  const failureReasons: FailureReasons = Object.assign({}, ...(history.data?.pages.map(p => p.failure_reasons) ?? []))
  const sinNada = !history.isLoading && campaigns.length === 0

  return (
    <section>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
        <h2 className="text-sm font-bold text-slate-900">Campañas enviadas</h2>
        {(campaigns.length > 0 || q) && (
          <div className="relative sm:w-72">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              aria-label="Buscar campaña"
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        )}
      </div>

      {history.isLoading ? (
        <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 size={15} className="animate-spin" /> Cargando campañas…</p>
      ) : history.isError ? (
        <p className="text-sm text-rose-600 flex items-center gap-1.5"><AlertCircle size={15} /> {history.error.message}</p>
      ) : sinNada ? (
        <p className="text-sm text-slate-500">{q ? `No hay campañas que coincidan con "${q}".` : 'Todavía no has mandado campañas.'}</p>
      ) : (
        <>
          <div className={`bg-white border border-slate-200 rounded-2xl overflow-x-auto transition-opacity ${history.isPlaceholderData ? 'opacity-60' : ''}`}>
            <table className="w-full text-sm">
              <thead className="text-xs text-slate-500 text-left">
                <tr className="border-b border-slate-100">
                  <th className="px-4 py-3 font-bold">Campaña</th>
                  <th className="px-4 py-3 font-bold">Plantilla</th>
                  <th className="px-4 py-3 font-bold">Fecha</th>
                  <th className="px-4 py-3 font-bold text-right">Enviados</th>
                  <th className="px-4 py-3 font-bold text-right">Fallidos</th>
                  <th className="px-4 py-3 font-bold">Estado</th>
                </tr>
              </thead>
              <tbody>
                {campaigns.map(c => (
                  <Fragment key={c.id}>
                    <tr className={failureReasons[c.id]?.length ? '' : 'border-b border-slate-50 last:border-0'}>
                      <td className="px-4 py-3 font-medium text-slate-900">{c.name}</td>
                      <td className="px-4 py-3 text-slate-600">{c.template_name}</td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                        {new Date(c.created_at).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-900">{c.sent_count} / {c.total_recipients}</td>
                      <td className="px-4 py-3 text-right text-slate-600">{c.failed_count}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 text-xs font-bold ${
                          c.status === 'completed' ? 'text-emerald-700' : c.status === 'failed' ? 'text-rose-600' : 'text-slate-500'
                        }`}>
                          {c.status === 'completed' ? <CheckCircle2 size={14} /> : c.status === 'failed' ? <XCircle size={14} /> : <Loader2 size={14} className="animate-spin" />}
                          {STATUS_LABEL[c.status]}
                        </span>
                      </td>
                    </tr>
                    {failureReasons[c.id]?.length ? (
                      <tr className="border-b border-slate-50 last:border-0">
                        <td colSpan={6} className="px-4 pb-3 pt-0">
                          <ul className="space-y-0.5">
                            {failureReasons[c.id].map(r => (
                              <li key={r.reason} className="flex items-start gap-1.5 text-xs text-rose-700">
                                <AlertCircle size={13} className="shrink-0 mt-px" />
                                <span>{r.count} sin entregar: {r.reason}</span>
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          {history.hasNextPage && (
            <div className="mt-4 flex justify-center">
              <button
                type="button"
                onClick={() => void history.fetchNextPage()}
                disabled={history.isFetchingNextPage}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {history.isFetchingNextPage && <Loader2 size={15} className="animate-spin" />}
                Ver más
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
