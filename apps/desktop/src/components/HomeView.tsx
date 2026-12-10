import { useState } from 'react';
import { ChevronRight, Pause, Play, Plus, Trash2 } from 'lucide-react';
import lemonMascot from '../assets/lemon.png';
import { formatThreadActivity, useI18n } from '../i18n';
import type { Messages } from '../i18n/en';
import type { AppSnapshot, ThreadView } from '../lib/tauri';

interface HomeViewProps {
  snapshot: AppSnapshot;
  onStartPair: () => void;
  onToggleThread: (id: string, enabled: boolean) => Promise<void>;
  onUnpairThread: (id: string) => Promise<void>;
}

interface HeroCopy {
  badgeText: string;
  dotColor: string;
  badgeBg: string;
  badgeTextColor: string;
  headline: string;
  description: string;
}

function getHeroCopy(snapshot: AppSnapshot, t: Messages): HeroCopy {
  const total = snapshot.threads.length;
  const connected = snapshot.threads.filter(
    (item) => item.enabled && item.status === 'connected',
  ).length;
  const enabled = snapshot.threads.filter((item) => item.enabled).length;

  if (total === 0) {
    return {
      badgeText: t.home.hero.notConnectedBadge,
      dotColor: 'bg-[#9A9890]',
      badgeBg: 'bg-white/75',
      badgeTextColor: 'text-[#55544E]',
      headline: t.home.hero.notConnectedTitle,
      description: t.home.hero.notConnectedBody,
    };
  }

  if (enabled === 0) {
    return {
      badgeText: t.home.hero.pausedBadge,
      dotColor: 'bg-[#B86B11]',
      badgeBg: 'bg-white/80',
      badgeTextColor: 'text-[#8C520C]',
      headline: t.home.hero.pausedTitle,
      description: t.home.hero.pausedBody,
    };
  }

  if (snapshot.studio.online && connected > 0) {
    return {
      badgeText: t.home.hero.readyBadge(connected),
      dotColor: 'bg-[#2E8540]',
      badgeBg: 'bg-white/85',
      badgeTextColor: 'text-[#1F632E]',
      headline: t.home.hero.readyTitle,
      description: t.home.hero.readyBody,
    };
  }

  if (!snapshot.studio.online) {
    return {
      badgeText: t.home.hero.waitingStudioBadge,
      dotColor: 'bg-[#E86A17]',
      badgeBg: 'bg-white/85',
      badgeTextColor: 'text-[#B54F0D]',
      headline: t.home.hero.waitingStudioTitle,
      description: t.home.hero.waitingStudioBody,
    };
  }

  return {
    badgeText: t.home.hero.connectingBadge,
    dotColor: 'bg-[#E86A17] animate-pulse',
    badgeBg: 'bg-white/85',
    badgeTextColor: 'text-[#B54F0D]',
    headline: t.home.hero.connectingTitle,
    description: t.home.hero.connectingBody,
  };
}

/** Middle-truncates long Discord/Telegram IDs so both ends stay recognizable (e.g. "1580…3819"). */
function formatChatId(threadId: string, prefix: string): string {
  if (threadId.length <= 10) return `${prefix} ${threadId}`;
  return `${prefix} ${threadId.slice(0, 4)}…${threadId.slice(-4)}`;
}

function humanStatus(
  thread: ThreadView,
  t: Messages,
): {
  label: string;
  dot: string;
  tone: string;
} {
  if (!thread.enabled || thread.status === 'paused') {
    return {
      label: t.home.status.paused,
      dot: 'bg-[#B8B5AC]',
      tone: 'text-[#85837B]',
    };
  }
  switch (thread.status) {
    case 'connected':
      return {
        label: t.home.status.connected,
        dot: 'bg-[#2E8540]',
        tone: 'text-[#2E8540]',
      };
    case 'connecting':
      return {
        label: t.home.status.connecting,
        dot: 'bg-[#E86A17] animate-pulse',
        tone: 'text-[#B54F0D]',
      };
    case 'reconnecting':
      return {
        label: t.home.status.reconnecting,
        dot: 'bg-[#E86A17] animate-pulse',
        tone: 'text-[#B54F0D]',
      };
    case 'error':
      return {
        label: t.home.status.error,
        dot: 'bg-[#C93B2B]',
        tone: 'text-[#C93B2B]',
      };
  }
}

export function HomeView({
  snapshot,
  onStartPair,
  onToggleThread,
  onUnpairThread,
}: HomeViewProps) {
  const { t } = useI18n();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const hero = getHeroCopy(snapshot, t);

  const handleToggle = async (thread: ThreadView) => {
    setBusyId(thread.id);
    setConfirmRemoveId(null);
    try {
      await onToggleThread(thread.id, !thread.enabled);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmRemove = async (id: string) => {
    setBusyId(id);
    try {
      await onUnpairThread(id);
      setConfirmRemoveId(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Hero Status Stage */}
      <section className="relative overflow-hidden rounded-[24px] border border-[#171715]/[0.06] bg-gradient-to-br from-[#FEF8E2] via-[#FBF1C8] to-[#F7E6A3] px-5 py-5 shadow-[0_2px_10px_rgba(23,23,21,0.04)]">
        <div className="relative z-10 max-w-[63%] space-y-2.5">
          <div
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${hero.badgeBg} ${hero.badgeTextColor}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${hero.dotColor}`} />
            {hero.badgeText}
          </div>

          <h1 className="text-[22px] font-bold leading-[1.15] tracking-[-0.03em] text-[#171715]">
            {hero.headline}
          </h1>

          <p className="text-[13px] leading-[1.45] text-[#55534C]">
            {hero.description}
          </p>
        </div>

        <img
          src={lemonMascot}
          alt="Lemon"
          draggable={false}
          className="pointer-events-none absolute -right-2 -bottom-2 h-[132px] w-auto select-none object-contain drop-shadow-[0_8px_14px_rgba(120,90,10,0.16)]"
        />
      </section>

      {/* Main Content: Connected Chats OR First-Run Guide */}
      {snapshot.threads.length === 0 ? (
        <section className="space-y-5 px-0.5">
          <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[#171715]">
            {t.home.howToStart}
          </h2>

          <ol className="divide-y divide-[#171715]/[0.08] border-y border-[#171715]/[0.08]">
            <li className="flex items-start gap-3.5 py-3.5">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#ECEAE3] text-[12px] font-semibold text-[#171715]">
                1
              </span>
              <p className="text-[13.5px] leading-snug text-[#3A3935]">
                {t.home.empty.step1Prefix}{' '}
                <code className="rounded bg-[#ECEAE3] px-1.5 py-0.5 text-[12px] font-semibold text-[#171715]">
                  /pair
                </code>{' '}
                {t.home.empty.step1Suffix}
              </p>
            </li>
            <li className="flex items-start gap-3.5 py-3.5">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#ECEAE3] text-[12px] font-semibold text-[#171715]">
                2
              </span>
              <p className="text-[13.5px] leading-snug text-[#3A3935]">
                {t.home.empty.step2}
              </p>
            </li>
            <li className="flex items-start gap-3.5 py-3.5">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#ECEAE3] text-[12px] font-semibold text-[#171715]">
                3
              </span>
              <p className="text-[13.5px] leading-snug text-[#3A3935]">
                {t.home.empty.step3Prefix}{' '}
                <span className="font-medium text-[#171715]">
                  {t.home.empty.step3Highlight}
                </span>{' '}
                {t.home.empty.step3Suffix}
              </p>
            </li>
          </ol>

          <button
            type="button"
            onClick={onStartPair}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-[#F4BF1A] px-5 py-3.5 text-[14.5px] font-semibold text-[#171715] shadow-[0_2px_8px_rgba(244,191,26,0.3)] transition hover:bg-[#E5AE0F] active:scale-[0.99]"
          >
            <Plus className="h-4 w-4" strokeWidth={2.5} />
            {t.home.empty.cta}
          </button>
        </section>
      ) : (
        <>
          {/* Explicit, unmissable Pair CTA */}
          <button
            type="button"
            onClick={onStartPair}
            className="group flex w-full items-center justify-between gap-3 rounded-[20px] bg-white px-4 py-3.5 text-left ring-1 ring-[#171715]/[0.07] transition hover:bg-[#FAF9F5] active:scale-[0.99]"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F4BF1A] text-[#171715] transition group-hover:bg-[#E5AE0F]">
                <Plus className="h-4.5 w-4.5" strokeWidth={2.5} />
              </span>
              <div className="min-w-0">
                <div className="text-[14.5px] font-semibold tracking-[-0.015em] text-[#171715]">
                  {t.home.pairCtaTitle}
                </div>
                <div className="truncate text-[12px] text-[#7A7871]">
                  {t.home.pairCtaHint}
                </div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-[#9A9890] transition group-hover:translate-x-0.5 group-hover:text-[#171715]" />
          </button>

          {/* Flat Hairline List of Connected Chats */}
          <section className="space-y-2">
            <div className="flex items-baseline gap-2 px-0.5 pb-1">
              <h2 className="text-[15.5px] font-semibold tracking-[-0.02em] text-[#171715]">
                {t.home.connectedChats}
              </h2>
              <span className="text-[12px] font-medium tabular-nums text-[#9A9890]">
                {snapshot.threads.length}
              </span>
            </div>

            <ul className="divide-y divide-[#171715]/[0.08] border-t border-[#171715]/[0.08]">
              {snapshot.threads.map((thread) => {
                const status = humanStatus(thread, t);
                const activity = formatThreadActivity(
                  thread.lastUsedAt,
                  thread.pairedAt,
                  t,
                );
                const busy = busyId === thread.id;
                const confirming = confirmRemoveId === thread.id;

                return (
                  <li
                    key={thread.id}
                    className="flex items-center justify-between gap-3 px-0.5 py-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${status.dot}`}
                        />
                        <span
                          title={thread.threadId}
                          className="truncate text-[14.5px] font-semibold tracking-[-0.01em] tabular-nums text-[#171715]"
                        >
                          {formatChatId(thread.threadId, t.home.chatPrefix)}
                        </span>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-1.5 pl-4 text-[12px]">
                        <span className={`font-medium ${status.tone}`}>
                          {status.label}
                        </span>
                        <span className="text-[#C5C3BC]">·</span>
                        <span
                          className={
                            activity.stale
                              ? 'font-medium text-[#B86B11]'
                              : 'text-[#8E8C84]'
                          }
                        >
                          {activity.label}
                        </span>
                      </div>
                    </div>

                    {confirming ? (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            void handleConfirmRemove(thread.id);
                          }}
                          className="rounded-full bg-[#C93B2B] px-3 py-1.5 text-[12px] font-medium text-white transition hover:bg-[#B23223] disabled:opacity-50"
                        >
                          {t.home.actions.remove}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setConfirmRemoveId(null);
                          }}
                          className="rounded-full bg-[#ECEAE3] px-2.5 py-1.5 text-[12px] font-medium text-[#55544E] transition hover:bg-[#E2DFD6]"
                        >
                          {t.home.actions.cancel}
                        </button>
                      </div>
                    ) : (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            void handleToggle(thread);
                          }}
                          title={
                            thread.enabled
                              ? t.home.actions.pauseTooltip
                              : t.home.actions.resumeTooltip
                          }
                          className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[12px] font-medium text-[#171715] ring-1 ring-[#171715]/[0.09] transition hover:bg-[#ECEAE3] disabled:opacity-50"
                        >
                          {thread.enabled ? (
                            <>
                              <Pause className="h-3 w-3 text-[#6B6A64]" />
                              {t.home.actions.pause}
                            </>
                          ) : (
                            <>
                              <Play className="h-3 w-3 text-[#2E8540]" />
                              {t.home.actions.resume}
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setConfirmRemoveId(thread.id);
                          }}
                          title={t.home.actions.disconnectTooltip}
                          aria-label={t.home.actions.disconnectTooltip}
                          className="flex h-7 w-7 items-center justify-center rounded-full text-[#9A9890] transition hover:bg-[#FDECE9] hover:text-[#C93B2B] disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
