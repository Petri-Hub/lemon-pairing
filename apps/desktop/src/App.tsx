import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import type { Update } from '@tauri-apps/plugin-updater';
import { ConfettiBurst } from './components/ConfettiBurst';
import { HomeView } from './components/HomeView';
import { OnboardingView } from './components/OnboardingView';
import { PairView } from './components/PairView';
import { SettingsView } from './components/SettingsView';
import { TitleBar } from './components/TitleBar';
import { I18nProvider, useI18n, type LanguagePreference } from './i18n';
import {
  isSoundEnabled,
  playError,
  playSuccess,
  playTap,
  playToggle,
  setSoundEnabled,
} from './lib/sound';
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
  const [soundsEnabled, setSoundsEnabledState] = useState<boolean>(() =>
    isSoundEnabled(),
  );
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
      playSuccess();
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

  const handleToggleSounds = () => {
    const next = !soundsEnabled;
    setSoundEnabled(next);
    setSoundsEnabledState(next);
    if (next) {
      playToggle(true);
    }
  };

  const handlePair = async (code: string) => {
    await pairWithCode(code);
    playSuccess();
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
        playError();
        setUpdateState('idle');
        showToast(err instanceof Error ? err.message : t.toast.updateFailed);
      }
      return;
    }

    setUpdateState('checking');
    try {
      const update = await checkUpdate();
      if (update) {
        playSuccess();
        setPendingUpdate(update);
        setUpdateState('available');
        showToast(t.toast.updateReady(update.version));
      } else {
        setUpdateState('latest');
        showToast(t.toast.upToDate);
      }
    } catch {
      playError();
      setUpdateState('idle');
      showToast(t.toast.updateCheckFailed);
    }
  };

  const needsOnboarding = snapshot !== null && !snapshot.onboardingCompleted;
  const showBottomNav =
    !needsOnboarding && view !== 'pair' && snapshot !== null;
  const activeKey =
    snapshot === null ? 'loading' : needsOnboarding ? 'onboarding' : view;

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative flex h-full w-full flex-col overflow-hidden border border-line-hard bg-app bg-[radial-gradient(90%_35%_at_50%_0%,#111_0%,transparent_100%)] text-ink">
        <div className="dot-field" />
        <ConfettiBurst trigger={confettiCount} />

        <TitleBar />

        <AnimatePresence>
          {toast && (
            <motion.div
              key="toast"
              role="status"
              initial={{ opacity: 0, y: -10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 460, damping: 32 }}
              className="pointer-events-none fixed top-12 left-1/2 z-40 -translate-x-1/2 whitespace-nowrap border border-accent bg-black px-3 py-2 font-mono text-[10px] font-semibold tracking-[0.14em] text-accent uppercase shadow-[4px_4px_0_var(--color-accent-shadow)]"
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>

        <main
          className={`relative flex-1 overflow-y-auto px-3 pt-3 ${
            showBottomNav ? 'pb-16' : 'pb-4'
          }`}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeKey}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className="flex min-h-full flex-col"
            >
              {snapshot === null ? (
                <div className="label flex flex-1 items-center justify-center">
                  {t.app.starting}
                </div>
              ) : needsOnboarding ? (
                <OnboardingView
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
                  soundsEnabled={soundsEnabled}
                  updateState={updateState}
                  updateVersion={pendingUpdate?.version ?? null}
                  onSaveProfileName={handleSaveProfileName}
                  onChangeLanguage={handleChangeLanguage}
                  onToggleSounds={handleToggleSounds}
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
            </motion.div>
          </AnimatePresence>
        </main>

        {showBottomNav && (
          <>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[70px] bg-gradient-to-t from-app from-50% to-transparent" />
            <nav
              aria-label="Primary"
              className="absolute inset-x-0 bottom-0 grid grid-cols-2 border-t border-line bg-black"
            >
              {(
                [
                  ['home', t.app.navHome],
                  ['settings', t.app.navSettings],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  aria-current={view === tab ? 'page' : undefined}
                  onClick={() => {
                    if (view !== tab) {
                      playTap();
                      setView(tab);
                    }
                  }}
                  className={`relative z-10 py-[13px] font-mono text-[10.5px] font-semibold tracking-[0.16em] uppercase transition-colors ${
                    view === tab
                      ? 'text-accent-ink'
                      : 'text-ink-3 hover:text-ink'
                  }`}
                >
                  {view === tab && (
                    <motion.span
                      layoutId="nav-active"
                      transition={{
                        type: 'spring',
                        stiffness: 520,
                        damping: 40,
                      }}
                      className="absolute inset-0 -z-10 bg-accent"
                    />
                  )}
                  {label}
                </button>
              ))}
            </nav>
          </>
        )}
      </div>
    </MotionConfig>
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
