import { Search, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import type { SubscriberRecord, SubscribersResponse } from '../types/monitoring';
import { formatBytes, textOrUnavailable } from '../utils/formatters';
import { StatusIndicator } from './StatusBadge';

const EMPTY_SUBSCRIBERS: SubscriberRecord[] = [];

interface SubscribersSectionProps {
  data: SubscribersResponse | null;
}

export function SubscribersSection({ data }: SubscribersSectionProps) {
  const { t } = useAppContext();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const subscribers = data?.subscribers ?? EMPTY_SUBSCRIBERS;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subscribers.filter((item) => {
      if (filter !== 'all' && item.status !== filter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.ipAddress?.toLowerCase().includes(q) ?? false) ||
        (item.macAddress?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [subscribers, search, filter]);

  const isDisconnected = !data || data.status === 'disconnected';

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.monitoring.subscribersTitle}
            </h3>
            {!isDisconnected ? (
              <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                ({filtered.length}/{subscribers.length})
              </span>
            ) : null}
          </div>
          {data && data.status === 'connected' && data.sourcesDetected.length > 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {data.sourcesDetected.map((s) => s.toUpperCase()).join(' · ')}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1 sm:w-64">
            <Search
              className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label={t.monitoring.searchSubscribers}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.monitoring.searchSubscribers}
              className="w-full min-h-[42px] ps-9 pe-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
            />
          </div>

          <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
            {(['all', 'active', 'inactive'] as const).map((tab) => {
              const label =
                tab === 'all'
                  ? t.monitoring.filterAll
                  : tab === 'active'
                  ? t.monitoring.filterActive
                  : t.monitoring.filterInactive;
              const active = filter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(tab)}
                  className={`min-h-[38px] px-2.5 sm:px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {isDisconnected ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-10 px-4 text-center space-y-1">
          <Users className="w-6 h-6 text-slate-400 mx-auto" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            {t.common.disconnected}
          </p>
        </div>
      ) : subscribers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-10 px-4 text-center space-y-1">
          <Users className="w-6 h-6 text-slate-400 mx-auto" aria-hidden="true" />
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t.monitoring.noSubscribers}
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-8 px-4 text-center">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t.monitoring.noSubscribersFiltered}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile tap-friendly list */}
          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
            {filtered.map((sub) => (
              <div key={sub.id} className="py-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {sub.name}
                    </span>
                    <span className="text-[11px] font-mono-tabular uppercase text-slate-400 dark:text-slate-500 shrink-0">
                      · {sub.source}
                    </span>
                  </div>
                  <StatusIndicator status={sub.status} />
                </div>
                <div dir="ltr" className="flex flex-wrap items-center justify-start gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                  <span>{textOrUnavailable(sub.ipAddress, t.common.unavailable)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{textOrUnavailable(sub.macAddress, t.common.unavailable)}</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    {t.monitoring.columns.duration}:{' '}
                    <span dir="ltr" className="font-mono-tabular text-slate-700 dark:text-slate-300">
                      {textOrUnavailable(sub.uptime, t.common.unavailable)}
                    </span>
                  </span>
                  <span>
                    {t.monitoring.columns.traffic}:{' '}
                    <span className="font-mono-tabular text-slate-700 dark:text-slate-300">
                      {formatBytes(sub.totalTrafficBytes, t.common.unavailable)}
                    </span>
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Tablet / Desktop high-density data table */}
          <div className="hidden md:block overflow-x-auto pb-1">
            <table className="w-full text-start border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  <th className="py-2.5 pe-3 text-start">{t.monitoring.columns.name}</th>
                  <th className="py-2.5 px-3 text-start">{t.monitoring.columns.ip}</th>
                  <th className="py-2.5 px-3 text-start">{t.monitoring.columns.mac}</th>
                  <th className="py-2.5 px-3 text-start">{t.monitoring.columns.duration}</th>
                  <th className="py-2.5 px-3 text-start">{t.monitoring.columns.traffic}</th>
                  <th className="py-2.5 px-3 text-start">{t.monitoring.columns.source}</th>
                  <th className="py-2.5 ps-3 text-end">{t.monitoring.columns.status}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                {filtered.map((sub) => (
                  <tr
                    key={sub.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2.5 pe-3 font-medium text-slate-900 dark:text-slate-100 max-w-[180px] truncate">
                      {sub.name}
                    </td>
                    <td dir="ltr" className="py-2.5 px-3 font-mono-tabular text-xs text-slate-600 dark:text-slate-300 text-start whitespace-nowrap">
                      {textOrUnavailable(sub.ipAddress, t.common.unavailable)}
                    </td>
                    <td dir="ltr" className="py-2.5 px-3 font-mono-tabular text-xs text-slate-600 dark:text-slate-300 text-start whitespace-nowrap">
                      {textOrUnavailable(sub.macAddress, t.common.unavailable)}
                    </td>
                    <td dir="ltr" className="py-2.5 px-3 font-mono-tabular text-xs text-slate-600 dark:text-slate-300 text-start whitespace-nowrap">
                      {textOrUnavailable(sub.uptime, t.common.unavailable)}
                    </td>
                    <td className="py-2.5 px-3 font-mono-tabular text-xs text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {formatBytes(sub.totalTrafficBytes, t.common.unavailable)}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-500 dark:text-slate-400 uppercase font-mono-tabular whitespace-nowrap">
                      {sub.source}
                    </td>
                    <td className="py-2.5 ps-3 text-end whitespace-nowrap">
                      <StatusIndicator status={sub.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
