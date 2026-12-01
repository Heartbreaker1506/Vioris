import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Flame, HelpCircle, Layers, MapPin } from 'lucide-react';
import { FairMeetMapTab } from './components/FairMeetMapTab';
import { LiveDropFeedTab } from './components/LiveDropFeedTab';
import { OnboardingModal } from './components/OnboardingModal';
import { SmartQueueTab } from './components/SmartQueueTab';
import type { C2CListing, DropCatalogItem, RegionCode, TabId } from './types/vioris';
import { REGIONS } from './utils/currency';
import { triggerLightTap } from './utils/haptics';

const REGION_ORDER: RegionCode[] = ['US', 'UK', 'VN'];

const RegionFlag: React.FC<{ code: RegionCode }> = ({ code }) => {
  if (code === 'US') {
    return (
      <svg width="15" height="10" viewBox="0 0 15 10" className="shrink-0 rounded-[2px]" aria-hidden="true">
        <rect width="15" height="10" fill="#B91C1C" />
        <rect y="2" width="15" height="1.5" fill="#F4F4F5" />
        <rect y="5" width="15" height="1.5" fill="#F4F4F5" />
        <rect y="8" width="15" height="1.5" fill="#F4F4F5" />
        <rect width="7" height="5.5" fill="#1D4ED8" />
      </svg>
    );
  }
  if (code === 'UK') {
    return (
      <svg width="15" height="10" viewBox="0 0 15 10" className="shrink-0 rounded-[2px]" aria-hidden="true">
        <rect width="15" height="10" fill="#1E3A8A" />
        <path d="M0 0L15 10M15 0L0 10" stroke="#F4F4F5" strokeWidth="1.6" />
        <path d="M7.5 0V10M0 5H15" stroke="#F4F4F5" strokeWidth="2.8" />
        <path d="M7.5 0V10M0 5H15" stroke="#DC2626" strokeWidth="1.5" />
      </svg>
    );
  }
  return (
    <svg width="15" height="10" viewBox="0 0 15 10" className="shrink-0 rounded-[2px]" aria-hidden="true">
      <rect width="15" height="10" fill="#DC2626" />
      <polygon
        points="7.5,2 8.3,4.2 10.6,4.2 8.7,5.5 9.4,7.7 7.5,6.4 5.6,7.7 6.3,5.5 4.4,4.2 6.7,4.2"
        fill="#FACC15"
      />
    </svg>
  );
};

export function App() {
  const { t, i18n } = useTranslation();

  const [activeTab, setActiveTab] = useState<TabId>('radar');
  const [region, setRegion] = useState<RegionCode>(() => {
    const saved = window.localStorage.getItem('vioris_region') as RegionCode | null;
    return saved === 'UK' || saved === 'VN' ? saved : 'US';
  });
  const [walletCredits, setWalletCredits] = useState<number>(500);
  const [queuedSkuIds, setQueuedSkuIds] = useState<string[]>(['sku-3']);
  const [activeQueuedItem, setActiveQueuedItem] = useState<DropCatalogItem | null>(null);
  const [requestedC2cIds, setRequestedC2cIds] = useState<string[]>([]);
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(
    () => window.localStorage.getItem('vioris_onboarding_done') !== '1'
  );

  useEffect(() => {
    const targetLang = REGIONS[region].language;
    if (i18n.language !== targetLang) {
      void i18n.changeLanguage(targetLang);
    }
    document.documentElement.lang = targetLang;
    window.localStorage.setItem('vioris_region', region);
  }, [region, i18n]);

  const navTabs: Array<{
    id: TabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'radar', label: t('app.tabs.radar'), icon: Flame },
    { id: 'queue', label: t('app.tabs.queue'), icon: Layers },
    { id: 'fairmeet', label: t('app.tabs.fairmeet'), icon: MapPin },
  ];

  const activeIndex = navTabs.findIndex((tab) => tab.id === activeTab);

  const handleTabChange = (tab: TabId) => {
    if (tab === activeTab) return;
    void triggerLightTap();
    setActiveTab(tab);
  };

  const handleRegionChange = (next: RegionCode) => {
    if (next === region) return;
    void triggerLightTap();
    setRegion(next);
  };

  const handleJoinQueue = (item: DropCatalogItem) => {
    setQueuedSkuIds((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]));
    setActiveQueuedItem(item);
    setActiveTab('queue');
  };

  const handleRequestFairMeetEscrow = (listing: C2CListing): boolean => {
    if (requestedC2cIds.includes(listing.id) || walletCredits < 30) {
      return false;
    }
    setWalletCredits((c) => Math.max(0, c - 30));
    setRequestedC2cIds((prev) => [...prev, listing.id]);
    return true;
  };

  return (
    <div className="flex h-[100dvh] w-full justify-center bg-[#060608] text-[#F4F4F5]">
      <div className="relative flex h-[100dvh] w-full max-w-[440px] flex-col overflow-hidden bg-[#09090B] sm:border-x sm:border-zinc-800">
        {/* Top Bar with Region & Currency Switcher [US $ | UK £ | VN ₫] + Onboarding Trigger */}
        <header className="pt-safe shrink-0 border-b border-zinc-800 bg-[#09090B] px-3 py-2.5">
          <a className="skip-link" href="#top">
            Skip to content
          </a>
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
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
              <div className="min-w-0">
                <h1 className="m-0 font-display text-[16px] font-bold leading-none tracking-[-0.03em] text-[#F4F4F5]">
                  {t('app.brand')}
                </h1>
              </div>
            </div>

            {/* Region & i18n Switcher: [US · $] | [UK · £] | [VN · ₫] */}
            <div
              role="group"
              aria-label="Region and Currency"
              className="flex shrink-0 items-center rounded-[10px] border border-zinc-800 bg-[#111114] p-0.5 font-mono text-[10.5px]"
            >
              {REGION_ORDER.map((code) => {
                const cfg = REGIONS[code];
                const active = region === code;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => handleRegionChange(code)}
                    aria-pressed={active}
                    className={`flex min-h-[28px] items-center gap-1 rounded-[7px] px-2 font-semibold transition ${
                      active
                        ? 'bg-[#F59E0B] text-[#09090B]'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <RegionFlag code={code} />
                    <span>
                      {cfg.label} · {cfg.symbol}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <span className="tnum hidden rounded-[8px] border border-zinc-800 bg-[#111114] px-2 py-1 font-mono text-[10.5px] font-semibold text-[#10B981] sm:inline-block">
                {t('app.credits', { count: walletCredits })}
              </span>
              <button
                type="button"
                onClick={() => {
                  void triggerLightTap();
                  setOnboardingOpen(true);
                }}
                aria-label={t('app.helpAria')}
                className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-zinc-800 bg-[#111114] text-zinc-400 hover:border-[#F59E0B] hover:text-[#F59E0B]"
              >
                <HelpCircle className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Active Tab Viewport */}
        <main id="top" className="relative min-h-0 flex-1 overflow-hidden">
          {activeTab === 'radar' && (
            <LiveDropFeedTab
              region={region}
              queuedSkuIds={queuedSkuIds}
              onJoinQueue={handleJoinQueue}
            />
          )}
          {activeTab === 'queue' && (
            <SmartQueueTab
              onNavigateTab={handleTabChange}
              activeQueuedItem={activeQueuedItem}
            />
          )}
          {activeTab === 'fairmeet' && (
            <FairMeetMapTab
              region={region}
              walletCredits={walletCredits}
              requestedC2cIds={requestedC2cIds}
              onRequestFairMeetEscrow={handleRequestFairMeetEscrow}
            />
          )}
        </main>

        {/* Bottom Tab Navigation */}
        <nav
          aria-label="Primary Navigation"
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

            {navTabs.map((tab) => {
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

        {/* 3-Step First-Time Onboarding Modal */}
        <OnboardingModal
          open={onboardingOpen}
          onClose={() => setOnboardingOpen(false)}
        />
      </div>
    </div>
  );
}

export default App;
