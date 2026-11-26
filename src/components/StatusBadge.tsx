import { CheckCircle2, HelpCircle, XCircle } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import type { ConnectionStatus } from '../types/network';

interface StatusIndicatorProps {
  status: ConnectionStatus | 'active' | 'inactive';
  compact?: boolean;
}

export function StatusIndicator({ status, compact = false }: StatusIndicatorProps) {
  const { t } = useAppContext();

  if (status === 'connected' || status === 'active') {
    const label = status === 'connected' ? t.common.connected : t.monitoring.filterActive;
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }

  if (status === 'disconnected' || status === 'inactive') {
    const label = status === 'disconnected' ? t.common.disconnected : t.monitoring.filterInactive;
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 whitespace-nowrap shrink-0">
        <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
      <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{compact ? t.common.unavailable : t.common.unknown}</span>
    </span>
  );
}
