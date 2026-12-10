import { useCallback, useEffect, useState } from 'react';
import { ArrowDownToLine, Cpu, Power, RefreshCw, Wrench } from 'lucide-react';
import type { Update } from '@tauri-apps/plugin-updater';
import lemonAvatar from './assets/lemon.png';
import { ConfettiBurst } from './components/ConfettiBurst';
import { DiagnosticsDrawer } from './components/DiagnosticsDrawer';
import { PairCard } from './components/PairCard';
import { ThreadList } from './components/ThreadList';
import {
  checkUpdate,
  getAutostart,
  getDiagnosticsText,
  getMetrics,
  getSnapshot,
  onPairingSucceeded,
  onStateChanged,
  pairWithCode,
  reconnectAll,
  restartApp,
  setAutostart,
  toggleThread,
  unpairThread,
  updateSettings,
  type AppSnapshot,
  type MetricsSnapshot,
} from './lib/tauri';

export function App() {
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [metrics, setMetrics] = useState<MetricsSnapshot | null>(null);
  const [autostart, setAutostartState] = useState(false);
  const [showPairForm, setShowPairForm] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const [confettiTrigger, setConfettiTrigger] = useState(0);
  const [banner, setBanner] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<Update | null>(null);
  const [updateStatus, setUpdateStatus] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const next = await getSnapshot();
    setSnapshot(next);
  }, []);

  useEffect(() => {
    void refresh();
    void getAutostart().then(setAutostartState);

    let unlistenState: (() => void) | undefined;
    let unlistenPair: (() => void) | undefined;

    void onStateChanged(() => {
      void refresh();
    }).then((fn) => {
      unlistenState = fn;
    });

    void onPairingSucceeded((threadId) => {
      setConfettiTrigger((n) => n + 1);
      setShowPairForm(false);
      setBanner(`Paired with thread ${threadId}!`);
      void refresh();
    }).then((fn) => {
      unlistenPair = fn;
    });

    return () => {
      unlistenState?.();
      unlistenPair?.();
    };
  }, [refresh]);

  // Poll self RAM/CPU ONLY while this window exists (zero overhead when closed to tray).
  useEffect(() => {
    const sample = () => {
      void getMetrics()
        .then(setMetrics)
        .catch(() => undefined);
    };
    sample();
    const timer = window.setInterval(sample, 2000);
    return () => {
      window.clearInterval(timer);
    };
  }, []);

  // Silent background update check on window open.
  useEffect(() => {
    void checkUpdate()
      .then((update) => {
        if (update) setAvailableUpdate(update);
      })
      .catch(() => undefined);
  }, []);

  const handlePair = async (code: string, label: string) => {
    const threadId = await pairWithCode(code, label);
    setConfettiTrigger((n) => n + 1);
    setShowPairForm(false);
    setBanner(`Paired with thread ${threadId}!`);
    await refresh();
  };

  const handleToggleThread = async (id: string, enabled: boolean) => {
    await toggleThread(id, enabled);
    await refresh();
  };

  const handleUnpair = async (id: string) => {
    await unpairThread(id);
    await refresh();
  };

  const handleReconnect = async () => {
    setReconnecting(true);
    try {
      await reconnectAll();
      await refresh();
    } finally {
      setReconnecting(false);
    }
  };

  const handleCheckUpdates = async () => {
    setUpdateStatus('Checking…');
    try {
      const update = await checkUpdate();
      if (update) {
        setAvailableUpdate(update);
        setUpdateStatus(`v${update.version} ready`);
      } else {
        setUpdateStatus('Up to date');
        setTimeout(() => {
          setUpdateStatus(null);
        }, 2500);
      }
    } catch {
      setUpdateStatus('Update check unavailable');
      setTimeout(() => {
        setUpdateStatus(null);
      }, 3000);
    }
  };

  const handleInstallUpdate = async () => {
    if (!availableUpdate) return;
    setUpdateStatus(`Installing v${availableUpdate.version}…`);
    try {
      await availableUpdate.downloadAndInstall();
      await restartApp();
    } catch (err) {
      setUpdateStatus(
        err instanceof Error ? err.message : 'Update install failed',
      );
    }
  };

  const handleAutostartToggle = async () => {
    const next = await setAutostart(!autostart);
    setAutostartState(next);
  };

  const handleCopyDiagnostics = async () => {
    const text = await getDiagnosticsText();
    await navigator.clipboard.writeText(text);
  };

  const connectedCount =
    snapshot?.threads.filter((t) => t.status === 'connected').length ?? 0;

  return (
    <div className="flex min-h-screen flex-col bg-[#0e1014] text-zinc-100">
      <ConfettiBurst trigger={confettiTrigger} />

      {/* Header */}
      <header className="flex items-center justify-between gap-3 border-b border-zinc-800/80 bg-zinc-950/70 px-4 py-3">
        <div className="flex items-center gap-3">
          <img
            src={lemonAvatar}
            alt="Lemon"
            className="h-9 w-9 rounded-xl border border-yellow-400/30 bg-zinc-900 object-cover"
          />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold tracking-tight text-zinc-50">
                Lemon Pairing
              </h1>
              {snapshot && (
                <span className="rounded-full border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                  v{snapshot.version}
                </span>
              )}
            </div>
            <p className="text-[11px] text-zinc-400">
              {connectedCount > 0
                ? `${connectedCount} thread${connectedCount > 1 ? 's' : ''} live`
                : 'Ready to pair with Roblox Studio'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            title="Reconnect Studio MCP & active threads"
            onClick={() => {
              void handleReconnect();
            }}
            disabled={reconnecting}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${reconnecting ? 'animate-spin' : ''}`}
            />
            Reconnect
          </button>
          <button
            type="button"
            title="Full clean app restart"
            onClick={() => {
              void restartApp();
            }}
            className="rounded-lg border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-400 transition hover:border-amber-500/40 hover:text-amber-300"
          >
            <Power className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 space-y-3 overflow-y-auto p-4">
        {availableUpdate && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-yellow-400/40 bg-yellow-400/10 px-3.5 py-2.5">
            <div className="text-xs text-yellow-200">
              <strong className="font-semibold">
                v{availableUpdate.version} available
              </strong>
              <span className="ml-1.5 text-yellow-200/80">
                Signed update ready from GitHub Releases.
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                void handleInstallUpdate();
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-yellow-400 px-2.5 py-1 text-xs font-semibold text-zinc-950 transition hover:bg-yellow-300"
            >
              <ArrowDownToLine className="h-3.5 w-3.5" />
              Update &amp; Restart
            </button>
          </div>
        )}

        {banner && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-300">
            <span>🎉 {banner}</span>
            <button
              type="button"
              onClick={() => {
                setBanner(null);
              }}
              className="text-emerald-200/70 hover:text-emerald-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Studio MCP Status Card */}
        {snapshot && (
          <section className="rounded-xl border border-zinc-800/90 bg-zinc-900/80 px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    snapshot.studio.online
                      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]'
                      : 'bg-zinc-500'
                  }`}
                />
                <div>
                  <div className="text-xs font-semibold text-zinc-100">
                    {snapshot.studio.online
                      ? `Roblox Studio Online · ${snapshot.studio.toolNames.length} tools`
                      : 'Waiting for Roblox Studio'}
                  </div>
                  <div className="font-mono text-[11px] text-zinc-500">
                    {snapshot.studio.commandDisplay}
                    {snapshot.studio.autoDetected ? ' (auto)' : ''}
                  </div>
                </div>
              </div>

              {snapshot.studio.toolNames.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShowTools((v) => !v);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300 hover:border-zinc-700"
                >
                  <Wrench className="h-3 w-3" />
                  {showTools ? 'Hide' : 'Tools'}
                </button>
              )}
            </div>

            {showTools && snapshot.studio.toolNames.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-zinc-800/80 pt-2.5">
                {snapshot.studio.toolNames.map((name) => (
                  <span
                    key={name}
                    className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-0.5 font-mono text-[11px] text-zinc-300"
                  >
                    {name}
                  </span>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Multi-thread list or initial Pair Card */}
        {snapshot && snapshot.threads.length > 0 && (
          <ThreadList
            threads={snapshot.threads}
            onToggle={handleToggleThread}
            onUnpair={handleUnpair}
            onAddClick={() => {
              setShowPairForm(true);
            }}
            showAddButton={!showPairForm}
          />
        )}

        {snapshot && (snapshot.threads.length === 0 || showPairForm) && (
          <PairCard
            onPair={handlePair}
            compact={snapshot.threads.length > 0}
            onCancel={
              snapshot.threads.length > 0
                ? () => {
                    setShowPairForm(false);
                  }
                : undefined
            }
          />
        )}

        {snapshot && (
          <DiagnosticsDrawer
            snapshot={snapshot}
            onSaveSettings={async (url, override) => {
              await updateSettings(url, override);
              await refresh();
            }}
            onCopyDiagnostics={handleCopyDiagnostics}
            onRestart={restartApp}
          />
        )}
      </main>

      {/* Transparent Footer: RAM/CPU + Autostart + Check Updates */}
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 bg-zinc-950/90 px-4 py-2 text-[11px] text-zinc-400">
        <div
          className="inline-flex items-center gap-1.5 font-mono tabular-nums"
          title={
            metrics
              ? `App: ${metrics.appRssMb.toFixed(1)} MB · Studio MCP child: ${metrics.childRssMb.toFixed(1)} MB (pauses when closed to tray)`
              : 'Measuring…'
          }
        >
          <Cpu className="h-3.5 w-3.5 text-zinc-500" />
          {metrics ? (
            <span>
              {metrics.totalRssMb.toFixed(1)} MB ·{' '}
              {metrics.cpuPercent.toFixed(1)}% CPU
            </span>
          ) : (
            <span>measuring…</span>
          )}
        </div>

        <div className="flex items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-1.5 hover:text-zinc-200">
            <input
              type="checkbox"
              checked={autostart}
              onChange={() => {
                void handleAutostartToggle();
              }}
              className="h-3.5 w-3.5 accent-yellow-400"
            />
            <span>Start on login</span>
          </label>

          <button
            type="button"
            onClick={() => {
              void handleCheckUpdates();
            }}
            className="text-zinc-400 underline-offset-2 transition hover:text-yellow-300 hover:underline"
          >
            {updateStatus ?? 'Check updates'}
          </button>
        </div>
      </footer>
    </div>
  );
}
