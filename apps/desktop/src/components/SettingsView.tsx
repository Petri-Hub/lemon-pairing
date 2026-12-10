import {
  useEffect,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy } from 'lucide-react';
import { useI18n, type LanguagePreference } from '../i18n';
import { playTap, playToggle } from '../lib/sound';
import {
  getMetrics,
  type AppSnapshot,
  type MetricsSnapshot,
} from '../lib/tauri';
import { DotLemon } from './DotLemon';
import { SectionLabel } from './ui';

interface SettingsViewProps {
  snapshot: AppSnapshot;
  autostart: boolean;
  soundsEnabled: boolean;
  updateState: 'idle' | 'checking' | 'latest' | 'available' | 'installing';
  updateVersion: string | null;
  onSaveProfileName: (name: string) => Promise<void>;
  onChangeLanguage: (pref: LanguagePreference) => Promise<void>;
  onToggleSounds: () => void;
  onToggleAutostart: () => Promise<void>;
  onCheckOrInstallUpdate: () => Promise<void>;
  onReconnect: () => Promise<void>;
  onRestart: () => Promise<void>;
  onSaveSettings: (relayUrl: string, studioOverride: string) => Promise<void>;
  onCopyDiagnostics: () => Promise<void>;
}

const CAPABILITY_IDS = [
  'screen_capture',
  'start_stop_play',
  'character_navigation',
  'get_studio_state',
  'get_console_output',
  'inspect_instance',
  'script_read',
  'execute_luau',
  'list_roblox_studios',
] as const;

const MAX_NAME_LEN = 24;

function formatUptime(seconds: number): string {
  if (seconds < 60) return `${String(seconds)}s`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${String(mins)}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${String(hours)}h ${String(remMins)}m`;
}

function Row({
  title,
  hint,
  children,
}: {
  title: string;
  hint: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-[11px]">
      <div className="min-w-0">
        <div className="text-[13px] font-semibold">{title}</div>
        <div className="mt-0.5 text-[11px] leading-snug text-ink-3">{hint}</div>
      </div>
      {children}
    </div>
  );
}

function Switch({
  checked,
  label,
  onClick,
}: {
  checked: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onClick}
      className="switch"
    />
  );
}

const RING_DOTS = 30;

/** Ring of dots, filled clockwise in proportion to the ready capabilities. */
function CapabilityRing({ ready, total }: { ready: number; total: number }) {
  const lit = total === 0 ? 0 : Math.round((ready / total) * RING_DOTS);
  return (
    <div className="relative grid h-[70px] w-[70px] shrink-0 place-items-center">
      <svg viewBox="0 0 70 70" className="absolute inset-0" aria-hidden="true">
        {Array.from({ length: RING_DOTS }, (_, i) => {
          const angle = (i / RING_DOTS) * 2 * Math.PI - Math.PI / 2;
          return (
            <circle
              key={i}
              cx={35 + 31 * Math.cos(angle)}
              cy={35 + 31 * Math.sin(angle)}
              r="1.3"
              fill={i < lit ? 'var(--color-accent)' : '#262626'}
            />
          );
        })}
      </svg>
      <span
        className={`dots text-[19px] leading-none ${
          ready > 0 ? 'text-accent' : 'text-ink-3'
        }`}
      >
        {ready}/{total}
      </span>
    </div>
  );
}

export function SettingsView({
  snapshot,
  autostart,
  soundsEnabled,
  updateState,
  updateVersion,
  onSaveProfileName,
  onChangeLanguage,
  onToggleSounds,
  onToggleAutostart,
  onCheckOrInstallUpdate,
  onReconnect,
  onRestart,
  onSaveSettings,
  onCopyDiagnostics,
}: SettingsViewProps) {
  const { t } = useI18n();
  const [capabilitiesOpen, setCapabilitiesOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [metrics, setMetrics] = useState<MetricsSnapshot | null>(null);
  const [profileName, setProfileName] = useState(snapshot.profileName ?? '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [relayUrl, setRelayUrl] = useState(snapshot.relayUrl);
  const [studioOverride, setStudioOverride] = useState(
    snapshot.studioMcpOverride ?? '',
  );
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const currentLangPref: LanguagePreference =
    snapshot.language === 'en'
      ? 'en'
      : snapshot.language === 'pt-BR'
        ? 'pt-BR'
        : 'auto';

  useEffect(() => {
    if (!advancedOpen) return;
    let active = true;
    const poll = () => {
      void getMetrics()
        .then((m) => {
          if (active) setMetrics(m);
        })
        .catch(() => {
          // ignore transient poll failures
        });
    };
    poll();
    const timer = window.setInterval(poll, 3000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [advancedOpen]);

  const handleProfileSave = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    playTap();
    setProfileError(null);
    setSavingProfile(true);
    try {
      await onSaveProfileName(profileName);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleReconnect = async () => {
    playTap();
    setReconnecting(true);
    try {
      await onReconnect();
    } finally {
      setReconnecting(false);
    }
  };

  const handleSave = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    playTap();
    setSaving(true);
    setSaveMessage(null);
    try {
      await onSaveSettings(relayUrl, studioOverride);
      setSaveMessage(t.settings.saved);
    } catch (err) {
      setSaveMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    playTap();
    await onCopyDiagnostics();
    setCopied(true);
    window.setTimeout(() => {
      setCopied(false);
    }, 2000);
  };

  const activeTools = new Set(snapshot.studio.toolNames);
  const profileDirty = profileName.trim() !== (snapshot.profileName ?? '');

  const readyCount = snapshot.studio.online
    ? CAPABILITY_IDS.filter((id) => activeTools.has(id)).length
    : 0;

  return (
    <div className="space-y-2.5">
      <div className="flex items-end justify-between px-0.5 pt-0.5 pb-1">
        <h1 className="dots text-[34px] leading-[0.92]">{t.settings.title}</h1>
        <DotLemon size={44} />
      </div>

      {/* Your computer */}
      <SectionLabel index="01" className="px-0.5">
        {t.settings.sectionProfile}
      </SectionLabel>
      <form
        onSubmit={(event) => {
          void handleProfileSave(event);
        }}
        className="tile space-y-2.5 p-3"
      >
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="settings-profile-name"
            className="text-[13px] font-semibold"
          >
            {t.settings.profileNameLabel}
          </label>
          <span className="chip">{snapshot.osName}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <input
            id="settings-profile-name"
            type="text"
            value={profileName}
            maxLength={MAX_NAME_LEN}
            onChange={(event) => {
              setProfileName(event.target.value.slice(0, MAX_NAME_LEN));
              if (profileError) setProfileError(null);
            }}
            placeholder={t.onboarding.namePlaceholder}
            aria-invalid={profileError ? true : undefined}
            className="field h-[38px] min-w-0 flex-1 px-3 text-[13.5px] font-medium"
          />
          <button
            type="submit"
            disabled={
              savingProfile || !profileDirty || profileName.trim().length === 0
            }
            className="btn-ghost"
          >
            {savingProfile ? t.settings.profileSaving : t.settings.profileSave}
          </button>
        </div>
        {profileError ? (
          <p className="text-[11.5px] text-err">{profileError}</p>
        ) : (
          <p className="font-mono text-[9.5px] tracking-[0.12em] text-ink-3 uppercase">
            {t.settings.machineLabelCaption(snapshot.machineLabel)}
          </p>
        )}
      </form>

      {/* General */}
      <SectionLabel index="02" className="px-0.5">
        {t.settings.sectionGeneral}
      </SectionLabel>
      <div className="tile divide-y divide-line">
        <div>
          <Row
            title={t.settings.languageLabel}
            hint={t.settings.languageHint}
          />
          <div className="mx-3 mb-[11px] -mt-1 grid grid-cols-3 border border-line-hard bg-black">
            {(
              [
                ['auto', t.settings.languageAuto],
                ['en', t.settings.languageEn],
                ['pt-BR', t.settings.languagePt],
              ] as const
            ).map(([pref, label]) => (
              <button
                key={pref}
                type="button"
                aria-pressed={currentLangPref === pref}
                onClick={() => {
                  playTap();
                  void onChangeLanguage(pref);
                }}
                className={`relative z-10 py-[7px] font-mono text-[9.5px] font-semibold tracking-[0.12em] uppercase transition-colors ${
                  currentLangPref === pref
                    ? 'text-accent-ink'
                    : 'text-ink-3 hover:text-ink'
                }`}
              >
                {currentLangPref === pref && (
                  <motion.span
                    layoutId="lang-active"
                    transition={{ type: 'spring', stiffness: 520, damping: 40 }}
                    className="absolute inset-0 -z-10 bg-accent"
                  />
                )}
                {label}
              </button>
            ))}
          </div>
        </div>

        <Row title={t.settings.soundsTitle} hint={t.settings.soundsHint}>
          <Switch
            checked={soundsEnabled}
            label={t.settings.soundsTitle}
            onClick={onToggleSounds}
          />
        </Row>

        <Row title={t.settings.startAtLogin} hint={t.settings.startAtLoginHint}>
          <Switch
            checked={autostart}
            label={t.settings.startAtLogin}
            onClick={() => {
              playToggle(!autostart);
              void onToggleAutostart();
            }}
          />
        </Row>

        <Row
          title={t.settings.appUpdates}
          hint={
            <>
              {t.settings.versionPrefix(snapshot.version)}
              {updateState === 'latest' && ` · ${t.settings.upToDate}`}
              {updateState === 'available' && updateVersion !== null && (
                <span className="text-accent">
                  {' · '}
                  {t.settings.updateReady(updateVersion)}
                </span>
              )}
            </>
          }
        >
          <button
            type="button"
            disabled={
              updateState === 'checking' || updateState === 'installing'
            }
            onClick={() => {
              playTap();
              void onCheckOrInstallUpdate();
            }}
            className={`btn-ghost ${
              updateState === 'available'
                ? 'border-accent bg-accent text-accent-ink hover:bg-accent-hover'
                : ''
            }`}
          >
            {updateState === 'checking'
              ? t.settings.checking
              : updateState === 'installing'
                ? t.settings.updating
                : updateState === 'available'
                  ? t.settings.install
                  : t.settings.check}
          </button>
        </Row>
      </div>

      {/* Studio & connection */}
      <SectionLabel index="03" className="px-0.5">
        {t.settings.sectionStudio}
      </SectionLabel>
      <div className="tile divide-y divide-line">
        <Row title={t.settings.refreshTitle} hint={t.settings.refreshHint}>
          <button
            type="button"
            disabled={reconnecting}
            onClick={() => {
              void handleReconnect();
            }}
            className="btn-ghost"
          >
            {reconnecting ? t.settings.refreshingBtn : t.settings.refreshBtn}
          </button>
        </Row>
        <Row title={t.settings.restartTitle} hint={t.settings.restartHint}>
          <button
            type="button"
            onClick={() => {
              playTap();
              void onRestart();
            }}
            className="btn-ghost"
          >
            {t.settings.restartBtn}
          </button>
        </Row>
      </div>

      {/* Capabilities */}
      <div className="tile">
        <button
          type="button"
          aria-expanded={capabilitiesOpen}
          onClick={() => {
            playTap();
            setCapabilitiesOpen((prev) => !prev);
          }}
          className="flex w-full items-center gap-3.5 p-3 text-left"
        >
          <CapabilityRing ready={readyCount} total={CAPABILITY_IDS.length} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold">
                {t.settings.capabilitiesTitle}
              </span>
              <span className="font-mono text-[14px] text-ink-3">
                {capabilitiesOpen ? '−' : '+'}
              </span>
            </div>
            <div className="mt-0.5 text-[11px] leading-snug text-ink-3">
              {snapshot.studio.online
                ? t.settings.capabilitiesActive(
                    readyCount,
                    CAPABILITY_IDS.length,
                  )
                : t.settings.capabilitiesDefault(CAPABILITY_IDS.length)}
            </div>
          </div>
        </button>

        <AnimatePresence initial={false}>
          {capabilitiesOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="overflow-hidden"
            >
              <div className="space-y-2.5 border-t border-line p-3">
                <ul className="space-y-2.5">
                  {CAPABILITY_IDS.map((id) => {
                    const pair = t.settings.capabilities[id];
                    const label = pair?.[0] ?? id;
                    const detail = pair?.[1] ?? '';
                    const live = snapshot.studio.online && activeTools.has(id);
                    return (
                      <li
                        key={id}
                        className="flex items-start justify-between gap-2"
                      >
                        <div>
                          <span className="text-[12px] font-medium">
                            {label}
                          </span>
                          <span className="block text-[11px] text-ink-3">
                            {detail}
                          </span>
                        </div>
                        <span
                          className={`led mt-1 ${live ? 'led-live' : ''}`}
                          title={
                            live
                              ? t.settings.capabilitiesReadyTip
                              : t.settings.capabilitiesIdleTip
                          }
                        />
                      </li>
                    );
                  })}
                </ul>
                <p className="border-l-2 border-accent bg-black px-3 py-2 text-[11px] leading-snug text-ink-2">
                  {t.settings.capabilitiesSafety}
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Troubleshooting & advanced */}
      <div className="tile">
        <button
          type="button"
          aria-expanded={advancedOpen}
          onClick={() => {
            playTap();
            setAdvancedOpen((prev) => !prev);
          }}
          className="flex w-full items-center justify-between gap-3 px-3 py-[11px] text-left"
        >
          <div className="min-w-0">
            <div className="text-[13px] font-semibold">
              {t.settings.advancedTitle}
            </div>
            <div className="mt-0.5 text-[11px] leading-snug text-ink-3">
              {t.settings.advancedHint}
            </div>
          </div>
          <span className="font-mono text-[14px] text-ink-3">
            {advancedOpen ? '−' : '+'}
          </span>
        </button>

        <AnimatePresence initial={false}>
          {advancedOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="overflow-hidden"
            >
              <div className="space-y-3.5 border-t border-line p-3">
                {metrics && (
                  <div className="grid grid-cols-3 border border-line bg-black py-2.5">
                    {(
                      [
                        [
                          t.settings.memory,
                          `${metrics.totalRssMb.toFixed(0)}MB`,
                        ],
                        [t.settings.cpu, `${metrics.cpuPercent.toFixed(1)}%`],
                        [t.settings.uptime, formatUptime(metrics.uptimeSecs)],
                      ] as const
                    ).map(([label, value], idx) => (
                      <div
                        key={label}
                        className={`flex flex-col gap-2 px-2.5 ${
                          idx > 0 ? 'border-l border-line' : ''
                        }`}
                      >
                        <span className="label">{label}</span>
                        <span className="dots text-[17px] leading-none">
                          {value}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="label">
                    {t.settings.bridgeTitle}{' '}
                    <span className="text-ink-3">
                      (
                      {snapshot.studio.autoDetected
                        ? t.settings.autoDetected
                        : t.settings.custom}
                      )
                    </span>
                  </div>
                  <div className="select-text break-all border border-line bg-black px-2.5 py-2 font-mono text-[10.5px] text-ink-2">
                    {snapshot.studio.commandDisplay}
                  </div>
                </div>

                <form
                  onSubmit={(event) => {
                    void handleSave(event);
                  }}
                  className="space-y-2.5"
                >
                  <label className="block">
                    <span className="label mb-1.5 block">
                      {t.settings.relayUrlLabel}
                    </span>
                    <input
                      type="url"
                      value={relayUrl}
                      onChange={(event) => {
                        setRelayUrl(event.target.value);
                      }}
                      required
                      className="field h-8 px-2.5 font-mono text-[11.5px]"
                    />
                  </label>

                  <label className="block">
                    <span className="label mb-1.5 block">
                      {t.settings.customStudioLabel}
                    </span>
                    <input
                      type="text"
                      value={studioOverride}
                      onChange={(event) => {
                        setStudioOverride(event.target.value);
                      }}
                      placeholder={t.settings.customStudioPlaceholder}
                      className="field h-8 px-2.5 font-mono text-[11.5px]"
                    />
                  </label>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] text-ink-2">
                      {saveMessage ?? ''}
                    </span>
                    <button
                      type="submit"
                      disabled={saving}
                      className="btn-ghost"
                    >
                      {saving
                        ? t.settings.profileSaving
                        : t.settings.profileSave}
                    </button>
                  </div>
                </form>

                <div className="space-y-2 border-t border-line pt-3">
                  <div className="flex items-center justify-between">
                    <span className="label">{t.settings.recentActivity}</span>
                    <button
                      type="button"
                      onClick={() => {
                        void handleCopy();
                      }}
                      className="btn-ghost"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3 w-3 text-accent" />
                          {t.settings.copied}
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          {t.settings.copyReport}
                        </>
                      )}
                    </button>
                  </div>

                  <div className="max-h-32 select-text overflow-y-auto border border-line bg-black p-2 font-mono text-[10px] leading-relaxed text-ink-2">
                    {snapshot.logs.length === 0 ? (
                      <p className="text-ink-3">{t.settings.noEvents}</p>
                    ) : (
                      snapshot.logs.slice(-30).map((entry, idx) => (
                        <div key={`${entry.timestamp}-${String(idx)}`}>
                          <span className="text-ink-3">
                            {entry.timestamp.slice(11, 19)}
                          </span>{' '}
                          <span
                            className={
                              entry.level === 'error'
                                ? 'text-err'
                                : entry.level === 'warn'
                                  ? 'text-wait'
                                  : 'text-ink-2'
                            }
                          >
                            {entry.message}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
