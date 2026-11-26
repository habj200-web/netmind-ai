import {
  CheckCircle2,
  Edit3,
  ExternalLink,
  Info,
  Plus,
  RefreshCw,
  RotateCcw,
  Router,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { ErrorBanner } from '../components/ErrorBanner';
import { NetworkFormModal } from '../components/NetworkFormModal';
import { StatusIndicator } from '../components/StatusBadge';
import { useAppContext } from '../context/AppContext';
import { ApiRequestError } from '../services/apiClient';
import type { NetworkFormInput, NetworkUpdateInput, SavedNetwork } from '../types/network';
import { formatDateTime, textOrUnavailable } from '../utils/formatters';

interface MyNetworksPageProps {
  networks: SavedNetwork[];
  loading: boolean;
  errorCode: string | null;
  errorMessage: string | null;
  onReload: () => Promise<void>;
  onAdd: (input: NetworkFormInput) => Promise<SavedNetwork>;
  onEdit: (
    id: string,
    input: NetworkUpdateInput
  ) => Promise<SavedNetwork>;
  onDelete: (id: string) => Promise<void>;
  onRestoreSamples: () => Promise<SavedNetwork[]>;
  onToggleSimulatedStatus: (id: string) => Promise<SavedNetwork>;
}

export function MyNetworksPage({
  networks,
  loading,
  errorCode,
  errorMessage,
  onReload,
  onAdd,
  onEdit,
  onDelete,
  onRestoreSamples,
  onToggleSimulatedStatus,
}: MyNetworksPageProps) {
  const {
    t,
    language,
    selectedNetworkId,
    setSelectedNetworkId,
    setActiveSection,
  } = useAppContext();

  const [formOpen, setFormOpen] = useState(false);
  const [editingNetwork, setEditingNetwork] = useState<SavedNetwork | null>(null);
  const [deletingNetwork, setDeletingNetwork] = useState<SavedNetwork | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!feedbackMessage) return;
    const timer = window.setTimeout(() => setFeedbackMessage(null), 4000);
    return () => window.clearTimeout(timer);
  }, [feedbackMessage]);

  const handleOpenNetwork = (id: string) => {
    setSelectedNetworkId(id);
    setActiveSection('monitoring');
  };

  const handleSaveForm = async (
    payload: NetworkUpdateInput,
    editingId?: string
  ) => {
    if (editingId) {
      await onEdit(editingId, payload);
      setFeedbackMessage(t.simulation.editSuccess);
    } else {
      await onAdd({
        name: payload.name,
        host: payload.host,
        port: payload.port,
        username: payload.username,
        password: payload.password ?? '',
        useTls: payload.useTls,
      });
      setFeedbackMessage(t.simulation.addSuccess);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingNetwork) return;
    setDeletingBusy(true);
    setDeleteError(null);
    try {
      await onDelete(deletingNetwork.id);
      setDeletingNetwork(null);
      setFeedbackMessage(t.networks.deleteSuccess);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        const mapped =
          err.errorCode in t.errors
            ? t.errors[err.errorCode as keyof typeof t.errors]
            : err.message;
        setDeleteError(mapped);
      } else {
        setDeleteError(t.errors.GENERIC);
      }
    } finally {
      setDeletingBusy(false);
    }
  };

  const handleRestoreSamples = async () => {
    if (restoring) return;
    setRestoring(true);
    try {
      await onRestoreSamples();
      setFeedbackMessage(t.simulation.restoreSuccess);
    } catch {
      setFeedbackMessage(t.errors.GENERIC);
    } finally {
      setRestoring(false);
    }
  };

  const handleToggleSimulatedStatus = async (net: SavedNetwork) => {
    if (togglingId) return;
    setTogglingId(net.id);
    try {
      const updated = await onToggleSimulatedStatus(net.id);
      setFeedbackMessage(
        updated.lastStatus === 'connected'
          ? t.simulation.statusToggledOnline
          : t.simulation.statusToggledOffline
      );
    } catch {
      setFeedbackMessage(t.errors.GENERIC);
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            {t.networks.title}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {t.networks.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void onReload()}
            disabled={loading || restoring}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{t.common.refresh}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleRestoreSamples()}
            disabled={loading || restoring}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${restoring ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{t.simulation.restoreSamples}</span>
          </button>

          {networks.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setEditingNetwork(null);
                setFormOpen(true);
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{t.networks.addButton}</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className="rounded-xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 px-4 py-3 flex items-start gap-2.5 text-xs text-blue-900 dark:text-blue-200">
        <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
        <span>{t.simulation.networksNotice}</span>
      </div>

      {feedbackMessage ? (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/90 dark:bg-emerald-950/40 px-4 py-3 flex items-center justify-between gap-3 text-xs font-medium text-emerald-900 dark:text-emerald-200"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <span className="truncate">{feedbackMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackMessage(null)}
            aria-label={t.common.close}
            className="p-1 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {errorMessage ? (
        <ErrorBanner
          title={t.env.loadErrorTitle}
          message={errorMessage}
          errorCode={errorCode}
          onRetry={() => void onReload()}
        />
      ) : null}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2].map((item) => (
            <div
              key={item}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 animate-pulse"
            >
              <div className="h-5 w-40 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-4 w-56 bg-slate-100 dark:bg-slate-800/70 rounded" />
              <div className="h-10 w-full bg-slate-100 dark:bg-slate-800/60 rounded-xl" />
            </div>
          ))}
        </div>
      ) : networks.length === 0 ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-6 py-14 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
            <Router className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {t.networks.emptyTitle}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
              {t.networks.emptyDescription}
            </p>
          </div>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setEditingNetwork(null);
                setFormOpen(true);
              }}
              className="min-h-[48px] px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <span>{t.networks.addButton}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleRestoreSamples()}
              disabled={restoring}
              className="min-h-[48px] px-5 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm font-medium transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <RotateCcw className={`w-4 h-4 ${restoring ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{t.simulation.restoreSamples}</span>
            </button>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
          {networks.map((net) => {
            const isSelected = net.id === selectedNetworkId;
            const isConnected = net.lastStatus === 'connected';
            return (
              <article
                key={net.id}
                className={`bg-white dark:bg-slate-900 border rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 transition-colors min-w-0 ${
                  isSelected
                    ? 'border-blue-500/80 dark:border-blue-500/70'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {net.name}
                      </h2>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono-tabular mt-1">
                        <span dir="ltr">
                          {net.host}:{net.port}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{net.username}</span>
                        {net.useTls ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>TLS</span>
                          </>
                        ) : null}
                      </div>
                    </div>
                    <StatusIndicator status={net.lastStatus} />
                  </div>

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">
                        {t.networks.identityLabel}
                      </span>
                      <span className="font-medium text-slate-800 dark:text-slate-200 font-mono-tabular">
                        {textOrUnavailable(net.routerIdentity, t.common.unavailable)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">
                        {t.networks.versionLabel}
                      </span>
                      <span className="font-medium text-slate-800 dark:text-slate-200 font-mono-tabular">
                        {textOrUnavailable(net.routerVersion, t.common.unavailable)}
                      </span>
                    </div>
                  </div>

                  {net.lastCheckedAt ? (
                    <p className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                      {t.common.lastChecked}:{' '}
                      {formatDateTime(net.lastCheckedAt, language, t.common.unavailable)}
                    </p>
                  ) : null}

                  {net.lastError && net.lastStatus === 'disconnected' ? (
                    <p className="text-xs text-rose-600 dark:text-rose-400 break-words">
                      {net.lastError}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenNetwork(net.id)}
                      className="flex-1 min-w-[120px] min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5 rtl:-scale-x-100" aria-hidden="true" />
                      <span>{t.networks.openButton}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setEditingNetwork(net);
                        setFormOpen(true);
                      }}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.networks.editButton}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError(null);
                        setDeletingNetwork(net);
                      }}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-medium transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.networks.deleteButton}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={togglingId === net.id}
                    onClick={() => void handleToggleSimulatedStatus(net)}
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                  >
                    {isConnected ? (
                      <>
                        <WifiOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                        <span>{t.simulation.simulateOffline}</span>
                      </>
                    ) : (
                      <>
                        <Wifi className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                        <span>{t.simulation.simulateOnline}</span>
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {formOpen ? (
        <NetworkFormModal
          initialNetwork={editingNetwork}
          onClose={() => {
            setFormOpen(false);
            setEditingNetwork(null);
          }}
          onSave={handleSaveForm}
        />
      ) : null}

      {deletingNetwork ? (
        <ConfirmDeleteModal
          networkName={deletingNetwork.name}
          deleting={deletingBusy}
          error={deleteError}
          onCancel={() => {
            setDeleteError(null);
            setDeletingNetwork(null);
          }}
          onConfirm={() => void handleConfirmDelete()}
        />
      ) : null}
    </div>
  );
}
