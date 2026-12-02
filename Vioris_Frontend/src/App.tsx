import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BellRing,
  Flame,
  HelpCircle,
  Layers,
  MapPin,
  VolumeX,
  Wallet,
  Zap,
} from 'lucide-react';
import { FairMeetMapTab } from './components/FairMeetMapTab';
import { LiveDropFeedTab } from './components/LiveDropFeedTab';
import { OnboardingModal } from './components/OnboardingModal';
import { SmartQueueTab } from './components/SmartQueueTab';
import { WalletVipTab } from './components/WalletVipTab';
import { C2C_LISTINGS } from './data/c2cListings';
import { CATALOG_50_SKUS } from './data/catalogSkus';
import { VERIFIED_SAFE_HUBS } from './data/safeExchangeHubs';
import {
  bookFairMeetWithEscrowApi,
  fetchC2CListings,
  fetchLiveDropFeed,
  fetchPartnerVenues,
  fetchWalletProfile,
} from './services/viorisApi';
import type {
  C2CListing,
  DropCatalogItem,
  EscrowTransactionEntry,
  FairMeetCalculation,
  FriendParticipant,
  QueuedSlotEntry,
  RegionCode,
  SafeExchangeHub,
  TabId,
  WalletProfile,
} from './types/vioris';
import { startDropAlarmSiren, stopDropAlarmSiren } from './utils/alarmSiren';
import { REGIONS } from './utils/currency';
import { triggerCheckoutImpact, triggerLightTap } from './utils/haptics';

const REGION_ORDER: RegionCode[] = ['US', 'UK', 'VN'];

const INITIAL_ESCROW_HISTORY: EscrowTransactionEntry[] = [
  {
    id: 'tx-init-1',
    type: 'TOPUP',
    amount: 500,
    balanceAfter: 500,
    currency: 'VND',
    amountFiat: 500000,
    description: 'Khởi tạo ví VIP Collector (No-Win No-Fee Protected)',
    createdAt: new Date(Date.now() - 3600_000 * 5).toISOString(),
  },
  {
    id: 'tx-init-2',
    type: 'STAKE_QUEUE',
    amount: -50,
    balanceAfter: 450,
    currency: 'VND',
    description: 'Smart Queue Priority Slot · PM-675-MAC-SEC (Rank #2)',
    createdAt: new Date(Date.now() - 3600_000 * 2).toISOString(),
  },
  {
    id: 'tx-init-3',
    type: 'REFUND',
    amount: 50,
    balanceAfter: 500,
    currency: 'VND',
    description: 'Hoàn cọc 100% No-Win No-Fee (Restock cycle #14 missed)',
    createdAt: new Date(Date.now() - 3600_000).toISOString(),
  },
];

const INITIAL_QUEUED_SLOT: QueuedSlotEntry = {
  skuId: 'sku-3',
  skuCode: 'PM-675-MAC-SEC',
  nameVi: 'THE MONSTERS - Exciting Macaron Chestnut Cocoa (Secret V1, 1/72)',
  nameEn: 'THE MONSTERS - Exciting Macaron Chestnut Cocoa (Secret V1, 1/72)',
  stockLabel: 2,
  profitVnd: 1882000,
  imageUrl: '/images/labubu-macaron.jpg',
  rank: 2,
  stakedCredits: 50,
  status: 'TRACKING',
  capturedCartUrl: null,
  joinedAtIso: new Date().toISOString(),
};

const RegionFlag: React.FC<{ code: RegionCode }> = ({ code }) => {
  if (code === 'US') {
    return (
      <svg width="14" height="9" viewBox="0 0 15 10" className="shrink-0 rounded-[2px]" aria-hidden="true">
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
      <svg width="14" height="9" viewBox="0 0 15 10" className="shrink-0 rounded-[2px]" aria-hidden="true">
        <rect width="15" height="10" fill="#1E3A8A" />
        <path d="M0 0L15 10M15 0L0 10" stroke="#F4F4F5" strokeWidth="1.6" />
        <path d="M7.5 0V10M0 5H15" stroke="#F4F4F5" strokeWidth="2.8" />
        <path d="M7.5 0V10M0 5H15" stroke="#DC2626" strokeWidth="1.5" />
      </svg>
    );
  }
  return (
    <svg width="14" height="9" viewBox="0 0 15 10" className="shrink-0 rounded-[2px]" aria-hidden="true">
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

  // Backend-hydrated + snapshot fallback datasets
  const [drops, setDrops] = useState<DropCatalogItem[]>(CATALOG_50_SKUS);
  const [feedSource, setFeedSource] = useState<'VIORIS_BACKEND' | 'LOCAL_SNAPSHOT'>('LOCAL_SNAPSHOT');
  const [hubs, setHubs] = useState<SafeExchangeHub[]>(VERIFIED_SAFE_HUBS);
  const [c2cListings, setC2cListings] = useState<C2CListing[]>(C2C_LISTINGS);
  const [discoveredIds, setDiscoveredIds] = useState<{ vipUserId?: string; memberUserId?: string }>({});

  // Auto-Track Smart Queue state (Tab 1 -> Tab 2)
  const [queuedSlots, setQueuedSlots] = useState<QueuedSlotEntry[]>([INITIAL_QUEUED_SLOT]);
  const [activeSlotSkuId, setActiveSlotSkuId] = useState<string>(INITIAL_QUEUED_SLOT.skuId);

  // Wallet, VIP Pass & Escrow Ledger state (Tab 3 <-> Tab 4)
  const [walletProfile, setWalletProfile] = useState<WalletProfile>({
    userId: 'local-vip',
    fullName: 'Minh Quân (VIP Collector)',
    email: 'vip.hunter@vioris.io',
    tier: 'VIP',
    credits: 500,
    source: 'LOCAL_SNAPSHOT',
    transactions: INITIAL_ESCROW_HISTORY,
  });
  const [transactions, setTransactions] = useState<EscrowTransactionEntry[]>(INITIAL_ESCROW_HISTORY);
  const [requestedC2cIds, setRequestedC2cIds] = useState<string[]>([]);

  // Modals & 2 AM Alarm Siren state
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(
    () => window.localStorage.getItem('vioris_onboarding_done') !== '1'
  );
  const [alarm2AmOpen, setAlarm2AmOpen] = useState<boolean>(false);

  // Sync language & region preference
  useEffect(() => {
    const targetLang = REGIONS[region].language;
    if (i18n.language !== targetLang) {
      void i18n.changeLanguage(targetLang);
    }
    document.documentElement.lang = targetLang;
    window.localStorage.setItem('vioris_region', region);
  }, [region, i18n]);

  // Hydrate real APIs from Quân's Vioris_Backend on mount (seamless fallback offline)
  useEffect(() => {
    let active = true;
    const hydrateFromBackend = async () => {
      const [feedRes, hubsRes, tradesRes] = await Promise.all([
        fetchLiveDropFeed(region),
        fetchPartnerVenues(),
        fetchC2CListings(REGIONS[region].currency),
      ]);
      if (!active) return;

      setDrops(feedRes.items);
      setFeedSource(feedRes.source);
      setDiscoveredIds(feedRes.discoveredUserIds);
      setHubs(hubsRes.hubs);
      setC2cListings(tradesRes.listings);

      if (feedRes.discoveredUserIds.vipUserId) {
        const remoteWallet = await fetchWalletProfile(feedRes.discoveredUserIds.vipUserId);
        if (active && remoteWallet) {
          setWalletProfile(remoteWallet);
          if (remoteWallet.transactions.length > 0) {
            setTransactions(remoteWallet.transactions);
          }
        }
      }
    };
    void hydrateFromBackend();
    return () => {
      active = false;
    };
  }, []);

  // Re-fetch C2C display currency breakdown when region switches (if backend online)
  useEffect(() => {
    let active = true;
    void fetchC2CListings(REGIONS[region].currency).then((res) => {
      if (active && res.source === 'VIORIS_BACKEND') {
        setC2cListings(res.listings);
      }
    });
    return () => {
      active = false;
    };
  }, [region]);

  useEffect(() => {
    return () => {
      stopDropAlarmSiren();
    };
  }, []);

  const navTabs: Array<{
    id: TabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'radar', label: t('app.tabs.radar'), icon: Flame },
    { id: 'queue', label: t('app.tabs.queue'), icon: Layers },
    { id: 'fairmeet', label: t('app.tabs.fairmeet'), icon: MapPin },
    { id: 'wallet', label: t('app.tabs.wallet'), icon: Wallet },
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

  const handleReserveAutoTrackSlot = (item: DropCatalogItem): QueuedSlotEntry => {
    const existing = queuedSlots.find((s) => s.skuId === item.id);
    if (existing) {
      setActiveSlotSkuId(existing.skuId);
      return existing;
    }
    const newEntry: QueuedSlotEntry = {
      skuId: item.id,
      skuCode: item.skuCode,
      nameVi: item.nameVi,
      nameEn: item.nameEn,
      stockLabel: item.stockLabel,
      profitVnd: item.profitVnd,
      imageUrl: item.imageUrl,
      rank: 2,
      stakedCredits: 50,
      status: item.capturedCartUrl ? 'CART_CAPTURED' : 'TRACKING',
      capturedCartUrl: item.capturedCartUrl ?? null,
      joinedAtIso: new Date().toISOString(),
    };
    setQueuedSlots((prev) => [newEntry, ...prev]);
    setActiveSlotSkuId(newEntry.skuId);
    return newEntry;
  };

  const handleSimulateCartCapture = (skuId: string) => {
    setQueuedSlots((prev) =>
      prev.map((slot) =>
        slot.skuId === skuId
          ? {
              ...slot,
              rank: 1,
              status: 'CART_CAPTURED',
              capturedCartUrl: `#cart-locked-${slot.skuCode}`,
            }
          : slot
      )
    );
  };

  const handleCompleteCapturedCart = (skuId: string, creditCost: number): boolean => {
    if (walletProfile.credits < creditCost) return false;
    const slot = queuedSlots.find((s) => s.skuId === skuId);
    const nextBalance = Math.max(0, walletProfile.credits - creditCost);
    setWalletProfile((prev) => ({ ...prev, credits: nextBalance }));
    setTransactions((prev) => [
      {
        id: `tx-cart-${Date.now()}`,
        type: 'STAKE_QUEUE',
        amount: -creditCost,
        balanceAfter: nextBalance,
        currency: REGIONS[region].currency,
        description: `Direct Cart Checkout (${slot?.skuCode || skuId})`,
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
    return true;
  };

  const handleRequestFairMeetEscrow = async (
    listing: C2CListing,
    hub: SafeExchangeHub,
    participants: FriendParticipant[]
  ): Promise<{ ok: boolean; fairMeet?: FairMeetCalculation }> => {
    if (requestedC2cIds.includes(listing.id) || walletProfile.credits < 30) {
      return { ok: false };
    }

    const bookingRes = await bookFairMeetWithEscrowApi({
      listing,
      friends: participants,
      hub,
      buyerId: discoveredIds.vipUserId,
      altBuyerId: discoveredIds.memberUserId,
    });

    const nextBalance =
      bookingRes.buyerNewBalance !== undefined
        ? bookingRes.buyerNewBalance
        : Math.max(0, walletProfile.credits - 30);

    setWalletProfile((prev) => ({
      ...prev,
      credits: nextBalance,
      source: bookingRes.fromBackend ? 'VIORIS_BACKEND' : prev.source,
    }));
    setRequestedC2cIds((prev) => [...prev, listing.id]);
    setTransactions((prev) => [
      {
        id: bookingRes.bookingId || `tx-escrow-${Date.now()}`,
        type: 'MEETUP_ESCROW_LOCK',
        amount: -30,
        balanceAfter: nextBalance,
        currency: 'VND',
        description: `Escrow Fair-Meet · ${listing.skuCode} @ ${hub.name}`,
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);

    return { ok: true, fairMeet: bookingRes.fairMeet };
  };

  const handleAddCredits = (
    credits: number,
    method: 'PAYOS_TOPUP' | 'STRIPE_TOPUP',
    amountFiat: number,
    currency: 'VND' | 'USD' | 'GBP',
    orderRef?: string
  ) => {
    const nextBalance = walletProfile.credits + credits;
    setWalletProfile((prev) => ({ ...prev, credits: nextBalance }));
    setTransactions((prev) => [
      {
        id: `tx-topup-${Date.now()}`,
        type: method,
        amount: credits,
        balanceAfter: nextBalance,
        currency,
        amountFiat,
        description:
          method === 'PAYOS_TOPUP'
            ? `Nạp ${credits} CR qua PayOS VietQR (#${orderRef || 'QR'})`
            : `Top up ${credits} CR via Stripe (${currency} ${amountFiat.toFixed(2)})`,
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
  };

  const handleActivateVip = (): boolean => {
    if (walletProfile.credits < 100) return false;
    const nextBalance = walletProfile.credits - 100;
    setWalletProfile((prev) => ({ ...prev, tier: 'VIP', credits: nextBalance }));
    setTransactions((prev) => [
      {
        id: `tx-vip-${Date.now()}`,
        type: 'FAIR_MEET_BOOST' as EscrowTransactionEntry['type'],
        amount: -100,
        balanceAfter: nextBalance,
        currency: REGIONS[region].currency,
        description: 'Kích hoạt Vioris VIP Pass (2 AM Siren + Priority #2)',
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
    return true;
  };

  const handleTrigger2AmAlarm = () => {
    void triggerCheckoutImpact();
    startDropAlarmSiren();
    setAlarm2AmOpen(true);
  };

  const handleStop2AmAlarm = (jumpToFeed = false) => {
    stopDropAlarmSiren();
    setAlarm2AmOpen(false);
    if (jumpToFeed) {
      setActiveTab('radar');
    }
  };

  return (
    <div className="flex h-[100dvh] w-full justify-center bg-[#060608] text-[#F4F4F5]">
      <div className="relative flex h-[100dvh] w-full max-w-[440px] flex-col overflow-hidden bg-[#09090B] sm:border-x sm:border-zinc-800">
        {/* Top Bar with Region & Currency Switcher [US $ | UK £ | VN ₫] + Live Credits Pill + Onboarding Trigger */}
        <header className="pt-safe shrink-0 border-b border-zinc-800 bg-[#09090B] px-2.5 py-2">
          <a className="skip-link" href="#top">
            Skip to content
          </a>
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <svg
                width="22"
                height="22"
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
              <h1 className="m-0 font-display text-[15px] font-bold leading-none tracking-[-0.03em] text-[#F4F4F5]">
                {t('app.brand')}
              </h1>
            </div>

            {/* Region & i18n Switcher: [US · $] | [UK · £] | [VN · ₫] */}
            <div
              role="group"
              aria-label="Region and Currency"
              className="flex shrink-0 items-center rounded-[9px] border border-zinc-800 bg-[#111114] p-0.5 font-mono text-[10px]"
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
                    className={`flex min-h-[26px] items-center gap-1 rounded-[6px] px-1.5 font-semibold transition ${
                      active
                        ? 'bg-[#F59E0B] text-[#09090B]'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <RegionFlag code={code} />
                    <span>
                      {cfg.label}·{cfg.symbol}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => handleTabChange('wallet')}
                aria-label="Open Wallet"
                className="tnum flex min-h-[28px] items-center rounded-[7px] border border-zinc-800 bg-[#111114] px-2 py-1 font-mono text-[10px] font-bold text-[#10B981] hover:border-[#10B981]"
              >
                {t('app.credits', { count: walletProfile.credits })}
              </button>
              <button
                type="button"
                onClick={() => {
                  void triggerLightTap();
                  setOnboardingOpen(true);
                }}
                aria-label={t('app.helpAria')}
                className="flex h-7 w-7 items-center justify-center rounded-[7px] border border-zinc-800 bg-[#111114] text-zinc-400 hover:border-[#F59E0B] hover:text-[#F59E0B]"
              >
                <HelpCircle className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </header>

        {/* Active Tab Viewport */}
        <main id="top" className="relative min-h-0 flex-1 overflow-hidden">
          {activeTab === 'radar' && (
            <LiveDropFeedTab
              region={region}
              drops={drops}
              feedSource={feedSource}
              queuedSlots={queuedSlots}
              onReserveAutoTrackSlot={handleReserveAutoTrackSlot}
              onGoToSmartQueue={(skuId) => {
                setActiveSlotSkuId(skuId);
                setActiveTab('queue');
              }}
            />
          )}
          {activeTab === 'queue' && (
            <SmartQueueTab
              onNavigateTab={handleTabChange}
              queuedSlots={queuedSlots}
              activeSlotSkuId={activeSlotSkuId}
              walletCredits={walletProfile.credits}
              onSelectSlot={setActiveSlotSkuId}
              onSimulateCartCapture={handleSimulateCartCapture}
              onCompleteCapturedCart={handleCompleteCapturedCart}
            />
          )}
          {activeTab === 'fairmeet' && (
            <FairMeetMapTab
              region={region}
              hubs={hubs}
              listings={c2cListings}
              walletCredits={walletProfile.credits}
              requestedC2cIds={requestedC2cIds}
              onRequestFairMeetEscrow={handleRequestFairMeetEscrow}
            />
          )}
          {activeTab === 'wallet' && (
            <WalletVipTab
              region={region}
              wallet={walletProfile}
              transactions={transactions}
              onAddCredits={handleAddCredits}
              onActivateVip={handleActivateVip}
              onTrigger2AmAlarm={handleTrigger2AmAlarm}
            />
          )}
        </main>

        {/* Bottom Tab Navigation (4 Tabs) */}
        <nav
          aria-label="Primary Navigation"
          className="pb-safe relative shrink-0 border-t border-zinc-800 bg-[#09090B]"
        >
          <div role="tablist" className="v-grid-4 relative">
            <span
              aria-hidden="true"
              style={{
                transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
              }}
              className="pointer-events-none absolute left-0 top-0 h-[2px] w-1/4 px-4 transition-transform duration-[240ms] ease-[cubic-bezier(0.65,0,0.35,1)]"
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
                  className={`flex min-h-[52px] flex-col items-center justify-center gap-1 px-1 py-1.5 transition-colors ${
                    isActive
                      ? 'text-[#F4F4F5]'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  <Icon
                    className={`h-[17px] w-[17px] ${
                      isActive ? 'text-[#F59E0B]' : 'text-current'
                    }`}
                  />
                  <span className="truncate font-sans text-[10.5px] font-medium leading-none">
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

        {/* 02:00 AM Drop Alarm Siren Modal */}
        {alarm2AmOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('wallet.alarmOverlayTitle')}
            className="absolute inset-0 z-50 flex items-center justify-center bg-rose-950/85 p-4 backdrop-blur-md"
          >
            <div className="w-full overflow-hidden rounded-[22px] border-2 border-rose-500 bg-[#09090B] p-5 text-center shadow-[0_0_50px_rgba(244,63,94,0.65)]">
              <div className="mx-auto flex h-16 w-16 animate-bounce items-center justify-center rounded-full border-2 border-rose-400 bg-rose-500/20 text-rose-400">
                <BellRing className="h-8 w-8" />
              </div>

              <p className="mt-4 font-mono text-[11px] font-bold tracking-widest text-rose-400">
                {t('wallet.alarmOverlayEyebrow')}
              </p>

              <h2 className="mt-1.5 font-display text-[20px] font-bold text-[#F4F4F5]">
                {t('wallet.alarmOverlayTitle')}
              </h2>

              <p className="mt-2 font-sans text-[13px] leading-relaxed text-zinc-300">
                {t('wallet.alarmOverlayBody')}
              </p>

              <div className="mt-5 space-y-2">
                <button
                  type="button"
                  onClick={() => handleStop2AmAlarm(true)}
                  className="btn btn--primary flex h-11 w-full items-center justify-center gap-2 rounded-[12px] border border-[#FBBF24] bg-[#F59E0B] font-display text-[13px] font-bold text-[#09090B]"
                >
                  <Zap className="h-4 w-4 fill-[#09090B]" />
                  <span>{t('wallet.alarmStopBtn')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleStop2AmAlarm(false)}
                  className="btn btn--secondary flex h-10 w-full items-center justify-center gap-1.5 rounded-[11px] border-zinc-800 bg-[#18181C] font-sans text-[12px] text-zinc-300"
                >
                  <VolumeX className="h-4 w-4" />
                  <span>{t('wallet.alarmDismissBtn')}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
