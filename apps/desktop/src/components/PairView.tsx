import { useState, type SyntheticEvent } from 'react';
import { ChevronLeft } from 'lucide-react';

interface PairViewProps {
  onPair: (code: string, label: string) => Promise<void>;
  onBack: () => void;
}

function formatCodeInput(raw: string): string {
  const clean = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  return clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
}

function humanizePairError(raw: string): string {
  const lower = raw.toLowerCase();
  if (
    lower.includes('404') ||
    lower.includes('expired') ||
    lower.includes('invalid')
  ) {
    return 'That code has expired or was already used. Send /pair to Lemon for a fresh one.';
  }
  if (lower.includes('429') || lower.includes('rate')) {
    return 'Too many attempts — wait a minute and try again.';
  }
  if (
    lower.includes('connect') ||
    lower.includes('network') ||
    lower.includes('dns')
  ) {
    return 'Could not reach Lemon right now. Check your internet connection and try again.';
  }
  return raw;
}

export function PairView({ onPair, onBack }: PairViewProps) {
  const [code, setCode] = useState('');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const codeReady = code.replace(/-/g, '').length === 8;

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!codeReady) return;
    setError(null);
    setBusy(true);
    try {
      await onPair(code, label);
      setCode('');
      setLabel('');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(humanizePairError(message));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      {/* Focused Sub-Header (Ref #4 pattern) */}
      <div className="relative mb-6 flex items-center justify-center">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="absolute left-0 flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#171715] ring-1 ring-[#171715]/[0.08] transition hover:bg-[#ECEAE3]"
        >
          <ChevronLeft className="h-4.5 w-4.5" />
        </button>
        <h1 className="text-[16px] font-semibold tracking-[-0.02em] text-[#171715]">
          Pair a chat
        </h1>
      </div>

      <p className="mb-6 text-center text-[13.5px] leading-relaxed text-[#6B6A64]">
        Send{' '}
        <code className="rounded bg-[#ECEAE3] px-1.5 py-0.5 text-[12px] font-semibold text-[#171715]">
          /pair
        </code>{' '}
        to Lemon in Discord or Telegram, then paste the 8-character code here.
      </p>

      <form
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        className="flex flex-1 flex-col justify-between gap-6"
      >
        <div className="space-y-5">
          <label className="block">
            <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8E8C84]">
              Pairing code
            </span>
            <input
              type="text"
              value={code}
              onChange={(event) => {
                setCode(formatCodeInput(event.target.value));
                if (error) setError(null);
              }}
              placeholder="ABCD-EFGH"
              maxLength={9}
              spellCheck={false}
              autoComplete="off"
              autoFocus
              required
              className="w-full rounded-[18px] border border-[#171715]/[0.1] bg-white px-4 py-4 text-center font-mono text-[24px] font-semibold tracking-[0.18em] text-[#171715] placeholder:text-[#D2D0C8] focus:border-[#171715]/40 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8E8C84]">
              Computer name{' '}
              <span className="font-normal normal-case tracking-normal text-[#A5A39B]">
                (optional)
              </span>
            </span>
            <input
              type="text"
              value={label}
              onChange={(event) => {
                setLabel(event.target.value);
              }}
              placeholder="e.g. My Studio"
              maxLength={60}
              className="w-full rounded-[16px] border border-[#171715]/[0.1] bg-white px-4 py-3 text-[14px] text-[#171715] placeholder:text-[#B5B3AB] focus:border-[#171715]/40 focus:outline-none"
            />
            <span className="mt-1.5 block text-[11.5px] text-[#8E8C84]">
              Helps Lemon tell your Studio apart if multiple teammates pair.
            </span>
          </label>

          {error && (
            <div className="rounded-[16px] bg-[#FDECE9] px-4 py-3 text-[12.5px] leading-snug text-[#A82A1D]">
              {error}
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={busy || !codeReady}
          className="w-full rounded-full bg-[#F4BF1A] px-5 py-3.5 text-[14.5px] font-semibold text-[#171715] shadow-[0_2px_10px_rgba(244,191,26,0.28)] transition hover:bg-[#E5AE0F] active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-[#E7E5DE] disabled:text-[#9A9890] disabled:shadow-none"
        >
          {busy ? 'Connecting…' : 'Connect to Lemon'}
        </button>
      </form>
    </div>
  );
}
