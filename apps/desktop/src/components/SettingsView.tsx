import { useEffect, useState, type SyntheticEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { useI18n, type LanguagePreference } from '../i18n';
import {
  getMetrics,
  type AppSnapshot,
  type MetricsSnapshot,
} from '../lib/tauri';

interface SettingsViewProps {
  snapshot: AppSnapshot;
  autostart: boolean;
  updateState: 'idle' | 'checking' | 'latest' | 'available' | 'installing';
  updateVersion: string | null;
  onSaveProfileName: (name: string) => Promise<void>;
  onChangeLanguage: (pref: LanguagePreference) => Promise<void>;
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

export function SettingsView({
  snapshot,
  autostart,
  updateState,
  updateVersion,
  onSaveProfileName,
  onChangeLanguage,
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
    setReconnecting(true);
    try {
      await onReconnect();
    } finally {
      setReconnecting(false);
    }
  };

  const handleSave = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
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
    await onCopyDiagnostics();
    setCopied(true);
    window.setTimeout(() => {
      setCopied(false);
    }, 2000);
  };

  const activeTools = new Set(snapshot.studio.toolNames);
  const profileDirty = profileName.trim() !== (snapshot.profileName ?? '');

  return (
    <div className="space-y-6">
      <h1 className="px-0.5 text-[20px] font-bold tracking-[-0.03em] text-[#171715]">
        {t.settings.title}
      </h1>

      {/* Profile / Computer Identity */}
      <section className="space-y-2">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8E8C84]">
          {t.settings.sectionProfile}
        </h2>
        <form
          onSubmit={(event) => {
            void handleProfileSave(event);
          }}
          className="space-y-2.5 rounded-[20px] bg-white px-4 py-3.5 ring-1 ring-[#171715]/[0.06]"
        >
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="settings-profile-name"
              className="text-[13px] font-medium text-[#171715]"
            >
              {t.settings.profileNameLabel}
            </label>
            <span className="text-[11px] tabular-nums text-[#9A9890]">
              {profileName.trim().length}/{MAX_NAME_LEN}
            </span>
          </div>
          <div className="flex items-center gap-2">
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
              className="min-w-0 flex-1 rounded-xl border border-[#171715]/[0.1] bg-[#FAF9F6] px-3 py-2 text-[13.5px] font-medium text-[#171715] focus:border-[#171715]/40 focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={
                savingProfile ||
                !profileDirty ||
                profileName.trim().length === 0
              }
              className="shrink-0 rounded-full bg-[#171715] px-4 py-2 text-[12px] font-semibold text-white transition hover:bg-[#2C2C28] disabled:bg-[#E7E5DE] disabled:text-[#9A9890]"
            >
              {savingProfile
                ? t.settings.profileSaving
                : t.settings.profileSave}
            </button>
          </div>
          {profileError ? (
            <p className="text-[12px] text-[#C93B2B]">{profileError}</p>
          ) : (
            <p className="text-[11.5px] text-[#8E8C84]">
              {t.settings.machineLabelCaption(snapshot.machineLabel)}
            </p>
          )}
        </form>
      </section>

      {/* General */}
      <section className="space-y-2">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8E8C84]">
          {t.settings.sectionGeneral}
        </h2>
        <div className="divide-y divide-[#171715]/[0.07] rounded-[20px] bg-white ring-1 ring-[#171715]/[0.06]">
          {/* Language */}
          <div className="space-y-2.5 px-4 py-3.5">
            <div>
              <div className="text-[14px] font-medium text-[#171715]">
                {t.settings.languageLabel}
              </div>
              <div className="text-[12px] text-[#7A7871]">
                {t.settings.languageHint}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-full bg-[#F0EFEA] p-1">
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
                  onClick={() => {
                    void onChangeLanguage(pref);
                  }}
                  className={`rounded-full py-1.5 text-[12px] font-semibold transition ${
                    currentLangPref === pref
                      ? 'bg-white text-[#171715] shadow-xs'
                      : 'text-[#6B6A64] hover:text-[#171715]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Start at login */}
          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div>
              <div className="text-[14px] font-medium text-[#171715]">
                {t.settings.startAtLogin}
              </div>
              <div className="text-[12px] text-[#7A7871]">
                {t.settings.startAtLoginHint}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autostart}
              onClick={() => {
                void onToggleAutostart();
              }}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                autostart ? 'bg-[#171715]' : 'bg-[#DDDBD3]'
              }`}
            >
              <span
                className={`block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                  autostart ? 'translate-x-[22px]' : 'translate-x-[2px]'
                }`}
              />
            </button>
          </div>

          {/* App updates */}
          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div>
              <div className="text-[14px] font-medium text-[#171715]">
                {t.settings.appUpdates}
              </div>
              <div className="text-[12px] text-[#7A7871]">
                {t.settings.versionPrefix(snapshot.version)}
                {updateState === 'latest' && ` · ${t.settings.upToDate}`}
                {updateState === 'available' &&
                  updateVersion !== null &&
                  ` · ${t.settings.updateReady(updateVersion)}`}
              </div>
            </div>
            <button
              type="button"
              disabled={
                updateState === 'checking' || updateState === 'installing'
              }
              onClick={() => {
                void onCheckOrInstallUpdate();
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition disabled:opacity-50 ${
                updateState === 'available'
                  ? 'bg-[#F4BF1A] text-[#171715] hover:bg-[#E5AE0F]'
                  : 'bg-[#F0EFEA] text-[#171715] hover:bg-[#E5E3DC]'
              }`}
            >
              {updateState === 'available' && (
                <Download className="h-3.5 w-3.5" />
              )}
              {updateState === 'checking'
                ? t.settings.checking
                : updateState === 'installing'
                  ? t.settings.updating
                  : updateState === 'available'
                    ? t.settings.install
                    : t.settings.check}
            </button>
          </div>
        </div>
      </section>

      {/* Studio & Connection */}
      <section className="space-y-2">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8E8C84]">
          {t.settings.sectionStudio}
        </h2>
        <div className="divide-y divide-[#171715]/[0.07] rounded-[20px] bg-white ring-1 ring-[#171715]/[0.06]">
          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div>
              <div className="text-[14px] font-medium text-[#171715]">
                {t.settings.refreshTitle}
              </div>
              <div className="text-[12px] text-[#7A7871]">
                {t.settings.refreshHint}
              </div>
            </div>
            <button
              type="button"
              disabled={reconnecting}
              onClick={() => {
                void handleReconnect();
              }}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#F0EFEA] px-3.5 py-1.5 text-[12px] font-semibold text-[#171715] transition hover:bg-[#E5E3DC] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${reconnecting ? 'animate-spin' : ''}`}
              />
              {reconnecting ? t.settings.refreshingBtn : t.settings.refreshBtn}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div>
              <div className="text-[14px] font-medium text-[#171715]">
                {t.settings.restartTitle}
              </div>
              <div className="text-[12px] text-[#7A7871]">
                {t.settings.restartHint}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                void onRestart();
              }}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#F0EFEA] px-3.5 py-1.5 text-[12px] font-semibold text-[#171715] transition hover:bg-[#E5E3DC]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t.settings.restartBtn}
            </button>
          </div>

          <div>
            <button
              type="button"
              onClick={() => {
                setCapabilitiesOpen((prev) => !prev);
              }}
              className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-[#FAF9F6]"
            >
              <div>
                <div className="flex items-center gap-1.5 text-[14px] font-medium text-[#171715]">
                  <ShieldCheck className="h-4 w-4 text-[#2E8540]" />
                  {t.settings.capabilitiesTitle}
                </div>
                <div className="text-[12px] text-[#7A7871]">
                  {snapshot.studio.online
                    ? t.settings.capabilitiesActive(
                        snapshot.studio.toolNames.length,
                      )
                    : t.settings.capabilitiesDefault}
                </div>
              </div>
              {capabilitiesOpen ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-[#8E8C84]" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-[#8E8C84]" />
              )}
            </button>

            {capabilitiesOpen && (
              <div className="space-y-2.5 border-t border-[#171715]/[0.06] px-4 py-3">
                <ul className="space-y-2">
                  {CAPABILITY_IDS.map((id) => {
                    const pair = t.settings.capabilities[id];
                    const label = pair?.[0] ?? id;
                    const detail = pair?.[1] ?? '';
                    const live = snapshot.studio.online && activeTools.has(id);
                    return (
                      <li
                        key={id}
                        className="flex items-start justify-between gap-2 text-[12.5px]"
                      >
                        <div>
                          <span className="font-medium text-[#171715]">
                            {label}
                          </span>
                          <span className="block text-[11.5px] text-[#8E8C84]">
                            {detail}
                          </span>
                        </div>
                        <span
                          className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                            live ? 'bg-[#2E8540]' : 'bg-[#D6D4CC]'
                          }`}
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
                <p className="rounded-xl bg-[#F6F5F0] px-3 py-2 text-[11.5px] leading-snug text-[#6B6A64]">
                  {t.settings.capabilitiesSafety}
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Troubleshooting & Advanced */}
      <section className="space-y-2">
        <button
          type="button"
          onClick={() => {
            setAdvancedOpen((prev) => !prev);
          }}
          className="flex w-full items-center justify-between rounded-[20px] bg-white px-4 py-3.5 text-left ring-1 ring-[#171715]/[0.06] transition hover:bg-[#FAF9F6]"
        >
          <div>
            <div className="text-[14px] font-medium text-[#171715]">
              {t.settings.advancedTitle}
            </div>
            <div className="text-[12px] text-[#7A7871]">
              {t.settings.advancedHint}
            </div>
          </div>
          {advancedOpen ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-[#8E8C84]" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-[#8E8C84]" />
          )}
        </button>

        {advancedOpen && (
          <div className="space-y-4 rounded-[20px] bg-white p-4 ring-1 ring-[#171715]/[0.06]">
            {metrics && (
              <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[#F6F5F0] p-3 text-center">
                <div>
                  <div className="text-[10.5px] font-medium uppercase tracking-wider text-[#8E8C84]">
                    {t.settings.memory}
                  </div>
                  <div className="mt-0.5 text-[14px] font-semibold tabular-nums text-[#171715]">
                    {metrics.totalRssMb.toFixed(1)} MB
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] font-medium uppercase tracking-wider text-[#8E8C84]">
                    {t.settings.cpu}
                  </div>
                  <div className="mt-0.5 text-[14px] font-semibold tabular-nums text-[#171715]">
                    {metrics.cpuPercent.toFixed(1)}%
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] font-medium uppercase tracking-wider text-[#8E8C84]">
                    {t.settings.uptime}
                  </div>
                  <div className="mt-0.5 text-[14px] font-semibold tabular-nums text-[#171715]">
                    {formatUptime(metrics.uptimeSecs)}
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-1 text-[12px]">
              <div className="font-medium text-[#171715]">
                {t.settings.bridgeTitle}{' '}
                <span className="font-normal text-[#8E8C84]">
                  (
                  {snapshot.studio.autoDetected
                    ? t.settings.autoDetected
                    : t.settings.custom}
                  )
                </span>
              </div>
              <div className="select-text break-all rounded-xl bg-[#F6F5F0] px-3 py-2 font-mono text-[11px] text-[#55544E]">
                {snapshot.studio.commandDisplay}
              </div>
            </div>

            <form
              onSubmit={(event) => {
                void handleSave(event);
              }}
              className="space-y-3"
            >
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8E8C84]">
                  {t.settings.relayUrlLabel}
                </span>
                <input
                  type="url"
                  value={relayUrl}
                  onChange={(event) => {
                    setRelayUrl(event.target.value);
                  }}
                  required
                  className="w-full rounded-xl border border-[#171715]/[0.1] bg-[#FAF9F6] px-3 py-2 font-mono text-[12px] text-[#171715] focus:border-[#171715]/40 focus:bg-white focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8E8C84]">
                  {t.settings.customStudioLabel}
                </span>
                <input
                  type="text"
                  value={studioOverride}
                  onChange={(event) => {
                    setStudioOverride(event.target.value);
                  }}
                  placeholder={t.settings.customStudioPlaceholder}
                  className="w-full rounded-xl border border-[#171715]/[0.1] bg-[#FAF9F6] px-3 py-2 font-mono text-[12px] text-[#171715] placeholder:text-[#A5A39B] focus:border-[#171715]/40 focus:bg-white focus:outline-none"
                />
              </label>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] text-[#6B6A64]">
                  {saveMessage ?? ''}
                </span>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-full bg-[#171715] px-4 py-1.5 text-[12px] font-semibold text-white transition hover:bg-[#2C2C28] disabled:opacity-50"
                >
                  {saving ? t.settings.profileSaving : t.settings.profileSave}
                </button>
              </div>
            </form>

            <div className="space-y-2 border-t border-[#171715]/[0.07] pt-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8E8C84]">
                  {t.settings.recentActivity}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void handleCopy();
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-[#F0EFEA] px-2.5 py-1 text-[11.5px] font-medium text-[#171715] transition hover:bg-[#E5E3DC]"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-[#2E8540]" />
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

              <div className="max-h-36 select-text overflow-y-auto rounded-xl bg-[#F6F5F0] p-2.5 font-mono text-[10.5px] leading-relaxed text-[#55544E]">
                {snapshot.logs.length === 0 ? (
                  <p className="text-[#9A9890]">{t.settings.noEvents}</p>
                ) : (
                  snapshot.logs.slice(-30).map((entry, idx) => (
                    <div key={`${entry.timestamp}-${String(idx)}`}>
                      <span className="text-[#9A9890]">
                        {entry.timestamp.slice(11, 19)}
                      </span>{' '}
                      <span
                        className={
                          entry.level === 'error'
                            ? 'text-[#C93B2B]'
                            : entry.level === 'warn'
                              ? 'text-[#B86B11]'
                              : 'text-[#3A3935]'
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
        )}
      </section>
    </div>
  );
}
