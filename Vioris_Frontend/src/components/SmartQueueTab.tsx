import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Layers,
  Lock,
  ShieldCheck,
  Sparkles,
  Undo2,
  Zap,
} from 'lucide-react';
import { useTasteEffect } from '../hooks/useTasteKit';
import type { QueuedSlotEntry, TabId } from '../types/vioris';
import { triggerCheckoutImpact, triggerLightTap } from '../utils/haptics';

interface SmartQueueTabProps {
  onNavigateTab: (tab: TabId) => void;
  queuedSlots: QueuedSlotEntry[];
  paidSkuIds: string[];
  activeSlotSkuId: string;
  walletCredits: number;
  onSelectSlot: (skuId: string) => void;
  onSimulateCartCapture: (skuId: string) => void;
  onCompleteCapturedCart: (
    skuId: string,
    creditCost: number
  ) => Promise<{ ok: boolean; error?: string }>;
  onCancelSlot: (skuId: string) => Promise<{ ok: boolean; error?: string }>;
}

const TOTAL_QUEUE_SLOTS = 10;
const INITIAL_CYCLE_SECONDS = 12 * 60;
const QUEUE_STEPS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
const CART_CAPTURE_CREDIT_FEE = 20;

export const SmartQueueTab: React.FC<SmartQueueTabProps> = ({
  onNavigateTab,
  queuedSlots,
  paidSkuIds,
  activeSlotSkuId,
  walletCredits,
  onSelectSlot,
  onSimulateCartCapture,
  onCompleteCapturedCart,
  onCancelSlot,
}) => {
  const { t, i18n } = useTranslation();
  const rankCardRef = useRef<HTMLElement | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(INITIAL_CYCLE_SECONDS);
  const [cancellingSkuId, setCancellingSkuId] = useState<string | null>(null);
  const [payingSkuId, setPayingSkuId] = useState<string | null>(null);
  const [cartError, setCartError] = useState<string | null>(null);

  useTasteEffect(rankCardRef, 'edge-glow', {
    seed: 102,
    params: {
      radius: 20,
      width: 1.4,
      glow: 18,
      bloom: 0.42,
      segment: 0.34,
      speed: 95,
      count: 1,
      idle: 0.25,
      wash: 0.24,
      inset: 0,
      fill: 1,
    },
  });

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : INITIAL_CYCLE_SECONDS));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const activeSlot =
    queuedSlots.find((s) => s.skuId === activeSlotSkuId) ?? queuedSlots[0] ?? null;
  const currentRank = activeSlot?.rank ?? 10;

  const minutesRemaining = Math.max(1, Math.ceil(secondsLeft / 60));
  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');
  const cycleElapsedPct = Math.round(
    ((INITIAL_CYCLE_SECONDS - secondsLeft) / INITIAL_CYCLE_SECONDS) * 100
  );
  const readinessPct = activeSlot
    ? Math.round(((TOTAL_QUEUE_SLOTS - currentRank + 1) / TOTAL_QUEUE_SLOTS) * 100)
    : 0;

  const isVi = i18n.language === 'vi';
  const rawName = activeSlot ? (isVi ? activeSlot.nameVi : activeSlot.nameEn) : '';
  const itemLabel = rawName.split('(')[0].trim();
  const skuLabel = activeSlot?.skuCode ?? '';
  const totalStakedCredits = queuedSlots.reduce((acc, s) => acc + s.stakedCredits, 0);

  return (
    <div className="vioris-tab-view animate-panel-enter no-scrollbar h-full space-y-3 overflow-y-auto bg-[#09090B] px-3.5 pb-4 pt-3">
      {/* 1. RANK + REAL SKU BADGE + PROGRESS 1..10 */}
      {activeSlot ? (
        <article
          ref={rankCardRef}
          aria-label={t('queue.rankHeadlinePost')}
          className="card vioris-card-compact m-nolift relative overflow-hidden rounded-[20px] border border-zinc-800 bg-[#111114]"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_82%_18%,rgba(245,158,11,0.16),rgba(16,185,129,0.04)_45%,transparent_72%)]"
          />

          <div className="relative p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-2.5 py-1 font-mono text-[10px] font-medium text-[#F59E0B]">
                  <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-[#10B981]" />
                  <span className="leading-tight">
                    {t('queue.badge', { sku: skuLabel, item: itemLabel })}
                  </span>
                </div>

                <h2 className="mt-2.5 font-display text-[19px] font-bold leading-snug tracking-[-0.025em] text-[#F4F4F5]">
                  {t('queue.rankHeadlinePre')}{' '}
                  <span className="text-[#F59E0B]">
                    {t('queue.rankValue', { rank: currentRank })}
                  </span>{' '}
                  {t('queue.rankHeadlinePost')}
                </h2>

                <p className="mt-1 font-sans text-[12px] text-zinc-400">
                  {t('queue.rankDesc')}
                </p>
              </div>

              <div className="relative flex h-[72px] w-[72px] shrink-0 flex-col items-center justify-center rounded-[16px] border border-[#F59E0B]/55 bg-[#09090B] shadow-[0_0_26px_rgba(245,158,11,0.28),inset_0_0_18px_rgba(245,158,11,0.14)]">
                <span className="font-mono text-[9.5px] font-medium uppercase tracking-wider text-zinc-400">
                  {t('queue.rankBoxLabel')}
                </span>
                <span className="tnum font-display text-[30px] font-extrabold leading-none tracking-[-0.04em] text-[#F59E0B] drop-shadow-[0_0_12px_rgba(245,158,11,0.65)]">
                  #{currentRank}
                </span>
              </div>
            </div>

            <div className="mt-3.5 rounded-[14px] border border-zinc-800 bg-[#09090B] p-3">
              <div className="mb-2 flex items-center justify-between gap-2 font-mono text-[10.5px]">
                <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-[#10B981]">
                  <Zap className="h-3 w-3 fill-[#10B981]" />
                  <span>{t('queue.progressTitle')}</span>
                </span>
                <span className="tnum shrink-0 whitespace-nowrap font-semibold text-[#F59E0B]">
                  {t('queue.almostReady', { pct: readinessPct })}
                </span>
              </div>

              <div className="relative mb-2.5 h-2.5 w-full overflow-hidden rounded-full bg-zinc-900 ring-1 ring-zinc-800">
                <div
                  className="absolute bottom-0 right-0 top-0 rounded-full bg-gradient-to-l from-zinc-800 via-[#F59E0B] to-[#10B981] shadow-[0_0_14px_rgba(245,158,11,0.65)] transition-all duration-500"
                  style={{ width: `${readinessPct}%` }}
                >
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/80 bg-[#10B981] shadow-[0_0_10px_#10B981]"
                  />
                </div>
              </div>

              <div className="v-grid-10 gap-1">
                {QUEUE_STEPS.map((step) => {
                  const isYou = step === currentRank;
                  const isNextCheckout = step === 1;
                  const isPassed = step > currentRank;

                  return (
                    <div
                      key={step}
                      className={`relative flex h-8 flex-col items-center justify-center rounded-[7px] border font-mono text-[11px] font-bold transition ${
                        isYou
                          ? 'border-[#F59E0B] bg-[#F59E0B] text-[#09090B] shadow-[0_0_16px_rgba(245,158,11,0.65)]'
                          : isNextCheckout
                            ? 'border-[#10B981]/70 bg-[#10B981]/15 text-[#10B981]'
                            : isPassed
                              ? 'border-zinc-800/90 bg-[#141418] text-zinc-500'
                              : 'border-zinc-800 bg-[#111114] text-zinc-300'
                      }`}
                    >
                      <span className="tnum leading-none">{step}</span>
                      {isYou && (
                        <span className="mt-0.5 text-[7px] font-extrabold uppercase leading-none tracking-tight">
                          {t('queue.you')}
                        </span>
                      )}
                      {isNextCheckout && (
                        <span className="mt-0.5 text-[7px] font-semibold uppercase leading-none">
                          {t('queue.lock')}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-zinc-500">
                <span className="text-[#10B981]">{t('queue.leftNote')}</span>
                <span>{t('queue.rightNote')}</span>
              </div>
            </div>
          </div>
        </article>
      ) : (
        <article className="card vioris-card-compact m-nolift rounded-[20px] border border-zinc-800 bg-[#111114] p-4 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[12px] border border-zinc-800 bg-[#09090B] text-[#F59E0B]">
            <Layers className="h-5 w-5" />
          </div>
          <h2 className="mt-2.5 font-display text-[15px] font-bold text-[#F4F4F5]">
            {t('queue.emptyTitle')}
          </h2>
          <p className="mt-1 font-sans text-[12px] leading-relaxed text-zinc-400">
            {t('queue.emptyDesc')}
          </p>
          <button
            type="button"
            onClick={() => {
              void triggerLightTap();
              onNavigateTab('radar');
            }}
            className="btn mt-3 inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] border border-[#FBBF24] bg-[#F59E0B] px-4 font-display text-[12px] font-bold text-[#09090B]"
          >
            <span>{t('queue.viewDrops')}</span>
            <ArrowUpRight className="h-4 w-4" />
          </button>
        </article>
      )}

      {/* 2. TRACKED AUTO-SLOT SKU LIST (Checkout locked until real cart captured) */}
      {cartError && (
        <div className="flex items-center gap-2 rounded-[12px] border border-rose-500/55 bg-rose-500/15 px-3 py-2 font-mono text-[11px] font-semibold text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{cartError}</span>
        </div>
      )}

      <article
        aria-label={t('queue.trackedListTitle', { count: queuedSlots.length })}
        className="card vioris-card-compact m-nolift overflow-hidden rounded-[20px] border border-zinc-800 bg-[#111114]"
      >
        <div className="border-b border-zinc-800 px-4 py-2.5">
          <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wide text-[#F59E0B]">
            {t('queue.trackedListTitle', { count: queuedSlots.length })}
          </h3>
        </div>

        <div className="divide-y divide-zinc-800/80">
          {queuedSlots.length === 0 ? (
            <div className="p-4 text-center font-sans text-[12px] text-zinc-500">
              {t('queue.emptyDesc')}
            </div>
          ) : (
            queuedSlots.map((slot) => {
            const isSelected = slot.skuId === (activeSlot?.skuId ?? '');
            const isCaptured = slot.status === 'CART_CAPTURED';
            const isPaid = paidSkuIds.includes(slot.skuId);
            const title = isVi ? slot.nameVi : slot.nameEn;

            return (
              <div
                key={slot.skuId}
                className={`space-y-2.5 p-3.5 transition ${
                  isSelected ? 'bg-[#151519]' : 'bg-[#111114]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    void triggerLightTap();
                    onSelectSlot(slot.skuId);
                  }}
                  className="flex w-full items-center justify-between gap-2.5 text-left"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <img
                      src={slot.imageUrl}
                      alt={title}
                      className="h-11 w-11 shrink-0 rounded-[9px] border border-zinc-800 object-cover"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="shrink-0 whitespace-nowrap rounded-[5px] border border-zinc-700 bg-[#09090B] px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-[#F59E0B]">
                          {slot.skuCode}
                        </span>
                        <span className="tnum whitespace-nowrap font-mono text-[9.5px] text-zinc-400">
                          #{slot.rank} · -{slot.stakedCredits} CR
                        </span>
                      </div>
                      <p className="mt-1 font-display text-[13px] font-semibold leading-tight text-[#F4F4F5]">
                        {title}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[9.5px] font-bold ${
                      isCaptured
                        ? 'border border-[#10B981]/50 bg-[#10B981]/15 text-[#10B981]'
                        : 'border border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#F59E0B]'
                    }`}
                  >
                    {isCaptured
                      ? t('queue.slotStatusCaptured')
                      : t('queue.slotStatusTracking')}
                  </span>
                </button>

                {/* Payment / Cart Gate */}
                {isPaid ? (
                  <div className="flex items-center gap-2 rounded-[10px] border border-[#10B981]/45 bg-[#10B981]/15 px-3 py-2 font-mono text-[11px] font-semibold text-[#10B981]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{t('queue.cartPaidBadge')}</span>
                  </div>
                ) : isCaptured ? (
                  <button
                    type="button"
                    disabled={walletCredits < CART_CAPTURE_CREDIT_FEE || payingSkuId === slot.skuId}
                    onClick={async () => {
                      await triggerCheckoutImpact();
                      setCartError(null);
                      setPayingSkuId(slot.skuId);
                      const res = await onCompleteCapturedCart(
                        slot.skuId,
                        CART_CAPTURE_CREDIT_FEE
                      );
                      setPayingSkuId(null);
                      if (!res.ok) {
                        setCartError(res.error || t('queue.cartPayFailed'));
                      }
                    }}
                    className="btn flex h-10 w-full items-center justify-center gap-1.5 rounded-[10px] border border-[#34D399] bg-[#10B981] font-display text-[12px] font-bold text-[#09090B] disabled:opacity-60"
                  >
                    <Zap className="h-3.5 w-3.5 fill-[#09090B]" />
                    <span>
                      {payingSkuId === slot.skuId
                        ? t('queue.payingCartBtn', { cost: CART_CAPTURE_CREDIT_FEE })
                        : t('queue.payWithCreditsBtn', { cost: CART_CAPTURE_CREDIT_FEE })}
                    </span>
                  </button>
                ) : (
                  <div className="flex flex-col gap-2 rounded-[10px] border border-zinc-800 bg-[#09090B] p-2.5">
                    <span className="flex items-center gap-1.5 font-sans text-[11px] text-zinc-400">
                      <Lock className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                      <span>{t('queue.checkoutLockedNote')}</span>
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          void triggerCheckoutImpact();
                          onSimulateCartCapture(slot.skuId);
                        }}
                        className="flex min-h-[34px] flex-1 items-center justify-center rounded-[7px] border border-zinc-700 bg-[#18181C] px-2.5 py-1 font-mono text-[10px] font-semibold text-[#10B981] hover:border-[#10B981]"
                      >
                        {t('queue.simulateCaptureBtn')}
                      </button>

                      <button
                        type="button"
                        disabled={cancellingSkuId === slot.skuId}
                        onClick={async () => {
                          void triggerLightTap();
                          setCartError(null);
                          setCancellingSkuId(slot.skuId);
                          const res = await onCancelSlot(slot.skuId);
                          setCancellingSkuId(null);
                          if (!res.ok) {
                            setCartError(res.error || t('queue.slotCancelFailed'));
                          }
                        }}
                        className="flex min-h-[34px] shrink-0 items-center justify-center gap-1 rounded-[7px] border border-red-500/40 bg-red-500/10 px-2.5 py-1 font-mono text-[10px] font-semibold text-red-300 hover:bg-red-500/20"
                      >
                        <Undo2 className="h-3 w-3" />
                        <span>
                          {cancellingSkuId === slot.skuId
                            ? t('queue.cancellingSlot')
                            : t('queue.cancelSlotBtn', { refund: slot.stakedCredits })}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
          )}
        </div>
      </article>

      {/* 3. GLOWING GOLDEN SHIELD INSURANCE (100% CREDITS REFUND) */}
      <article
        aria-label={t('queue.insuranceTitle')}
        className="card vioris-card-compact m-nolift relative overflow-hidden rounded-[20px] border border-[#F59E0B]/45 bg-[#111114]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_16%_50%,rgba(245,158,11,0.2),rgba(245,158,11,0.03)_48%,transparent_75%)]"
        />

        <div className="relative flex items-center gap-3.5 p-4">
          <div className="relative flex h-[78px] w-[70px] shrink-0 items-center justify-center">
            <span
              aria-hidden="true"
              className="animate-pulse-ring absolute inset-1 rounded-full bg-[#F59E0B]/30 blur-[2px]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 rounded-full bg-[#F59E0B]/20 blur-xl"
            />
            <svg
              width="66"
              height="74"
              viewBox="0 0 66 74"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="relative drop-shadow-[0_0_18px_rgba(245,158,11,0.75)]"
            >
              <defs>
                <linearGradient id="goldShieldGrad" x1="8" y1="4" x2="58" y2="70" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#FEF3C7" />
                  <stop offset="38%" stopColor="#F59E0B" />
                  <stop offset="100%" stopColor="#B45309" />
                </linearGradient>
                <linearGradient id="shieldInnerDark" x1="33" y1="12" x2="33" y2="62" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#1C1917" />
                  <stop offset="100%" stopColor="#09090B" />
                </linearGradient>
              </defs>
              <path
                d="M33 3L59 13.5V35.2C59 51.8 47.9 64.9 33 70.5C18.1 64.9 7 51.8 7 35.2V13.5L33 3Z"
                fill="url(#goldShieldGrad)"
              />
              <path
                d="M33 9.5L53 17.6V35.2C53 48.5 44.3 59.1 33 64C21.7 59.1 13 48.5 13 35.2V17.6L33 9.5Z"
                fill="url(#shieldInnerDark)"
                stroke="#FDE68A"
                strokeOpacity="0.65"
                strokeWidth="1.2"
              />
              <path
                d="M23.5 34.5L30 41L43.5 26.5"
                stroke="#F59E0B"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <text
                x="33"
                y="54.5"
                textAnchor="middle"
                fill="#FEF3C7"
                fontSize="10"
                fontWeight="700"
                fontFamily="Geist Mono, monospace"
              >
                100%
              </text>
            </svg>
          </div>

          <div className="min-w-0 flex-1">
            <div className="inline-flex items-center gap-1 rounded-[6px] border border-[#10B981]/40 bg-[#10B981]/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#10B981]">
              <ShieldCheck className="h-3 w-3" />
              <span>{t('queue.refundTag')}</span>
            </div>

            <h3 className="mt-1.5 font-display text-[15px] font-bold leading-snug tracking-[-0.015em] text-[#F4F4F5]">
              {t('queue.insuranceTitle')}
            </h3>

            <p className="mt-1 font-sans text-[12.5px] leading-relaxed text-zinc-300">
              {t('queue.insuranceBodyPre')}{' '}
              <span className="font-semibold text-[#F59E0B]">
                {t('queue.insuranceBodyHighlight')}
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-zinc-800/90 bg-[#0D0D10] px-4 py-2 font-mono text-[11px]">
          <span className="flex items-center gap-1.5 text-zinc-400">
            <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
            <span>{t('queue.protectedCredits', { credits: totalStakedCredits })}</span>
          </span>
          <span className="font-semibold text-[#10B981]">{t('queue.zeroRisk')}</span>
        </div>
      </article>

      {/* 4. CYCLE TIMER */}
      <article
        aria-label={t('queue.cycleEyebrow')}
        className="card vioris-card-compact m-nolift overflow-hidden rounded-[20px] border border-zinc-800 bg-[#111114]"
      >
        <div className="p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-[#F59E0B]/35 bg-[#18181C] text-[#F59E0B] shadow-[0_0_16px_rgba(245,158,11,0.18)]">
                <Clock className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="font-mono text-[10.5px] uppercase tracking-wide text-zinc-400">
                  {t('queue.cycleEyebrow')}
                </p>
                <p className="mt-0.5 font-display text-[14.5px] font-bold leading-snug text-[#F4F4F5]">
                  {t('queue.cycleLabel', { minutes: minutesRemaining })}
                </p>
              </div>
            </div>

            <div className="shrink-0 rounded-[12px] border border-zinc-800 bg-[#09090B] px-3 py-2 text-right">
              <span className="tnum block font-mono text-[18px] font-bold leading-none text-[#10B981]">
                {mm}:{ss}
              </span>
              <span className="mt-1 block font-mono text-[9.5px] text-zinc-500">
                {t('queue.countdown')}
              </span>
            </div>
          </div>

          <div className="mt-3">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-900">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#F59E0B] to-[#10B981] transition-all duration-700"
                style={{ width: `${Math.max(8, cycleElapsedPct)}%` }}
              />
            </div>

            <div className="mt-1.5 flex items-center justify-between font-mono text-[11px]">
              <span className="text-zinc-400">{t('queue.cycleFooter')}</span>
              <button
                type="button"
                onClick={() => {
                  void triggerLightTap();
                  onNavigateTab('radar');
                }}
                className="inline-flex min-h-[44px] items-center gap-1 font-sans text-[12px] font-semibold text-[#F59E0B] hover:text-[#FBBF24]"
              >
                <span>{t('queue.viewDrops')}</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </article>
    </div>
  );
};
