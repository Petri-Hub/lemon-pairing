import { useState, type SyntheticEvent } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useI18n } from '../i18n';
import type { Messages } from '../i18n/en';

interface PairViewProps {
  machineLabel: string;
  onPair: (code: string) => Promise<void>;
  onBack: () => void;
}

function formatCodeInput(raw: string): string {
  const clean = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  return clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
}

function humanizePairError(raw: string, t: Messages): string {
  const lower = raw.toLowerCase();
  if (
    lower.includes('404') ||
    lower.includes('expired') ||
    lower.includes('invalid')
  ) {
    return t.pair.errors.expired;
  }
  if (lower.includes('429') || lower.includes('rate')) {
    return t.pair.errors.rateLimited;
  }
  if (
    lower.includes('connect') ||
    lower.includes('network') ||
    lower.includes('dns')
  ) {
    return t.pair.errors.network;
  }
  return raw;
}

export function PairView({ machineLabel, onPair, onBack }: PairViewProps) {
  const { t } = useI18n();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const codeReady = code.replace(/-/g, '').length === 8;

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!codeReady) return;
    setError(null);
    setBusy(true);
    try {
      await onPair(code);
      setCode('');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(humanizePairError(message, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      {/* Focused Sub-Header */}
      <div className="relative mb-5 flex items-center justify-center">
        <button
          type="button"
          onClick={onBack}
          aria-label={t.pair.back}
          className="absolute left-0 flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#171715] ring-1 ring-[#171715]/[0.08] transition hover:bg-[#ECEAE3]"
        >
          <ChevronLeft className="h-4.5 w-4.5" />
        </button>
        <h1 className="text-[16px] font-semibold tracking-[-0.02em] text-[#171715]">
          {t.pair.title}
        </h1>
      </div>

      {/* Explicit 2-step /pair guide */}
      <div className="mb-6 space-y-2.5 rounded-[20px] bg-white px-4 py-3.5 ring-1 ring-[#171715]/[0.06]">
        <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8E8C84]">
          {t.pair.stepsTitle}
        </div>
        <ol className="space-y-2 text-[13px] leading-snug text-[#464540]">
          <li className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#ECEAE3] text-[11px] font-semibold text-[#171715]">
              1
            </span>
            <span>
              {t.pair.step1Prefix}{' '}
              <code className="rounded bg-[#ECEAE3] px-1.5 py-0.5 text-[12px] font-semibold text-[#171715]">
                /pair
              </code>{' '}
              {t.pair.step1Suffix}
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#ECEAE3] text-[11px] font-semibold text-[#171715]">
              2
            </span>
            <span>{t.pair.step2}</span>
          </li>
        </ol>
      </div>

      <form
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        className="flex flex-1 flex-col justify-between gap-6"
      >
        <div className="space-y-4">
          <label className="block">
            <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8E8C84]">
              {t.pair.codeLabel}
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
              className="w-full rounded-[18px] border border-[#171715]/[0.1] bg-white px-4 py-4 text-center font-mono text-[26px] font-semibold tracking-[0.18em] text-[#171715] placeholder:text-[#D2D0C8] focus:border-[#171715]/40 focus:outline-none"
            />
          </label>

          <p className="text-center text-[12px] text-[#8E8C84]">
            {t.pair.pairingAs(machineLabel)}
          </p>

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
          {busy ? t.pair.submitting : t.pair.submit}
        </button>
      </form>
    </div>
  );
}
