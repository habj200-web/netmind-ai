import React from 'react';

export type MetricStatTone = 'default' | 'emerald' | 'blue' | 'sky' | 'rose';

interface MetricStatCardProps {
  title: string;
  value: React.ReactNode;
  subtitle?: string;
  icon?: React.ReactNode;
  tone?: MetricStatTone;
  dir?: 'ltr' | 'rtl' | 'auto';
}

const VALUE_TONE_CLASSES: Record<MetricStatTone, string> = {
  default: 'text-slate-900 dark:text-white',
  emerald: 'text-emerald-700 dark:text-emerald-400',
  blue: 'text-blue-700 dark:text-blue-400',
  sky: 'text-sky-700 dark:text-sky-400',
  rose: 'text-rose-700 dark:text-rose-400',
};

export function MetricStatCard({
  title,
  value,
  subtitle,
  icon,
  tone = 'default',
  dir,
}: MetricStatCardProps) {
  return (
    <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 p-3.5 sm:p-4 flex flex-col justify-between gap-2 min-w-0">
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
          {title}
        </span>
        {icon ? <span className="shrink-0 text-slate-400 dark:text-slate-500">{icon}</span> : null}
      </div>

      <div className="space-y-1 min-w-0">
        <div
          dir={dir}
          className={`text-xl sm:text-2xl font-bold font-mono-tabular leading-tight truncate text-start ${VALUE_TONE_CLASSES[tone]}`}
        >
          {value}
        </div>
        {subtitle ? (
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug break-words">
            {subtitle}
          </p>
        ) : null}
      </div>
    </div>
  );
}
