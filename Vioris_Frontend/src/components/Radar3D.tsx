import React, { useRef } from 'react';
import { RefreshCw } from 'lucide-react';
import { useTasteEffect } from '../hooks/useTasteKit';
import type { PopmartDropItem } from '../types/vioris';

interface Radar3DProps {
  drops: PopmartDropItem[];
  activeDropId: string;
  onSelectDrop: (id: string) => void;
  isScanning: boolean;
  onRescan: () => void;
}

function polarToPercent(angleDeg: number, distancePct: number): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const r = (distancePct / 100) * 44;
  return {
    x: 50 + r * Math.cos(rad),
    y: 50 + r * Math.sin(rad),
  };
}

export const Radar3D: React.FC<Radar3DProps> = ({
  drops,
  activeDropId,
  onSelectDrop,
  isScanning,
  onRescan,
}) => {
  const screenRef = useRef<HTMLDivElement | null>(null);
  const activeDrop = drops.find((d) => d.id === activeDropId) ?? drops[0];

  // Mount taste-skill's native grid-pulse circuit canvas inside .panel__screen
  useTasteEffect(screenRef, 'grid-pulse', {
    seed: activeDrop.setId,
    params: {
      cell: 28,
      lineOpacity: 0.08,
      pulses: 5,
      tail: 2.2,
      speed: 115,
      glow: 0.55,
      trace: 0.55,
      calm: 0.55,
      calmX: 0.5,
      calmY: 0.52,
    },
  });

  return (
    <article
      aria-label="Live 3D Scarcity Radar"
      className="card vioris-card-compact m-nolift relative overflow-hidden rounded-[20px] border border-zinc-800 bg-[#111114]"
    >
      {/* taste-skill .panel--device structure (cards.md) */}
      <div className="panel panel--device px-3 pt-2.5">
        <div className="panel__bar">
          <img
            src="/assets/icons/safari.svg"
            alt=""
            className="h-4 w-4 shrink-0"
          />
          <span className="whitespace-nowrap font-sans text-[13px] font-medium text-[#F4F4F5]">
            Live Radar 3D
          </span>
          <span className="sp" />
          <span className="panel__status tnum mr-1.5 whitespace-nowrap">
            <i />
            <span>HTTP {activeDrop.httpStatus}</span>
          </span>
          <button
            type="button"
            onClick={onRescan}
            aria-label="Quét lại TLS PopMart"
            className="btn btn--secondary btn--sm h-9 shrink-0 rounded-[8px] border-zinc-800 bg-[#18181C] px-3 font-mono text-[11px] text-zinc-200"
          >
            <RefreshCw
              className={`h-3 w-3 text-[#F59E0B] ${isScanning ? 'animate-spin' : ''}`}
            />
            <span>{isScanning ? 'Scan' : 'Rescan'}</span>
          </button>
        </div>

        {/* .panel__screen hosting grid-pulse effect + 3D Glowing Perspective Radar */}
        <div
          ref={screenRef}
          className="panel__screen relative mt-2 overflow-hidden rounded-[12px] border border-zinc-800 bg-[#09090B]"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_58%,rgba(245,158,11,0.14),rgba(16,185,129,0.04)_45%,transparent_72%)]"
          />

          <div className="radar-3d-stage relative mx-auto flex h-[176px] w-full items-center justify-center pt-3">
            <div className="radar-3d-plane relative h-[196px] w-[196px]">
              {/* Tilted Obsidian Radar Disc */}
              <div
                className="relative h-full w-full rounded-full border border-[#F59E0B]/45 bg-[#09090B]/92 shadow-[0_0_40px_rgba(245,158,11,0.18),inset_0_0_28px_rgba(245,158,11,0.12)]"
                style={{ transformStyle: 'preserve-3d' }}
              >
                <div className="absolute inset-[16%] rounded-full border border-zinc-800" />
                <div className="absolute inset-[33%] rounded-full border border-[#F59E0B]/25" />
                <div className="absolute inset-[50%] rounded-full border border-[#10B981]/30" />

                <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-gradient-to-b from-transparent via-zinc-800 to-transparent" />
                <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-gradient-to-r from-transparent via-zinc-800 to-transparent" />

                {/* Sweeping Volumetric Cone */}
                <div
                  className="animate-radar-spin pointer-events-none absolute inset-0 rounded-full"
                  style={{
                    background:
                      'conic-gradient(from 0deg at 50% 50%, rgba(245, 158, 11, 0.54) 0deg, rgba(16, 185, 129, 0.24) 26deg, rgba(245, 158, 11, 0.04) 68deg, transparent 110deg)',
                  }}
                />

                {/* Leading Laser Edge */}
                <div className="animate-radar-spin pointer-events-none absolute inset-0">
                  <div className="absolute left-1/2 top-0 h-1/2 w-[2px] -translate-x-1/2 bg-gradient-to-b from-[#F59E0B] via-[#FDE68A] to-transparent shadow-[0_0_10px_#F59E0B]" />
                </div>

                {/* Elevated 3D Orbital Ring */}
                <div
                  className="animate-radar-spin-reverse pointer-events-none absolute inset-[22%] rounded-full border border-dashed border-[#F59E0B]/40"
                  style={{ transform: 'translateZ(22px)' }}
                />

                {/* Center Emitter Core */}
                <div
                  className="pointer-events-none absolute left-1/2 top-1/2"
                  style={{ transform: 'translate(-50%, -50%) translateZ(16px)' }}
                >
                  <div className="h-3 w-3 rounded-full border border-[#FDE68A] bg-[#F59E0B] shadow-[0_0_18px_#F59E0B]" />
                  <div className="animate-pulse-ring absolute -inset-2 rounded-full border border-[#F59E0B]/60" />
                </div>

                {/* Upright 3D Target Beacons */}
                {drops.map((drop) => {
                  const pos = polarToPercent(
                    drop.radarBlip.angleDeg,
                    drop.radarBlip.distancePct
                  );
                  const isActive = drop.id === activeDrop.id;

                  return (
                    <button
                      key={drop.id}
                      type="button"
                      onClick={() => onSelectDrop(drop.id)}
                      style={{
                        left: `${pos.x}%`,
                        top: `${pos.y}%`,
                        transform: 'translate(-50%, -100%) translateZ(16px)',
                        transformStyle: 'preserve-3d',
                      }}
                      className="group absolute z-20 focus-visible:outline-none"
                      aria-label={`Chọn ${drop.shortName}`}
                    >
                      <span
                        className="radar-billboard flex flex-col items-center"
                        style={{ transformOrigin: 'bottom center' }}
                      >
                        <span
                          className={`mb-1 whitespace-nowrap rounded-[6px] border px-1.5 py-0.5 font-mono text-[10px] font-medium transition ${
                            isActive
                              ? 'border-[#10B981]/70 bg-[#09090B] text-[#10B981]'
                              : 'border-zinc-800 bg-[#111114] text-zinc-400 group-hover:text-zinc-200'
                          }`}
                        >
                          {drop.radarBlip.label}
                        </span>

                        <span className="relative flex h-3.5 w-3.5 items-center justify-center">
                          <span
                            className={`animate-pulse-ring absolute inset-0 rounded-full ${
                              isActive ? 'bg-[#10B981]' : 'bg-[#F59E0B]'
                            }`}
                          />
                          <span
                            className={`relative h-2.5 w-2.5 rounded-full border border-white/80 ${
                              isActive
                                ? 'bg-[#10B981] shadow-[0_0_12px_#10B981]'
                                : 'bg-[#F59E0B] shadow-[0_0_10px_#F59E0B]'
                            }`}
                          />
                        </span>

                        <span
                          className={`h-5 w-[1.5px] ${
                            isActive
                              ? 'bg-gradient-to-b from-[#10B981] to-transparent'
                              : 'bg-gradient-to-b from-[#F59E0B]/80 to-transparent'
                          }`}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom 1px hairline telemetry strip */}
      <div className="mt-2 flex items-center justify-between border-t border-zinc-800 px-3 py-2 font-mono text-[11px]">
        <div className="flex min-w-0 items-center gap-1.5 text-zinc-400">
          <img
            src="/assets/icons/akamai.svg"
            alt=""
            className="h-3.5 w-3.5 shrink-0 opacity-90"
          />
          <span className="truncate">{activeDrop.tlsProfile}</span>
        </div>
        <div className="tnum flex shrink-0 items-center gap-2">
          <span className="font-medium text-[#10B981]">200 OK</span>
          <span className="text-zinc-600">·</span>
          <span className="text-zinc-400">{activeDrop.latencyMs}ms</span>
        </div>
      </div>
    </article>
  );
};
