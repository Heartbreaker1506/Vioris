import React, { useState } from 'react';
import { Layers, MapPin, Radar } from 'lucide-react';
import { FairMeetMapTab } from './components/FairMeetMapTab';
import { LiveRadarTab } from './components/LiveRadarTab';
import { SmartQueueTab } from './components/SmartQueueTab';
import type { TabId } from './types/vioris';
import { triggerLightTap } from './utils/haptics';

interface NavTab {
  id: TabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_TABS: NavTab[] = [
  { id: 'radar', label: 'Live Radar', icon: Radar },
  { id: 'queue', label: 'Smart Queue', icon: Layers },
  { id: 'fairmeet', label: 'Fair-Meet', icon: MapPin },
];

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('radar');

  const activeIndex = NAV_TABS.findIndex((t) => t.id === activeTab);

  const handleTabChange = (tab: TabId) => {
    if (tab === activeTab) return;
    void triggerLightTap();
    setActiveTab(tab);
  };

  return (
    <div className="flex h-[100dvh] w-full justify-center bg-[#060608] text-[#F4F4F5]">
      {/* Mobile Capacitor Shell */}
      <div className="relative flex h-[100dvh] w-full max-w-[440px] flex-col overflow-hidden bg-[#09090B] sm:border-x sm:border-zinc-800">
        {/* Opaque Top Bar with 1px hairline bottom border (taste-skill system.md) */}
        <header className="pt-safe shrink-0 border-b border-zinc-800 bg-[#09090B] px-4 py-3">
          <a className="skip-link" href="#top">
            Chuyển đến nội dung
          </a>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
                className="shrink-0"
              >
                <rect
                  x="0.75"
                  y="0.75"
                  width="22.5"
                  height="22.5"
                  rx="6"
                  fill="#111114"
                  stroke="#27272A"
                  strokeWidth="1.5"
                />
                <path
                  d="M7 7.5L12 17L17 7.5"
                  stroke="#F59E0B"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="12" cy="8.5" r="1.5" fill="#10B981" />
              </svg>
              <div className="flex items-baseline gap-2">
                <h1 className="m-0 font-display text-[17px] font-semibold tracking-[-0.03em] text-[#F4F4F5]">
                  Vioris
                </h1>
                <span className="font-mono text-[11px] text-zinc-500">
                  Arbitrage &amp; Fair-Meet
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 font-mono text-[11px] text-zinc-400">
              <img
                src="/assets/icons/capacitorjs.svg"
                alt=""
                className="h-3.5 w-3.5 shrink-0"
              />
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
              <span>TLS 200</span>
            </div>
          </div>
        </header>

        {/* Active Tab Viewport */}
        <main id="top" className="relative min-h-0 flex-1 overflow-hidden">
          {activeTab === 'radar' && <LiveRadarTab />}
          {activeTab === 'queue' && <SmartQueueTab onNavigateTab={handleTabChange} />}
          {activeTab === 'fairmeet' && <FairMeetMapTab />}
        </main>

        {/* Opaque Bottom Tab Navigation with taste-skill sliding indicator */}
        <nav
          aria-label="Điều hướng chính"
          className="pb-safe relative shrink-0 border-t border-zinc-800 bg-[#09090B]"
        >
          <div role="tablist" className="v-grid-3 relative">
            <span
              aria-hidden="true"
              style={{
                transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
              }}
              className="pointer-events-none absolute left-0 top-0 h-[2px] w-1/3 px-6 transition-transform duration-[240ms] ease-[cubic-bezier(0.65,0,0.35,1)]"
            >
              <span className="block h-full w-full rounded-full bg-[#F59E0B]" />
            </span>

            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={isActive}
                  type="button"
                  onClick={() => handleTabChange(tab.id)}
                  className={`flex min-h-[52px] flex-col items-center justify-center gap-1 px-2 py-1.5 transition-colors ${
                    isActive
                      ? 'text-[#F4F4F5]'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  <Icon
                    className={`h-[18px] w-[18px] ${
                      isActive ? 'text-[#F59E0B]' : 'text-current'
                    }`}
                  />
                  <span className="font-sans text-[11px] font-medium leading-none">
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}

export default App;
