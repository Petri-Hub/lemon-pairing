import { useState, type SyntheticEvent } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useI18n } from '../i18n';
import type { Messages } from '../i18n/en';
import { playError, playTap } from '../lib/sound';
import { PairCommand, StepNumber } from './ui';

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
      playError();
      const message = err instanceof Error ? err.message : String(err);
      setError(humanizePairError(message, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col">
      <div className="mb-4 flex items-center gap-3">
        <button
          type="button"
          onClick={() => {
            playTap();
            onBack();
          }}
          aria-label={t.pair.back}
          className="btn-icon"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <h1 className="dots text-[26px] leading-none">{t.pair.title}</h1>
      </div>

      <div className="tile mb-5 space-y-2.5 p-3">
        <span className="label">{t.pair.stepsTitle}</span>
        <ol className="space-y-2 text-[12px] leading-snug text-ink-2">
          <li className="flex items-start gap-2.5">
            <StepNumber n={1} />
            <span>
              {t.pair.step1Prefix} <PairCommand /> {t.pair.step1Suffix}
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <StepNumber n={2} />
            <span>{t.pair.step2}</span>
          </li>
        </ol>
      </div>

      <form
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        className="flex flex-1 flex-col justify-between gap-5"
      >
        <div className="space-y-3">
          <label className="block">
            <span className="label mb-2 block">{t.pair.codeLabel}</span>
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
              aria-invalid={error ? true : undefined}
              autoFocus
              required
              className="field dots h-16 text-center text-[30px] tracking-[0.12em] placeholder:text-[#3a3a3a]"
            />
          </label>

          <p className="text-center font-mono text-[9.5px] tracking-[0.12em] text-ink-3 uppercase">
            {t.pair.pairingAs(machineLabel)}
          </p>

          {error && (
            <div
              role="alert"
              className="border border-err/40 px-3 py-2.5 text-[12px] leading-snug text-err"
            >
              {error}
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={busy || !codeReady}
          className="btn-primary h-[46px] w-full"
        >
          {busy ? t.pair.submitting : t.pair.submit}
        </button>
      </form>
    </div>
  );
}
