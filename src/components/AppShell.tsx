import React from 'react';
import {
  Activity,
  Bell,
  BellOff,
  Bot,
  Globe,
  Moon,
  Router,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { useAppContext, type MainSection } from '../context/AppContext';
import type { SavedNetwork } from '../types/network';
import type { ConnectionAlert } from '../types/notification';
import { ConnectionAlertBanner } from './ConnectionAlertBanner';

interface AppShellProps {
  networks: SavedNetwork[];
  alerts: ConnectionAlert[];
  alertsEnabled: boolean;
  onDismissAlert: (id: string) => void;
  onToggleAlerts: () => void;
  children: React.ReactNode;
}

export function AppShell({
  networks,
  alerts,
  alertsEnabled,
  onDismissAlert,
  onToggleAlerts,
  children,
}: AppShellProps) {
  const {
    t,
    language,
    toggleLanguage,
    theme,
    toggleTheme,
    activeSection,
    setActiveSection,
    selectedNetworkId,
    setSelectedNetworkId,
    telegram,
  } = useAppContext();

  const navItems: Array<{
    id: MainSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'networks', label: t.nav.networks, icon: Router },
    { id: 'monitoring', label: t.nav.monitoring, icon: Activity },
    { id: 'assistant', label: t.nav.assistant, icon: Bot },
  ];

  const envLabel = telegram.isTelegram
    ? telegram.initDataPresent
      ? t.env.telegramVerified
      : t.env.telegramClient
    : t.env.devFallback;

  const selectedNetwork = networks.find((n) => n.id === selectedNetworkId) ?? null;

  return (
    <div className="min-h-[var(--tg-viewport-height)] flex flex-col lg:flex-row bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 xl:w-72 lg:shrink-0 flex-col border-e border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="px-5 py-5 border-b border-slate-200 dark:border-slate-800 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
              {t.appName}
            </div>
            <span className="px-1.5 py-0.5 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-[10px] font-bold tracking-wider text-blue-700 dark:text-blue-300 whitespace-nowrap shrink-0">
              {t.simulation.badge}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-blue-700 dark:text-blue-400">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{t.readOnlyBadge}</span>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1" aria-label={language === 'ar' ? 'التنقل الرئيسي' : 'Main navigation'}>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveSection(item.id)}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/50 ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          {networks.length > 0 ? (
            <>
              <div className="space-y-1.5">
                <label
                  htmlFor="desktop-active-network"
                  className="block text-xs font-medium text-slate-500 dark:text-slate-400"
                >
                  {t.common.activeNetwork}
                </label>
                <select
                  id="desktop-active-network"
                  value={selectedNetworkId ?? ''}
                  onChange={(e) => setSelectedNetworkId(e.target.value || null)}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                >
                  {networks.map((net) => (
                    <option key={net.id} value={net.id}>
                      {net.name} ({net.host})
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={onToggleAlerts}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center justify-between gap-2"
              >
                <span className="truncate">
                  {alertsEnabled
                    ? t.notifications.alertsEnabledLabel
                    : t.notifications.alertsMutedLabel}
                </span>
                {alertsEnabled ? (
                  <Bell className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                ) : (
                  <BellOff className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                )}
              </button>
            </>
          ) : null}

          <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1">
            <p>{envLabel}</p>
            {telegram.user ? (
              <p className="font-mono-tabular text-slate-700 dark:text-slate-300 truncate">
                {telegram.user.username ? `@${telegram.user.username}` : telegram.user.firstName}
              </p>
            ) : null}
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (Safe-area aware; scrolls cleanly on compact/landscape phones) */}
        <header className="lg:sticky lg:top-0 [@media(min-height:680px)]:sticky [@media(min-height:680px)]:top-0 z-30 min-h-[52px] [@media(max-height:500px)]:min-h-[44px] lg:min-h-16 px-3 sm:px-4 lg:px-8 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md flex items-center justify-between gap-2 sm:gap-4 pt-safe">
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
            <span className="lg:hidden text-xs min-[360px]:text-sm font-bold tracking-tight text-slate-900 dark:text-white truncate">
              {t.appName}
            </span>
            <span className="hidden lg:inline text-base font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
              {navItems.find((n) => n.id === activeSection)?.label}
            </span>
            <span className="lg:hidden px-1.5 py-0.5 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-[10px] font-bold tracking-wider text-blue-700 dark:text-blue-300 whitespace-nowrap shrink-0">
              {t.simulation.badge}
            </span>
            {selectedNetwork ? (
              <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 truncate">
                · {selectedNetwork.name}
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleLanguage}
              className="min-h-[40px] px-2 sm:px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/50"
              aria-label={language === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
            >
              <Globe className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t.common.languageLabel}</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="min-h-[40px] min-w-[40px] px-2 sm:px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/50"
              aria-label={theme === 'dark' ? t.common.lightMode : t.common.darkMode}
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4 text-slate-600" aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        {/* Scrollable Content */}
        <main className="flex-1 w-full max-w-6xl xl:max-w-7xl 2xl:max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-5 pb-[calc(4.75rem+var(--tg-safe-bottom))] lg:pb-8 space-y-4 sm:space-y-5">
          {/* Mobile active network & environment indicator */}
          <div className="lg:hidden flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate min-w-0 flex-1">{envLabel}</span>
            {networks.length > 0 ? (
              <div className="flex items-center gap-1.5 shrink-0 max-w-full">
                <button
                  type="button"
                  onClick={onToggleAlerts}
                  aria-label={
                    alertsEnabled
                      ? t.notifications.alertsEnabledLabel
                      : t.notifications.alertsMutedLabel
                  }
                  className="min-h-[40px] min-w-[40px] px-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/50"
                >
                  {alertsEnabled ? (
                    <Bell className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  ) : (
                    <BellOff className="w-4 h-4 text-slate-400" aria-hidden="true" />
                  )}
                </button>
                <select
                  aria-label={t.common.activeNetwork}
                  value={selectedNetworkId ?? ''}
                  onChange={(e) => setSelectedNetworkId(e.target.value || null)}
                  className="min-w-0 max-w-[140px] min-[375px]:max-w-[180px] sm:max-w-[260px] min-h-[40px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                >
                  {networks.map((net) => (
                    <option key={net.id} value={net.id}>
                      {net.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>

          <ConnectionAlertBanner
            alerts={alerts}
            onDismiss={onDismissAlert}
            onInspectNetwork={(networkId) => {
              setSelectedNetworkId(networkId);
              setActiveSection('monitoring');
            }}
          />

          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (3 main sections, landscape-aware & safe-area) */}
      <nav
        aria-label={language === 'ar' ? 'التنقل على الهاتف' : 'Mobile navigation'}
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 min-h-[56px] [@media(max-height:500px)]:min-h-[46px] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-3 items-center pb-safe"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => setActiveSection(item.id)}
              className={`min-h-[46px] [@media(max-height:500px)]:min-h-[40px] px-1 flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/50 ${
                active
                  ? 'text-blue-600 dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-5 h-5 [@media(max-height:500px)]:w-4 [@media(max-height:500px)]:h-4 shrink-0" aria-hidden="true" />
              <span className="truncate max-w-[96%]">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
