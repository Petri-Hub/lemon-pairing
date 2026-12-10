import { useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { Pause, Play, Trash2 } from 'lucide-react';
import { formatThreadActivity, useI18n } from '../i18n';
import type { Messages } from '../i18n/en';
import { playRemove, playStep, playTap, playToggle } from '../lib/sound';
import type { AppSnapshot, ThreadView } from '../lib/tauri';
import { DotLemon } from './DotLemon';
import { PairCommand, SectionLabel, Step } from './ui';

interface HomeViewProps {
  snapshot: AppSnapshot;
  onStartPair: () => void;
  onToggleThread: (id: string, enabled: boolean) => Promise<void>;
  onUnpairThread: (id: string) => Promise<void>;
}

type Tone = 'live' | 'wait' | 'idle';

const CHIP_TONE: Record<Tone, string> = {
  live: 'border-accent/35 text-accent',
  wait: 'border-wait/35 text-wait',
  idle: '',
};

const LED_TONE: Record<Tone, string> = {
  live: 'led-live',
  wait: 'led-wait',
  idle: '',
};

interface HeroCopy {
  tone: Tone;
  badge: string;
  headline: string;
  description: string;
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function getHeroCopy(snapshot: AppSnapshot, t: Messages): HeroCopy {
  const hero = t.home.hero;
  const total = snapshot.threads.length;
  const connected = snapshot.threads.filter(
    (item) => item.enabled && item.status === 'connected',
  ).length;
  const enabled = snapshot.threads.filter((item) => item.enabled).length;

  if (total === 0) {
    return {
      tone: 'idle',
      badge: hero.notConnectedBadge,
      headline: hero.notConnectedTitle,
      description: hero.notConnectedBody,
    };
  }

  if (enabled === 0) {
    return {
      tone: 'idle',
      badge: hero.pausedBadge,
      headline: hero.pausedTitle,
      description: hero.pausedBody,
    };
  }

  if (snapshot.studio.online && connected > 0) {
    return {
      tone: 'live',
      badge: hero.readyBadge(connected),
      headline: hero.readyTitle,
      description: hero.readyBody,
    };
  }

  if (!snapshot.studio.online) {
    return {
      tone: 'wait',
      badge: hero.waitingStudioBadge,
      headline: hero.waitingStudioTitle,
      description: hero.waitingStudioBody,
    };
  }

  return {
    tone: 'wait',
    badge: hero.connectingBadge,
    headline: hero.connectingTitle,
    description: hero.connectingBody,
  };
}

/** Shorter words get bigger dots; long ones wrap at a smaller size. */
function headlineSize(headline: string): string {
  if (headline.length <= 6) return 'text-[48px]';
  if (headline.length <= 8) return 'text-[38px]';
  return 'text-[30px]';
}

function formatChatId(threadId: string, prefix: string): ReactNode {
  if (threadId.length <= 10) return `${prefix} ${threadId}`;
  return (
    <>
      {prefix} {threadId.slice(0, 4)}
      <span className="text-ink-3">…</span>
      {threadId.slice(-4)}
    </>
  );
}

/** Compact age of the most recent use across chats, e.g. 4M, 2H, 3D. */
function lastUseShort(threads: ThreadView[]): string {
  const times = threads
    .map((thread) => Date.parse(thread.lastUsedAt ?? ''))
    .filter((ms) => Number.isFinite(ms));
  if (times.length === 0) return '—';
  const mins = Math.floor(
    Math.max(0, Date.now() - Math.max(...times)) / 60_000,
  );
  if (mins < 1) return '0M';
  if (mins < 60) return `${String(mins)}M`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${String(hours)}H`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${String(days)}D`;
  return `${String(Math.floor(days / 7))}W`;
}

/** Where the last use falls on a one-week ruler, 100 meaning now. */
function weekPosition(lastUsedAt: string | null): number | null {
  const ms = Date.parse(lastUsedAt ?? '');
  if (!Number.isFinite(ms)) return null;
  const age = Math.max(0, Date.now() - ms);
  return Math.max(0, 1 - age / WEEK_MS) * 100;
}

function humanStatus(
  thread: ThreadView,
  t: Messages,
): { label: string; led: string; tone: string } {
  if (!thread.enabled || thread.status === 'paused') {
    return { label: t.home.status.paused, led: '', tone: 'text-ink-2' };
  }
  switch (thread.status) {
    case 'connected':
      return {
        label: t.home.status.connected,
        led: 'led-live',
        tone: 'text-ink-2',
      };
    case 'connecting':
      return {
        label: t.home.status.connecting,
        led: 'led-wait animate-pulse',
        tone: 'text-wait',
      };
    case 'reconnecting':
      return {
        label: t.home.status.reconnecting,
        led: 'led-wait animate-pulse',
        tone: 'text-wait',
      };
    case 'error':
      return { label: t.home.status.error, led: 'led-error', tone: 'text-err' };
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
  const liveCount = snapshot.threads.filter(
    (item) => item.enabled && item.status === 'connected',
  ).length;

  const handleToggle = async (thread: ThreadView) => {
    playToggle(!thread.enabled);
    setBusyId(thread.id);
    setConfirmRemoveId(null);
    try {
      await onToggleThread(thread.id, !thread.enabled);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmRemove = async (id: string) => {
    playRemove();
    setBusyId(id);
    try {
      await onUnpairThread(id);
      setConfirmRemoveId(null);
    } finally {
      setBusyId(null);
    }
  };

  const startPair = () => {
    playStep();
    onStartPair();
  };

  return (
    <div className="space-y-2.5">
      {/* Studio status */}
      <section className="tile p-3">
        <div className="flex items-center justify-between gap-2">
          <SectionLabel index="01">{t.home.studioLabel}</SectionLabel>
          <span className={`chip ${CHIP_TONE[hero.tone]}`}>
            <span className={`led ${LED_TONE[hero.tone]}`} />
            {hero.badge}
          </span>
        </div>

        <div className="my-3.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1
              className={`dots leading-[0.88] ${headlineSize(hero.headline)} ${
                hero.tone === 'live' ? 'text-accent' : 'text-ink'
              }`}
            >
              {hero.headline}
            </h1>
            <p className="mt-2.5 max-w-[180px] text-[12.5px] leading-[1.45] text-ink-2">
              {hero.description}
            </p>
          </div>
          <motion.div
            initial={{ y: 6, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
          >
            <DotLemon size={84} dim={hero.tone !== 'live'} />
          </motion.div>
        </div>

        <div className="grid grid-cols-3 border-t border-line pt-2.5">
          {(
            [
              [
                t.home.stats.chats,
                String(snapshot.threads.length).padStart(2, '0'),
                '',
              ],
              [
                t.home.stats.live,
                String(liveCount).padStart(2, '0'),
                liveCount > 0 ? 'text-accent' : 'text-ink-3',
              ],
              [t.home.stats.lastUse, lastUseShort(snapshot.threads), ''],
            ] as const
          ).map(([label, value, tone], idx) => (
            <div
              key={label}
              className={`flex flex-col gap-2 ${
                idx > 0 ? 'border-l border-line pl-3' : ''
              }`}
            >
              <span className="label">{label}</span>
              <span className={`dots text-[22px] leading-none ${tone}`}>
                {value}
              </span>
            </div>
          ))}
        </div>
      </section>

      {snapshot.threads.length === 0 ? (
        <section className="space-y-3 pt-1">
          <SectionLabel index="02">{t.home.howToStart}</SectionLabel>

          <ol className="divide-y divide-line border-y border-line">
            <Step n={1}>
              {t.home.empty.step1Prefix} <PairCommand />{' '}
              {t.home.empty.step1Suffix}
            </Step>
            <Step n={2}>{t.home.empty.step2}</Step>
            <Step n={3}>
              {t.home.empty.step3Prefix}{' '}
              <span className="font-medium text-ink">
                {t.home.empty.step3Highlight}
              </span>{' '}
              {t.home.empty.step3Suffix}
            </Step>
          </ol>

          <button
            type="button"
            onClick={startPair}
            className="btn-primary h-[46px] w-full"
          >
            + {t.home.empty.cta}
          </button>
        </section>
      ) : (
        <>
          {/* Pair call to action */}
          <button
            type="button"
            onClick={startPair}
            className="group flex w-full items-center gap-3 border border-accent bg-accent p-2.5 text-left text-accent-ink shadow-[4px_4px_0_var(--color-accent-shadow)] transition hover:bg-accent-hover active:translate-x-0.5 active:translate-y-0.5 active:shadow-[2px_2px_0_var(--color-accent-shadow)]"
          >
            <span className="grid h-[34px] w-[34px] shrink-0 place-items-center bg-accent-ink font-mono text-[20px] font-bold text-accent">
              +
            </span>
            <span className="min-w-0">
              <span className="block text-[14px] leading-tight font-bold">
                {t.home.pairCtaTitle}
              </span>
              <span className="mt-0.5 block text-[11px] leading-snug opacity-75">
                {t.home.pairCtaHint}
              </span>
            </span>
          </button>

          {/* Connected chats */}
          <section className="pt-1.5">
            <div className="mb-2 flex items-baseline justify-between px-0.5">
              <SectionLabel index="02">{t.home.connectedChats}</SectionLabel>
              <span className="label">
                {String(snapshot.threads.length).padStart(2, '0')}
              </span>
            </div>

            <ul>
              {snapshot.threads.map((thread, idx) => {
                const status = humanStatus(thread, t);
                const activity = formatThreadActivity(
                  thread.lastUsedAt,
                  thread.pairedAt,
                  t,
                );
                const position = weekPosition(thread.lastUsedAt);
                const busy = busyId === thread.id;
                const confirming = confirmRemoveId === thread.id;

                return (
                  <motion.li
                    key={thread.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.18,
                      delay: Math.min(idx * 0.04, 0.16),
                    }}
                    className="border-t border-line px-0.5 pt-2.5 pb-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className={`led ${status.led}`} />
                          <span
                            title={thread.threadId}
                            className="truncate font-mono text-[13px] font-semibold"
                          >
                            {formatChatId(thread.threadId, t.home.chatPrefix)}
                          </span>
                        </div>
                        <div className="mt-1.5 ml-3.5 truncate font-mono text-[9.5px] tracking-[0.12em] uppercase">
                          <span className={status.tone}>{status.label}</span>
                          <span className="text-ink-3"> · </span>
                          <span
                            className={
                              activity.stale ? 'text-wait' : 'text-ink-2'
                            }
                          >
                            {activity.label}
                          </span>
                        </div>
                      </div>

                      {confirming ? (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              void handleConfirmRemove(thread.id);
                            }}
                            className="btn-ghost border-err bg-err text-black hover:bg-err/85"
                          >
                            {t.home.actions.remove}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              playTap();
                              setConfirmRemoveId(null);
                            }}
                            className="btn-ghost"
                          >
                            {t.home.actions.cancel}
                          </button>
                        </div>
                      ) : (
                        <div className="flex shrink-0 items-center gap-1">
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
                            aria-label={
                              thread.enabled
                                ? t.home.actions.pauseTooltip
                                : t.home.actions.resumeTooltip
                            }
                            className="btn-icon"
                          >
                            {thread.enabled ? (
                              <Pause className="h-3.5 w-3.5" />
                            ) : (
                              <Play className="h-3.5 w-3.5 text-accent" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              playTap();
                              setConfirmRemoveId(thread.id);
                            }}
                            title={t.home.actions.disconnectTooltip}
                            aria-label={t.home.actions.disconnectTooltip}
                            className="btn-icon hover:text-err"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div
                      className="ticks mt-2.5 ml-3.5"
                      title={t.home.weekRuler}
                    >
                      {position !== null && (
                        <i
                          className={activity.stale ? 'stale' : ''}
                          style={{
                            left: `max(0px, calc(${String(position)}% - 9px))`,
                          }}
                        />
                      )}
                    </div>
                  </motion.li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
