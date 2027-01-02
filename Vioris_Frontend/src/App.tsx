import React, { Suspense, lazy, useEffect, useState } from 'react';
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
import { AuthScreen } from './components/AuthScreen';
import { LiveDropFeedTab } from './components/LiveDropFeedTab';
import { OnboardingModal } from './components/OnboardingModal';
import { SmartQueueTab } from './components/SmartQueueTab';
import { WalletVipTab } from './components/WalletVipTab';
import { C2C_LISTINGS } from './data/c2cListings';
import { CATALOG_50_SKUS } from './data/catalogSkus';
import { VERIFIED_SAFE_HUBS } from './data/safeExchangeHubs';
import {
  bookFairMeetWithEscrowApi,
  cancelSmartQueueApi,
  confirmMeetupBookingApi,
  createC2CListingApi,
  demoLoginApi,
  fetchC2CListings,
  fetchLiveDropFeed,
  fetchMeApi,
  fetchPartnerVenues,
  fetchUserMeetupBookingsApi,
  fetchUserSmartQueuesApi,
  fetchWalletProfile,
  joinSmartQueueApi,
  logoutUserApi,
  payCapturedCartApi,
  pingKeepWarmApi,
  reportMeetupNoShowApi,
  scanAllConcertsApi,
  subscribeRealtimeMonitor,
  wakeServerWithRetryApi,
  type AuthSessionResponse,
  type RealtimeDropEvent,
} from './services/viorisApi';

const FairMeetMapTab = lazy(() =>
  import('./components/FairMeetMapTab').then((m) => ({ default: m.FairMeetMapTab }))
);
import type {
  C2CListing,
  CreateTradePayload,
  DemoPreset,
  DropCatalogItem,
  EscrowTransactionEntry,
  FairMeetCalculation,
  MeetupBookingRecord,
  QueuedSlotEntry,
  RegionCode,
  SafeExchangeHub,
  ServerWakeState,
  TabId,
  TopupPackageId,
  WalletProfile,
} from './types/vioris';
import { startDropAlarmSiren, stopDropAlarmSiren } from './utils/alarmSiren';
import { REGIONS } from './utils/currency';
import { triggerCheckoutImpact, triggerLightTap } from './utils/haptics';

const OFFLINE_DEMO_SESSION_KEY = 'vioris_active_demo_preset';
const USER_STATE_PREFIX = 'vioris_user_state_v1:';

interface PersistedUserState {
  queuedSlots: QueuedSlotEntry[];
  paidSkuIds: string[];
  bookings: MeetupBookingRecord[];
  requestedC2cIds: string[];
  offlineCredits?: number;
  offlineTransactions?: EscrowTransactionEntry[];
}

function readPersistedUserState(userId: string): PersistedUserState | null {
  try {
    const raw = window.localStorage.getItem(`${USER_STATE_PREFIX}${userId}`);
    if (!raw) return null;
    return JSON.parse(raw) as PersistedUserState;
  } catch {
    return null;
  }
}

function writePersistedUserState(userId: string, data: PersistedUserState): void {
  try {
    window.localStorage.setItem(`${USER_STATE_PREFIX}${userId}`, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

const REGION_ORDER: RegionCode[] = ['US', 'UK', 'VN'];

const INITIAL_ESCROW_HISTORY: EscrowTransactionEntry[] = [
  {
    id: 'tx-init-1',
    type: 'TOPUP',
    amount: 500,
    balanceAfter: 500,
    currency: 'VND',
    amountFiat: 500000,
    description: 'Khởi tạo ví Collector (500 Credits · Sẵn sàng đặt Slot & Escrow)',
    createdAt: new Date(Date.now() - 3600_000 * 3).toISOString(),
  },
];

const OFFLINE_DEMO_PROFILES: Record<
  DemoPreset,
  { fullName: string; email: string; tier: 'FREE' | 'VIP' | 'PRO'; credits: number; region: RegionCode }
> = {
  BUYER_VN: {
    fullName: 'Minh Quân (VIP Collector)',
    email: 'vip.hunter@vioris.io',
    tier: 'VIP',
    credits: 500,
    region: 'VN',
  },
  SELLER_VN: {
    fullName: 'Thảo Vy (Top Seller · Q3)',
    email: 'thaovy.seller@vioris.io',
    tier: 'PRO',
    credits: 320,
    region: 'VN',
  },
  BUYER_US: {
    fullName: 'Alex Chen (NYC Dropper)',
    email: 'alex.us@vioris.io',
    tier: 'VIP',
    credits: 450,
    region: 'US',
  },
  SELLER_UK: {
    fullName: 'Oliver Wright (Soho UK)',
    email: 'oliver.uk@vioris.io',
    tier: 'VIP',
    credits: 420,
    region: 'UK',
  },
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

  const [activeTab, setActiveTab] = useState<TabId>(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('tab') === 'wallet' || q.has('stripe') || q.has('payos')) {
      return 'wallet';
    }
    return 'radar';
  });
  const [region, setRegion] = useState<RegionCode>(() => {
    const saved = window.localStorage.getItem('vioris_region') as RegionCode | null;
    return saved === 'UK' || saved === 'VN' ? saved : 'US';
  });

  // Backend-hydrated + snapshot fallback datasets
  const [drops, setDrops] = useState<DropCatalogItem[]>(CATALOG_50_SKUS);
  const [feedSource, setFeedSource] = useState<'VIORIS_BACKEND' | 'LOCAL_SNAPSHOT'>('LOCAL_SNAPSHOT');
  const [isScanningConcerts, setIsScanningConcerts] = useState<boolean>(false);
  const [hubs, setHubs] = useState<SafeExchangeHub[]>(VERIFIED_SAFE_HUBS);
  const [c2cListings, setC2cListings] = useState<C2CListing[]>(C2C_LISTINGS);
  const [activeDemoPreset, setActiveDemoPreset] = useState<DemoPreset>('BUYER_VN');

  // Auto-Track Smart Queue state (Tab 1 -> Tab 2, synced with Wallet Credits)
  const [queuedSlots, setQueuedSlots] = useState<QueuedSlotEntry[]>([]);
  const [activeSlotSkuId, setActiveSlotSkuId] = useState<string>('');
  const [paidSkuIds, setPaidSkuIds] = useState<string[]>([]);

  // Wallet, VIP Pass & Escrow Ledger state (Tab 1/2/3 <-> Tab 4)
  const [walletProfile, setWalletProfile] = useState<WalletProfile>({
    userId: 'local-vip',
    fullName: 'Minh Quân (VIP Collector)',
    email: 'vip.hunter@vioris.io',
    tier: 'VIP',
    credits: 500,
    countryCode: 'VN',
    preferredCurrency: 'VND',
    source: 'LOCAL_SNAPSHOT',
    transactions: INITIAL_ESCROW_HISTORY,
  });
  const [transactions, setTransactions] = useState<EscrowTransactionEntry[]>(INITIAL_ESCROW_HISTORY);
  const [requestedC2cIds, setRequestedC2cIds] = useState<string[]>([]);
  const [bookings, setBookings] = useState<MeetupBookingRecord[]>([]);

  // Mandatory JWT Auth Gate + Server Wake State
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [serverWakeState, setServerWakeState] = useState<ServerWakeState>('waking');

  // Modals & 2 AM Alarm Siren state
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(
    () => window.localStorage.getItem('vioris_onboarding_done') !== '1'
  );
  const [alarm2AmOpen, setAlarm2AmOpen] = useState<boolean>(false);
  const [liveRestockAlert, setLiveRestockAlert] = useState<RealtimeDropEvent | null>(null);

  // Sync language & region preference
  useEffect(() => {
    const targetLang = REGIONS[region].language;
    if (i18n.language !== targetLang) {
      void i18n.changeLanguage(targetLang);
    }
    document.documentElement.lang = targetLang;
    window.localStorage.setItem('vioris_region', region);
  }, [region, i18n]);

  const hydrateWorkspaceDatasets = async (userId?: string) => {
    const currency = REGIONS[region].currency;
    const [feedRes, hubsRes, tradesRes] = await Promise.all([
      fetchLiveDropFeed(currency),
      fetchPartnerVenues(),
      fetchC2CListings(currency),
    ]);
    setDrops(feedRes.items);
    setFeedSource(feedRes.source);
    setHubs(hubsRes.hubs);
    setC2cListings(tradesRes.listings);

    if (userId) {
      const cached = readPersistedUserState(userId);
      if (cached) {
        setPaidSkuIds(cached.paidSkuIds || []);
        setBookings(cached.bookings || []);
        setRequestedC2cIds(cached.requestedC2cIds || []);
        if (userId.startsWith('local-')) {
          setQueuedSlots(cached.queuedSlots || []);
          setActiveSlotSkuId(cached.queuedSlots?.[0]?.skuId ?? '');
        }
      }

      if (!userId.startsWith('local-')) {
        const [remoteWallet, remoteQueues, remoteBookings] = await Promise.all([
          fetchWalletProfile(userId),
          fetchUserSmartQueuesApi(userId),
          fetchUserMeetupBookingsApi(userId),
        ]);
        if (remoteWallet) {
          setWalletProfile(remoteWallet);
          setTransactions(remoteWallet.transactions);
        }
        if (remoteQueues) {
          setQueuedSlots(remoteQueues);
          setActiveSlotSkuId(remoteQueues[0]?.skuId ?? '');
          const backendPaidIds = remoteQueues
            .filter((q) => q.paidByBackend)
            .map((q) => q.skuId);
          if (backendPaidIds.length > 0) {
            setPaidSkuIds((prev) => Array.from(new Set([...prev, ...backendPaidIds])));
          }
        }
        if (remoteBookings) {
          setBookings(remoteBookings);
          setRequestedC2cIds(
            remoteBookings
              .filter((b) => b.escrowStatus === 'LOCKED_BOTH' && b.listingId)
              .map((b) => b.listingId)
          );
        }
      }
    }
  };

  // Boot check: wake Render server with auto-retry + restore existing valid JWT session (or explicit active QA preset)
  useEffect(() => {
    let active = true;
    const checkInitialSession = async () => {
      void wakeServerWithRetryApi((state) => {
        if (active) setServerWakeState(state);
      });
      const existingSession = await fetchMeApi();
      if (!active) return;

      if (existingSession?.user?.id) {
        try {
          window.localStorage.removeItem(OFFLINE_DEMO_SESSION_KEY);
        } catch {
          // Ignore storage error
        }
        await hydrateWorkspaceDatasets(existingSession.user.id);
        if (!active) return;
        setIsAuthenticated(true);
      } else {
        let savedDemoPreset: string | null = null;
        try {
          savedDemoPreset = window.localStorage.getItem(OFFLINE_DEMO_SESSION_KEY);
        } catch {
          savedDemoPreset = null;
        }
        if (
          savedDemoPreset === 'BUYER_VN' ||
          savedDemoPreset === 'SELLER_VN' ||
          savedDemoPreset === 'BUYER_US' ||
          savedDemoPreset === 'SELLER_UK'
        ) {
          await handleDemoLogin(savedDemoPreset);
        }
      }
      if (active) setAuthReady(true);
    };
    void checkInitialSession();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist slots, paid status, bookings & offline wallet continuously so F5 reload never drops state
  useEffect(() => {
    if (!isAuthenticated || !walletProfile.userId) return;
    writePersistedUserState(walletProfile.userId, {
      queuedSlots,
      paidSkuIds,
      bookings,
      requestedC2cIds,
      offlineCredits: walletProfile.source === 'LOCAL_SNAPSHOT' ? walletProfile.credits : undefined,
      offlineTransactions: walletProfile.source === 'LOCAL_SNAPSHOT' ? transactions : undefined,
    });
  }, [
    isAuthenticated,
    walletProfile.userId,
    walletProfile.source,
    walletProfile.credits,
    transactions,
    queuedSlots,
    paidSkuIds,
    bookings,
    requestedC2cIds,
  ]);

  // Subscribe to real-time SSE / Auto-Monitor alerts while authenticated
  useEffect(() => {
    if (!isAuthenticated) return;
    return subscribeRealtimeMonitor({
      currency: REGIONS[region].currency,
      enabled: true,
      onFeedUpdate: (items, source) => {
        setDrops(items);
        setFeedSource(source);
      },
      onRestockAlert: (event) => {
        setLiveRestockAlert(event);
        void triggerCheckoutImpact();
        startDropAlarmSiren();
        setAlarm2AmOpen(true);
      },
    });
  }, [isAuthenticated, region]);

  // Keep Render backend warm every 4 minutes while authenticated
  useEffect(() => {
    if (!isAuthenticated) return;
    const warmId = window.setInterval(() => {
      void pingKeepWarmApi();
    }, 4 * 60 * 1000);
    return () => window.clearInterval(warmId);
  }, [isAuthenticated]);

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

  const handleScanConcerts = async (): Promise<number> => {
    if (isScanningConcerts) return 0;
    setIsScanningConcerts(true);
    try {
      const res = await scanAllConcertsApi(REGIONS[region].currency);
      setDrops((prev) => {
        const nonConcerts = prev.filter((item) => item.category !== 'CONCERT_TICKETS');
        const seen = new Set(res.concerts.map((c) => c.skuCode));
        const keptConcerts = prev.filter(
          (item) => item.category === 'CONCERT_TICKETS' && !seen.has(item.skuCode)
        );
        const combined = [...res.concerts, ...keptConcerts, ...nonConcerts];
        combined.sort((a, b) => {
          if (a.status !== b.status) return a.status === 'LIVE_DROP' ? -1 : 1;
          return b.roiPct - a.roiPct;
        });
        return combined;
      });
      if (res.fromBackend) {
        setFeedSource('VIORIS_BACKEND');
      }
      return res.concerts.length;
    } finally {
      setIsScanningConcerts(false);
    }
  };

  const handleReserveAutoTrackSlot = async (
    item: DropCatalogItem
  ): Promise<{ ok: boolean; slot?: QueuedSlotEntry; error?: string }> => {
    const existing = queuedSlots.find((s) => s.skuId === item.id);
    if (existing) {
      setActiveSlotSkuId(existing.skuId);
      return { ok: true, slot: existing };
    }

    const stakeCost = 30;
    if (walletProfile.credits < stakeCost) {
      return { ok: false, error: t('feed.ctaInsufficient') };
    }

    const joinRes = await joinSmartQueueApi({
      userId: walletProfile.userId,
      targetBackendId: item.backendId,
      creditsStaked: stakeCost,
    });

    if (!joinRes.ok) {
      return { ok: false, error: joinRes.error };
    }

    const nextBalance =
      joinRes.remainingCredits !== undefined
        ? joinRes.remainingCredits
        : Math.max(0, walletProfile.credits - stakeCost);

    const newEntry: QueuedSlotEntry = {
      queueId: joinRes.queueId,
      skuId: item.id,
      targetBackendId: item.backendId,
      skuCode: item.skuCode,
      nameVi: item.nameVi,
      nameEn: item.nameEn,
      stockLabel: item.stockLabel,
      profitVnd: item.profitVnd,
      imageUrl: item.imageUrl,
      rank: joinRes.position ?? Math.max(1, Math.min(10, 2 + queuedSlots.length)),
      stakedCredits: stakeCost,
      status: item.capturedCartUrl ? 'CART_CAPTURED' : 'TRACKING',
      capturedCartUrl: item.capturedCartUrl ?? null,
      joinedAtIso: new Date().toISOString(),
    };

    setWalletProfile((prev) => ({
      ...prev,
      credits: nextBalance,
      source: joinRes.fromBackend ? 'VIORIS_BACKEND' : prev.source,
    }));
    setTransactions((prev) => [
      {
        id: `tx-queue-${Date.now()}`,
        type: 'STAKE_QUEUE',
        amount: -stakeCost,
        balanceAfter: nextBalance,
        currency: REGIONS[region].currency,
        description: `Smart Queue Slot · ${item.skuCode} (Rank #${newEntry.rank})`,
        createdAt: new Date().toISOString(),
        referenceId: joinRes.queueId,
      },
      ...prev,
    ]);
    setQueuedSlots((prev) => [newEntry, ...prev]);
    setActiveSlotSkuId(newEntry.skuId);
    return { ok: true, slot: newEntry };
  };

  const handleCancelSlot = async (
    skuId: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const slot = queuedSlots.find((s) => s.skuId === skuId);
    if (!slot) return { ok: false, error: 'Slot not found' };

    const cancelRes = await cancelSmartQueueApi(slot.queueId);
    if (!cancelRes.ok) {
      return { ok: false, error: cancelRes.error || t('queue.slotCancelFailed') };
    }
    const refund = cancelRes.refundedCredits ?? slot.stakedCredits ?? 30;
    const nextBalance =
      cancelRes.newBalance !== undefined
        ? cancelRes.newBalance
        : walletProfile.credits + refund;

    setQueuedSlots((prev) => prev.filter((s) => s.skuId !== skuId));
    setPaidSkuIds((prev) => prev.filter((id) => id !== skuId));
    setWalletProfile((prev) => ({
      ...prev,
      credits: nextBalance,
      source: cancelRes.fromBackend ? 'VIORIS_BACKEND' : prev.source,
    }));
    setTransactions((prev) => [
      {
        id: `tx-qrefund-${Date.now()}`,
        type: 'REFUND',
        amount: refund,
        balanceAfter: nextBalance,
        currency: REGIONS[region].currency,
        description: `Hoàn cọc hủy Smart Queue · ${slot.skuCode}`,
        createdAt: new Date().toISOString(),
        referenceId: slot.queueId,
      },
      ...prev,
    ]);
    return { ok: true };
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

  const handleCompleteCapturedCart = async (
    skuId: string,
    creditCost: number
  ): Promise<{ ok: boolean; error?: string }> => {
    if (paidSkuIds.includes(skuId)) return { ok: true };
    if (walletProfile.credits < creditCost) {
      return { ok: false, error: t('feed.ctaInsufficient') };
    }
    const slot = queuedSlots.find((s) => s.skuId === skuId);
    const payRes = await payCapturedCartApi({
      userId: walletProfile.userId,
      queueId: slot?.queueId,
      targetBackendId: slot?.targetBackendId,
      skuCode: slot?.skuCode || skuId,
      creditCost,
    });
    if (!payRes.ok) {
      return {
        ok: false,
        error: payRes.error || t('queue.cartPayFailed'),
      };
    }

    const charged = payRes.alreadyPaid ? 0 : (payRes.deductedCredits ?? creditCost);
    const nextBalance =
      payRes.newBalance !== undefined
        ? payRes.newBalance
        : Math.max(0, walletProfile.credits - charged);

    setPaidSkuIds((prev) => [...prev, skuId]);
    setWalletProfile((prev) => ({
      ...prev,
      credits: nextBalance,
      source: payRes.fromBackend ? 'VIORIS_BACKEND' : prev.source,
    }));
    if (!payRes.alreadyPaid) {
      setTransactions((prev) => [
        {
          id: `tx-cart-${Date.now()}`,
          type: 'CART_CAPTURE_PAYMENT' as EscrowTransactionEntry['type'],
          amount: -charged,
          balanceAfter: nextBalance,
          currency: REGIONS[region].currency,
          description: `Direct Cart Checkout (${slot?.skuCode || skuId})`,
          createdAt: new Date().toISOString(),
          referenceId: slot?.queueId,
        },
        ...prev,
      ]);
    }
    return { ok: true };
  };

  const handleCreateTradeListing = async (
    payload: CreateTradePayload
  ): Promise<boolean> => {
    const res = await createC2CListingApi(
      {
        ...payload,
        sellerId:
          walletProfile.source === 'VIORIS_BACKEND' ? walletProfile.userId : undefined,
      },
      walletProfile.fullName
    );
    setC2cListings((prev) => [res.listing, ...prev]);
    return true;
  };

  const handleRequestFairMeetEscrow = async (params: {
    listing: C2CListing;
    seller: {
      id: string;
      name: string;
      publicDistrict: string;
      avatarCode: string;
      latitude: number;
      longitude: number;
    };
    buyer: {
      id: string;
      name: string;
      publicDistrict: string;
      avatarCode: string;
      latitude: number;
      longitude: number;
    };
    hub: SafeExchangeHub;
  }): Promise<{ ok: boolean; fairMeet?: FairMeetCalculation; error?: string }> => {
    const { listing, seller, buyer, hub } = params;
    if (requestedC2cIds.includes(listing.id) || walletProfile.credits < 50) {
      return { ok: false, error: t('fairmeet.insufficientCredits') };
    }

    const bookingRes = await bookFairMeetWithEscrowApi({
      listing,
      seller,
      buyer,
      hub,
      buyerId: walletProfile.userId,
    });

    if (!bookingRes.ok) {
      return { ok: false, error: bookingRes.error };
    }

    const nextBalance =
      bookingRes.buyerNewBalance !== undefined
        ? bookingRes.buyerNewBalance
        : Math.max(0, walletProfile.credits - 50);

    const calc = bookingRes.fairMeet;
    const chosenVenue = calc?.bestCafe ?? {
      name: hub.name,
      district: hub.district || hub.city,
      address: hub.address,
      latitude: hub.latitude,
      longitude: hub.longitude,
      googleMapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${hub.latitude},${hub.longitude}`,
      fairnessMetrics: { fairnessScore: 93 },
    };

    const newBooking: MeetupBookingRecord = {
      id: bookingRes.bookingId,
      fromBackend: bookingRes.fromBackend,
      listingId: listing.id,
      listingTitle: i18n.language === 'vi' ? listing.titleVi : listing.titleEn,
      skuCode: listing.skuCode,
      escrowStatus: 'LOCKED_BOTH',
      depositCreditsEach: 50,
      venueName: chosenVenue.name,
      venueDistrict: chosenVenue.district,
      venueAddress: chosenVenue.address,
      venueLat: chosenVenue.latitude,
      venueLng: chosenVenue.longitude,
      googleMapsUrl:
        chosenVenue.googleMapsUrl ||
        `https://www.google.com/maps/dir/?api=1&destination=${chosenVenue.latitude},${chosenVenue.longitude}`,
      fairnessScore: chosenVenue.fairnessMetrics.fairnessScore,
      scheduledAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
      parties: calc?.parties ?? [],
    };

    setWalletProfile((prev) => ({
      ...prev,
      credits: nextBalance,
      source: bookingRes.fromBackend ? 'VIORIS_BACKEND' : prev.source,
    }));
    setRequestedC2cIds((prev) => [...prev, listing.id]);
    setBookings((prev) => [newBooking, ...prev]);
    setTransactions((prev) => [
      {
        id: `tx-escrow-${Date.now()}`,
        type: 'MEETUP_ESCROW_LOCK',
        amount: -50,
        balanceAfter: nextBalance,
        currency: REGIONS[region].currency,
        description: `Escrow Fair-Meet (-50 CR) · ${listing.skuCode} @ ${chosenVenue.name}`,
        createdAt: new Date().toISOString(),
        referenceId: newBooking.id,
      },
      ...prev,
    ]);

    return { ok: true, fairMeet: calc };
  };

  const handleConfirmBooking = async (
    bookingId: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const target = bookings.find((b) => b.id === bookingId);
    if (!target || target.escrowStatus !== 'LOCKED_BOTH') {
      return { ok: false, error: t('fairmeet.escrowActionFailed') };
    }

    const res = await confirmMeetupBookingApi(bookingId);
    if (!res.ok) {
      return {
        ok: false,
        error: res.error || t('fairmeet.escrowActionFailed'),
      };
    }

    const refund = res.refundedEach ?? 50;
    const nextBalance =
      res.buyerBalance !== undefined
        ? res.buyerBalance
        : walletProfile.credits + refund;

    setBookings((prev) =>
      prev.map((b) =>
        b.id === bookingId ? { ...b, escrowStatus: 'COMPLETED_RELEASED' } : b
      )
    );
    setWalletProfile((prev) => ({ ...prev, credits: nextBalance }));
    setTransactions((prev) => [
      {
        id: `tx-mconfirm-${Date.now()}`,
        type: 'MEETUP_ESCROW_RELEASE',
        amount: refund,
        balanceAfter: nextBalance,
        currency: REGIONS[region].currency,
        description: `Xác nhận đã gặp Fair-Meet · ${target.venueName} (+${refund} CR)`,
        createdAt: new Date().toISOString(),
        referenceId: bookingId,
      },
      ...prev,
    ]);
    return { ok: true };
  };

  const handleReportNoShowBooking = async (
    bookingId: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const target = bookings.find((b) => b.id === bookingId);
    if (!target || target.escrowStatus !== 'LOCKED_BOTH') {
      return { ok: false, error: t('fairmeet.escrowActionFailed') };
    }

    const res = await reportMeetupNoShowApi(bookingId, 'SELLER');
    if (!res.ok) {
      return {
        ok: false,
        error: res.error || t('fairmeet.escrowActionFailed'),
      };
    }

    const awarded = res.awardedCredits ?? 75;
    const nextBalance =
      res.presentUserBalance !== undefined
        ? res.presentUserBalance
        : walletProfile.credits + awarded;

    setBookings((prev) =>
      prev.map((b) =>
        b.id === bookingId ? { ...b, escrowStatus: 'NO_SHOW_FORFEITED' } : b
      )
    );
    setWalletProfile((prev) => ({ ...prev, credits: nextBalance }));
    setTransactions((prev) => [
      {
        id: `tx-mnoshow-${Date.now()}`,
        type: 'MEETUP_ESCROW_FORFEIT',
        amount: awarded,
        balanceAfter: nextBalance,
        currency: REGIONS[region].currency,
        description: `Báo bùng hẹn Fair-Meet · ${target.venueName} (Hoàn 50 + Đền bùng +25 CR)`,
        createdAt: new Date().toISOString(),
        referenceId: bookingId,
      },
      ...prev,
    ]);
    return { ok: true };
  };

  const handlePayOSConfirmed = (payload: {
    creditsAdded: number;
    newBalance?: number;
    orderCode: string | number;
    duplicate?: boolean;
    mode?: string;
  }) => {
    const nextBalance =
      payload.newBalance !== undefined
        ? payload.newBalance
        : payload.duplicate
          ? walletProfile.credits
          : walletProfile.credits + payload.creditsAdded;

    setWalletProfile((prev) => ({ ...prev, credits: nextBalance }));
    if (!payload.duplicate && payload.creditsAdded > 0) {
      setTransactions((prev) => [
        {
          id: `tx-payos-${payload.orderCode}-${Date.now()}`,
          type: 'PAYOS_TOPUP',
          amount: payload.creditsAdded,
          balanceAfter: nextBalance,
          currency: 'VND',
          description: `PayOS VietQR #${payload.orderCode} (${payload.mode || 'CONFIRMED'})`,
          createdAt: new Date().toISOString(),
          referenceId: String(payload.orderCode),
        },
        ...prev,
      ]);
    }
  };

  const handleGumroadRedeemed = (payload: {
    creditsAdded: number;
    newBalance?: number;
    packageId: TopupPackageId;
    licenseKey: string;
    duplicate?: boolean;
  }) => {
    const nextBalance =
      payload.newBalance !== undefined
        ? payload.newBalance
        : payload.duplicate
          ? walletProfile.credits
          : walletProfile.credits + payload.creditsAdded;

    setWalletProfile((prev) => ({ ...prev, credits: nextBalance }));
    if (!payload.duplicate && payload.creditsAdded > 0) {
      setTransactions((prev) => [
        {
          id: `tx-gumroad-${Date.now()}`,
          type: 'GUMROAD_TOPUP',
          amount: payload.creditsAdded,
          balanceAfter: nextBalance,
          currency: REGIONS[region].currency,
          description: `Gumroad Redeem (${payload.packageId}) · +${payload.creditsAdded} CR`,
          createdAt: new Date().toISOString(),
          referenceId: payload.licenseKey,
        },
        ...prev,
      ]);
    }
  };

  const handleRefreshWallet = async (): Promise<WalletProfile | null> => {
    if (!walletProfile.userId || walletProfile.userId.startsWith('local-')) return null;
    const [remoteWallet, remoteQueues, remoteBookings] = await Promise.all([
      fetchWalletProfile(walletProfile.userId),
      fetchUserSmartQueuesApi(walletProfile.userId),
      fetchUserMeetupBookingsApi(walletProfile.userId),
    ]);
    if (remoteWallet) {
      setWalletProfile(remoteWallet);
      setTransactions(remoteWallet.transactions);
    }
    if (remoteQueues) {
      setQueuedSlots(remoteQueues);
      const backendPaidIds = remoteQueues
        .filter((q) => q.paidByBackend)
        .map((q) => q.skuId);
      if (backendPaidIds.length > 0) {
        setPaidSkuIds((prev) => Array.from(new Set([...prev, ...backendPaidIds])));
      }
    }
    if (remoteBookings) {
      setBookings(remoteBookings);
    }
    return remoteWallet;
  };

  const handleJwtAuthSuccess = async (session: AuthSessionResponse): Promise<void> => {
    try {
      window.localStorage.removeItem(OFFLINE_DEMO_SESSION_KEY);
    } catch {
      // Ignore storage error
    }
    if (session.user?.id) {
      await hydrateWorkspaceDatasets(session.user.id);
    }
    setIsAuthenticated(true);
  };

  const handleDemoLogin = async (
    preset: DemoPreset
  ): Promise<WalletProfile | null> => {
    setActiveDemoPreset(preset);
    const loginRes = await demoLoginApi({ preset });
    if (loginRes?.user?.id) {
      try {
        window.localStorage.removeItem(OFFLINE_DEMO_SESSION_KEY);
      } catch {
        // Ignore storage error
      }
      await hydrateWorkspaceDatasets(loginRes.user.id);
      const remoteWallet = await fetchWalletProfile(loginRes.user.id);
      if (remoteWallet) {
        setIsAuthenticated(true);
        return remoteWallet;
      }
    }

    const fallback = OFFLINE_DEMO_PROFILES[preset];
    const offlineId = `local-${preset.toLowerCase()}`;
    const cached = readPersistedUserState(offlineId);
    const defaultTransactions: EscrowTransactionEntry[] = [
      {
        id: `tx-demo-${Date.now()}`,
        type: 'TOPUP',
        amount: fallback.credits,
        balanceAfter: fallback.credits,
        currency: REGIONS[fallback.region].currency,
        description: `Demo Account: ${fallback.fullName}`,
        createdAt: new Date().toISOString(),
      },
    ];
    const resolvedCredits = cached?.offlineCredits ?? fallback.credits;
    const resolvedTransactions = cached?.offlineTransactions ?? defaultTransactions;

    const offlineProfile: WalletProfile = {
      userId: offlineId,
      fullName: fallback.fullName,
      email: fallback.email,
      tier: fallback.tier,
      credits: resolvedCredits,
      countryCode: fallback.region,
      preferredCurrency: REGIONS[fallback.region].currency,
      source: 'LOCAL_SNAPSHOT',
      transactions: resolvedTransactions,
    };
    try {
      window.localStorage.setItem(OFFLINE_DEMO_SESSION_KEY, preset);
    } catch {
      // Ignore storage error
    }
    setWalletProfile(offlineProfile);
    setTransactions(resolvedTransactions);
    setQueuedSlots(cached?.queuedSlots ?? []);
    setActiveSlotSkuId(cached?.queuedSlots?.[0]?.skuId ?? '');
    setPaidSkuIds(cached?.paidSkuIds ?? []);
    setBookings(cached?.bookings ?? []);
    setRequestedC2cIds(cached?.requestedC2cIds ?? []);
    await hydrateWorkspaceDatasets();
    setIsAuthenticated(true);
    return offlineProfile;
  };

  const handleLogout = () => {
    logoutUserApi();
    try {
      window.localStorage.removeItem(OFFLINE_DEMO_SESSION_KEY);
    } catch {
      // Ignore storage error
    }
    setIsAuthenticated(false);
    setQueuedSlots([]);
    setPaidSkuIds([]);
    setBookings([]);
    setRequestedC2cIds([]);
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
    setLiveRestockAlert(null);
    void triggerCheckoutImpact();
    startDropAlarmSiren();
    setAlarm2AmOpen(true);
  };

  const handleStop2AmAlarm = (jumpToFeed = false) => {
    stopDropAlarmSiren();
    setAlarm2AmOpen(false);
    setLiveRestockAlert(null);
    if (jumpToFeed) {
      setActiveTab('radar');
    }
  };

  if (!authReady) {
    return (
      <div className="flex h-[100dvh] w-full items-center justify-center bg-[#09090B] font-mono text-[12px] text-zinc-400">
        Loading Vioris...
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <AuthScreen
        region={region}
        onChangeRegion={handleRegionChange}
        onJwtAuthSuccess={handleJwtAuthSuccess}
        onDemoPresetLogin={async (preset) => {
          await handleDemoLogin(preset);
        }}
      />
    );
  }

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
              serverWakeState={serverWakeState}
              queuedSlots={queuedSlots}
              walletCredits={walletProfile.credits}
              isScanningConcerts={isScanningConcerts}
              onScanConcerts={handleScanConcerts}
              onReserveAutoTrackSlot={handleReserveAutoTrackSlot}
              onGoToSmartQueue={(skuId) => {
                setActiveSlotSkuId(skuId);
                setActiveTab('queue');
              }}
              onGoToWallet={() => setActiveTab('wallet')}
            />
          )}
          {activeTab === 'queue' && (
            <SmartQueueTab
              onNavigateTab={handleTabChange}
              queuedSlots={queuedSlots}
              paidSkuIds={paidSkuIds}
              activeSlotSkuId={activeSlotSkuId}
              walletCredits={walletProfile.credits}
              onSelectSlot={setActiveSlotSkuId}
              onSimulateCartCapture={handleSimulateCartCapture}
              onCompleteCapturedCart={handleCompleteCapturedCart}
              onCancelSlot={handleCancelSlot}
            />
          )}
          {activeTab === 'fairmeet' && (
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center bg-[#09090B] font-mono text-[11px] text-zinc-400">
                  Loading MapLibre 3D Hub...
                </div>
              }
            >
              <FairMeetMapTab
                region={region}
                hubs={hubs}
                listings={c2cListings}
                walletCredits={walletProfile.credits}
                requestedC2cIds={requestedC2cIds}
                bookings={bookings}
                onCreateTradeListing={handleCreateTradeListing}
                onRequestFairMeetEscrow={handleRequestFairMeetEscrow}
                onConfirmBooking={handleConfirmBooking}
                onReportNoShowBooking={handleReportNoShowBooking}
                onGoToWallet={() => setActiveTab('wallet')}
              />
            </Suspense>
          )}
          {activeTab === 'wallet' && (
            <WalletVipTab
              region={region}
              wallet={walletProfile}
              transactions={transactions}
              activeDemoPreset={activeDemoPreset}
              serverWakeState={serverWakeState}
              onDemoLogin={handleDemoLogin}
              onRefreshWallet={handleRefreshWallet}
              onPayOSConfirmed={handlePayOSConfirmed}
              onGumroadRedeemed={handleGumroadRedeemed}
              onLogout={handleLogout}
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
                  <span className="font-sans text-[10.5px] font-medium leading-none">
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
                {liveRestockAlert
                  ? `${liveRestockAlert.skuCode} · ${liveRestockAlert.name} vừa mở bán trực tiếp!`
                  : t('wallet.alarmOverlayBody')}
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
