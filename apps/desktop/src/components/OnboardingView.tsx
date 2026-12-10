import { useState, type SyntheticEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft } from 'lucide-react';
import { useI18n } from '../i18n';
import { playError, playStep, playTap } from '../lib/sound';
import { DotLemon } from './DotLemon';
import { PairCommand, Step } from './ui';

interface OnboardingViewProps {
  initialName: string | null;
  onComplete: (profileName: string, openPairAfter: boolean) => Promise<void>;
}

const MAX_NAME_LEN = 24;
const SAFE_NAME_RE = /^[\p{L}0-9 ._-]+$/u;

export function OnboardingView({
  initialName,
  onComplete,
}: OnboardingViewProps) {
  const { t } = useI18n();
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState(initialName ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const normalizedName = name.trim().replace(/\s+/g, ' ');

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
      playError();
      setError(validationErr);
      return;
    }
    playStep();
    setError(null);
    setStep(2);
  };

  const finish = async (openPairAfter: boolean) => {
    const validationErr = validateName();
    if (validationErr) {
      playError();
      setStep(1);
      setError(validationErr);
      return;
    }
    if (openPairAfter) {
      playStep();
    } else {
      playTap();
    }
    setSaving(true);
    setError(null);
    try {
      await onComplete(normalizedName, openPairAfter);
    } catch (err) {
      playError();
      setStep(1);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const progress = (current: 1 | 2) => (
    <div className="flex items-center gap-2.5">
      <span className="label">
        <span className="label-index">{String(current).padStart(2, '0')}</span>/
        02
      </span>
      <span className="dot-progress done" />
      <span className={`dot-progress ${current === 2 ? 'done' : ''}`} />
    </div>
  );

  return (
    <AnimatePresence mode="wait" initial={false}>
      {step === 1 ? (
        <motion.form
          key="step-1"
          initial={{ opacity: 0, x: -12 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -12 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          onSubmit={handleStep1Submit}
          className="flex flex-1 flex-col gap-3"
        >
          {progress(1)}

          <div className="mt-5 space-y-3.5">
            <h1 className="dots text-[34px] leading-[0.92]">
              {t.onboarding.welcomeLead}
              <br />
              Lemon <span className="text-accent">Pairing</span>
            </h1>
            <p className="text-[13px] leading-[1.45] text-ink-2">
              {t.onboarding.welcomeBody}
            </p>
          </div>

          <div className="grid min-h-0 flex-1 place-items-center">
            <DotLemon size={150} />
          </div>

          <label className="block">
            <div className="mb-2 flex items-baseline justify-between">
              <span className="label">{t.onboarding.nameLabel}</span>
              <span
                className={`dots text-[17px] leading-none font-extrabold ${
                  error ? 'text-err' : 'text-ink-3'
                }`}
              >
                {String(normalizedName.length).padStart(2, '0')}/{MAX_NAME_LEN}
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
              aria-invalid={error ? true : undefined}
              autoFocus
              required
              className="field h-12 px-3.5 text-[15px] font-medium"
            />
          </label>

          {error && (
            <motion.p
              role="alert"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="font-mono text-[10px] leading-[1.4] tracking-[0.06em] text-err uppercase"
            >
              {error}
            </motion.p>
          )}

          <button
            type="submit"
            disabled={normalizedName.length === 0}
            className="btn-primary mt-1 h-[46px] w-full"
          >
            {t.onboarding.continueBtn} →
          </button>
        </motion.form>
      ) : (
        <motion.div
          key="step-2"
          initial={{ opacity: 0, x: 14 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 14 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="flex flex-1 flex-col justify-between gap-5"
        >
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  playTap();
                  setStep(1);
                }}
                aria-label={t.onboarding.back}
                className="btn-icon"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              {progress(2)}
            </div>

            <div className="space-y-2.5">
              <h1 className="dots text-[30px] leading-[0.95]">
                {t.onboarding.howTitle}
              </h1>
              <p className="text-[12.5px] leading-relaxed text-ink-2">
                {t.onboarding.howSubtitle}
              </p>
            </div>

            <ol className="divide-y divide-line border-y border-line">
              <Step n={1}>
                {t.onboarding.step1Prefix} <PairCommand />{' '}
                {t.onboarding.step1Suffix}
              </Step>
              <Step n={2}>{t.onboarding.step2}</Step>
              <Step n={3}>{t.onboarding.step3}</Step>
            </ol>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                void finish(true);
              }}
              className="btn-primary h-[46px] w-full"
            >
              {t.onboarding.pairFirstBtn}
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => {
                void finish(false);
              }}
              className="w-full py-2 font-mono text-[10px] font-semibold tracking-[0.14em] text-ink-3 uppercase transition hover:text-ink disabled:opacity-50"
            >
              {t.onboarding.skipToHome}
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
