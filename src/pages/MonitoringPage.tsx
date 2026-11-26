import {
  Activity,
  Cpu,
  HardDrive,
  Info,
  RefreshCw,
  Router,
  ShieldCheck,
  UserCheck,
  UserMinus,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useState } from 'react';
import { ErrorBanner } from '../components/ErrorBanner';
import { MetricStatCard } from '../components/MetricStatCard';
import { StatusIndicator } from '../components/StatusBadge';
import { SubscribersSection } from '../components/SubscribersSection';
import { TrafficChart } from '../components/TrafficChart';
import { VlansSection } from '../components/VlansSection';
import { useAppContext } from '../context/AppContext';
import { useMonitoringData } from '../hooks/useMonitoringData';
import type { SavedNetwork } from '../types/network';
import {
  formatBitsPerSecond,
  formatBytes,
  formatDateTime,
  formatPercent,
  textOrUnavailable,
} from '../utils/formatters';

interface MonitoringPageProps {
  networks: SavedNetwork[];
  onToggleSimulatedStatus: (id: string) => Promise<SavedNetwork>;
}

export function MonitoringPage({
  networks,
  onToggleSimulatedStatus,
}: MonitoringPageProps) {
  const { t, language, selectedNetworkId, setActiveSection } = useAppContext();
  const activeNetwork = networks.find((n) => n.id === selectedNetworkId) ?? null;
  const [togglingState, setTogglingState] = useState(false);

  const {
    monitoring,
    subscribers,
    vlans,
    traffic,
    selectedInterface,
    loading,
    refreshing,
    backendErrorCode,
    backendErrorMessage,
    refresh,
    changeTrafficInterface,
  } = useMonitoringData(activeNetwork?.id ?? null);

  if (!activeNetwork) {
    return (
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-6 py-14 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
          <Router className="w-6 h-6" aria-hidden="true" />
        </div>
        <div className="space-y-1.5 max-w-md mx-auto">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {t.common.noActiveNetwork}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t.common.selectNetworkFirst}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActiveSection('networks')}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors"
        >
          {t.common.goToNetworks}
        </button>
      </section>
    );
  }

  const isDisconnected = monitoring?.status === 'disconnected';
  const isAuthFailed = monitoring?.errorCode === 'AUTH_FAILED';
  const isNetworkConnected =
    (monitoring?.status ?? activeNetwork.lastStatus) === 'connected';

  const handleToggleConnection = async () => {
    if (togglingState) return;
    setTogglingState(true);
    try {
      await onToggleSimulatedStatus(activeNetwork.id);
      await refresh();
    } catch {
      // Refresh will surface any current monitoring error state without unhandled rejection
    } finally {
      setTogglingState(false);
    }
  };

  const throughputValue = isDisconnected
    ? t.common.disconnected
    : traffic?.currentSample
    ? `${formatBitsPerSecond(traffic.currentSample.rxBitsPerSecond, t.common.unavailable)}`
    : t.common.unavailable;

  const throughputSubtitle =
    !isDisconnected && traffic?.currentSample
      ? `TX: ${formatBitsPerSecond(traffic.currentSample.txBitsPerSecond, t.common.unavailable)}${
          traffic.selectedInterface ? ` · ${traffic.selectedInterface}` : ''
        }`
      : undefined;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              {activeNetwork.name}
            </h1>
            {monitoring ? <StatusIndicator status={monitoring.status} /> : null}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mt-1">
            <span dir="ltr" className="font-mono-tabular">
              {activeNetwork.host}:{activeNetwork.port}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              {t.readOnlyBadge}
            </span>
            <span aria-hidden="true">·</span>
            <span>{t.simulation.autoRefresh}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleToggleConnection()}
            disabled={togglingState || loading}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {isNetworkConnected ? (
              <>
                <WifiOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span>{t.simulation.simulateOffline}</span>
              </>
            ) : (
              <>
                <Wifi className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>{t.simulation.simulateOnline}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading || refreshing}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading || refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{t.common.refresh}</span>
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 px-4 py-3 flex items-start gap-2.5 text-xs text-blue-900 dark:text-blue-200">
        <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
        <span>{t.simulation.monitoringDisclaimer}</span>
      </div>

      {backendErrorMessage ? (
        <ErrorBanner
          title={t.env.loadErrorTitle}
          message={backendErrorMessage}
          errorCode={backendErrorCode}
          onRetry={() => void refresh()}
        />
      ) : null}

      {isDisconnected ? (
        <ErrorBanner
          title={
            isAuthFailed
              ? t.monitoring.authFailureBannerTitle
              : t.monitoring.disconnectedBannerTitle
          }
          message={monitoring?.errorMessage || t.common.disconnected}
          errorCode={monitoring?.errorCode}
          onRetry={() => void refresh()}
        />
      ) : null}

      {loading && !monitoring ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 h-28 animate-pulse"
            />
          ))}
        </div>
      ) : (
        <>
          {/* Router Information */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t.monitoring.routerInfoTitle}
              </h2>
              {monitoring?.checkedAt ? (
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {t.common.lastChecked}:{' '}
                  {formatDateTime(monitoring.checkedAt, language, t.common.unavailable)}
                </span>
              ) : null}
            </div>

            <div className="grid grid-cols-1 min-[380px]:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4 pt-1">
              <div className="space-y-1">
                <span className="text-xs text-slate-500 dark:text-slate-400 block">
                  {t.monitoring.routerName}
                </span>
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-mono-tabular block truncate">
                  {isDisconnected
                    ? t.common.disconnected
                    : textOrUnavailable(monitoring?.routerName, t.common.unavailable)}
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-xs text-slate-500 dark:text-slate-400 block">
                  {t.monitoring.connectionStatus}
                </span>
                <div>
                  <StatusIndicator status={monitoring?.status ?? 'unknown'} />
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-xs text-slate-500 dark:text-slate-400 block">
                  {t.monitoring.routerOsVersion}
                </span>
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-mono-tabular block truncate">
                  {isDisconnected
                    ? t.common.disconnected
                    : textOrUnavailable(monitoring?.routerOsVersion, t.common.unavailable)}
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-xs text-slate-500 dark:text-slate-400 block">
                  {t.monitoring.uptime}
                </span>
                <span dir="ltr" className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-mono-tabular block truncate text-start">
                  {isDisconnected
                    ? t.common.disconnected
                    : textOrUnavailable(monitoring?.uptime, t.common.unavailable)}
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-xs text-slate-500 dark:text-slate-400 block">
                  {t.monitoring.boardName}
                </span>
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-mono-tabular block truncate">
                  {isDisconnected
                    ? t.common.disconnected
                    : textOrUnavailable(monitoring?.boardName, t.common.unavailable)}
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-xs text-slate-500 dark:text-slate-400 block">
                  {t.monitoring.architecture}
                </span>
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-mono-tabular block truncate">
                  {isDisconnected
                    ? t.common.disconnected
                    : textOrUnavailable(monitoring?.architecture, t.common.unavailable)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
              {/* CPU Usage */}
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-300 min-w-0">
                    <Cpu className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                    <span>{t.monitoring.cpuUsage}</span>
                    {monitoring?.cpuCount ? (
                      <span className="text-slate-400 font-mono-tabular whitespace-nowrap">
                        ({monitoring.cpuCount} {language === 'ar' ? 'أنوية' : 'cores'})
                      </span>
                    ) : null}
                  </span>
                  <span className="font-semibold font-mono-tabular text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {isDisconnected
                      ? t.common.disconnected
                      : formatPercent(monitoring?.cpuLoadPercent, t.common.unavailable)}
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={t.monitoring.cpuUsage}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={!isDisconnected && monitoring?.cpuLoadPercent !== null && monitoring?.cpuLoadPercent !== undefined ? Math.round(Math.min(100, Math.max(0, monitoring.cpuLoadPercent))) : 0}
                  className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
                >
                  <div
                    className={`h-full rounded-full transition-all ${
                      (monitoring?.cpuLoadPercent ?? 0) >= 85
                        ? 'bg-rose-600'
                        : (monitoring?.cpuLoadPercent ?? 0) >= 65
                        ? 'bg-amber-500'
                        : 'bg-blue-600'
                    }`}
                    style={{
                      width: `${
                        !isDisconnected && monitoring?.cpuLoadPercent !== null && monitoring?.cpuLoadPercent !== undefined
                          ? Math.min(100, Math.max(0, monitoring.cpuLoadPercent))
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>

              {/* RAM Usage */}
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                  <span className="inline-flex flex-wrap items-center gap-1.5 font-medium text-slate-600 dark:text-slate-300 min-w-0">
                    <HardDrive className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
                    <span>{t.monitoring.ramUsage}</span>
                    {!isDisconnected && monitoring?.totalMemoryBytes ? (
                      <span className="text-slate-400 font-mono-tabular whitespace-nowrap">
                        ({formatBytes(monitoring.totalMemoryBytes - (monitoring.freeMemoryBytes ?? 0), t.common.unavailable)} /{' '}
                        {formatBytes(monitoring.totalMemoryBytes, t.common.unavailable)})
                      </span>
                    ) : null}
                  </span>
                  <span className="font-semibold font-mono-tabular text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {isDisconnected
                      ? t.common.disconnected
                      : formatPercent(monitoring?.ramUsedPercent, t.common.unavailable)}
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={t.monitoring.ramUsage}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={!isDisconnected && monitoring?.ramUsedPercent !== null && monitoring?.ramUsedPercent !== undefined ? Math.round(Math.min(100, Math.max(0, monitoring.ramUsedPercent))) : 0}
                  className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
                >
                  <div
                    className={`h-full rounded-full transition-all ${
                      (monitoring?.ramUsedPercent ?? 0) >= 85
                        ? 'bg-rose-600'
                        : (monitoring?.ramUsedPercent ?? 0) >= 70
                        ? 'bg-amber-500'
                        : 'bg-sky-600'
                    }`}
                    style={{
                      width: `${
                        !isDisconnected && monitoring?.ramUsedPercent !== null && monitoring?.ramUsedPercent !== undefined
                          ? Math.min(100, Math.max(0, monitoring.ramUsedPercent))
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Network Statistics */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3.5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.monitoring.networkStatsTitle}
            </h2>
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
              <MetricStatCard
                title={t.monitoring.totalSubscribers}
                value={
                  isDisconnected
                    ? t.common.disconnected
                    : textOrUnavailable(monitoring?.totalSubscribers, t.common.unavailable)
                }
                icon={<Users className="w-4 h-4" aria-hidden="true" />}
              />

              <MetricStatCard
                title={t.monitoring.activeSubscribers}
                tone={isDisconnected ? 'default' : 'emerald'}
                value={
                  isDisconnected
                    ? t.common.disconnected
                    : textOrUnavailable(monitoring?.activeSubscribers, t.common.unavailable)
                }
                icon={<UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />}
              />

              <MetricStatCard
                title={t.monitoring.inactiveSubscribers}
                value={
                  isDisconnected
                    ? t.common.disconnected
                    : monitoring?.inactiveSupported
                    ? textOrUnavailable(monitoring.inactiveSubscribers, t.common.unavailable)
                    : t.common.unavailable
                }
                subtitle={
                  !isDisconnected && !monitoring?.inactiveSupported
                    ? t.monitoring.inactiveUnsupportedNote
                    : undefined
                }
                icon={<UserMinus className="w-4 h-4" aria-hidden="true" />}
              />

              <MetricStatCard
                title={t.monitoring.throughputCardTitle}
                tone={isDisconnected ? 'rose' : 'blue'}
                dir={isDisconnected ? undefined : 'ltr'}
                value={throughputValue}
                subtitle={throughputSubtitle}
                icon={<Activity className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />}
              />
            </div>
          </section>

          {/* Traffic Monitoring */}
          <TrafficChart
            traffic={traffic}
            selectedInterface={selectedInterface}
            onSelectInterface={(iface) => void changeTrafficInterface(iface)}
          />

          {/* Subscribers Table */}
          <SubscribersSection data={subscribers} />

          {/* VLAN Monitoring */}
          <VlansSection data={vlans} />
        </>
      )}
    </div>
  );
}
