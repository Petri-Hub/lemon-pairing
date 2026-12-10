import { Pause, Play, Plus, Trash2 } from 'lucide-react';
import type { ThreadConnectionStatus, ThreadView } from '../lib/tauri';

interface ThreadListProps {
  threads: ThreadView[];
  onToggle: (id: string, enabled: boolean) => Promise<void>;
  onUnpair: (id: string) => Promise<void>;
  onAddClick: () => void;
  showAddButton: boolean;
}

function statusMeta(status: ThreadConnectionStatus): {
  label: string;
  dot: string;
  text: string;
} {
  switch (status) {
    case 'connected':
      return {
        label: 'Connected',
        dot: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.65)]',
        text: 'text-emerald-300',
      };
    case 'connecting':
      return {
        label: 'Connecting…',
        dot: 'bg-yellow-400 animate-pulse',
        text: 'text-yellow-300',
      };
    case 'reconnecting':
      return {
        label: 'Reconnecting…',
        dot: 'bg-amber-400 animate-pulse',
        text: 'text-amber-300',
      };
    case 'paused':
      return {
        label: 'Paused',
        dot: 'bg-zinc-500',
        text: 'text-zinc-400',
      };
    case 'error':
      return {
        label: 'Error',
        dot: 'bg-red-400',
        text: 'text-red-300',
      };
  }
}

export function ThreadList({
  threads,
  onToggle,
  onUnpair,
  onAddClick,
  showAddButton,
}: ThreadListProps) {
  return (
    <section className="rounded-xl border border-zinc-800/90 bg-zinc-900/80 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-zinc-100">
            Paired Threads ({threads.length})
          </h2>
          <p className="text-xs text-zinc-400">
            All active threads stay connected concurrently to this Studio MCP.
          </p>
        </div>
        {showAddButton && (
          <button
            type="button"
            onClick={onAddClick}
            className="inline-flex items-center gap-1 rounded-lg border border-yellow-400/40 bg-yellow-400/10 px-2.5 py-1.5 text-xs font-medium text-yellow-300 transition hover:bg-yellow-400/20"
          >
            <Plus className="h-3.5 w-3.5" />
            Pair Thread
          </button>
        )}
      </div>

      <div className="space-y-2">
        {threads.map((thread) => {
          const meta = statusMeta(thread.status);
          return (
            <div
              key={thread.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-950/90 px-3 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${meta.dot}`}
                  />
                  <span className="truncate text-sm font-medium text-zinc-100">
                    {thread.label}
                  </span>
                  <span className={`text-[11px] font-medium ${meta.text}`}>
                    {meta.label}
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-zinc-500">
                  <span className="truncate">thread {thread.threadId}</span>
                  {thread.connectionId && (
                    <span>· #{thread.connectionId.slice(0, 8)}</span>
                  )}
                </div>
                {thread.lastError && thread.enabled && (
                  <p className="mt-1 truncate text-[11px] text-amber-300/90">
                    {thread.lastError}
                  </p>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  title={
                    thread.enabled
                      ? 'Pause thread connection'
                      : 'Resume thread connection'
                  }
                  onClick={() => {
                    void onToggle(thread.id, !thread.enabled);
                  }}
                  className="rounded-md border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800 hover:text-white"
                >
                  {thread.enabled ? (
                    <Pause className="h-3.5 w-3.5" />
                  ) : (
                    <Play className="h-3.5 w-3.5 text-emerald-400" />
                  )}
                </button>
                <button
                  type="button"
                  title="Unpair and delete local token"
                  onClick={() => {
                    void onUnpair(thread.id);
                  }}
                  className="rounded-md border border-red-500/25 bg-red-500/10 p-1.5 text-red-300 transition hover:border-red-500/50 hover:bg-red-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
