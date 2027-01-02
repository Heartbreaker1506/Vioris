import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Layers,
  Lock,
  Radio,
  Search,
  ShieldCheck,
  Vibrate,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { useTasteEffect } from '../hooks/useTasteKit';
import type {
  DropCatalogItem,
  DropCategory,
  DropStatusFilter,
  QueuedSlotEntry,
  RegionCode,
  ServerWakeState,
} from '../types/vioris';
import { formatRegionPrice } from '../utils/currency';
import {
  triggerCheckoutImpact,
  triggerLightTap,
  type HapticPulseReport,
} from '../utils/haptics';

interface LiveDropFeedTabProps {
  region: RegionCode;
  drops: DropCatalogItem[];
  feedSource: 'VIORIS_BACKEND' | 'LOCAL_SNAPSHOT';
  serverWakeState?: ServerWakeState;
  queuedSlots: QueuedSlotEntry[];
  walletCredits: number;
  isScanningConcerts?: boolean;
  onScanConcerts: () => Promise<number>;
  onReserveAutoTrackSlot: (item: DropCatalogItem) => Promise<{
    ok: boolean;
    slot?: QueuedSlotEntry;
    error?: string;
  }>;
  onGoToSmartQueue: (skuId: string) => void;
  onGoToWallet?: () => void;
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
  drops,
  feedSource,
  serverWakeState = 'offline',
  queuedSlots,
  walletCredits,
  isScanningConcerts = false,
  onScanConcerts,
  onReserveAutoTrackSlot,
  onGoToSmartQueue,
  onGoToWallet,
}) => {
  const { t, i18n } = useTranslation();
  const featuredRef = useRef<HTMLElement | null>(null);

  const [category, setCategory] = useState<DropCategory>('ALL');
  const [statusFilter, setStatusFilter] = useState<DropStatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [tickOffset, setTickOffset] = useState(0);
  const [isJolting, setIsJolting] = useState(false);
  const [reservingId, setReservingId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [scanToast, setScanToast] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    item: DropCatalogItem;
    slot: QueuedSlotEntry;
  } | null>(null);
  const [hapticReport, setHapticReport] = useState<HapticPulseReport | null>(null);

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

  useEffect(() => {
    const id = window.setInterval(() => {
      setTickOffset((n) => n + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const filteredDrops = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return drops.filter((item) => {
      if (category !== 'ALL' && item.category !== category) return false;
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.nameEn.toLowerCase().includes(q) ||
        item.nameVi.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        item.skuCode.toLowerCase().includes(q)
      );
    });
  }, [drops, category, statusFilter, searchQuery]);

  const handleReserveSlot = async (item: DropCatalogItem) => {
    const existing = queuedSlots.find((s) => s.skuId === item.id);
    if (existing) {
      void triggerLightTap();
      setConfirmState({ item, slot: existing });
      return;
    }

    if (walletCredits < 30) {
      void triggerLightTap();
      setErrorBanner(t('feed.ctaInsufficient'));
      window.setTimeout(() => setErrorBanner(null), 3200);
      return;
    }

    setReservingId(item.id);
    setIsJolting(true);
    const report = await triggerCheckoutImpact();
    setHapticReport(report);

    const res = await onReserveAutoTrackSlot(item);
    setReservingId(null);
    window.setTimeout(() => setIsJolting(false), 360);

    if (res.ok && res.slot) {
      setErrorBanner(null);
      setConfirmState({ item, slot: res.slot });
    } else if (res.error) {
      setErrorBanner(res.error);
      window.setTimeout(() => setErrorBanner(null), 3500);
    }
  };

  const handleScanConcertsClick = async () => {
    void triggerLightTap();
    const count = await onScanConcerts();
    setScanToast(t('scanner.scanConcertsDone', { count }));
    window.setTimeout(() => setScanToast(null), 3200);
  };

  const isVi = i18n.language === 'vi';

  const activeModalSlot = useMemo(() => {
    if (!confirmState) return null;
    return (
      queuedSlots.find((s) => s.skuId === confirmState.item.id) ?? confirmState.slot
    );
  }, [confirmState, queuedSlots]);

  return (
    <div
      className={`vioris-tab-view relative flex h-full flex-col bg-[#09090B] ${
        isJolting ? 'animate-haptic-jolt' : ''
      }`}
    >
      {/* 1. Compact Top Live Scanner Strip + Category & Status Filters */}
      <div className="shrink-0 space-y-2 border-b border-zinc-800 bg-[#09090B] px-3.5 pb-2.5 pt-2.5">
        <div className="flex items-center justify-between gap-1.5 rounded-[10px] border border-zinc-800 bg-[#111114] px-2.5 py-1.5">
          <p className="flex min-w-0 items-center gap-1.5 font-mono text-[9.5px] font-medium tracking-tight text-zinc-200">
            <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[#10B981] shadow-[0_0_8px_#10B981]" />
            <span>{t('scanner.status')}</span>
          </p>
          <span
            className={`shrink-0 rounded-[5px] border px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
              feedSource === 'VIORIS_BACKEND'
                ? 'border-[#10B981]/45 bg-[#10B981]/15 text-[#10B981]'
                : 'border-zinc-800 bg-[#09090B] text-[#F59E0B]'
            }`}
          >
            {feedSource === 'VIORIS_BACKEND'
              ? t('scanner.sourceLive')
              : serverWakeState === 'waking'
                ? t('scanner.sourceWaking')
                : t('scanner.sourceSnapshot')}
          </span>
        </div>

        {/* Category Filter Pills: [🔥 All Drops] [🧸 Art Toys] [🎟️ Concert Tickets] */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              void triggerLightTap();
              setCategory('ALL');
            }}
            className={`btn btn--sm flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-[10px] border px-2.5 font-sans text-[11.5px] font-semibold ${
              category === 'ALL'
                ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#F59E0B]'
                : 'border-zinc-800 bg-[#111114] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <span aria-hidden="true">🔥</span>
            <span>{t('filters.all')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              void triggerLightTap();
              setCategory('ART_TOYS');
            }}
            className={`btn btn--sm flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-[10px] border px-2.5 font-sans text-[11.5px] font-semibold ${
              category === 'ART_TOYS'
                ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#F59E0B]'
                : 'border-zinc-800 bg-[#111114] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <span aria-hidden="true">🧸</span>
            <span>{t('filters.artToys')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              void triggerLightTap();
              setCategory('CONCERT_TICKETS');
            }}
            className={`btn btn--sm flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-[10px] border px-2.5 font-sans text-[11.5px] font-semibold ${
              category === 'CONCERT_TICKETS'
                ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#F59E0B]'
                : 'border-zinc-800 bg-[#111114] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <span aria-hidden="true">🎟️</span>
            <span>{t('filters.concert')}</span>
          </button>
        </div>

        {/* Search + Stock Status Sub-filter */}
        <div className="flex items-center gap-1.5">
          <div className="relative flex min-w-0 flex-1 items-center">
            <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('filters.searchPlaceholder')}
              aria-label={t('filters.searchPlaceholder')}
              className="h-9 w-full rounded-[10px] border border-zinc-800 bg-[#111114] pl-8 pr-2.5 font-sans text-[11.5px] text-[#F4F4F5] placeholder:text-zinc-500 focus:border-[#F59E0B] focus:outline-none"
            />
          </div>

          <div className="flex shrink-0 items-center rounded-[10px] border border-zinc-800 bg-[#111114] p-0.5 font-mono text-[10px]">
            {(['ALL', 'LIVE_DROP', 'UPCOMING_DROP'] as DropStatusFilter[]).map((st) => {
              const active = statusFilter === st;
              const label =
                st === 'ALL'
                  ? t('filters.statusAll')
                  : st === 'LIVE_DROP'
                    ? t('filters.statusLive')
                    : t('filters.statusUpcoming');
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    void triggerLightTap();
                    setStatusFilter(st);
                  }}
                  className={`min-h-[30px] rounded-[7px] px-2 font-semibold transition ${
                    active ? 'bg-zinc-800 text-[#F59E0B]' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {category === 'CONCERT_TICKETS' && (
          <div className="flex items-center justify-between gap-2 rounded-[10px] border border-[#F59E0B]/30 bg-[#111114] px-2.5 py-1.5">
            <span className="font-mono text-[10px] font-medium text-zinc-300">
              Ticketbox · Melon Radar
            </span>
            <button
              type="button"
              disabled={isScanningConcerts}
              onClick={() => void handleScanConcertsClick()}
              className="btn flex min-h-[28px] shrink-0 items-center gap-1.5 rounded-[8px] border border-[#F59E0B]/50 bg-[#F59E0B]/15 px-2.5 font-mono text-[10px] font-semibold text-[#F59E0B]"
            >
              <Radio className={`h-3 w-3 ${isScanningConcerts ? 'animate-spin' : ''}`} />
              <span>
                {isScanningConcerts
                  ? t('scanner.scanningConcerts')
                  : t('scanner.scanConcertsBtn')}
              </span>
            </button>
          </div>
        )}

        {(scanToast || errorBanner) && (
          <div
            className={`flex items-center justify-between gap-2 rounded-[10px] border px-2.5 py-1.5 font-sans text-[11px] font-semibold ${
              errorBanner
                ? 'border-red-500/45 bg-red-500/10 text-red-300'
                : 'border-[#10B981]/45 bg-[#10B981]/10 text-[#10B981]'
            }`}
          >
            <span>{errorBanner ?? scanToast}</span>
            {errorBanner && onGoToWallet && (
              <button
                type="button"
                onClick={onGoToWallet}
                className="flex shrink-0 items-center gap-1 rounded-[7px] bg-[#F59E0B] px-2 py-0.5 font-mono text-[10px] font-bold text-[#09090B]"
              >
                <Wallet className="h-3 w-3" />
                <span>+ CR</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* 2. Scrollable Bento Product Feed */}
      <div className="no-scrollbar flex-1 space-y-3 overflow-y-auto px-3.5 pb-4 pt-3">
        {filteredDrops.length === 0 ? (
          <div className="rounded-[18px] border border-zinc-800 bg-[#111114] p-6 text-center font-sans text-[13px] text-zinc-400">
            {t('feed.empty')}
          </div>
        ) : (
          filteredDrops.map((item, idx) => {
            const isLive = item.status === 'LIVE_DROP';
            const queuedSlot = queuedSlots.find((s) => s.skuId === item.id);
            const hasPositiveProfit = item.profitVnd > 0;
            const liveRemainingSec = Math.max(45, item.countdownSec - tickOffset);
            const title = isVi ? item.nameVi : item.nameEn;

            return (
              <article
                key={item.id}
                ref={idx === 0 ? featuredRef : undefined}
                aria-label={title}
                className="card vioris-card-compact m-nolift relative overflow-hidden rounded-[20px] border border-zinc-800 bg-[#111114]"
              >
                {/* Upper Product Row: Studio Photo + Commercial Name + REAL SKU CODE + Remaining Stock */}
                <div className="v-grid-12 gap-3 p-3">
                  <div className="v-span-4 overflow-hidden rounded-[12px] border border-zinc-800 bg-[#09090B]">
                    <img
                      src={item.imageUrl}
                      alt={title}
                      onError={(e) => {
                        const img = e.currentTarget;
                        if (!img.dataset.fallbackApplied) {
                          img.dataset.fallbackApplied = '1';
                          img.src = './images/labubu-macaron.jpg';
                        }
                      }}
                      className="vioris-cover-img aspect-square h-full w-full object-cover"
                    />
                  </div>

                  <div className="v-span-8 col-span-8 flex min-w-0 flex-col justify-between py-0.5">
                    <div>
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
                          {item.brand}
                        </span>

                        {isLive ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#10B981]/50 bg-[#10B981]/15 px-2 py-0.5 font-mono text-[9.5px] font-bold text-[#10B981]">
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#10B981]" />
                            {t('feed.liveNow')}
                          </span>
                        ) : (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-[#F59E0B]">
                            <Clock className="h-2.5 w-2.5" />
                            {t('feed.upcoming')}
                          </span>
                        )}
                      </div>

                      <h2 className="mt-1 font-display text-[14px] font-semibold leading-snug tracking-[-0.02em] text-[#F4F4F5]">
                        {title}
                      </h2>
                    </div>

                    {/* Prominent Real SKU Code Badge + Real Remaining Stock Count */}
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 font-mono text-[10px]">
                      <span className="inline-flex flex-wrap items-center gap-1 rounded-[6px] border border-zinc-700 bg-[#09090B] px-1.5 py-0.5 font-semibold text-zinc-200">
                        <span className="text-zinc-500">{t('feed.skuLabel')}</span>
                        <span className="break-all text-[#F59E0B]">{item.skuCode}</span>
                      </span>

                      {isLive ? (
                        <span className="tnum shrink-0 font-semibold text-[#10B981]">
                          {t('feed.stockRemaining', { count: item.stockLabel })}
                        </span>
                      ) : (
                        <span className="tnum shrink-0 font-semibold text-zinc-400">
                          {t('feed.stockUpcoming')}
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

                {/* Action Footer: Reserve Auto-Track Slot into Smart Queue (Tab 2) (-30 CR) */}
                <div className="border-t border-zinc-800 bg-[#09090B] p-2.5">
                  {isLive ? (
                    <button
                      type="button"
                      disabled={reservingId === item.id}
                      onClick={() => void handleReserveSlot(item)}
                      className={`btn whitespace-normal flex min-h-[54px] w-full items-center justify-between gap-2 rounded-[12px] border px-3 py-2 transition ${
                        queuedSlot
                          ? 'border-[#10B981]/60 bg-[#10B981]/15 text-[#10B981]'
                          : walletCredits < 30
                            ? 'border-zinc-700 bg-[#18181C] text-zinc-300'
                            : 'border-[#FBBF24] bg-[#F59E0B] text-[#09090B] shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] ${
                            queuedSlot
                              ? 'bg-[#10B981] text-[#09090B]'
                              : walletCredits < 30
                                ? 'bg-zinc-800 text-[#F59E0B]'
                                : 'bg-[#09090B] text-[#F59E0B]'
                          }`}
                        >
                          {queuedSlot ? (
                            <Layers className="h-4 w-4" />
                          ) : (
                            <Zap className="h-4 w-4 fill-[#F59E0B]" />
                          )}
                        </span>
                        <span className="min-w-0 text-left">
                          <span className="block font-display text-[12.5px] font-bold leading-tight tracking-[-0.01em]">
                            {queuedSlot
                              ? t('feed.ctaSlotActive', { rank: queuedSlot.rank })
                              : walletCredits < 30
                                ? t('feed.ctaInsufficient')
                                : t('feed.ctaReserveSlot')}
                          </span>
                          <span
                            className={`mt-0.5 block font-mono text-[9.5px] font-medium leading-tight ${
                              queuedSlot
                                ? 'text-[#10B981]/90'
                                : walletCredits < 30
                                  ? 'text-zinc-400'
                                  : 'text-[#09090B]/80'
                            }`}
                          >
                            {t('feed.ctaReserveSub')}
                          </span>
                        </span>
                      </span>

                      <span className="tnum shrink-0 rounded-[8px] bg-[#09090B] px-2 py-1 font-mono text-[10.5px] font-bold text-[#10B981]">
                        {formatRegionPrice(item.profitVnd, region, true)}
                      </span>
                    </button>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex shrink-0 items-center gap-1 rounded-[10px] border border-zinc-800 bg-[#111114] px-2 py-2">
                        <Clock className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
                        <span className="tnum whitespace-nowrap font-mono text-[10.5px] font-semibold text-zinc-200">
                          {t('feed.opensIn', { time: formatCountdown(liveRemainingSec) })}
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={reservingId === item.id}
                        onClick={() => void handleReserveSlot(item)}
                        className={`btn flex min-h-[42px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-[10px] border px-2.5 font-display text-[11.5px] font-bold transition ${
                          queuedSlot
                            ? 'border-[#10B981]/60 bg-[#10B981]/15 text-[#10B981]'
                            : 'border-zinc-700 bg-[#18181C] text-[#F4F4F5] hover:border-[#F59E0B]'
                        }`}
                      >
                        <Layers className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
                        <span className="whitespace-nowrap">
                          {queuedSlot
                            ? t('feed.ctaSlotActive', { rank: queuedSlot.rank })
                            : walletCredits < 30
                              ? t('feed.ctaInsufficient')
                              : t('feed.ctaReserveSlot')}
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

      {/* 3. Auto-Track Slot Reserved Modal (No fake popmart.com / ticketbox.vn links!) */}
      {confirmState && activeModalSlot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('slotPopup.title')}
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
                    {t('slotPopup.title')}
                  </p>
                  <h3 className="font-display text-[14px] font-semibold leading-snug tracking-[-0.02em] text-[#F4F4F5]">
                    {isVi ? confirmState.item.nameVi : confirmState.item.nameEn}
                  </h3>
                  <p className="mt-0.5 font-mono text-[10px] text-zinc-400">
                    {t('slotPopup.subtitle')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmState(null)}
                aria-label={t('slotPopup.close')}
                className="btn btn--secondary flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border-zinc-800 bg-[#18181C] p-0 text-zinc-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Verified SKU Code + Stock Left + Queue Rank */}
            <div className="v-grid-12 divide-x divide-zinc-800 border-b border-zinc-800 bg-[#0D0D10] font-mono">
              <div className="v-span-5 p-3">
                <p className="font-sans text-[10px] text-zinc-400">{t('slotPopup.skuCode')}</p>
                <p className="mt-1 whitespace-nowrap text-[11px] font-bold text-[#F59E0B]">
                  {confirmState.item.skuCode}
                </p>
              </div>
              <div className="v-span-4 p-3">
                <p className="font-sans text-[10px] text-zinc-400">{t('slotPopup.stockLeft')}</p>
                <p className="tnum mt-1 font-mono text-[11px] font-bold text-[#10B981]">
                  {confirmState.item.stockLabel > 0
                    ? t('feed.stockRemaining', { count: confirmState.item.stockLabel })
                    : '0'}
                </p>
              </div>
              <div className="v-span-3 p-3">
                <p className="font-sans text-[10px] text-zinc-400">{t('slotPopup.queueRank')}</p>
                <p className="tnum mt-1 whitespace-nowrap text-[11px] font-bold text-[#F4F4F5]">
                  #{activeModalSlot.rank} / 10
                </p>
              </div>
            </div>

            <div className="space-y-2.5 p-4">
              {/* Escrow Deducted + 100% Insurance + Cart Capture Status Gate */}
              <div className="flex items-center gap-2 rounded-[10px] border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-3 py-2 text-[11.5px] font-semibold text-[#F59E0B]">
                <Wallet className="h-4 w-4 shrink-0" />
                <span>
                  {t('slotPopup.escrowDeducted', {
                    cost: activeModalSlot.stakedCredits,
                  })}
                </span>
              </div>

              <div className="flex items-center gap-2 rounded-[10px] border border-[#10B981]/35 bg-[#10B981]/10 px-3 py-2 text-[11.5px] font-medium text-[#10B981]">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>{t('slotPopup.insurance')}</span>
              </div>

              <div
                className={`flex items-start gap-2 rounded-[10px] border px-3 py-2 text-[11.5px] ${
                  activeModalSlot.status === 'CART_CAPTURED' && activeModalSlot.capturedCartUrl
                    ? 'border-[#10B981]/45 bg-[#10B981]/15 text-[#10B981]'
                    : 'border-zinc-800 bg-[#09090B] text-zinc-300'
                }`}
              >
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
                <span>
                  {activeModalSlot.status === 'CART_CAPTURED' && activeModalSlot.capturedCartUrl
                    ? t('slotPopup.cartRuleUnlocked')
                    : t('slotPopup.cartRuleLocked')}
                </span>
              </div>

              {hapticReport && (
                <div className="flex items-center justify-between gap-3 rounded-[10px] border border-zinc-800 bg-[#09090B] px-3 py-2 font-mono text-[10.5px]">
                  <span className="flex shrink-0 items-center gap-1.5 text-[#F59E0B]">
                    <Vibrate className="h-3.5 w-3.5" />
                    <span>{hapticReport.mode}</span>
                  </span>
                  <span className="min-w-0 text-right leading-tight text-zinc-400">
                    {hapticReport.pattern}
                  </span>
                </div>
              )}

              <div className="flex gap-2 pt-0.5">
                {activeModalSlot.status === 'CART_CAPTURED' && activeModalSlot.capturedCartUrl ? (
                  <a
                    href={activeModalSlot.capturedCartUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-[#10B981] px-4 font-sans text-[12.5px] font-semibold text-[#09090B]"
                  >
                    <span>{t('slotPopup.directCheckoutCart')}</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      const id = confirmState.item.id;
                      setConfirmState(null);
                      onGoToSmartQueue(id);
                    }}
                    className="btn btn--primary flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[10px] border border-[#FBBF24] bg-[#F59E0B] px-4 font-sans text-[12.5px] font-bold text-[#09090B]"
                  >
                    <Layers className="h-4 w-4" />
                    <span>{t('slotPopup.viewQueue')}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setConfirmState(null)}
                  className="btn btn--secondary h-11 rounded-[10px] border-zinc-800 bg-[#18181C] px-4 font-sans text-[12.5px] font-medium text-zinc-200"
                >
                  {t('slotPopup.close')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
