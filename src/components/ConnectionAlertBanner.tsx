import { CheckCircle2, WifiOff, X } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import type { ConnectionAlert } from '../types/notification';
import { formatDateTime } from '../utils/formatters';

interface ConnectionAlertBannerProps {
  alerts: ConnectionAlert[];
  onDismiss: (id: string) => void;
  onInspectNetwork: (networkId: string) => void;
}

export function ConnectionAlertBanner({
  alerts,
  onDismiss,
  onInspectNetwork,
}: ConnectionAlertBannerProps) {
  const { t, language } = useAppContext();

  if (alerts.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2.5" aria-live="assertive">
      {alerts.map((alert) => {
        const isDrop = alert.kind === 'connection_drop';
        return (
          <div
            key={alert.id}
            role="alert"
            className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              isDrop
                ? 'border-rose-200 dark:border-rose-800/70 bg-rose-50/90 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200'
                : 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/90 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
            }`}
          >
            <div className="flex items-start gap-3 min-w-0">
              {isDrop ? (
                <WifiOff className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-semibold">
                  {isDrop ? t.notifications.dropTitle : t.notifications.recoveredTitle}:{' '}
                  <span>{alert.networkName}</span>
                </p>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs opacity-85">
                  <span dir="ltr" className="font-mono-tabular">
                    {alert.host}:{alert.port}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {formatDateTime(alert.detectedAt, language, t.common.unavailable)}
                  </span>
                </div>
                {alert.errorMessage ? (
                  <p className="text-xs opacity-90 break-words">{alert.errorMessage}</p>
                ) : null}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onInspectNetwork(alert.networkId)}
                className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                {t.notifications.openNetwork}
              </button>
              <button
                type="button"
                onClick={() => onDismiss(alert.id)}
                aria-label={t.notifications.dismiss}
                className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
