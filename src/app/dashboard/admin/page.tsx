 

'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '../../../lib/supabase'
import {
  ShieldAlert, Layers, PackageOpen, CreditCard,
  Palette, FileText, Webhook, Image as ImageIcon,
  Globe, HelpCircle, BarChart3, Users, TrendingUp, Receipt,
  type LucideIcon
} from 'lucide-react'

import TemplatesAdminTab from './tabs/TemplatesAdminTab'
import AddonsAdminTab from './tabs/AddonsAdminTab'
import PlansAdminTab from './tabs/PlansAdminTab'
import BrandingAdminTab from './tabs/BrandingAdminTab'
import LandingAdminTab from './tabs/LandingAdminTab'
import LegalAdminTab from './tabs/LegalAdminTab'
import WebhooksAdminTab from './tabs/WebhooksAdminTab'
import SiteContentAdminTab from './tabs/SiteContentAdminTab'
import HelpCenterAdminTab from '../../../components/HelpCenterAdminTab'
import AuditAdminTab from './tabs/AuditAdminTab'
import AccountsAdminTab from './tabs/AccountsAdminTab'
import InvoicingAdminTab from './tabs/InvoicingAdminTab'
import AdminUsageTab from '../../../components/AdminUsageTab'
import MetricsAdminTab from './tabs/MetricsAdminTab'
import IAnswerLoader from '../../../components/IAnswerLoader'

// ============================================================================
// Admin Page
// ----------------------------------------------------------------------------
// Solo accesible para usuarios con profiles.is_admin = true (verificado por
// is_current_user_admin() y por RLS en cada tabla).
//
// Las secciones van en un sidebar interno igual al de Gestor de Clientes
// (crm/layout.tsx): vertical en desktop y tabs scrolleables en mobile.
// ============================================================================

type TabId = 'metrics' | 'plans' | 'accounts' | 'templates' | 'addons' | 'branding' | 'landing' | 'site' | 'helpdesk' | 'legal' | 'webhooks' | 'audit' | 'invoicing' | 'usage'

type AdminTab = { id: TabId, label: string, icon: LucideIcon }

const GROUPS: Array<{ label: string, tabs: AdminTab[] }> = [
  { label: 'Negocio', tabs: [
    { id: 'metrics',   label: 'Métricas',      icon: TrendingUp },
    { id: 'usage',     label: 'Uso',           icon: BarChart3 },
    { id: 'accounts',  label: 'Cuentas',       icon: Users },
    { id: 'invoicing', label: 'Facturación',   icon: Receipt },
  ] },
  { label: 'Producto', tabs: [
    { id: 'plans',     label: 'Planes',        icon: CreditCard },
    { id: 'addons',    label: 'Addons',        icon: PackageOpen },
    { id: 'templates', label: 'Plantillas',    icon: Layers },
  ] },
  { label: 'Sitio', tabs: [
    { id: 'branding',  label: 'Marca',         icon: Palette },
    { id: 'landing',   label: 'Landing v1',    icon: ImageIcon },
    { id: 'site',      label: 'Sitio público', icon: Globe },
    { id: 'helpdesk',  label: 'Helpdesk',      icon: HelpCircle },
    { id: 'legal',     label: 'Legal',         icon: FileText },
  ] },
  { label: 'Sistema', tabs: [
    { id: 'webhooks',  label: 'Webhooks',      icon: Webhook },
    { id: 'audit',     label: 'Auditoría',     icon: ShieldAlert },
  ] },
]

const TABS = GROUPS.flatMap(g => g.tabs)

export default function AdminPage() {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<TabId>('metrics')
  const [authorized, setAuthorized] = useState<boolean | null>(null)

  useEffect(() => {
    async function checkAccess() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        router.push('/login')
        return
      }
      const { data: profile } = await supabase
        .from('profiles')
        .select('is_admin')
        .eq('id', user.id)
        .single()

      setAuthorized(!!profile?.is_admin)
    }
    checkAccess()
  }, [router])

  if (authorized === null) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <IAnswerLoader size={40} />
      </div>
    )
  }

  if (!authorized) {
    return (
      <div className="max-w-md mx-auto mt-20 p-8 bg-white border border-slate-200 rounded-3xl text-center">
        <ShieldAlert size={40} className="text-rose-500 mx-auto mb-4" />
        <h1 className="text-xl font-black text-slate-900 mb-2">Acceso restringido</h1>
        <p className="text-sm text-slate-500 font-medium">
          Este panel es solo para administradores de la plataforma.
        </p>
      </div>
    )
  }

  const currentTab = TABS.find(t => t.id === activeTab) ?? TABS[0]

  return (
    <div className="flex flex-col lg:flex-row lg:h-[calc(100vh-80px)] bg-slate-50">

      {/* ── MOBILE: tabs horizontales scrolleables ─────────────────────── */}
      <div className="lg:hidden bg-white border-b border-slate-200 shadow-sm">
        <nav className="flex gap-1 overflow-x-auto px-3 py-2 scrollbar-hide">
          {TABS.map(tab => {
            const Icon = tab.icon
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`shrink-0 flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                  isActive ? 'bg-slate-900 text-white shadow-md' : 'text-slate-600 bg-slate-100 hover:bg-slate-200'
                }`}
              >
                <Icon size={14} className={isActive ? 'text-white' : 'text-slate-400'} />
                <span>{tab.label}</span>
              </button>
            )
          })}
        </nav>
      </div>

      {/* ── DESKTOP: Sidebar interno ────────────────────────────────────── */}
      <aside className="hidden lg:flex w-64 bg-white border-r border-slate-200 shrink-0 flex-col">
        <div className="px-5 pt-6 pb-5 border-b border-slate-100">
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-1">
            Master control
          </p>
          <h2 className="text-base font-black text-slate-900 tracking-tight">
            Panel de Administración
          </h2>
        </div>

        <nav className="flex-1 p-3 overflow-y-auto space-y-4">
          {GROUPS.map(group => (
            <div key={group.label}>
              <p className="px-3 mb-1.5 text-[10px] font-black text-slate-400 uppercase tracking-[0.15em]">{group.label}</p>
              <div className="space-y-0.5">
                {group.tabs.map(tab => {
                  const Icon = tab.icon
                  const isActive = activeTab === tab.id
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-bold transition-all text-left ${
                        isActive ? 'bg-slate-900 text-white shadow-md' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <Icon size={16} className={isActive ? 'text-white' : 'text-slate-400'} />
                      <span className="flex-1">{tab.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>
      </aside>

      {/* ── Content area ────────────────────────────────────────────────── */}
      <div className="flex-1 min-w-0 flex flex-col lg:overflow-hidden">
        <header className="bg-white border-b border-slate-200 px-4 py-4 lg:px-8 lg:py-5 shrink-0">
          <h1 className="text-xl lg:text-2xl font-black text-slate-900 tracking-tight">{currentTab.label}</h1>
        </header>

        <div className="flex-1 lg:overflow-y-auto px-4 py-6 lg:px-8 pb-20">
          <div>
            {activeTab === 'metrics'   && <MetricsAdminTab />}
            {activeTab === 'plans'     && <PlansAdminTab />}
            {activeTab === 'accounts'  && <AccountsAdminTab />}
            {activeTab === 'templates' && <TemplatesAdminTab />}
            {activeTab === 'addons'    && <AddonsAdminTab />}
            {activeTab === 'branding'  && <BrandingAdminTab />}
            {activeTab === 'landing'   && <LandingAdminTab />}
            {activeTab === 'site'      && <SiteContentAdminTab />}
            {activeTab === 'helpdesk'  && <HelpCenterAdminTab />}
            {activeTab === 'legal'     && <LegalAdminTab />}
            {activeTab === 'webhooks'  && <WebhooksAdminTab />}
            {activeTab === 'audit'     && <AuditAdminTab />}
            {activeTab === 'invoicing' && <InvoicingAdminTab />}
            {activeTab === 'usage'     && <AdminUsageTab />}
          </div>
        </div>
      </div>
    </div>
  )
}
