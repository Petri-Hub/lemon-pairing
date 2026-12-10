import { useState, type SyntheticEvent } from 'react';
import { ChevronLeft, Laptop } from 'lucide-react';
import lemonMascot from '../assets/lemon.png';
import { useI18n } from '../i18n';

interface OnboardingViewProps {
  osName: string;
  initialName: string | null;
  onComplete: (profileName: string, openPairAfter: boolean) => Promise<void>;
}

const MAX_NAME_LEN = 24;
const SAFE_NAME_RE = /^[\p{L}0-9 ._-]+$/u;

export function OnboardingView({
  osName,
  initialName,
  onComplete,
}: OnboardingViewProps) {
  const { t } = useI18n();
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState(initialName ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const normalizedName = name.trim().replace(/\s+/g, ' ');
  const previewLabel =
    normalizedName.length > 0
      ? `${normalizedName} · ${osName}`
      : `Roblox Studio (${osName})`;

  const validateName = (): string | null => {
    if (normalizedName.length === 0) return t.onboarding.errors.emptyName;
    if (normalizedName.length > MAX_NAME_LEN)
      return t.onboarding.errors.tooLong;
    if (!SAFE_NAME_RE.test(normalizedName))
      return t.onboarding.errors.invalidChars;
    return null;
  };

  const handleStep1Submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validationErr = validateName();
    if (validationErr) {
      setError(validationErr);
      return;
    }
    setError(null);
    setStep(2);
  };

  const finish = async (openPairAfter: boolean) => {
    const validationErr = validateName();
    if (validationErr) {
      setStep(1);
      setError(validationErr);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onComplete(normalizedName, openPairAfter);
    } catch (err) {
      setStep(1);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  if (step === 1) {
    return (
      <form
        onSubmit={handleStep1Submit}
        className="flex h-full flex-col justify-between gap-6"
      >
        <div className="space-y-5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8E8C84]">
            {t.onboarding.stepOf(1, 2)}
          </div>

          {/* Friendly mascot banner */}
          <div className="relative overflow-hidden rounded-[24px] border border-[#171715]/[0.06] bg-gradient-to-br from-[#FEF8E2] via-[#FBF1C8] to-[#F7E6A3] px-5 py-5">
            <div className="relative z-10 max-w-[64%] space-y-2">
              <h1 className="text-[22px] font-bold leading-[1.15] tracking-[-0.03em] text-[#171715]">
                {t.onboarding.welcomeTitle}
              </h1>
              <p className="text-[13px] leading-[1.45] text-[#55534C]">
                {t.onboarding.welcomeBody}
              </p>
            </div>
            <img
              src={lemonMascot}
              alt="Lemon"
              draggable={false}
              className="pointer-events-none absolute -right-2 -bottom-2 h-[126px] w-auto select-none object-contain drop-shadow-[0_8px_14px_rgba(120,90,10,0.16)]"
            />
          </div>

          <div className="space-y-3">
            <label className="block">
              <div className="mb-1.5 flex items-baseline justify-between">
                <span className="text-[13px] font-semibold text-[#171715]">
                  {t.onboarding.nameLabel}
                </span>
                <span className="text-[11px] tabular-nums text-[#9A9890]">
                  {normalizedName.length}/{MAX_NAME_LEN}
                </span>
              </div>
              <input
                type="text"
                value={name}
                onChange={(event) => {
                  setName(event.target.value.slice(0, MAX_NAME_LEN));
                  if (error) setError(null);
                }}
                placeholder={t.onboarding.namePlaceholder}
                maxLength={MAX_NAME_LEN}
                autoFocus
                required
                className="w-full rounded-[16px] border border-[#171715]/[0.1] bg-white px-4 py-3.5 text-[15px] font-medium text-[#171715] placeholder:font-normal placeholder:text-[#B5B3AB] focus:border-[#171715]/40 focus:outline-none"
              />
              <span className="mt-1.5 block text-[11.5px] text-[#8E8C84]">
                {t.onboarding.nameHint}
              </span>
            </label>

            {/* Auto-detected OS preview */}
            <div className="flex items-center justify-between gap-3 rounded-[16px] bg-white px-4 py-3 ring-1 ring-[#171715]/[0.06]">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-[#8E8C84]">
                  {t.onboarding.appearsAs}
                </div>
                <div className="truncate text-[14px] font-semibold text-[#171715]">
                  {previewLabel}
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#F0EFEA] px-2.5 py-1 text-[11px] font-medium text-[#55544E]">
                <Laptop className="h-3 w-3" />
                {t.onboarding.detectedSystem(osName)}
              </span>
            </div>

            {error && (
              <div className="rounded-[14px] bg-[#FDECE9] px-3.5 py-2.5 text-[12.5px] text-[#A82A1D]">
                {error}
              </div>
            )}
          </div>
        </div>

        <button
          type="submit"
          disabled={normalizedName.length === 0}
          className="w-full rounded-full bg-[#F4BF1A] px-5 py-3.5 text-[14.5px] font-semibold text-[#171715] shadow-[0_2px_10px_rgba(244,191,26,0.28)] transition hover:bg-[#E5AE0F] active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-[#E7E5DE] disabled:text-[#9A9890] disabled:shadow-none"
        >
          {t.onboarding.continueBtn}
        </button>
      </form>
    );
  }

  return (
    <div className="flex h-full flex-col justify-between gap-6">
      <div className="space-y-5">
        <div className="relative flex items-center justify-center">
          <button
            type="button"
            onClick={() => {
              setStep(1);
            }}
            aria-label={t.onboarding.back}
            className="absolute left-0 flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#171715] ring-1 ring-[#171715]/[0.08] transition hover:bg-[#ECEAE3]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8E8C84]">
            {t.onboarding.stepOf(2, 2)}
          </span>
        </div>

        <div className="space-y-1.5 px-0.5">
          <h1 className="text-[22px] font-bold leading-tight tracking-[-0.03em] text-[#171715]">
            {t.onboarding.howTitle}
          </h1>
          <p className="text-[13.5px] leading-relaxed text-[#6B6A64]">
            {t.onboarding.howSubtitle}
          </p>
        </div>

        <ol className="divide-y divide-[#171715]/[0.08] border-y border-[#171715]/[0.08]">
          <li className="flex items-start gap-3.5 py-4">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#171715] text-[12px] font-semibold text-white">
              1
            </span>
            <p className="text-[13.5px] leading-snug text-[#3A3935]">
              {t.onboarding.step1Prefix}{' '}
              <code className="rounded bg-[#ECEAE3] px-1.5 py-0.5 text-[12px] font-semibold text-[#171715]">
                /pair
              </code>{' '}
              {t.onboarding.step1Suffix}
            </p>
          </li>
          <li className="flex items-start gap-3.5 py-4">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#171715] text-[12px] font-semibold text-white">
              2
            </span>
            <p className="text-[13.5px] leading-snug text-[#3A3935]">
              {t.onboarding.step2}
            </p>
          </li>
          <li className="flex items-start gap-3.5 py-4">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#171715] text-[12px] font-semibold text-white">
              3
            </span>
            <p className="text-[13.5px] leading-snug text-[#3A3935]">
              {t.onboarding.step3}
            </p>
          </li>
        </ol>
      </div>

      <div className="space-y-2.5">
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            void finish(true);
          }}
          className="w-full rounded-full bg-[#F4BF1A] px-5 py-3.5 text-[14.5px] font-semibold text-[#171715] shadow-[0_2px_10px_rgba(244,191,26,0.28)] transition hover:bg-[#E5AE0F] active:scale-[0.99] disabled:opacity-50"
        >
          {t.onboarding.pairFirstBtn}
        </button>

        <button
          type="button"
          disabled={saving}
          onClick={() => {
            void finish(false);
          }}
          className="w-full rounded-full py-2.5 text-[13px] font-medium text-[#6B6A64] transition hover:text-[#171715] disabled:opacity-50"
        >
          {t.onboarding.skipToHome}
        </button>
      </div>
    </div>
  );
}
