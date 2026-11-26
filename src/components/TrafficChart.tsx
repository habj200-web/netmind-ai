import { ArrowDownRight, ArrowUpRight, BarChart3 } from 'lucide-react';
import { useId, useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAppContext } from '../context/AppContext';
import type { TrafficResponse } from '../types/monitoring';
import { formatBitsPerSecond } from '../utils/formatters';

interface TrafficChartProps {
  traffic: TrafficResponse | null;
  selectedInterface?: string;
  onSelectInterface: (iface: string) => void;
}

interface TrafficChartPoint {
  label: string;
  rxMbps: number | null;
  txMbps: number | null;
  rxRaw: number | null;
  txRaw: number | null;
}

function toSafeMbps(bps: number | null | undefined): number | null {
  if (typeof bps !== 'number' || !Number.isFinite(bps) || bps < 0) {
    return null;
  }
  return Number((bps / 1_000_000).toFixed(3));
}

function toSafeRawBps(bps: number | null | undefined): number | null {
  if (typeof bps !== 'number' || !Number.isFinite(bps) || bps < 0) {
    return null;
  }
  return bps;
}

export function TrafficChart({
  traffic,
  selectedInterface,
  onSelectInterface,
}: TrafficChartProps) {
  const { t, theme } = useAppContext();
  const chartId = useId();
  const rxGradientId = `rxFill-${chartId}`;
  const txGradientId = `txFill-${chartId}`;

  const isDisconnected = !traffic || traffic.status === 'disconnected';
  const currentRx = traffic?.currentSample?.rxBitsPerSecond ?? null;
  const currentTx = traffic?.currentSample?.txBitsPerSecond ?? null;

  const chartData = useMemo<TrafficChartPoint[]>(() => {
    const rawHistory = traffic?.history ?? [];
    if (rawHistory.length === 0) return [];

    const ordered = [...rawHistory].sort((a, b) => {
      const ta = Date.parse(a.timestamp);
      const tb = Date.parse(b.timestamp);
      if (Number.isNaN(ta) || Number.isNaN(tb)) return 0;
      return ta - tb;
    });

    return ordered.map((item) => ({
      label: item.label,
      rxMbps: toSafeMbps(item.rxBitsPerSecond),
      txMbps: toSafeMbps(item.txBitsPerSecond),
      rxRaw: toSafeRawBps(item.rxBitsPerSecond),
      txRaw: toSafeRawBps(item.txBitsPerSecond),
    }));
  }, [traffic?.history]);

  const gridColor = theme === 'dark' ? '#1e293b' : '#e2e8f0';
  const axisColor = theme === 'dark' ? '#94a3b8' : '#64748b';
  const tooltipTextColor = theme === 'dark' ? '#f1f5f9' : '#0f172a';
  const tooltipLabelColor = theme === 'dark' ? '#cbd5e1' : '#334155';

  const currentRxLabel = isDisconnected
    ? t.common.disconnected
    : formatBitsPerSecond(currentRx, t.common.unavailable);
  const currentTxLabel = isDisconnected
    ? t.common.disconnected
    : formatBitsPerSecond(currentTx, t.common.unavailable);

  const chartAriaLabel = `${t.monitoring.trafficTitle}${
    traffic?.selectedInterface ? ` (${traffic.selectedInterface})` : ''
  }: ${t.monitoring.currentRx} ${currentRxLabel}, ${t.monitoring.currentTx} ${currentTxLabel}`;

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.monitoring.trafficTitle}
          </h3>
          {traffic && traffic.status === 'connected' ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {t.monitoring.samplesCollected}: {traffic.history.length}
            </p>
          ) : null}
        </div>

        {traffic && traffic.interfaces.length > 0 ? (
          <div className="flex items-center gap-2 w-full sm:w-auto min-w-0">
            <label
              htmlFor="traffic-iface-select"
              className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0"
            >
              {t.monitoring.interfaceSelect}:
            </label>
            <select
              id="traffic-iface-select"
              dir="ltr"
              value={selectedInterface ?? traffic.selectedInterface ?? ''}
              onChange={(e) => onSelectInterface(e.target.value)}
              className="min-w-0 flex-1 sm:flex-initial max-w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono-tabular text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
            >
              {traffic.interfaces.map((iface) => (
                <option key={iface.name} value={iface.name}>
                  {iface.name} {iface.running ? '• UP' : '• DOWN'}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <ArrowDownRight className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
            <span>{t.monitoring.currentRx}</span>
          </div>
          <span className="text-sm font-semibold font-mono-tabular text-slate-900 dark:text-slate-100">
            {currentRxLabel}
          </span>
        </div>

        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <ArrowUpRight className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
            <span>{t.monitoring.currentTx}</span>
          </div>
          <span className="text-sm font-semibold font-mono-tabular text-slate-900 dark:text-slate-100">
            {currentTxLabel}
          </span>
        </div>
      </div>

      {isDisconnected ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-10 px-4 text-center space-y-1.5">
          <BarChart3 className="w-6 h-6 text-slate-400 mx-auto" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            {t.common.disconnected}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {traffic?.errorMessage || t.monitoring.disconnectedBannerTitle}
          </p>
        </div>
      ) : !traffic.hasEnoughHistory || chartData.length < 2 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-10 px-4 text-center space-y-2">
          <BarChart3 className="w-6 h-6 text-blue-600 dark:text-blue-400 mx-auto" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            {t.monitoring.noTrafficHistoryTitle}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
            {t.monitoring.noTrafficHistoryDesc}
          </p>
        </div>
      ) : (
        <div
          className="h-56 sm:h-64 lg:h-72 xl:h-80 w-full pt-2"
          dir="ltr"
          role="img"
          aria-label={chartAriaLabel}
        >
          <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={200}>
            <AreaChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 4 }}>
              <defs>
                <linearGradient id={rxGradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#2563eb" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#2563eb" stopOpacity={0.0} />
                </linearGradient>
                <linearGradient id={txGradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.24} />
                  <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis
                dataKey="label"
                minTickGap={24}
                tick={{ fontSize: 11, fill: axisColor }}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                width={52}
                domain={[0, 'auto']}
                tick={{ fontSize: 11, fill: axisColor }}
                tickLine={false}
                axisLine={false}
                unit="M"
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: theme === 'dark' ? '#0f172a' : '#ffffff',
                  borderColor: theme === 'dark' ? '#1e293b' : '#e2e8f0',
                  color: tooltipTextColor,
                  borderRadius: '0.75rem',
                  fontSize: '12px',
                }}
                labelStyle={{
                  color: tooltipLabelColor,
                  fontWeight: 600,
                  marginBottom: '4px',
                }}
                formatter={(_value, name, props) => {
                  const payload = props?.payload as TrafficChartPoint | undefined;
                  const isRx =
                    props?.dataKey === 'rxMbps' ||
                    name === 'rxMbps' ||
                    name === t.monitoring.currentRx;
                  if (isRx) {
                    return [
                      formatBitsPerSecond(payload?.rxRaw, t.common.unavailable),
                      t.monitoring.currentRx,
                    ];
                  }
                  return [
                    formatBitsPerSecond(payload?.txRaw, t.common.unavailable),
                    t.monitoring.currentTx,
                  ];
                }}
              />
              <Legend
                iconType="circle"
                wrapperStyle={{
                  fontSize: '12px',
                  paddingTop: '8px',
                  color: axisColor,
                }}
              />
              <Area
                type="monotone"
                dataKey="rxMbps"
                name={t.monitoring.currentRx}
                stroke="#2563eb"
                strokeWidth={2}
                fillOpacity={1}
                fill={`url(#${rxGradientId})`}
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="txMbps"
                name={t.monitoring.currentTx}
                stroke="#0ea5e9"
                strokeWidth={2}
                strokeDasharray="4 2"
                fillOpacity={1}
                fill={`url(#${txGradientId})`}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
