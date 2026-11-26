import { Network } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import type { VlansResponse } from '../types/monitoring';
import { textOrUnavailable } from '../utils/formatters';

interface VlansSectionProps {
  data: VlansResponse | null;
}

export function VlansSection({ data }: VlansSectionProps) {
  const { t } = useAppContext();
  const vlans = data?.vlans ?? [];
  const isDisconnected = !data || data.status === 'disconnected';

  const getVlanStateLabel = (running: boolean | null, disabled: boolean | null) => {
    if (disabled) return t.monitoring.vlanDisabled;
    if (running === true) return t.monitoring.vlanRunning;
    if (running === false) return t.monitoring.vlanStopped;
    return t.common.unavailable;
  };

  const getVlanStateTone = (running: boolean | null, disabled: boolean | null) => {
    if (disabled) return 'text-slate-500 dark:text-slate-400';
    if (running) return 'text-emerald-700 dark:text-emerald-400';
    return 'text-amber-700 dark:text-amber-400';
  };

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          {t.monitoring.vlansTitle}
        </h3>
        {!isDisconnected ? (
          <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
            {vlans.length}
          </span>
        ) : null}
      </div>

      {isDisconnected ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-8 px-4 text-center space-y-1">
          <Network className="w-6 h-6 text-slate-400 mx-auto" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            {t.common.disconnected}
          </p>
        </div>
      ) : vlans.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-8 px-4 text-center space-y-1">
          <Network className="w-6 h-6 text-slate-400 mx-auto" aria-hidden="true" />
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t.monitoring.noVlans}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile tap-friendly VLAN list */}
          <div className="sm:hidden divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
            {vlans.map((vlan) => {
              const stateLabel = getVlanStateLabel(vlan.running, vlan.disabled);
              const stateTone = getVlanStateTone(vlan.running, vlan.disabled);
              return (
                <div key={vlan.id} className="py-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {vlan.name}
                    </span>
                    <span className={`text-xs font-medium whitespace-nowrap shrink-0 ${stateTone}`}>
                      {stateLabel}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      {t.monitoring.vlanColumns.vlanId}:{' '}
                      <span className="font-mono-tabular text-slate-800 dark:text-slate-200">
                        {textOrUnavailable(vlan.vlanId, t.common.unavailable)}
                      </span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {t.monitoring.vlanColumns.interfaceName}:{' '}
                      <span dir="ltr" className="font-mono-tabular text-slate-800 dark:text-slate-200">
                        {textOrUnavailable(vlan.interfaceName, t.common.unavailable)}
                      </span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {t.monitoring.vlanColumns.mtu}:{' '}
                      <span className="font-mono-tabular text-slate-800 dark:text-slate-200">
                        {textOrUnavailable(vlan.mtu, t.common.unavailable)}
                      </span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tablet / Desktop table */}
          <div className="hidden sm:block overflow-x-auto pb-1">
            <table className="w-full text-start border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  <th className="py-2.5 pe-3 text-start">{t.monitoring.vlanColumns.name}</th>
                  <th className="py-2.5 px-3 text-start">{t.monitoring.vlanColumns.vlanId}</th>
                  <th className="py-2.5 px-3 text-start">{t.monitoring.vlanColumns.interfaceName}</th>
                  <th className="py-2.5 px-3 text-start">{t.monitoring.vlanColumns.mtu}</th>
                  <th className="py-2.5 ps-3 text-end">{t.monitoring.vlanColumns.state}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                {vlans.map((vlan) => {
                  const stateLabel = getVlanStateLabel(vlan.running, vlan.disabled);
                  const stateTone = getVlanStateTone(vlan.running, vlan.disabled);

                  return (
                    <tr
                      key={vlan.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2.5 pe-3 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {vlan.name}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tabular text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {textOrUnavailable(vlan.vlanId, t.common.unavailable)}
                      </td>
                      <td dir="ltr" className="py-2.5 px-3 font-mono-tabular text-xs text-slate-600 dark:text-slate-300 text-start whitespace-nowrap">
                        {textOrUnavailable(vlan.interfaceName, t.common.unavailable)}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tabular text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {textOrUnavailable(vlan.mtu, t.common.unavailable)}
                      </td>
                      <td className={`py-2.5 ps-3 text-end text-xs font-medium whitespace-nowrap ${stateTone}`}>
                        {stateLabel}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
