import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Clock, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import { useTasteEffect } from '../hooks/useTasteKit';
import type { TabId } from '../types/vioris';
import { triggerLightTap } from '../utils/haptics';

interface SmartQueueTabProps {
  onNavigateTab: (tab: TabId) => void;
}

const TOTAL_QUEUE_SLOTS = 10;
const CURRENT_RANK = 2;
const INITIAL_CYCLE_SECONDS = 12 * 60; // 12 phút = 720 giây
const QUEUE_STEPS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export const SmartQueueTab: React.FC<SmartQueueTabProps> = ({ onNavigateTab }) => {
  const rankCardRef = useRef<HTMLElement | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(INITIAL_CYCLE_SECONDS);

  // Giữ hiệu ứng viền WebGL edge-glow từ Leonxlnx/taste-skill trên thẻ hạng hàng đợi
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

  const minutesRemaining = Math.max(1, Math.ceil(secondsLeft / 60));
  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');
  const cycleElapsedPct = Math.round(
    ((INITIAL_CYCLE_SECONDS - secondsLeft) / INITIAL_CYCLE_SECONDS) * 100
  );

  // Tiến độ tiến gần lượt #1 khi chạy qua các bậc 1..10 (Hạng #2 = 90% đã sẵn sàng)
  const readinessPct = Math.round(
    ((TOTAL_QUEUE_SLOTS - CURRENT_RANK + 1) / TOTAL_QUEUE_SLOTS) * 100
  );

  return (
    <div className="vioris-tab-view animate-panel-enter no-scrollbar flex h-full flex-col justify-between gap-3 overflow-y-auto bg-[#09090B] px-3.5 py-3">
      {/* 1. THANH SỐ THỨ TỰ TO TƯỚNG + THANH TIẾN TRÌNH 1 -> 10 */}
      <article
        ref={rankCardRef}
        aria-label="Vị trí của bạn trong hàng đợi giữ chỗ"
        className="card vioris-card-compact m-nolift relative overflow-hidden rounded-[20px] border border-zinc-800 bg-[#111114]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_82%_18%,rgba(245,158,11,0.16),rgba(16,185,129,0.04)_45%,transparent_72%)]"
        />

        <div className="relative p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-2.5 py-1 font-mono text-[10.5px] font-medium text-[#F59E0B]">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#10B981]" />
                <span>HÀNG ĐỢI GIỮ CHỖ · SET #40</span>
              </div>

              <h2 className="mt-2.5 font-display text-[19px] font-bold leading-snug tracking-[-0.025em] text-[#F4F4F5]">
                Vị trí của bạn:{' '}
                <span className="text-[#F59E0B]">Hạng #{CURRENT_RANK}</span>{' '}
                trong hàng đợi
              </h2>

              <p className="mt-1 font-sans text-[12.5px] text-zinc-400">
                Chỉ còn <span className="font-semibold text-[#10B981]">1 lượt</span>{' '}
                phía trước — hệ thống sẵn sàng tự động giữ hộp Labubu khi nhả kho.
              </p>
            </div>

            {/* Con số #2 khổng lồ nổi bật */}
            <div className="relative flex h-[74px] w-[74px] shrink-0 flex-col items-center justify-center rounded-[16px] border border-[#F59E0B]/55 bg-[#09090B] shadow-[0_0_26px_rgba(245,158,11,0.28),inset_0_0_18px_rgba(245,158,11,0.14)]">
              <span className="font-mono text-[9.5px] font-medium uppercase tracking-wider text-zinc-400">
                Hạng
              </span>
              <span className="tnum font-display text-[32px] font-extrabold leading-none tracking-[-0.04em] text-[#F59E0B] drop-shadow-[0_0_12px_rgba(245,158,11,0.65)]">
                #{CURRENT_RANK}
              </span>
            </div>
          </div>

          {/* Thanh tiến trình trực quan từ 1 đến 10 */}
          <div className="mt-4 rounded-[14px] border border-zinc-800 bg-[#09090B] p-3">
            <div className="mb-2 flex items-center justify-between gap-2 font-mono text-[10.5px]">
              <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-[#10B981]">
                <Zap className="h-3 w-3 fill-[#10B981]" />
                <span>Tiến trình (1 → 10)</span>
              </span>
              <span className="tnum shrink-0 whitespace-nowrap font-semibold text-[#F59E0B]">
                Sắp tới lượt · {readinessPct}%
              </span>
            </div>

            {/* Thanh ray chạy từ 10 về 1 */}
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

            {/* 10 mốc số thứ tự từ 1 đến 10 */}
            <div className="v-grid-10 gap-1">
              {QUEUE_STEPS.map((step) => {
                const isYou = step === CURRENT_RANK;
                const isNextCheckout = step === 1;
                const isPassed = step > CURRENT_RANK;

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
                        BẠN
                      </span>
                    )}
                    {isNextCheckout && (
                      <span className="mt-0.5 text-[7px] font-semibold uppercase leading-none">
                        CHỐT
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-zinc-500">
              <span className="text-[#10B981]">← #1 Giữ hàng tự động</span>
              <span>#10 Cuối hàng →</span>
            </div>
          </div>
        </div>
      </article>

      {/* 2. HUY HIỆU KHIÊN BẢO HIỂM (HOÀN XU 100%) */}
      <article
        aria-label="Huy hiệu Khiên Bảo Hiểm Hoàn xu 100%"
        className="card vioris-card-compact m-nolift relative overflow-hidden rounded-[20px] border border-[#F59E0B]/45 bg-[#111114]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_16%_50%,rgba(245,158,11,0.2),rgba(245,158,11,0.03)_48%,transparent_75%)]"
        />

        <div className="relative flex items-center gap-3.5 p-4">
          {/* Chiếc Khiên vàng phát sáng SVG */}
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
            <div className="inline-flex items-center gap-1 rounded-[6px] border border-[#10B981]/40 bg-[#10B981]/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#10B981]">
              <ShieldCheck className="h-3 w-3" />
              <span>HOÀN XU 100% · ĐÃ BẬT</span>
            </div>

            <h3 className="mt-1.5 font-display text-[15px] font-bold leading-snug tracking-[-0.015em] text-[#F4F4F5]">
              Bảo hiểm No-Win No-Fee:
            </h3>

            <p className="mt-1 font-sans text-[12.5px] leading-relaxed text-zinc-300">
              Chưa giữ được hàng ={' '}
              <span className="font-semibold text-[#F59E0B]">
                Hoàn trả 100% Credits về ví
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-zinc-800/90 bg-[#0D0D10] px-4 py-2 font-mono text-[11px]">
          <span className="flex items-center gap-1.5 text-zinc-400">
            <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
            <span>Đã bảo vệ 50 Credits đặt cọc</span>
          </span>
          <span className="font-semibold text-[#10B981]">0 rủi ro</span>
        </div>
      </article>

      {/* 3. BỘ ĐẾM THỜI GIAN CHU KỲ */}
      <article
        aria-label="Bộ đếm thời gian chu kỳ đợt nhả kho tiếp theo"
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
                  Chu kỳ quét kho Pop-Now
                </p>
                <p className="mt-0.5 font-display text-[14.5px] font-bold leading-snug text-[#F4F4F5]">
                  Đợt nhả kho tiếp theo dự kiến:{' '}
                  <span className="text-[#F59E0B]">{minutesRemaining} phút nữa</span>
                </p>
              </div>
            </div>

            <div className="shrink-0 rounded-[12px] border border-zinc-800 bg-[#09090B] px-3 py-2 text-right">
              <span className="tnum block font-mono text-[18px] font-bold leading-none text-[#10B981]">
                {mm}:{ss}
              </span>
              <span className="mt-1 block font-mono text-[9.5px] text-zinc-500">
                Đếm ngược
              </span>
            </div>
          </div>

          {/* Thanh tiến độ chu kỳ */}
          <div className="mt-3">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-900">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#F59E0B] to-[#10B981] transition-all duration-700"
                style={{ width: `${Math.max(8, cycleElapsedPct)}%` }}
              />
            </div>

            <div className="mt-1.5 flex items-center justify-between font-mono text-[11px]">
              <span className="text-zinc-400">
                Tự động giữ suất ngay khi mở khóa
              </span>
              <button
                type="button"
                onClick={() => {
                  void triggerLightTap();
                  onNavigateTab('radar');
                }}
                className="inline-flex min-h-[44px] items-center gap-1 font-sans text-[12px] font-semibold text-[#F59E0B] hover:text-[#FBBF24]"
              >
                <span>Xem Radar 3D</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </article>
    </div>
  );
};
