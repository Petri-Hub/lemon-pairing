import { useState, type SyntheticEvent } from 'react';
import { Link2, Sparkles } from 'lucide-react';

interface PairCardProps {
  onPair: (code: string, label: string) => Promise<void>;
  onCancel?: (() => void) | undefined;
  compact?: boolean;
}

function formatCodeInput(raw: string): string {
  const clean = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  return clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
}

export function PairCard({ onPair, onCancel, compact = false }: PairCardProps) {
  const [code, setCode] = useState('');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await onPair(code, label);
      setCode('');
      setLabel('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-xl border border-zinc-800/90 bg-zinc-900/80 p-4 shadow-lg shadow-black/20">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-yellow-400/15 text-yellow-300">
            <Link2 className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              {compact ? 'Pair another thread' : 'Pair with Lemon'}
            </h2>
            <p className="text-xs text-zinc-400">
              Run <code className="text-yellow-300">/pair</code> in Discord or
              Telegram and paste the code below.
            </p>
          </div>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md px-2 py-1 text-xs text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-200"
          >
            Cancel
          </button>
        )}
      </div>

      <form
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        className="space-y-2.5"
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-zinc-400">
              Pairing Code
            </span>
            <input
              type="text"
              value={code}
              onChange={(event) => {
                setCode(formatCodeInput(event.target.value));
              }}
              placeholder="ABCD-EFGH"
              maxLength={9}
              spellCheck={false}
              autoComplete="off"
              required
              className="w-full rounded-lg border border-zinc-700/80 bg-zinc-950 px-3 py-2 text-center font-mono text-sm font-semibold tracking-[0.16em] text-zinc-100 placeholder:text-zinc-600 focus:border-yellow-400/70 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-zinc-400">
              Studio Label (optional)
            </span>
            <input
              type="text"
              value={label}
              onChange={(event) => {
                setLabel(event.target.value);
              }}
              placeholder="e.g. RPG Studio"
              maxLength={60}
              className="w-full rounded-lg border border-zinc-700/80 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-yellow-400/70 focus:outline-none"
            />
          </label>
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={busy || code.replace(/-/g, '').length < 8}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-yellow-400 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" />
          {busy ? 'Pairing…' : 'Allow & Pair'}
        </button>
      </form>
    </section>
  );
}
