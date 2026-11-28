import React, { useMemo, useRef } from 'react';
import { ArrowUpRight, MapPin, Timer } from 'lucide-react';
import { useTasteDiagram } from '../hooks/useTasteKit';
import type { TabId } from '../types/vioris';
import { triggerLightTap } from '../utils/haptics';

interface SmartQueueTabProps {
  onNavigateTab: (tab: TabId) => void;
}

const QUEUE_ENTRIES = [
  {
    id: 'sq-1',
    product: 'THE MONSTERS - Exciting Macaron',
    setId: '#40',
    position: '#1',
    creditsStaked: 50,
    profit: '+1.200.000đ',
  },
  {
    id: 'sq-2',
    product: 'THE MONSTERS - Big Into Energy V3',
    setId: '#195',
    position: '#4',
    creditsStaked: 30,
    profit: '+1.600.000đ',
  },
];

export const SmartQueueTab: React.FC<SmartQueueTabProps> = ({ onNavigateTab }) => {
  const diagramRef = useRef<HTMLDivElement | null>(null);

  const diagramSpec = useMemo(
    () => ({
      layout: 'fanin',
      ground: 'dots',
      alt: 'PopMart Safari TLS và Cache Redis hội tụ về Smart Queue trước khi khóa hộp.',
      sources: [
        { label: 'Safari TLS', icon: 'safari', sub: 'iOS 18.5' },
        { label: 'Akamai', icon: 'akamai', sub: '200 OK' },
        { label: 'Redis', icon: 'redis', sub: 'Cache' },
      ],
      target: { label: 'Vioris Queue', icon: 'postgres' },
      then: { label: '1-Tap Lock', icon: 'ui:zap', meta: '500 CR' },
    }),
    []
  );

  // Mount official taste-skill pulsing pipeline diagram
  useTasteDiagram(diagramRef, diagramSpec);

  return (
    <div className="vioris-tab-view no-scrollbar h-full space-y-3 overflow-y-auto bg-[#09090B] px-3.5 py-3">
      {/* Architecture Pipeline Card using taste-skill .card + .panel + diagram.js */}
      <article className="card vioris-card-compact m-nolift overflow-hidden rounded-[20px] border border-zinc-800 bg-[#111114]">
        <div className="flex items-center justify-between border-b border-zinc-800 p-3.5">
          <div>
            <p className="font-mono text-[11px] text-zinc-400">Smart Queue Engine</p>
            <h2 className="mt-0.5 font-display text-[16px] font-semibold tracking-[-0.02em] text-[#F4F4F5]">
              Hàng đợi giữ chỗ tự động
            </h2>
          </div>
          <span className="tnum font-mono text-[12px] font-semibold text-[#10B981]">
            500 Credits
          </span>
        </div>

        <div className="p-2">
          <div
            className="panel min-h-[195px] rounded-[12px] border border-zinc-800 bg-[#0D0D10]"
            style={{ minHeight: 195 }}
          >
            <div ref={diagramRef} className="dg h-full w-full" />
          </div>
        </div>
      </article>

      {/* Queued Sets Hairline Ledger */}
      <article className="card vioris-card-compact m-nolift divide-y divide-zinc-800 overflow-hidden rounded-[20px] border border-zinc-800 bg-[#111114]">
        {QUEUE_ENTRIES.map((item) => (
          <div key={item.id} className="p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-[11px] text-zinc-400">
                  Set {item.setId} · Hạng {item.position}
                </p>
                <h3 className="mt-0.5 font-display text-[14px] font-semibold tracking-[-0.01em] text-[#F4F4F5]">
                  {item.product}
                </h3>
              </div>
              <span className="tnum font-mono text-[13px] font-bold text-[#10B981]">
                {item.profit}
              </span>
            </div>

            <div className="mt-2.5 flex items-center justify-between font-mono text-[11px]">
              <span className="tnum flex items-center gap-1.5 text-zinc-400">
                <Timer className="h-3.5 w-3.5 text-[#F59E0B]" />
                Đã đặt {item.creditsStaked} Credits
              </span>
              <button
                type="button"
                onClick={() => {
                  void triggerLightTap();
                  onNavigateTab('radar');
                }}
                className="flex min-h-[32px] items-center gap-1 font-sans text-[12px] font-medium text-[#F59E0B]"
              >
                <span>Mở Live Radar</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </article>

      {/* Fair-Meet Quick Action */}
      <article className="card vioris-card-compact m-nolift flex flex-row items-center justify-between rounded-[20px] border border-zinc-800 bg-[#111114] p-3.5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-zinc-800 bg-[#18181C] text-[#F59E0B]">
            <MapPin className="h-4 w-4" />
          </div>
          <div>
            <p className="font-display text-[14px] font-semibold text-[#F4F4F5]">
              Hẹn giao dịch trực tiếp
            </p>
            <p className="font-sans text-[12px] text-zinc-400">
              Tìm điểm cafe công bằng cho 4 người
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            void triggerLightTap();
            onNavigateTab('fairmeet');
          }}
          className="btn btn--secondary h-10 shrink-0 whitespace-nowrap rounded-[10px] border-zinc-700 bg-[#18181C] px-3.5 font-sans text-[12px] font-medium text-[#F4F4F5]"
        >
          Mở bản đồ
        </button>
      </article>
    </div>
  );
};
