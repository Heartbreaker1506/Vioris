import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Lock,
  Vibrate,
  X,
  Zap,
} from 'lucide-react';
import { INITIAL_POPMART_DROPS, formatVnd } from '../data/mockDrops';
import { useTasteEffect } from '../hooks/useTasteKit';
import { probeLivePopmartScrape } from '../services/viorisApi';
import type { PopmartBoxSlot, PopmartDropItem } from '../types/vioris';
import {
  triggerCheckoutImpact,
  triggerLightTap,
  type HapticPulseReport,
} from '../utils/haptics';
import { Radar3D } from './Radar3D';

export const LiveRadarTab: React.FC = () => {
  const bentoCardRef = useRef<HTMLElement | null>(null);
  const [drops, setDrops] = useState<PopmartDropItem[]>(INITIAL_POPMART_DROPS);
  const [activeDropId, setActiveDropId] = useState<string>(INITIAL_POPMART_DROPS[0].id);
  const [selectedBoxNo, setSelectedBoxNo] = useState<string>(
    INITIAL_POPMART_DROPS[0].boxes.find((b) => b.status === 'AVAILABLE')?.boxNo ??
    '40-002'
  );
  const [isScanning, setIsScanning] = useState(false);
  const [isJolting, setIsJolting] = useState(false);
  const [hapticReport, setHapticReport] = useState<HapticPulseReport | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [holdSeconds, setHoldSeconds] = useState(899);

  // Mount taste-skill's native WebGL edge-glow shader around the featured Labubu Bento card
  useTasteEffect(bentoCardRef, 'edge-glow', {
    seed: 40,
    params: {
      radius: 20,
      width: 1.4,
      glow: 20,
      bloom: 0.45,
      segment: 0.36,
      speed: 110,
      count: 1,
      idle: 0.25,
      wash: 0.28,
      inset: 0,
      fill: 1,
    },
  });

  const activeDrop = useMemo(
    () => drops.find((d) => d.id === activeDropId) ?? drops[0],
    [drops, activeDropId]
  );

  const activeBox = useMemo(
    () =>
      activeDrop.boxes.find((b) => b.boxNo === selectedBoxNo) ??
      activeDrop.boxes.find((b) => b.status === 'AVAILABLE') ??
      activeDrop.boxes[0],
    [activeDrop, selectedBoxNo]
  );

  const roiPercent = Math.round(
    (activeDrop.estimatedProfitVnd / activeDrop.retailPriceVnd) * 100
  );

  const handleRescan = async (targetSetId = activeDrop.setId, withHaptic = false) => {
    setIsScanning(true);
    if (withHaptic) {
      void triggerLightTap();
    }
    const meta = await probeLivePopmartScrape(targetSetId);
    setDrops((prev) =>
      prev.map((item) =>
        item.setId === targetSetId
          ? {
            ...item,
            httpStatus: meta.httpStatus,
            latencyMs: meta.latencyMs,
            tlsProfile: meta.tlsProfile,
          }
          : item
      )
    );
    setIsScanning(false);
  };

  useEffect(() => {
    void handleRescan(activeDrop.setId, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDrop.setId]);

  useEffect(() => {
    if (!checkoutOpen) return;
    setHoldSeconds(899);
    const interval = window.setInterval(() => {
      setHoldSeconds((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [checkoutOpen]);

  const handleSelectDrop = (id: string) => {
    void triggerLightTap();
    setActiveDropId(id);
    const next = drops.find((d) => d.id === id);
    const firstAvail = next?.boxes.find((b) => b.status === 'AVAILABLE');
    if (firstAvail) {
      setSelectedBoxNo(firstAvail.boxNo);
    }
  };

  const handleSelectBox = (box: PopmartBoxSlot) => {
    if (box.status !== 'AVAILABLE') return;
    void triggerLightTap();
    setSelectedBoxNo(box.boxNo);
  };

  const handleDirectCheckout = async () => {
    setIsJolting(true);
    const report = await triggerCheckoutImpact();
    setHapticReport(report);
    setCheckoutOpen(true);
    window.setTimeout(() => setIsJolting(false), 360);
  };

  const formattedHold = `${String(Math.floor(holdSeconds / 60)).padStart(2, '0')}:${String(
    holdSeconds % 60
  ).padStart(2, '0')}`;

  return (
    <div
      className={`vioris-tab-view relative flex h-full flex-col justify-between bg-[#09090B] ${
        isJolting ? 'animate-haptic-jolt' : ''
      }`}
    >
      {/* Scrollable Upper Stack */}
      <div className="no-scrollbar flex-1 space-y-2.5 overflow-y-auto px-3.5 pb-2.5 pt-2.5">
        {/* Drop Selector Strip */}
        <div className="flex items-center justify-between gap-2">
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
            {drops.map((drop) => {
              const selected = drop.id === activeDrop.id;
              return (
                <button
                  key={drop.id}
                  type="button"
                  onClick={() => handleSelectDrop(drop.id)}
                  className={`btn btn--sm flex min-h-[40px] shrink-0 items-center gap-2 rounded-[10px] border px-3 font-sans text-[12px] font-medium ${
                    selected
                      ? 'border-zinc-700 bg-[#18181C] text-[#F4F4F5]'
                      : 'border-zinc-800 bg-[#09090B] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${selected ? 'bg-[#10B981]' : 'bg-zinc-600'
                      }`}
                  />
                  <span>Set #{drop.setId}</span>
                  <span className="tnum font-mono text-[11px] text-zinc-400">
                    {drop.availableBoxes}/{drop.totalBoxes}
                  </span>
                </button>
              );
            })}
          </div>

          <span className="shrink-0 font-mono text-[11px] text-zinc-500">
            popmart-bot-api
          </span>
        </div>

        {/* 1. 3D Glowing Radar inside taste-skill .panel--device + grid-pulse */}
        <Radar3D
          drops={drops}
          activeDropId={activeDrop.id}
          onSelectDrop={handleSelectDrop}
          isScanning={isScanning}
          onRescan={() => void handleRescan(activeDrop.setId, true)}
        />

        {/* 2. Bento Product Card using taste-skill .card + WebGL edge-glow shader */}
        <article
          ref={bentoCardRef}
          aria-label="Thẻ Bento sản phẩm Labubu và lợi nhuận dự kiến"
          className="card vioris-card-compact m-nolift relative overflow-hidden rounded-[20px] border border-zinc-800 bg-[#111114]"
        >
          {/* Upper Split: Labubu Photo (10px nested radius) + Spec Column */}
          <div className="v-grid-12 gap-3 p-2.5">
            <div className="v-span-5 overflow-hidden rounded-[10px] border border-zinc-800 bg-[#09090B]">
              <img
                src={activeDrop.imageUrl}
                alt={activeDrop.name}
                className="vioris-cover-img aspect-square h-full w-full object-cover"
              />
            </div>

            <div className="v-span-7 flex flex-col justify-between py-0.5 pr-1">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-medium text-zinc-400">
                    Set #{activeDrop.setId}
                  </span>
                  <span className="tnum font-mono text-[11px] font-medium text-[#10B981]">
                    {activeDrop.availableBoxes} hộp trống
                  </span>
                </div>
                <h2 className="mt-1 line-clamp-2 font-display text-[15px] font-semibold leading-snug tracking-[-0.02em] text-[#F4F4F5]">
                  {activeDrop.name}
                </h2>
              </div>

              {/* Hairline 6-Slot Pop-Now Bar */}
              <div className="mt-2.5">
                <div className="mb-1.5 flex items-center justify-between font-mono text-[11px]">
                  <span className="text-zinc-400">Chọn hộp Pop-Now</span>
                  <span className="tnum text-[#F4F4F5]">#{activeBox.boxNo}</span>
                </div>
                <div className="v-grid-6 divide-x divide-zinc-800 overflow-hidden rounded-[8px] border border-zinc-800 bg-[#09090B]">
                  {activeDrop.boxes.map((box) => {
                    const isAvail = box.status === 'AVAILABLE';
                    const isPicked = box.boxNo === activeBox.boxNo;
                    return (
                      <button
                        key={box.boxNo}
                        type="button"
                        disabled={!isAvail}
                        onClick={() => handleSelectBox(box)}
                        aria-label={`Hộp ${box.boxNo} (${box.status})`}
                        className={`tnum flex h-8 items-center justify-center font-mono text-[11px] font-medium transition ${isPicked
                          ? 'bg-[#10B981]/20 font-semibold text-[#10B981]'
                          : isAvail
                            ? 'text-zinc-200 hover:bg-zinc-900'
                            : box.status === 'RESERVED'
                              ? 'text-[#F59E0B]/55'
                              : 'text-zinc-600'
                          }`}
                      >
                        0{box.slotIndex}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Lower Bento Pricing Strip — 1px hairline architectural dividers */}
          <div className="v-grid-12 divide-x divide-zinc-800 border-t border-zinc-800 bg-[#0D0D10]/95">
            <div className="v-span-3 px-3 py-2.5">
              <p className="font-sans text-[11px] font-medium text-zinc-400">
                Giá Retail
              </p>
              <p className="tnum mt-0.5 font-mono text-[13px] font-semibold text-[#F4F4F5]">
                {formatVnd(activeDrop.retailPriceVnd)}
              </p>
              <p className="tnum font-mono text-[10px] text-zinc-500">
                ${activeDrop.retailUsd.toFixed(2)}
              </p>
            </div>

            <div className="v-span-4 px-3 py-2.5">
              <p className="font-sans text-[11px] font-medium text-zinc-400">
                Giá Resale
              </p>
              <p className="tnum mt-0.5 font-mono text-[13px] font-semibold text-[#F4F4F5]">
                {formatVnd(activeDrop.resalePriceVnd)}
              </p>
              <p className="font-mono text-[10px] text-zinc-500">Sàn thứ cấp</p>
            </div>

            <div className="v-span-5 bg-[#10B981]/[0.07] px-3 py-2.5">
              <p className="font-sans text-[11px] font-medium text-zinc-300">
                Lợi nhuận dự kiến
              </p>
              <p className="tnum mt-0.5 font-mono text-[15px] font-bold tracking-[-0.02em] text-[#10B981] drop-shadow-[0_0_10px_rgba(16,185,129,0.6)]">
                {formatVnd(activeDrop.estimatedProfitVnd, true)}
              </p>
              <p className="tnum font-mono text-[10px] font-medium text-[#10B981]">
                +{roiPercent}% ROI
              </p>
            </div>
          </div>
        </article>
      </div>

      {/* Bottom Edge Primary Action: taste-skill .btn.btn--primary stretched full-width */}
      <div className="shrink-0 border-t border-zinc-800 bg-[#09090B] px-2.5 pb-2 pt-2">
        <button
          type="button"
          onClick={() => void handleDirectCheckout()}
          className="btn btn--primary flex h-[58px] w-full items-center justify-between rounded-[14px] border border-[#FBBF24] bg-[#F59E0B] px-4 text-[#09090B] shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]"
        >
          <span className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#09090B] text-[#F59E0B]">
              <Zap className="h-4 w-4 fill-[#F59E0B]" />
            </span>
            <span className="min-w-0 text-left">
              <span className="block whitespace-nowrap font-display text-[14px] font-bold tracking-[-0.01em] uppercase">
                1-TAP DIRECT CHECKOUT
              </span>
              <span className="tnum block whitespace-nowrap font-mono text-[10.5px] font-medium text-[#09090B]/80">
                Hộp #{activeBox.boxNo} · Rung Haptic
              </span>
            </span>
          </span>

          <span className="tnum flex items-center gap-1.5 rounded-[8px] bg-[#09090B] px-2.5 py-1.5 font-mono text-[12px] font-bold text-[#10B981]">
            <span>{formatVnd(activeDrop.estimatedProfitVnd, true)}</span>
          </span>
        </button>
      </div>

      {/* Checkout Locked Confirmation Sheet */}
      {checkoutOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận giữ hộp 1-Tap Direct Checkout"
          className="absolute inset-0 z-40 flex items-end justify-center bg-black/75 p-3 backdrop-blur-sm"
        >
          <div className="card vioris-card-compact w-full overflow-hidden rounded-[20px] border border-zinc-800 bg-[#111114]">
            <div className="flex items-start justify-between gap-2 border-b border-zinc-800 p-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#10B981]/15 text-[#10B981]">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <div>
                  <p className="font-mono text-[11px] font-medium text-[#10B981]">
                    Đã khóa slot Pop-Now
                  </p>
                  <h3 className="font-display text-[15px] font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                    {activeDrop.shortName} · #{activeBox.boxNo}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                aria-label="Đóng bảng checkout"
                className="btn btn--secondary flex h-11 w-11 items-center justify-center rounded-[10px] border-zinc-800 bg-[#18181C] p-0 text-zinc-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="v-grid-2 divide-x divide-zinc-800 border-b border-zinc-800 bg-[#0D0D10] font-mono">
              <div className="p-3.5">
                <p className="font-sans text-[11px] text-zinc-400">Thời gian giữ chỗ</p>
                <p className="tnum mt-1 flex items-center gap-1.5 text-[14px] font-semibold text-[#F59E0B]">
                  <Lock className="h-3.5 w-3.5" />
                  {formattedHold}
                </p>
              </div>
              <div className="p-3.5">
                <p className="font-sans text-[11px] text-zinc-400">Lãi ròng dự kiến</p>
                <p className="tnum mt-1 text-[14px] font-bold text-[#10B981]">
                  {formatVnd(activeDrop.estimatedProfitVnd, true)}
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
                  href={activeBox.reservationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-[#10B981] px-4 font-sans text-[13px] font-semibold text-[#09090B]"
                >
                  <span>Mở trang Pop-Now</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => setCheckoutOpen(false)}
                  className="btn btn--secondary h-11 rounded-[10px] border-zinc-800 bg-[#18181C] px-4 font-sans text-[13px] font-medium text-zinc-200"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
