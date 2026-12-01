import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, MapPin, ShieldCheck, X, Zap } from 'lucide-react';
import { triggerLightTap } from '../utils/haptics';

interface OnboardingModalProps {
  open: boolean;
  onClose: () => void;
}

const STEP_ICONS = [Zap, ShieldCheck, MapPin] as const;

export const OnboardingModal: React.FC<OnboardingModalProps> = ({ open, onClose }) => {
  const { t } = useTranslation();
  const [step, setStep] = useState(0);

  if (!open) return null;

  const steps = t('onboarding.steps', { returnObjects: true }) as Array<{
    tag: string;
    title: string;
    desc: string;
  }>;

  const current = steps[step] ?? steps[0];
  const Icon = STEP_ICONS[step] ?? Zap;
  const isLast = step >= steps.length - 1;

  const handleClose = () => {
    void triggerLightTap();
    window.localStorage.setItem('vioris_onboarding_done', '1');
    setStep(0);
    onClose();
  };

  const handleNext = () => {
    void triggerLightTap();
    if (isLast) {
      handleClose();
    } else {
      setStep((s) => s + 1);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Vioris 3-Step Onboarding"
      className="absolute inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="card vioris-card-compact m-nolift relative w-full overflow-hidden rounded-[22px] border border-zinc-800 bg-[#111114] shadow-[0_24px_60px_rgba(0,0,0,0.85)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(245,158,11,0.16),transparent_62%)]"
        />

        {/* Header Row */}
        <div className="relative flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <span className="font-mono text-[11px] font-semibold text-[#F59E0B]">
            {t('onboarding.stepLabel', { step: step + 1 })}
          </span>
          <button
            type="button"
            onClick={handleClose}
            aria-label={t('onboarding.skip')}
            className="flex min-h-[36px] items-center gap-1 rounded-[8px] px-2 font-mono text-[11px] text-zinc-400 hover:text-zinc-200"
          >
            <span>{t('onboarding.skip')}</span>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Step Body */}
        <div className="relative p-5">
          <div className="flex h-14 w-14 items-center justify-center rounded-[16px] border border-[#F59E0B]/45 bg-[#09090B] text-[#F59E0B] shadow-[0_0_24px_rgba(245,158,11,0.28)]">
            <Icon className="h-7 w-7" />
          </div>

          <p className="mt-4 font-mono text-[11px] font-semibold tracking-wide text-[#10B981]">
            {current.tag}
          </p>

          <h2 className="mt-1.5 font-display text-[20px] font-bold leading-snug tracking-[-0.025em] text-[#F4F4F5]">
            {current.title}
          </h2>

          <p className="mt-2 font-sans text-[13.5px] leading-relaxed text-zinc-300">
            {current.desc}
          </p>

          {/* 3-Step Visual Chain */}
          <div className="mt-4 flex items-center gap-1.5">
            {steps.map((_, idx) => {
              const active = idx === step;
              const passed = idx < step;
              return (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Step ${idx + 1}`}
                  onClick={() => {
                    void triggerLightTap();
                    setStep(idx);
                  }}
                  className={`h-2 flex-1 rounded-full transition-all ${
                    active
                      ? 'bg-[#F59E0B] shadow-[0_0_10px_rgba(245,158,11,0.65)]'
                      : passed
                        ? 'bg-[#10B981]'
                        : 'bg-zinc-800'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Footer CTA */}
        <div className="relative border-t border-zinc-800 bg-[#0D0D10] p-3.5">
          <button
            type="button"
            onClick={handleNext}
            className="btn btn--primary flex h-12 w-full items-center justify-center gap-2 rounded-[12px] border border-[#FBBF24] bg-[#F59E0B] font-display text-[14px] font-bold text-[#09090B]"
          >
            <span>{isLast ? t('onboarding.done') : t('onboarding.next')}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

