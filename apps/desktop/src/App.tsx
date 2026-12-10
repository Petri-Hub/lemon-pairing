import { useCallback, useEffect, useRef, useState } from 'react';
import type { Update } from '@tauri-apps/plugin-updater';
import { ConfettiBurst } from './components/ConfettiBurst';
import { HomeView } from './components/HomeView';
import { PairView } from './components/PairView';
import { SettingsView } from './components/SettingsView';
import { TitleBar } from './components/TitleBar';
import {
  checkUpdate,
  getAutostart,
  getDiagnosticsText,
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
} from './lib/tauri';

type ActiveView = 'home' | 'pair' | 'settings';

export function App() {
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [view, setView] = useState<ActiveView>('home');
  const [autostart, setAutostartState] = useState(true);
  const [confettiCount, setConfettiCount] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [updateState, setUpdateState] = useState<
    'idle' | 'checking' | 'latest' | 'available' | 'installing'
  >('idle');
  const [pendingUpdate, setPendingUpdate] = useState<Update | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3000);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const next = await getSnapshot();
      setSnapshot(next);
    } catch {
      // ignore transient startup IPC errors
    }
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

    void onPairingSucceeded(() => {
      setConfettiCount((c) => c + 1);
      setView('home');
      showToast('Connected to Lemon!');
      void refresh();
    }).then((fn) => {
      unlistenPair = fn;
    });

    return () => {
      unlistenState?.();
      unlistenPair?.();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [refresh, showToast]);

  const handlePair = async (code: string, label: string) => {
    await pairWithCode(code, label);
    setConfettiCount((c) => c + 1);
    setView('home');
    showToast('Connected to Lemon!');
    await refresh();
  };

  const handleToggleThread = async (id: string, enabled: boolean) => {
    await toggleThread(id, enabled);
    await refresh();
  };

  const handleUnpairThread = async (id: string) => {
    await unpairThread(id);
    showToast('Chat disconnected');
    await refresh();
  };

  const handleToggleAutostart = async () => {
    const next = await setAutostart(!autostart);
    setAutostartState(next);
  };

  const handleReconnect = async () => {
    await reconnectAll();
    showToast('Connection refreshed');
    await refresh();
  };

  const handleSaveSettings = async (
    relayUrl: string,
    studioOverride: string,
  ) => {
    await updateSettings(relayUrl, studioOverride);
    await refresh();
  };

  const handleCopyDiagnostics = async () => {
    const text = await getDiagnosticsText();
    await navigator.clipboard.writeText(text);
    showToast('Support report copied');
  };

  const handleCheckOrInstallUpdate = async () => {
    if (pendingUpdate) {
      setUpdateState('installing');
      try {
        await pendingUpdate.downloadAndInstall();
        await restartApp();
      } catch (err) {
        setUpdateState('idle');
        showToast(err instanceof Error ? err.message : 'Update failed');
      }
      return;
    }

    setUpdateState('checking');
    try {
      const update = await checkUpdate();
      if (update) {
        setPendingUpdate(update);
        setUpdateState('available');
        showToast(`Version ${update.version} is ready`);
      } else {
        setUpdateState('latest');
        showToast('You are up to date');
      }
    } catch {
      setUpdateState('idle');
      showToast('Could not check for updates');
    }
  };

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden border border-[#171715]/[0.1] bg-[#F6F5F0] text-[#171715]">
      <ConfettiBurst trigger={confettiCount} />

      <TitleBar />

      {/* Subtle status toast */}
      {toast && (
        <div
          role="status"
          className="pointer-events-none fixed top-12 left-1/2 z-40 -translate-x-1/2 rounded-full bg-[#171715] px-3.5 py-1.5 text-[12px] font-medium text-white shadow-md"
        >
          {toast}
        </div>
      )}

      {/* Main scrollable content */}
      <main
        className={`flex-1 overflow-y-auto px-5 pt-1 ${
          view === 'pair' ? 'pb-6' : 'pb-24'
        }`}
      >
        {snapshot === null ? (
          <div className="flex h-full items-center justify-center text-[13px] text-[#8E8C84]">
            Starting Lemon…
          </div>
        ) : view === 'pair' ? (
          <PairView
            onPair={handlePair}
            onBack={() => {
              setView('home');
            }}
          />
        ) : view === 'settings' ? (
          <SettingsView
            snapshot={snapshot}
            autostart={autostart}
            updateState={updateState}
            updateVersion={pendingUpdate?.version ?? null}
            onToggleAutostart={handleToggleAutostart}
            onCheckOrInstallUpdate={handleCheckOrInstallUpdate}
            onReconnect={handleReconnect}
            onRestart={restartApp}
            onSaveSettings={handleSaveSettings}
            onCopyDiagnostics={handleCopyDiagnostics}
          />
        ) : (
          <HomeView
            snapshot={snapshot}
            onStartPair={() => {
              setView('pair');
            }}
            onToggleThread={handleToggleThread}
            onUnpairThread={handleUnpairThread}
          />
        )}
      </main>

      {/* Bottom Floating Segmented Pill Navigation (Ref #3 pattern) */}
      {view !== 'pair' && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-[#F6F5F0] via-[#F6F5F0]/90 to-transparent pt-6 pb-4">
          <nav
            aria-label="Primary"
            className="pointer-events-auto inline-flex items-center rounded-full bg-[#171715] p-1 shadow-[0_8px_24px_rgba(23,23,21,0.18)]"
          >
            <button
              type="button"
              onClick={() => {
                setView('home');
              }}
              className={`rounded-full px-6 py-2 text-[13px] font-semibold transition ${
                view === 'home'
                  ? 'bg-white text-[#171715] shadow-xs'
                  : 'text-[#B5B3AB] hover:text-white'
              }`}
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => {
                setView('settings');
              }}
              className={`rounded-full px-6 py-2 text-[13px] font-semibold transition ${
                view === 'settings'
                  ? 'bg-white text-[#171715] shadow-xs'
                  : 'text-[#B5B3AB] hover:text-white'
              }`}
            >
              Settings
            </button>
          </nav>
        </div>
      )}
    </div>
  );
}
