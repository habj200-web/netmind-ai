import type { Language } from '../i18n/translations';

export function formatBytes(bytes: number | null | undefined, unavailableLabel: string): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) {
    return unavailableLabel;
  }
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function formatBitsPerSecond(
  bps: number | null | undefined,
  unavailableLabel: string
): string {
  if (bps === null || bps === undefined || !Number.isFinite(bps)) {
    return unavailableLabel;
  }
  if (bps < 1000) return `${Math.round(bps)} bps`;
  if (bps < 1_000_000) return `${(bps / 1000).toFixed(1)} Kbps`;
  if (bps < 1_000_000_000) return `${(bps / 1_000_000).toFixed(2)} Mbps`;
  return `${(bps / 1_000_000_000).toFixed(2)} Gbps`;
}

export function formatPercent(value: number | null | undefined, unavailableLabel: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return unavailableLabel;
  }
  return `${value}%`;
}

export function formatDateTime(iso: string | null | undefined, lang: Language, unavailableLabel: string): string {
  if (!iso) return unavailableLabel;
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
      return unavailableLabel;
    }
    return date.toLocaleString(lang === 'ar' ? 'ar-SA' : 'en-US', {
      hour12: false,
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function textOrUnavailable(
  value: string | number | null | undefined,
  unavailableLabel: string
): string {
  if (value === null || value === undefined || value === '') {
    return unavailableLabel;
  }
  return String(value);
}
