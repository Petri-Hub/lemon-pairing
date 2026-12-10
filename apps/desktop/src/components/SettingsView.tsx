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
  onToggleAutostart: () => Promise<void>;
  onCheckOrInstallUpdate: () => Promise<void>;
  onReconnect: () => Promise<void>;
  onRestart: () => Promise<void>;
  onSaveSettings: (relayUrl: string, studioOverride: string) => Promise<void>;
  onCopyDiagnostics: () => Promise<void>;
}

const CAPABILITIES: readonly { id: string; label: string; detail: string }[] = [
  {
    id: 'screen_capture',
    label: 'Take screenshots',
    detail: 'See what is on screen in Studio',
  },
  {
    id: 'start_stop_play',
    label: 'Start & stop playtest',
    detail: 'Run and stop local test sessions',
  },
  {
    id: 'character_navigation',
    label: 'Move character',
    detail: 'Walk around to test gameplay',
  },
  {
    id: 'get_studio_state',
    label: 'Check Studio status',
    detail: 'Know if editing or playtesting',
  },
  {
    id: 'get_console_output',
    label: 'Read output log',
    detail: 'Spot errors and print messages',
  },
  {
    id: 'inspect_instance',
    label: 'Inspect objects',
    detail: 'View parts and properties in the scene',
  },
  {
    id: 'script_read',
    label: 'Read scripts',
    detail: 'Inspect Luau code in the place',
  },
  {
    id: 'execute_luau',
    label: 'Run test snippets',
    detail: 'Check game state during playtests',
  },
  {
    id: 'list_roblox_studios',
    label: 'Find open Studios',
    detail: 'Pick the active Studio window',
  },
];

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
  onToggleAutostart,
  onCheckOrInstallUpdate,
  onReconnect,
  onRestart,
  onSaveSettings,
  onCopyDiagnostics,
}: SettingsViewProps) {
  const [capabilitiesOpen, setCapabilitiesOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [metrics, setMetrics] = useState<MetricsSnapshot | null>(null);
  const [relayUrl, setRelayUrl] = useState(snapshot.relayUrl);
  const [studioOverride, setStudioOverride] = useState(
    snapshot.studioMcpOverride ?? '',
  );
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Poll lightweight RAM/CPU only when Troubleshooting is actively open.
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
      setSaveMessage('Saved.');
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

  return (
    <div className="space-y-6">
      <h1 className="px-0.5 text-[20px] font-bold tracking-[-0.03em] text-[#171715]">
        Settings
      </h1>

      {/* General */}
      <section className="space-y-2">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8E8C84]">
          General
        </h2>
        <div className="divide-y divide-[#171715]/[0.07] rounded-[20px] bg-white ring-1 ring-[#171715]/[0.06]">
          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div>
              <div className="text-[14px] font-medium text-[#171715]">
                Start at login
              </div>
              <div className="text-[12px] text-[#7A7871]">
                Run quietly in the tray when you turn on your PC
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

          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div>
              <div className="text-[14px] font-medium text-[#171715]">
                App updates
              </div>
              <div className="text-[12px] text-[#7A7871]">
                Version {snapshot.version}
                {updateState === 'latest' && ' · Up to date'}
                {updateState === 'available' &&
                  updateVersion !== null &&
                  ` · v${updateVersion} ready`}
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
                ? 'Checking…'
                : updateState === 'installing'
                  ? 'Updating…'
                  : updateState === 'available'
                    ? 'Install'
                    : 'Check'}
            </button>
          </div>
        </div>
      </section>

      {/* Studio & Connection */}
      <section className="space-y-2">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8E8C84]">
          Studio &amp; connection
        </h2>
        <div className="divide-y divide-[#171715]/[0.07] rounded-[20px] bg-white ring-1 ring-[#171715]/[0.06]">
          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div>
              <div className="text-[14px] font-medium text-[#171715]">
                Refresh connection
              </div>
              <div className="text-[12px] text-[#7A7871]">
                Reconnect Roblox Studio and active chats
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
              {reconnecting ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div>
              <div className="text-[14px] font-medium text-[#171715]">
                Restart app
              </div>
              <div className="text-[12px] text-[#7A7871]">
                Cleanly close and reopen Lemon Pairing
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
              Restart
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
                  What Lemon can do
                </div>
                <div className="text-[12px] text-[#7A7871]">
                  {snapshot.studio.online
                    ? `${String(snapshot.studio.toolNames.length)} of 9 playtest actions active right now`
                    : '9 playtest actions allowed · Publishing blocked'}
                </div>
              </div>
              {capabilitiesOpen ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-[#8E8C84]" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-[#8E8C84]" />
              )}
            </button>

            {capabilitiesOpen && (
              <div className="border-t border-[#171715]/[0.06] px-4 py-3 space-y-2.5">
                <ul className="space-y-2">
                  {CAPABILITIES.map((cap) => {
                    const live = activeTools.has(cap.id);
                    return (
                      <li
                        key={cap.id}
                        className="flex items-start justify-between gap-2 text-[12.5px]"
                      >
                        <div>
                          <span className="font-medium text-[#171715]">
                            {cap.label}
                          </span>
                          <span className="block text-[11.5px] text-[#8E8C84]">
                            {cap.detail}
                          </span>
                        </div>
                        <span
                          className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                            live ? 'bg-[#2E8540]' : 'bg-[#D6D4CC]'
                          }`}
                          title={
                            live
                              ? 'Ready in Studio'
                              : 'Available when Studio is open'
                          }
                        />
                      </li>
                    );
                  })}
                </ul>
                <p className="rounded-xl bg-[#F6F5F0] px-3 py-2 text-[11.5px] leading-snug text-[#6B6A64]">
                  Publishing places, uploading assets, and deleting objects are
                  always blocked.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Troubleshooting & Advanced (Progressive Disclosure) */}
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
              Troubleshooting &amp; advanced
            </div>
            <div className="text-[12px] text-[#7A7871]">
              Logs, memory usage, and custom paths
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
            {/* Footprint strip */}
            {metrics && (
              <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[#F6F5F0] p-3 text-center">
                <div>
                  <div className="text-[10.5px] font-medium uppercase tracking-wider text-[#8E8C84]">
                    Memory
                  </div>
                  <div className="mt-0.5 text-[14px] font-semibold tabular-nums text-[#171715]">
                    {metrics.totalRssMb.toFixed(1)} MB
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] font-medium uppercase tracking-wider text-[#8E8C84]">
                    CPU
                  </div>
                  <div className="mt-0.5 text-[14px] font-semibold tabular-nums text-[#171715]">
                    {metrics.cpuPercent.toFixed(1)}%
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] font-medium uppercase tracking-wider text-[#8E8C84]">
                    Uptime
                  </div>
                  <div className="mt-0.5 text-[14px] font-semibold tabular-nums text-[#171715]">
                    {formatUptime(metrics.uptimeSecs)}
                  </div>
                </div>
              </div>
            )}

            {/* Studio detection summary */}
            <div className="space-y-1 text-[12px]">
              <div className="font-medium text-[#171715]">
                Roblox Studio bridge{' '}
                <span className="font-normal text-[#8E8C84]">
                  ({snapshot.studio.autoDetected ? 'auto-detected' : 'custom'})
                </span>
              </div>
              <div className="select-text break-all rounded-xl bg-[#F6F5F0] px-3 py-2 font-mono text-[11px] text-[#55544E]">
                {snapshot.studio.commandDisplay}
              </div>
            </div>

            {/* Custom overrides */}
            <form
              onSubmit={(event) => {
                void handleSave(event);
              }}
              className="space-y-3"
            >
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8E8C84]">
                  Relay server URL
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
                  Custom Studio command (optional)
                </span>
                <input
                  type="text"
                  value={studioOverride}
                  onChange={(event) => {
                    setStudioOverride(event.target.value);
                  }}
                  placeholder="Leave empty for automatic detection"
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
                  {saving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </form>

            {/* Activity log + safe report copy */}
            <div className="space-y-2 border-t border-[#171715]/[0.07] pt-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8E8C84]">
                  Recent activity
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
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Copy report
                    </>
                  )}
                </button>
              </div>

              <div className="max-h-36 select-text overflow-y-auto rounded-xl bg-[#F6F5F0] p-2.5 font-mono text-[10.5px] leading-relaxed text-[#55544E]">
                {snapshot.logs.length === 0 ? (
                  <p className="text-[#9A9890]">No recent events yet.</p>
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
