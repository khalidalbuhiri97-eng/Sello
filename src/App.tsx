import { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, MessageSquareText, Package, RefreshCw } from 'lucide-react';
import { CatalogScreen } from './components/CatalogScreen';
import { ConversationsScreen } from './components/ConversationsScreen';
import { SupabaseAlertScreen } from './components/SupabaseAlertScreen';
import { TenantSettingsScreen } from './components/TenantSettingsScreen';
import { classifySupabaseError, supabaseEnvStatus } from './lib/supabase';
import { fetchTenants } from './services/tenantService';
import type { AppTab, Tenant } from './types/database';

const SELECTED_TENANT_STORAGE_KEY = 'sello_selected_tenant_id';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('conversations');
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(SELECTED_TENANT_STORAGE_KEY);
    } catch {
      return null;
    }
  });

  const [bootLoading, setBootLoading] = useState(supabaseEnvStatus.isConfigured);
  const [dbError, setDbError] = useState<{
    mode: 'missing_tables' | 'connection_error';
    message: string;
  } | null>(null);

  const loadInitialTenants = useCallback(async () => {
    if (!supabaseEnvStatus.isConfigured) {
      setBootLoading(false);
      return;
    }

    setBootLoading(true);
    setDbError(null);
    try {
      const list = await fetchTenants();
      setTenants(list);
      setSelectedTenantId((prev) => {
        if (prev && list.some((t) => t.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
      if (list.length === 0) {
        setActiveTab('settings');
      }
    } catch (err) {
      const info = classifySupabaseError(err);
      setDbError({
        mode: info.isMissingTable ? 'missing_tables' : 'connection_error',
        message: info.message,
      });
    } finally {
      setBootLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInitialTenants();
  }, [loadInitialTenants]);

  useEffect(() => {
    try {
      if (selectedTenantId) {
        localStorage.setItem(SELECTED_TENANT_STORAGE_KEY, selectedTenantId);
      } else {
        localStorage.removeItem(SELECTED_TENANT_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, [selectedTenantId]);

  const selectedTenant = useMemo(
    () => tenants.find((t) => t.id === selectedTenantId) ?? null,
    [tenants, selectedTenantId],
  );

  // 1. Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY alert screen
  if (!supabaseEnvStatus.isConfigured) {
    return <SupabaseAlertScreen mode="missing_env" />;
  }

  // 2. Missing database tables or connection error alert screen
  if (dbError) {
    return (
      <SupabaseAlertScreen
        mode={dbError.mode}
        errorMessage={dbError.message}
        onRetry={loadInitialTenants}
      />
    );
  }

  // 3. Initial loading screen
  if (bootLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="text-xl font-bold text-slate-900 tracking-tight">Sello</div>
          <p className="text-sm text-slate-500">جاري تحميل بيانات الشركات من Supabase...</p>
        </div>
      </div>
    );
  }

  const navItems: Array<{ key: AppTab; label: string; icon: typeof MessageSquareText }> = [
    { key: 'conversations', label: 'المحادثات والعروض', icon: MessageSquareText },
    { key: 'catalog', label: 'الكتالوج والأسعار', icon: Package },
    { key: 'settings', label: 'إعداد الشركة', icon: Building2 },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Sidebar (RTL right side) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-l border-slate-200 sticky top-0 h-screen">
        <div className="h-16 px-6 border-b border-slate-200 flex items-center justify-between">
          <span className="text-xl font-bold tracking-tight text-slate-900">Sello</span>
        </div>

        {/* Active Tenant Selector in Sidebar */}
        <div className="p-4 border-b border-slate-200">
          <label
            htmlFor="sidebar-tenant-select"
            className="block text-xs font-medium text-slate-500 mb-1.5"
          >
            الشركة النشطة
          </label>
          {tenants.length > 0 ? (
            <select
              id="sidebar-tenant-select"
              value={selectedTenant?.id ?? ''}
              onChange={(e) => setSelectedTenantId(e.target.value)}
              className="w-full min-h-[40px] px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          ) : (
            <div className="text-xs text-slate-500 py-1">لا توجد شركات بعد</div>
          )}
        </div>

        {/* Sidebar Navigation */}
        <nav className="flex-1 p-3 space-y-1" aria-label="التنقل الرئيسي">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-50 text-emerald-900 font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`w-5 h-5 shrink-0 ${active ? 'text-emerald-700' : 'text-slate-400'}`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200">
          <button
            type="button"
            onClick={loadInitialTenants}
            className="w-full min-h-[40px] px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors inline-flex items-center justify-center gap-2"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>مزامنة البيانات</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Mobile Top Bar (48px height, adheres strictly to <=15% sticky cap) */}
        <header className="lg:hidden sticky top-0 z-30 h-12 px-4 bg-white/95 backdrop-blur-md border-b border-slate-200 flex items-center justify-between gap-4">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Sello
          </span>

          <div className="flex items-center gap-2 min-w-0">
            {tenants.length > 0 && (
              <select
                aria-label="تبديل الشركة"
                value={selectedTenant?.id ?? ''}
                onChange={(e) => setSelectedTenantId(e.target.value)}
                className="max-w-[175px] h-9 px-2.5 bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold text-slate-900 truncate focus:outline-none"
              >
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={loadInitialTenants}
              className="h-9 w-9 flex items-center justify-center text-slate-600 hover:text-slate-900 rounded-lg shrink-0"
              aria-label="تحديث البيانات"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Content Viewport */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 py-5 sm:px-6 lg:px-8 lg:py-7 pb-24 lg:pb-8">
          {activeTab === 'conversations' && (
            <ConversationsScreen
              tenant={selectedTenant}
              onGoToSettings={() => setActiveTab('settings')}
            />
          )}
          {activeTab === 'catalog' && (
            <CatalogScreen
              tenant={selectedTenant}
              onGoToSettings={() => setActiveTab('settings')}
            />
          )}
          {activeTab === 'settings' && (
            <TenantSettingsScreen
              tenants={tenants}
              selectedTenant={selectedTenant}
              onSelectTenant={(id) => setSelectedTenantId(id)}
              onTenantsUpdated={(nextList, nextSelectedId) => {
                setTenants(nextList);
                if (nextSelectedId !== undefined) {
                  setSelectedTenantId(nextSelectedId);
                }
              }}
            />
          )}
        </main>
      </div>

      {/* Fixed Mobile Bottom Navigation Bar (56px height + safe area) */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
        aria-label="التنقل السفلي"
      >
        <div className="grid grid-cols-3 h-14">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
                  active ? 'text-emerald-700 font-semibold' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
