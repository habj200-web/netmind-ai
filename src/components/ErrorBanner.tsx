import { AlertTriangle, RefreshCw, ShieldAlert } from 'lucide-react';
import { useAppContext } from '../context/AppContext';

interface ErrorBannerProps {
  title: string;
  message: string;
  errorCode?: string | null;
  onRetry?: () => void;
  variant?: 'error' | 'warning';
}

export function ErrorBanner({
  title,
  message,
  errorCode,
  onRetry,
  variant = 'error',
}: ErrorBannerProps) {
  const { t } = useAppContext();
  const Icon = variant === 'warning' ? AlertTriangle : ShieldAlert;

  const containerClasses =
    variant === 'warning'
      ? 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200'
      : 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200';

  const iconClasses =
    variant === 'warning'
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-rose-600 dark:text-rose-400';

  const translatedHint =
    errorCode && errorCode in t.errors
      ? t.errors[errorCode as keyof typeof t.errors]
      : null;

  return (
    <div
      role="alert"
      className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${containerClasses}`}
    >
      <div className="flex items-start gap-3 min-w-0">
        <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${iconClasses}`} aria-hidden="true" />
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-semibold">{title}</p>
          <p className="text-xs opacity-90 break-words">
            {translatedHint || message}
          </p>
          {translatedHint && message && translatedHint !== message ? (
            <p className="text-xs font-mono-tabular opacity-75 break-words">{message}</p>
          ) : null}
        </div>
      </div>

      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{t.env.retry}</span>
        </button>
      ) : null}
    </div>
  );
}
