import React, { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, Lock, PlugZap, ShieldCheck, X, XCircle } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { ApiRequestError } from '../services/apiClient';
import { testNetworkConnection } from '../services/networkService';
import type { NetworkUpdateInput, SavedNetwork, TestConnectionResult } from '../types/network';
import { getNetworkFormSettings, getPortForTlsChange } from './networkFormSettings';

interface NetworkFormModalProps {
  initialNetwork?: SavedNetwork | null;
  onClose: () => void;
  onSave: (
    payload: NetworkUpdateInput,
    editingId?: string
  ) => Promise<void>;
}

function isValidHostInput(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 253 || /\s/.test(trimmed)) return false;
  const ipv4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
  const host = /^(?=.{1,253}$)[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
  const ipv6 = /^[0-9a-fA-F:]+$/;
  return ipv4.test(trimmed) || host.test(trimmed) || (trimmed.includes(':') && ipv6.test(trimmed));
}

export function NetworkFormModal({
  initialNetwork,
  onClose,
  onSave,
}: NetworkFormModalProps) {
  const { t, language } = useAppContext();
  const isEditing = Boolean(initialNetwork);
  const initialSettings = getNetworkFormSettings(initialNetwork);

  const [name, setName] = useState(initialNetwork?.name ?? '');
  const [host, setHost] = useState(initialNetwork?.host ?? '');
  const [port, setPort] = useState(initialSettings.port);
  const [username, setUsername] = useState(initialNetwork?.username ?? '');
  const [password, setPassword] = useState('');
  const [useTls, setUseTls] = useState(initialSettings.useTls);
  const [showPassword, setShowPassword] = useState(false);

  const [fieldError, setFieldError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<TestConnectionResult | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    setTestResult(null);
    setSubmitError(null);
  }, [host, port, username, password, useTls]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !testing && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, testing, saving]);

  const validateFields = (requirePassword: boolean): boolean => {
    setFieldError(null);
    if (!name.trim()) {
      setFieldError(t.networkForm.validation.nameRequired);
      return false;
    }
    if (!isValidHostInput(host)) {
      setFieldError(t.networkForm.validation.hostInvalid);
      return false;
    }
    const portNum = Number(port);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      setFieldError(t.networkForm.validation.portInvalid);
      return false;
    }
    if (!username.trim()) {
      setFieldError(t.networkForm.validation.usernameRequired);
      return false;
    }
    if (requirePassword && !password) {
      setFieldError(t.networkForm.validation.passwordRequired);
      return false;
    }
    return true;
  };

  const handleTestConnection = async () => {
    if (!validateFields(true)) {
      return;
    }
    setTesting(true);
    setTestResult(null);
    setSubmitError(null);

    try {
      const result = await testNetworkConnection({
        host: host.trim(),
        port: Number(port),
        username: username.trim(),
        password,
        useTls,
      });
      setTestResult(result);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        const mapped =
          err.errorCode in t.errors
            ? t.errors[err.errorCode as keyof typeof t.errors]
            : err.message;
        setTestResult({
          success: false,
          routerIdentity: null,
          routerVersion: null,
          boardName: null,
          uptime: null,
          checkedAt: new Date().toISOString(),
          errorCode: err.errorCode,
          message: mapped,
        });
      } else {
        setTestResult({
          success: false,
          routerIdentity: null,
          routerVersion: null,
          boardName: null,
          uptime: null,
          checkedAt: new Date().toISOString(),
          errorCode: 'GENERIC',
          message: t.errors.GENERIC,
        });
      }
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateFields(!isEditing)) {
      return;
    }
    if (!isEditing && !testResult?.success) {
      setFieldError(t.networkForm.testRequiredHint);
      return;
    }

    setSaving(true);
    setSubmitError(null);
    try {
      await onSave(
        {
          name: name.trim(),
          host: host.trim(),
          port: Number(port),
          username: username.trim(),
          password: password || undefined,
          useTls,
        },
        initialNetwork?.id
      );
      onClose();
    } catch (err) {
      if (err instanceof ApiRequestError) {
        const mapped =
          err.errorCode in t.errors
            ? t.errors[err.errorCode as keyof typeof t.errors]
            : err.message;
        setSubmitError(`${mapped} (${err.message})`);
      } else {
        setSubmitError(t.errors.GENERIC);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="network-form-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !testing && !saving) {
          onClose();
        }
      }}
    >
      <div className="w-full sm:max-w-lg max-h-[90dvh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl shadow-xl">
        <div className="sticky top-0 z-10 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 px-4 sm:px-5 py-3.5 sm:py-4 flex items-center justify-between gap-4">
          <h2 id="network-form-title" className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
            {isEditing ? t.networkForm.editTitle : t.networkForm.addTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={testing || saving}
            aria-label={t.common.close}
            className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/50"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 pb-[max(1.25rem,var(--tg-safe-bottom))] space-y-4">
          <div className="rounded-xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 px-3.5 py-3 flex items-start gap-2.5 text-xs text-blue-900 dark:text-blue-200">
            <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{t.networkForm.securityNote}</span>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="net-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t.networkForm.nameLabel}
            </label>
            <input
              id="net-name"
              type="text"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.networkForm.namePlaceholder}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40 focus:border-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="net-host" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.networkForm.hostLabel}
              </label>
              <input
                id="net-host"
                type="text"
                maxLength={253}
                dir="ltr"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder={t.networkForm.hostPlaceholder}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950 text-sm font-mono-tabular text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40 focus:border-blue-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="net-port" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.networkForm.portLabel}
              </label>
              <input
                id="net-port"
                type="number"
                dir="ltr"
                min={1}
                max={65535}
                value={port}
                onChange={(e) => setPort(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950 text-sm font-mono-tabular text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40 focus:border-blue-600"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="net-user" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t.networkForm.usernameLabel}
            </label>
            <input
              id="net-user"
              type="text"
              maxLength={120}
              dir="ltr"
              autoComplete="off"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={t.networkForm.usernamePlaceholder}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950 text-sm font-mono-tabular text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40 focus:border-blue-600"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="net-pass" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t.networkForm.passwordLabel}
            </label>
            <div className="relative">
              <input
                id="net-pass"
                type={showPassword ? 'text' : 'password'}
                maxLength={256}
                dir="ltr"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  isEditing ? t.networkForm.passwordEditHint : t.networkForm.passwordPlaceholder
                }
                className="w-full min-h-[44px] px-3.5 py-2.5 pe-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950 text-sm font-mono-tabular text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40 focus:border-blue-600"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 end-0 px-3 flex items-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label={
                  language === 'ar'
                    ? showPassword
                      ? 'إخفاء كلمة المرور'
                      : 'إظهار كلمة المرور'
                    : showPassword
                    ? 'Hide password'
                    : 'Show password'
                }
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer select-none py-1">
            <input
              type="checkbox"
              checked={useTls}
              onChange={(e) => {
                const checked = e.target.checked;
                setUseTls(checked);
                setPort((currentPort) => getPortForTlsChange(currentPort, checked));
              }}
              className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 dark:bg-slate-950 text-blue-600 focus:ring-blue-600"
            />
            <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            <span className="text-xs text-slate-600 dark:text-slate-300">
              {t.networkForm.useTlsLabel}
            </span>
          </label>

          {fieldError ? (
            <div role="alert" className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              {fieldError}
            </div>
          ) : null}

          {testResult ? (
            <div
              className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${
                testResult.success
                  ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                  : 'border-rose-200 dark:border-rose-800/70 bg-rose-50/80 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold">
                {testResult.success ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {testResult.success
                    ? t.networkForm.testSuccessTitle
                    : t.networkForm.testErrorTitle}
                </span>
              </div>

              {testResult.success ? (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs opacity-90">
                  <span>
                    {t.networks.identityLabel}:{' '}
                    <strong className="font-mono-tabular">
                      {testResult.routerIdentity || t.common.unavailable}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {t.networks.versionLabel}:{' '}
                    <strong className="font-mono-tabular">
                      {testResult.routerVersion || t.common.unavailable}
                    </strong>
                  </span>
                  {testResult.boardName ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{testResult.boardName}</span>
                    </>
                  ) : null}
                </div>
              ) : (
                <p className="opacity-90">{testResult.message}</p>
              )}
            </div>
          ) : null}

          {submitError ? (
            <div role="alert" className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              {submitError}
            </div>
          ) : null}

          {!isEditing && !testResult?.success ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.networkForm.testRequiredHint}
            </p>
          ) : null}

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testing || saving}
              className="min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-medium border border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 hover:bg-blue-100/70 dark:hover:bg-blue-900/40 disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              <PlugZap className="w-4 h-4" aria-hidden="true" />
              <span>{testing ? t.networkForm.testingButton : t.networkForm.testButton}</span>
            </button>

            <button
              type="submit"
              disabled={saving || testing || (!isEditing && !testResult?.success)}
              className="min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-medium bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 text-white transition-colors inline-flex items-center justify-center whitespace-nowrap shrink-0"
            >
              {saving ? t.networkForm.savingButton : t.networkForm.saveButton}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
