import { useCallback, useEffect, useRef, useState } from 'react';
import type { Update } from '@tauri-apps/plugin-updater';
import { ConfettiBurst } from './components/ConfettiBurst';
import { HomeView } from './components/HomeView';
import { OnboardingView } from './components/OnboardingView';
import { PairView } from './components/PairView';
import { SettingsView } from './components/SettingsView';
import { TitleBar } from './components/TitleBar';
import { I18nProvider, useI18n, type LanguagePreference } from './i18n';
import {
  checkUpdate,
  completeOnboarding,
  getAutostart,
  getDiagnosticsText,
  getSnapshot,
  onPairingSucceeded,
  onStateChanged,
  pairWithCode,
  reconnectAll,
  restartApp,
  setAutostart,
  setLanguage,
  setProfileName,
  toggleThread,
  unpairThread,
  updateSettings,
  type AppSnapshot,
} from './lib/tauri';

type ActiveView = 'home' | 'pair' | 'settings';

function AppShell({
  snapshot,
  onRefresh,
}: {
  snapshot: AppSnapshot | null;
  onRefresh: () => Promise<void>;
}) {
  const { t } = useI18n();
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

  useEffect(() => {
    void getAutostart().then(setAutostartState);

    let unlistenPair: (() => void) | undefined;
    void onPairingSucceeded(() => {
      setConfettiCount((c) => c + 1);
      setView('home');
      showToast(t.toast.connected);
      void onRefresh();
    }).then((fn) => {
      unlistenPair = fn;
    });

    return () => {
      unlistenPair?.();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [onRefresh, showToast, t.toast.connected]);

  const handleCompleteOnboarding = async (
    name: string,
    openPairAfter: boolean,
  ) => {
    await completeOnboarding(name);
    await onRefresh();
    setView(openPairAfter ? 'pair' : 'home');
  };

  const handleSaveProfileName = async (name: string) => {
    await setProfileName(name);
    showToast(t.toast.profileSaved);
    await onRefresh();
  };

  const handleChangeLanguage = async (pref: LanguagePreference) => {
    await setLanguage(pref === 'auto' ? null : pref);
    await onRefresh();
  };

  const handlePair = async (code: string) => {
    await pairWithCode(code);
    setConfettiCount((c) => c + 1);
    setView('home');
    showToast(t.toast.connected);
    await onRefresh();
  };

  const handleToggleThread = async (id: string, enabled: boolean) => {
    await toggleThread(id, enabled);
    await onRefresh();
  };

  const handleUnpairThread = async (id: string) => {
    await unpairThread(id);
    showToast(t.toast.disconnected);
    await onRefresh();
  };

  const handleToggleAutostart = async () => {
    const next = await setAutostart(!autostart);
    setAutostartState(next);
  };

  const handleReconnect = async () => {
    await reconnectAll();
    showToast(t.toast.refreshed);
    await onRefresh();
  };

  const handleSaveSettings = async (
    relayUrl: string,
    studioOverride: string,
  ) => {
    await updateSettings(relayUrl, studioOverride);
    await onRefresh();
  };

  const handleCopyDiagnostics = async () => {
    const text = await getDiagnosticsText();
    await navigator.clipboard.writeText(text);
    showToast(t.toast.reportCopied);
  };

  const handleCheckOrInstallUpdate = async () => {
    if (pendingUpdate) {
      setUpdateState('installing');
      try {
        await pendingUpdate.downloadAndInstall();
        await restartApp();
      } catch (err) {
        setUpdateState('idle');
        showToast(err instanceof Error ? err.message : t.toast.updateFailed);
      }
      return;
    }

    setUpdateState('checking');
    try {
      const update = await checkUpdate();
      if (update) {
        setPendingUpdate(update);
        setUpdateState('available');
        showToast(t.toast.updateReady(update.version));
      } else {
        setUpdateState('latest');
        showToast(t.toast.upToDate);
      }
    } catch {
      setUpdateState('idle');
      showToast(t.toast.updateCheckFailed);
    }
  };

  const needsOnboarding = snapshot !== null && !snapshot.onboardingCompleted;
  const showBottomNav =
    !needsOnboarding && view !== 'pair' && snapshot !== null;

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden rounded-[24px] border border-[#171715]/[0.12] bg-[#F6F5F0] text-[#171715]">
      <ConfettiBurst trigger={confettiCount} />

      <TitleBar />

      {toast && (
        <div
          role="status"
          className="pointer-events-none fixed top-12 left-1/2 z-40 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#171715] px-3.5 py-1.5 text-[12px] font-medium text-white shadow-md"
        >
          {toast}
        </div>
      )}

      <main
        className={`flex-1 overflow-y-auto px-5 pt-1 ${
          showBottomNav ? 'pb-24' : 'pb-6'
        }`}
      >
        {snapshot === null ? (
          <div className="flex h-full items-center justify-center text-[13px] text-[#8E8C84]">
            {t.app.starting}
          </div>
        ) : needsOnboarding ? (
          <OnboardingView
            osName={snapshot.osName}
            initialName={snapshot.profileName}
            onComplete={handleCompleteOnboarding}
          />
        ) : view === 'pair' ? (
          <PairView
            machineLabel={snapshot.machineLabel}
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
            onSaveProfileName={handleSaveProfileName}
            onChangeLanguage={handleChangeLanguage}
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

      {showBottomNav && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center rounded-b-[24px] bg-gradient-to-t from-[#F6F5F0] via-[#F6F5F0]/90 to-transparent pt-6 pb-4">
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
              {t.app.navHome}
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
              {t.app.navSettings}
            </button>
          </nav>
        </div>
      )}
    </div>
  );
}

export function App() {
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);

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

    let unlistenState: (() => void) | undefined;
    void onStateChanged(() => {
      void refresh();
    }).then((fn) => {
      unlistenState = fn;
    });

    return () => {
      unlistenState?.();
    };
  }, [refresh]);

  return (
    <I18nProvider savedLanguage={snapshot?.language ?? null}>
      <AppShell snapshot={snapshot} onRefresh={refresh} />
    </I18nProvider>
  );
}
