import { useState, type SyntheticEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Power,
  Settings2,
} from 'lucide-react';
import type { AppSnapshot } from '../lib/tauri';

interface DiagnosticsDrawerProps {
  snapshot: AppSnapshot;
  onSaveSettings: (relayUrl: string, studioOverride: string) => Promise<void>;
  onCopyDiagnostics: () => Promise<void>;
  onRestart: () => Promise<void>;
}

export function DiagnosticsDrawer({
  snapshot,
  onSaveSettings,
  onCopyDiagnostics,
  onRestart,
}: DiagnosticsDrawerProps) {
  const [open, setOpen] = useState(false);
  const [relayUrl, setRelayUrl] = useState(snapshot.relayUrl);
  const [studioOverride, setStudioOverride] = useState(
    snapshot.studioMcpOverride ?? '',
  );
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSave = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await onSaveSettings(relayUrl, studioOverride);
      setFeedback('Settings saved.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    await onCopyDiagnostics();
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
    }, 1800);
  };

  return (
    <section className="rounded-xl border border-zinc-800/90 bg-zinc-900/60">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
        }}
        className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-medium text-zinc-300 transition hover:text-zinc-100"
      >
        <span className="inline-flex items-center gap-2">
          <Settings2 className="h-3.5 w-3.5 text-zinc-400" />
          Diagnostics, Logs &amp; Advanced Settings
        </span>
        {open ? (
          <ChevronUp className="h-4 w-4 text-zinc-400" />
        ) : (
          <ChevronDown className="h-4 w-4 text-zinc-400" />
        )}
      </button>

      {open && (
        <div className="space-y-4 border-t border-zinc-800/80 px-4 py-3.5">
          {/* Logs */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
                Recent Logs
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    void handleCopy();
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300 transition hover:border-zinc-700"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Copy Diagnostics
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void onRestart();
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[11px] font-medium text-amber-300 transition hover:bg-amber-500/20"
                >
                  <Power className="h-3 w-3" />
                  Restart App
                </button>
              </div>
            </div>

            <div className="max-h-32 overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-950 p-2 font-mono text-[11px] leading-relaxed select-text">
              {snapshot.logs.length === 0 ? (
                <div className="text-zinc-500">No logs yet.</div>
              ) : (
                snapshot.logs.slice(-30).map((entry, idx) => (
                  <div key={`${entry.timestamp}-${idx}`} className="truncate">
                    <span className="text-zinc-500">[{entry.timestamp}] </span>
                    <span
                      className={
                        entry.level === 'error'
                          ? 'text-red-400'
                          : entry.level === 'warn'
                            ? 'text-amber-300'
                            : 'text-zinc-300'
                      }
                    >
                      {entry.message}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Settings */}
          <form
            onSubmit={(event) => {
              void handleSave(event);
            }}
            className="space-y-2.5"
          >
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-zinc-400">
                Relay URL
              </span>
              <input
                type="url"
                value={relayUrl}
                onChange={(event) => {
                  setRelayUrl(event.target.value);
                }}
                required
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-zinc-200 focus:border-yellow-400/70 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-zinc-400">
                Studio MCP Override (blank = auto-detect)
              </span>
              <input
                type="text"
                value={studioOverride}
                onChange={(event) => {
                  setStudioOverride(event.target.value);
                }}
                placeholder={snapshot.studio.commandDisplay}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-yellow-400/70 focus:outline-none"
              />
            </label>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-zinc-400">
                {feedback ??
                  `Loopback page active on 127.0.0.1:${snapshot.pagePort}`}
              </span>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 transition hover:bg-zinc-700 disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
