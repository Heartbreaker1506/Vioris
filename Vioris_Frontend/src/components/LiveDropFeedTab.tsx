import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Flame,
  Lock,
  Search,
  Sparkles,
  Ticket,
  Vibrate,
  X,
  Zap,
} from 'lucide-react';
import { CATALOG_50_SKUS } from '../data/catalogSkus';
import { useTasteEffect } from '../hooks/useTasteKit';
import type { DropCatalogItem, DropCategory, RegionCode } from '../types/vioris';
import { formatRegionPrice } from '../utils/currency';
import {
  triggerCheckoutImpact,
  triggerLightTap,
  type HapticPulseReport,
} from '../utils/haptics';

interface LiveDropFeedTabProps {
  region: RegionCode;
  queuedSkuIds: string[];
  onJoinQueue: (item: DropCatalogItem) => void;
}

function formatCountdown(totalSec: number): string {
  const s = Math.max(0, totalSec);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const LiveDropFeedTab: React.FC<LiveDropFeedTabProps> = ({
  region,
  queuedSkuIds,
  onJoinQueue,
}) => {
  const { t, i18n } = useTranslation();
  const featuredRef = useRef<HTMLElement | null>(null);

  const [category, setCategory] = useState<DropCategory>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [tickOffset, setTickOffset] = useState(0);
  const [isJolting, setIsJolting] = useState(false);
  const [checkoutItem, setCheckoutItem] = useState<DropCatalogItem | null>(null);
  const [hapticReport, setHapticReport] = useState<HapticPulseReport | null>(null);
  const [holdSeconds, setHoldSeconds] = useState(899);

  // Mount Leonxlnx/taste-skill WebGL edge-glow shader on the featured live drop Bento card
  useTasteEffect(featuredRef, 'edge-glow', {
    seed: 50,
    params: {
      radius: 20,
      width: 1.4,
      glow: 18,
      bloom: 0.42,
      segment: 0.34,
      speed: 105,
      count: 1,
      idle: 0.24,
      wash: 0.24,
      inset: 0,
      fill: 1,
    },
  });

  // Live 1s clock driving upcoming drop countdowns
  useEffect(() => {
    const id = window.setInterval(() => {
      setTickOffset((n) => n + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // 15-minute checkout lock timer inside confirmation modal
  useEffect(() => {
    if (!checkoutItem) return;
    setHoldSeconds(899);
    const id = window.setInterval(() => {
      setHoldSeconds((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [checkoutItem]);

  const filteredDrops = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CATALOG_50_SKUS.filter((item) => {
      if (category !== 'ALL' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.nameEn.toLowerCase().includes(q) ||
        item.nameVi.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        item.skuCode.toLowerCase().includes(q)
      );
    });
  }, [category, searchQuery]);

  const handleCheckout = async (item: DropCatalogItem) => {
    setIsJolting(true);
    const report = await triggerCheckoutImpact();
    setHapticReport(report);
    setCheckoutItem(item);
    window.setTimeout(() => setIsJolting(false), 360);
  };

  const formattedHold = `${String(Math.floor(holdSeconds / 60)).padStart(2, '0')}:${String(
    holdSeconds % 60
  ).padStart(2, '0')}`;

  const isVi = i18n.language === 'vi';

  return (
    <div
      className={`vioris-tab-view relative flex h-full flex-col bg-[#09090B] ${
        isJolting ? 'animate-haptic-jolt' : ''
      }`}
    >
      {/* 1. Compact Top Live Scanner Strip + Category Filter Bar */}
      <div className="shrink-0 space-y-2 border-b border-zinc-800 bg-[#09090B] px-3.5 pb-2.5 pt-2.5">
        <div className="flex items-center justify-between gap-2 rounded-[10px] border border-zinc-800 bg-[#111114] px-2.5 py-1.5">
          <p className="flex min-w-0 items-center gap-1.5 font-mono text-[10.5px] font-medium tracking-tight text-zinc-200">
            <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[#10B981] shadow-[0_0_8px_#10B981]" />
            <span>{t('scanner.status')}</span>
          </p>
        </div>

        {/* Category Filter Pills: All Drops | Art Toys | Concert Tickets */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              void triggerLightTap();
              setCategory('ALL');
            }}
            className={`btn btn--sm flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-[10px] border px-3 font-sans text-[12px] font-semibold ${
              category === 'ALL'
                ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#F59E0B]'
                : 'border-zinc-800 bg-[#111114] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            <span>{t('filters.all')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              void triggerLightTap();
              setCategory('ART_TOYS');
            }}
            className={`btn btn--sm flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-[10px] border px-3 font-sans text-[12px] font-semibold ${
              category === 'ART_TOYS'
                ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#F59E0B]'
                : 'border-zinc-800 bg-[#111114] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{t('filters.artToys')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              void triggerLightTap();
              setCategory('CONCERT_TICKETS');
            }}
            className={`btn btn--sm flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-[10px] border px-3 font-sans text-[12px] font-semibold ${
              category === 'CONCERT_TICKETS'
                ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#F59E0B]'
                : 'border-zinc-800 bg-[#111114] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Ticket className="h-3.5 w-3.5" />
            <span>{t('filters.concert')}</span>
          </button>
        </div>

        {/* Minimal StockX-style Search Bar */}
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-zinc-500" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('filters.searchPlaceholder')}
            aria-label={t('filters.searchPlaceholder')}
            className="h-9 w-full rounded-[10px] border border-zinc-800 bg-[#111114] pl-8 pr-3 font-sans text-[12px] text-[#F4F4F5] placeholder:text-zinc-500 focus:border-[#F59E0B] focus:outline-none"
          />
        </div>
      </div>

      {/* 2. Scrollable Bento Product Feed (Nike SNKRS / StockX Grade) */}
      <div className="no-scrollbar flex-1 space-y-3 overflow-y-auto px-3.5 pb-4 pt-3">
        {filteredDrops.length === 0 ? (
          <div className="rounded-[18px] border border-zinc-800 bg-[#111114] p-6 text-center font-sans text-[13px] text-zinc-400">
            {t('feed.empty')}
          </div>
        ) : (
          filteredDrops.map((item, idx) => {
            const isLive = item.status === 'LIVE_DROP';
            const isQueued = queuedSkuIds.includes(item.id);
            const hasPositiveProfit = item.profitVnd > 0;
            const liveRemainingSec = Math.max(45, item.countdownSec - tickOffset);
            const title = isVi ? item.nameVi : item.nameEn;

            return (
              <article
                key={item.id}
                ref={idx === 0 ? featuredRef : undefined}
                aria-label={title}
                className={`card vioris-card-compact m-nolift relative overflow-hidden rounded-[20px] border bg-[#111114] ${
                  isLive ? 'border-zinc-800' : 'border-zinc-800/90'
                }`}
              >
                {/* Upper Product Row: Studio Photo + Commercial Specs */}
                <div className="v-grid-12 gap-3 p-3">
                  <div className="v-span-4 overflow-hidden rounded-[12px] border border-zinc-800 bg-[#09090B]">
                    <img
                      src={item.imageUrl}
                      alt={title}
                      className="vioris-cover-img aspect-square h-full w-full object-cover"
                    />
                  </div>

                  <div className="v-span-8 col-span-8 flex min-w-0 flex-col justify-between py-0.5">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono text-[10.5px] font-semibold uppercase tracking-wide text-zinc-400">
                          {item.brand} · {item.retailPlatform}
                        </span>

                        {isLive ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#10B981]/50 bg-[#10B981]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#10B981]">
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#10B981]" />
                            {t('feed.liveNow')}
                          </span>
                        ) : (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#F59E0B]">
                            <Clock className="h-2.5 w-2.5" />
                            {t('feed.upcoming')}
                          </span>
                        )}
                      </div>

                      <h2 className="mt-1.5 line-clamp-2 font-display text-[15px] font-semibold leading-snug tracking-[-0.02em] text-[#F4F4F5]">
                        {title}
                      </h2>
                    </div>

                    <div className="mt-2 flex items-center justify-between font-mono text-[10.5px] text-zinc-400">
                      <span className="truncate">
                        {item.resaleSource} · SKU #{item.rank}
                      </span>
                      {isLive ? (
                        <span className="tnum shrink-0 font-semibold text-[#10B981]">
                          {t('feed.unitsLeft', { count: item.stockLabel })}
                        </span>
                      ) : (
                        <span className="tnum shrink-0 font-semibold text-[#F59E0B]">
                          {formatCountdown(liveRemainingSec)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Hairline Pricing Bento Strip: Retail | Resale | Net Profit */}
                <div className="v-grid-12 divide-x divide-zinc-800 border-t border-zinc-800 bg-[#0D0D10]">
                  <div className="v-span-4 px-3 py-2.5">
                    <p className="font-sans text-[10.5px] font-medium text-zinc-400">
                      {t('feed.retail')}
                    </p>
                    <p className="tnum mt-0.5 font-mono text-[13px] font-semibold text-[#F4F4F5]">
                      {formatRegionPrice(item.retailPriceVnd, region)}
                    </p>
                  </div>

                  <div className="v-span-4 px-3 py-2.5">
                    <p className="font-sans text-[10.5px] font-medium text-zinc-400">
                      {t('feed.resale')}
                    </p>
                    <p className="tnum mt-0.5 font-mono text-[13px] font-semibold text-[#F4F4F5]">
                      {formatRegionPrice(item.resalePriceVnd, region)}
                    </p>
                  </div>

                  <div
                    className={`v-span-4 px-3 py-2.5 ${
                      hasPositiveProfit ? 'bg-[#10B981]/[0.08]' : 'bg-zinc-900/60'
                    }`}
                  >
                    <p className="font-sans text-[10.5px] font-medium text-zinc-300">
                      {hasPositiveProfit ? t('feed.netProfit') : t('feed.marketGap')}
                    </p>
                    <p
                      className={`tnum mt-0.5 font-mono text-[13.5px] font-bold tracking-[-0.02em] ${
                        hasPositiveProfit
                          ? 'text-[#10B981] drop-shadow-[0_0_8px_rgba(16,185,129,0.5)]'
                          : 'text-zinc-400'
                      }`}
                    >
                      {formatRegionPrice(item.profitVnd, region, true)}
                    </p>
                    <p
                      className={`tnum font-mono text-[10px] font-semibold ${
                        hasPositiveProfit ? 'text-[#10B981]' : 'text-zinc-500'
                      }`}
                    >
                      {item.roiPct > 0 ? `+${item.roiPct}% ROI` : `${item.roiPct}%`}
                    </p>
                  </div>
                </div>

                {/* Action Footer: LIVE_DROP -> Giant 1-Tap Checkout | UPCOMING_DROP -> Countdown + Queue */}
                <div className="border-t border-zinc-800 bg-[#09090B] p-2.5">
                  {isLive ? (
                    <button
                      type="button"
                      onClick={() => void handleCheckout(item)}
                      className="btn btn--primary flex h-[50px] w-full items-center justify-between rounded-[12px] border border-[#FBBF24] bg-[#F59E0B] px-3.5 text-[#09090B] shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[#09090B] text-[#F59E0B]">
                          <Zap className="h-4 w-4 fill-[#F59E0B]" />
                        </span>
                        <span className="min-w-0 text-left">
                          <span className="block truncate font-display text-[13.5px] font-bold uppercase tracking-[-0.01em]">
                            {t('feed.ctaCheckout')}
                          </span>
                          <span className="block truncate font-mono text-[10px] font-medium text-[#09090B]/80">
                            {t('feed.ctaCheckoutSub')}
                          </span>
                        </span>
                      </span>

                      <span className="tnum shrink-0 rounded-[8px] bg-[#09090B] px-2.5 py-1 font-mono text-[11.5px] font-bold text-[#10B981]">
                        {formatRegionPrice(item.profitVnd, region, true)}
                      </span>
                    </button>
                  ) : (
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="flex min-w-0 items-center gap-2 rounded-[10px] border border-zinc-800 bg-[#111114] px-3 py-2">
                        <Clock className="h-4 w-4 shrink-0 text-[#F59E0B]" />
                        <span className="tnum truncate font-mono text-[11.5px] font-semibold text-zinc-200">
                          {t('feed.opensIn', { time: formatCountdown(liveRemainingSec) })}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          void triggerLightTap();
                          onJoinQueue(item);
                        }}
                        className={`btn flex h-[42px] shrink-0 items-center gap-1.5 rounded-[10px] border px-4 font-display text-[12.5px] font-bold transition ${
                          isQueued
                            ? 'border-[#10B981]/60 bg-[#10B981]/15 text-[#10B981]'
                            : 'border-zinc-700 bg-[#18181C] text-[#F4F4F5] hover:border-[#F59E0B]'
                        }`}
                      >
                        <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
                        <span>
                          {isQueued
                            ? t('feed.queuedBadge', { rank: 2 })
                            : t('feed.ctaJoinQueue')}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* 3. Checkout Slot Locked Confirmation Modal */}
      {checkoutItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('checkout.lockedTitle')}
          className="absolute inset-0 z-40 flex items-end justify-center bg-black/75 p-3 backdrop-blur-sm"
        >
          <div className="card vioris-card-compact w-full overflow-hidden rounded-[20px] border border-zinc-800 bg-[#111114]">
            <div className="flex items-start justify-between gap-2 border-b border-zinc-800 p-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#10B981]/15 text-[#10B981]">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-mono text-[11px] font-medium text-[#10B981]">
                    {t('checkout.lockedTitle')}
                  </p>
                  <h3 className="truncate font-display text-[14.5px] font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                    {isVi ? checkoutItem.nameVi : checkoutItem.nameEn}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutItem(null)}
                aria-label={t('checkout.close')}
                className="btn btn--secondary flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] border-zinc-800 bg-[#18181C] p-0 text-zinc-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="v-grid-2 divide-x divide-zinc-800 border-b border-zinc-800 bg-[#0D0D10] font-mono">
              <div className="p-3.5">
                <p className="font-sans text-[11px] text-zinc-400">{t('checkout.holdTime')}</p>
                <p className="tnum mt-1 flex items-center gap-1.5 text-[14px] font-semibold text-[#F59E0B]">
                  <Lock className="h-3.5 w-3.5" />
                  {formattedHold}
                </p>
              </div>
              <div className="p-3.5">
                <p className="font-sans text-[11px] text-zinc-400">{t('checkout.estProfit')}</p>
                <p className="tnum mt-1 text-[14px] font-bold text-[#10B981]">
                  {formatRegionPrice(checkoutItem.profitVnd, region, true)}
                </p>
              </div>
            </div>

            <div className="space-y-3 p-4">
              {hapticReport && (
                <div className="flex items-center justify-between gap-3 rounded-[10px] border border-zinc-800 bg-[#09090B] px-3 py-2 font-mono text-[11px]">
                  <span className="flex shrink-0 items-center gap-1.5 text-[#F59E0B]">
                    <Vibrate className="h-3.5 w-3.5" />
                    <span>{hapticReport.mode}</span>
                  </span>
                  <span className="min-w-0 truncate text-right text-zinc-400">
                    {hapticReport.pattern}
                  </span>
                </div>
              )}

              <div className="flex gap-2">
                <a
                  href={
                    checkoutItem.category === 'CONCERT_TICKETS'
                      ? 'https://ticketbox.vn'
                      : 'https://www.popmart.com'
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-[#10B981] px-4 font-sans text-[13px] font-semibold text-[#09090B]"
                >
                  <span>{t('checkout.openStore')}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => setCheckoutItem(null)}
                  className="btn btn--secondary h-11 rounded-[10px] border-zinc-800 bg-[#18181C] px-4 font-sans text-[13px] font-medium text-zinc-200"
                >
                  {t('checkout.close')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
