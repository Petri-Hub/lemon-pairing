import { useState } from 'react';
import { Pause, Play, Plus, Trash2 } from 'lucide-react';
import lemonMascot from '../assets/lemon.png';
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

function getHeroCopy(snapshot: AppSnapshot): HeroCopy {
  const total = snapshot.threads.length;
  const connected = snapshot.threads.filter(
    (t) => t.enabled && t.status === 'connected',
  ).length;
  const enabled = snapshot.threads.filter((t) => t.enabled).length;

  if (total === 0) {
    return {
      badgeText: 'Not connected',
      dotColor: 'bg-[#9A9890]',
      badgeBg: 'bg-white/75',
      badgeTextColor: 'text-[#55544E]',
      headline: 'Connect to Lemon',
      description: 'Link Discord or Telegram so Lemon can playtest with you.',
    };
  }

  if (enabled === 0) {
    return {
      badgeText: 'Paused',
      dotColor: 'bg-[#B86B11]',
      badgeBg: 'bg-white/80',
      badgeTextColor: 'text-[#8C520C]',
      headline: 'Sharing is paused',
      description: 'Resume a chat below whenever you want Lemon back.',
    };
  }

  if (snapshot.studio.online && connected > 0) {
    const chatWord =
      connected === 1 ? '1 chat live' : `${String(connected)} chats live`;
    return {
      badgeText: `Ready · ${chatWord}`,
      dotColor: 'bg-[#2E8540]',
      badgeBg: 'bg-white/85',
      badgeTextColor: 'text-[#1F632E]',
      headline: 'Ready to playtest',
      description: 'Roblox Studio is open and Lemon can test your game.',
    };
  }

  if (!snapshot.studio.online) {
    return {
      badgeText: 'Waiting for Studio',
      dotColor: 'bg-[#E86A17]',
      badgeBg: 'bg-white/85',
      badgeTextColor: 'text-[#B54F0D]',
      headline: 'Open Roblox Studio',
      description: 'Lemon connects automatically as soon as Studio opens.',
    };
  }

  return {
    badgeText: 'Connecting',
    dotColor: 'bg-[#E86A17] animate-pulse',
    badgeBg: 'bg-white/85',
    badgeTextColor: 'text-[#B54F0D]',
    headline: 'Reaching Lemon…',
    description: 'Studio is open. Reconnecting your paired chats now.',
  };
}

function shortChatTag(threadId: string): string {
  if (threadId.length <= 8) return `Chat #${threadId}`;
  return `Chat · …${threadId.slice(-5)}`;
}

function humanStatus(thread: ThreadView): {
  label: string;
  dot: string;
  tone: string;
} {
  if (!thread.enabled || thread.status === 'paused') {
    return { label: 'Paused', dot: 'bg-[#B8B5AC]', tone: 'text-[#85837B]' };
  }
  switch (thread.status) {
    case 'connected':
      return {
        label: 'Connected',
        dot: 'bg-[#2E8540]',
        tone: 'text-[#2E8540]',
      };
    case 'connecting':
      return {
        label: 'Connecting…',
        dot: 'bg-[#E86A17] animate-pulse',
        tone: 'text-[#B54F0D]',
      };
    case 'reconnecting':
      return {
        label: 'Reconnecting…',
        dot: 'bg-[#E86A17] animate-pulse',
        tone: 'text-[#B54F0D]',
      };
    case 'error':
      return {
        label: 'Connection issue',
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
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const hero = getHeroCopy(snapshot);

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
    <div className="space-y-6">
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
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[#171715]">
              How to get started
            </h2>
          </div>

          <ol className="divide-y divide-[#171715]/[0.08] border-y border-[#171715]/[0.08]">
            <li className="flex items-start gap-3.5 py-3.5">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#ECEAE3] text-[12px] font-semibold text-[#171715]">
                1
              </span>
              <p className="text-[13.5px] leading-snug text-[#3A3935]">
                Send{' '}
                <code className="rounded bg-[#ECEAE3] px-1.5 py-0.5 text-[12px] font-semibold text-[#171715]">
                  /pair
                </code>{' '}
                to Lemon in Discord or Telegram.
              </p>
            </li>
            <li className="flex items-start gap-3.5 py-3.5">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#ECEAE3] text-[12px] font-semibold text-[#171715]">
                2
              </span>
              <p className="text-[13.5px] leading-snug text-[#3A3935]">
                Click the link Lemon replies with, or paste the 8-letter code
                below.
              </p>
            </li>
            <li className="flex items-start gap-3.5 py-3.5">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#ECEAE3] text-[12px] font-semibold text-[#171715]">
                3
              </span>
              <p className="text-[13.5px] leading-snug text-[#3A3935]">
                Open{' '}
                <span className="font-medium text-[#171715]">
                  Roblox Studio
                </span>{' '}
                — you can close this window anytime and Lemon stays in your
                tray.
              </p>
            </li>
          </ol>

          <button
            type="button"
            onClick={onStartPair}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-[#F4BF1A] px-5 py-3.5 text-[14px] font-semibold text-[#171715] shadow-[0_2px_8px_rgba(244,191,26,0.3)] transition hover:bg-[#E5AE0F] active:scale-[0.99]"
          >
            Enter pairing code
          </button>
        </section>
      ) : (
        <section className="space-y-2">
          <div className="flex items-center justify-between px-0.5 pb-1">
            <div className="flex items-baseline gap-2">
              <h2 className="text-[16px] font-semibold tracking-[-0.02em] text-[#171715]">
                Connected chats
              </h2>
              <span className="text-[12px] font-medium tabular-nums text-[#9A9890]">
                {snapshot.threads.length}
              </span>
            </div>

            <button
              type="button"
              onClick={onStartPair}
              title="Pair another chat"
              aria-label="Pair another chat"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#171715] text-white shadow-sm transition hover:bg-[#2C2C28] active:scale-95"
            >
              <Plus className="h-4 w-4" strokeWidth={2.4} />
            </button>
          </div>

          <ul className="divide-y divide-[#171715]/[0.08] border-t border-[#171715]/[0.08]">
            {snapshot.threads.map((thread) => {
              const status = humanStatus(thread);
              const busy = busyId === thread.id;
              const confirming = confirmRemoveId === thread.id;

              return (
                <li
                  key={thread.id}
                  className="flex items-center justify-between gap-3 py-3.5 px-0.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${status.dot}`}
                      />
                      <span className="truncate text-[14.5px] font-medium tracking-[-0.01em] text-[#171715]">
                        {thread.label}
                      </span>
                    </div>

                    <div className="mt-1 flex items-center gap-1.5 pl-4 text-[12px]">
                      <span className={`font-medium ${status.tone}`}>
                        {status.label}
                      </span>
                      <span className="text-[#C5C3BC]">·</span>
                      <span
                        title={`Chat ID: ${thread.threadId}`}
                        className="truncate text-[#8E8C84]"
                      >
                        {shortChatTag(thread.threadId)}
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
                        Remove
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setConfirmRemoveId(null);
                        }}
                        className="rounded-full bg-[#ECEAE3] px-2.5 py-1.5 text-[12px] font-medium text-[#55544E] transition hover:bg-[#E2DFD6]"
                      >
                        Cancel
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
                            ? 'Pause this chat'
                            : 'Resume this chat'
                        }
                        className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[12px] font-medium text-[#171715] ring-1 ring-[#171715]/[0.09] transition hover:bg-[#ECEAE3] disabled:opacity-50"
                      >
                        {thread.enabled ? (
                          <>
                            <Pause className="h-3 w-3 text-[#6B6A64]" />
                            Pause
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3 text-[#2E8540]" />
                            Resume
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setConfirmRemoveId(thread.id);
                        }}
                        title="Disconnect this chat"
                        aria-label={`Disconnect ${thread.label}`}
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
      )}
    </div>
  );
}
