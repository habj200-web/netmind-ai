import React, { useEffect, useRef, useState } from 'react';
import { Bot, Router, Send, ShieldCheck, Trash2 } from 'lucide-react';
import { ErrorBanner } from '../components/ErrorBanner';
import { useAppContext } from '../context/AppContext';
import { ApiRequestError } from '../services/apiClient';
import { sendAssistantMessage } from '../services/assistantService';
import type { AssistantMessage } from '../types/assistant';
import type { SavedNetwork } from '../types/network';
import { formatDateTime } from '../utils/formatters';

interface AssistantPageProps {
  networks: SavedNetwork[];
}

export function AssistantPage({ networks }: AssistantPageProps) {
  const { t, language, selectedNetworkId, setActiveSection } = useAppContext();
  const activeNetwork = networks.find((n) => n.id === selectedNetworkId) ?? null;

  const [messagesByNetwork, setMessagesByNetwork] = useState<
    Record<string, AssistantMessage[]>
  >({});
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [lastFailedQuestion, setLastFailedQuestion] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<{
    code: string;
    message: string;
  } | null>(null);

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const scrollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setErrorBanner(null);
    setLastFailedQuestion(null);
  }, [selectedNetworkId]);

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current !== null) {
        window.clearTimeout(scrollTimerRef.current);
      }
    };
  }, []);

  if (!activeNetwork) {
    return (
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-6 py-14 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
          <Router className="w-6 h-6" aria-hidden="true" />
        </div>
        <div className="space-y-1.5 max-w-md mx-auto">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {t.common.noActiveNetwork}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t.common.selectNetworkFirst}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActiveSection('networks')}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors"
        >
          {t.common.goToNetworks}
        </button>
      </section>
    );
  }

  const conversationKey = activeNetwork.id;
  const messages = messagesByNetwork[conversationKey] ?? [];

  const handleSend = async (textOverride?: string) => {
    const question = (textOverride ?? input).trim();
    if (!question || sending) return;

    const userMsg: AssistantMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: question,
      createdAt: new Date().toISOString(),
    };

    const currentHistory = messages;
    setMessagesByNetwork((prev) => ({
      ...prev,
      [conversationKey]: [...(prev[conversationKey] ?? []), userMsg],
    }));
    if (!textOverride) {
      setInput('');
    }
    setSending(true);
    setErrorBanner(null);
    setLastFailedQuestion(null);

    try {
      const res = await sendAssistantMessage({
        networkId: activeNetwork.id,
        message: question,
        language,
        history: currentHistory,
      });

      const assistantMsg: AssistantMessage = {
        id: `ai-${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        createdAt: res.checkedAt,
        dataBasis: {
          routerStatus: res.routerStatus,
          checkedAt: res.checkedAt,
        },
      };

      setMessagesByNetwork((prev) => ({
        ...prev,
        [conversationKey]: [...(prev[conversationKey] ?? []), assistantMsg],
      }));
    } catch (err) {
      let code = 'GENERIC';
      let msg = t.assistant.errorBanner;
      if (err instanceof ApiRequestError) {
        code = err.errorCode;
        msg = err.message;
      }
      setLastFailedQuestion(question);
      setErrorBanner({ code, message: msg });
    } finally {
      setSending(false);
      if (scrollTimerRef.current !== null) {
        window.clearTimeout(scrollTimerRef.current);
      }
      scrollTimerRef.current = window.setTimeout(() => {
        scrollTimerRef.current = null;
        listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void handleSend();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            {t.assistant.title}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {t.assistant.subtitle}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0 min-w-0">
          <span dir="ltr" className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400 truncate max-w-full">
            {activeNetwork.name} ({activeNetwork.host})
          </span>
          {messages.length > 0 ? (
            <button
              type="button"
              disabled={sending}
              onClick={() => {
                setMessagesByNetwork((prev) => ({
                  ...prev,
                  [conversationKey]: [],
                }));
                setErrorBanner(null);
                setLastFailedQuestion(null);
              }}
              className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.assistant.clearChat}</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className="rounded-xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 px-4 py-3 flex items-start gap-2.5 text-xs text-blue-900 dark:text-blue-200">
        <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
        <span>{t.simulation.assistantNotice}</span>
      </div>

      {/* Suggested Questions */}
      <section className="space-y-2">
        <h2 className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {t.assistant.suggestedTitle}
        </h2>
        <div className="flex flex-wrap gap-2">
          {t.assistant.suggestedQuestions.map((question) => (
            <button
              key={question}
              type="button"
              disabled={sending}
              onClick={() => void handleSend(question)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-400 dark:hover:border-blue-600 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors disabled:opacity-60 text-start"
            >
              {question}
            </button>
          ))}
        </div>
      </section>

      {errorBanner ? (
        <ErrorBanner
          title={t.assistant.errorBanner}
          message={errorBanner.message}
          errorCode={errorBanner.code}
          onRetry={
            lastFailedQuestion
              ? () => void handleSend(lastFailedQuestion)
              : undefined
          }
        />
      ) : null}

      {/* Conversation Area */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col min-h-[260px] sm:min-h-[360px] max-h-[62dvh] lg:max-h-[65dvh]">
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4">
          {messages.length === 0 ? (
            <div className="h-full min-h-[180px] sm:min-h-[240px] flex flex-col items-center justify-center text-center space-y-3 px-4">
              <div className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Bot className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1 max-w-md">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.assistant.emptyChatTitle}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {t.assistant.emptyChatDesc}
                </p>
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[90%] sm:max-w-[78%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      isUser
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 border border-slate-200/70 dark:border-slate-700/70'
                    }`}
                  >
                    {msg.content}
                  </div>
                  {msg.dataBasis ? (
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 px-1 tabular-nums">
                      {msg.dataBasis.routerStatus === 'connected'
                        ? t.simulation.assistantGroundedSimulated
                        : t.assistant.groundedDisconnected}{' '}
                      · {formatDateTime(msg.dataBasis.checkedAt, language, t.common.unavailable)}
                    </span>
                  ) : null}
                </div>
              );
            })
          )}

          {sending ? (
            <div className="flex items-start">
              <div className="rounded-2xl px-4 py-3 text-xs text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                {t.assistant.thinking}
              </div>
            </div>
          ) : null}

          <div ref={listEndRef} />
        </div>

        <form
          onSubmit={handleSubmit}
          className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
        >
          <input
            type="text"
            maxLength={1000}
            aria-label={t.assistant.inputPlaceholder}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t.assistant.inputPlaceholder}
            disabled={sending}
            className="min-w-0 flex-1 min-h-[44px] px-3 sm:px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40 focus:border-blue-600 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="min-h-[44px] px-3.5 sm:px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 text-white text-sm font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/50"
          >
            <Send className="w-4 h-4 rtl:-scale-x-100" aria-hidden="true" />
            <span>{t.assistant.sendButton}</span>
          </button>
        </form>
      </section>
    </div>
  );
}
