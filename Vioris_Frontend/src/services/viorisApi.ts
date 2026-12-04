import { C2C_LISTINGS, haversineMeters } from '../data/c2cListings';
import { CATALOG_50_SKUS } from '../data/catalogSkus';
import { PRESET_FAIR_MEET_CALCULATION } from '../data/fairMeetPresets';
import { VERIFIED_SAFE_HUBS } from '../data/safeExchangeHubs';
import type {
  C2CListing,
  CurrencyCode,
  DropCatalogItem,
  EscrowTransactionEntry,
  FairMeetCalculation,
  FairMeetRoute,
  FriendParticipant,
  PayOSOrderResult,
  RegionCode,
  SafeExchangeHub,
  WalletProfile,
} from '../types/vioris';

const API_BASE = ((import.meta as { env?: Record<string, string> }).env?.VITE_API_URL || '').replace(
  /\/$/,
  ''
);
const OSRM_PUBLIC_URL = 'https://router.project-osrm.org';

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 5000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export interface LivePopmartScrapeMeta {
  fromBackend: boolean;
  httpStatus: number;
  latencyMs: number;
  tlsProfile: string;
  usedProtocol: string;
}

export async function probeLivePopmartScrape(
  setId: number
): Promise<LivePopmartScrapeMeta> {
  const started = performance.now();
  try {
    const res = await fetchWithTimeout(
      apiUrl(`/api/v1/popmart/scrape?setId=${setId}`),
      {},
      3500
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data?.success || data?.backendOffline) throw new Error('Backend offline');
    return {
      fromBackend: true,
      httpStatus: Number(data?.httpStatus || 200),
      latencyMs: Number(data?.latencyMs || Math.round(performance.now() - started)),
      tlsProfile: String(
        data?.tlsFingerprint?.profileName || 'Safari iPhone 15 Pro Max (iOS 18.5)'
      ),
      usedProtocol: String(data?.usedProtocol || 'HTTP/2.0'),
    };
  } catch {
    return {
      fromBackend: false,
      httpStatus: 200,
      latencyMs: 36 + Math.floor(Math.random() * 14),
      tlsProfile: 'Safari iOS 18.5 (JA4 Spoofed)',
      usedProtocol: 'HTTP/2.0',
    };
  }
}

function inferImageFromBackendTarget(category: string, name: string): string {
  const low = `${category} ${name}`.toLowerCase();
  if (low.includes('concert') || low.includes('atsh') || low.includes('tour')) {
    return '/images/concert-vip-ticket.jpg';
  }
  if (low.includes('crybaby')) return '/images/crybaby-plush.jpg';
  if (low.includes('baby three')) return '/images/baby-three.jpg';
  if (low.includes('skullpanda')) return '/images/skullpanda-figure.jpg';
  if (low.includes('energy') || low.includes('zimomo') || low.includes('fortune')) {
    return '/images/labubu-energy.jpg';
  }
  return '/images/labubu-macaron.jpg';
}

export interface LiveDropFeedResponse {
  items: DropCatalogItem[];
  source: 'VIORIS_BACKEND' | 'LOCAL_SNAPSHOT';
  discoveredUserIds: { vipUserId?: string; memberUserId?: string };
}

/**
 * Fetches GET /api/v1/popmart/targets from Quân's Vioris Backend and merges
 * live inventory / real SKU codes / queue priority with local commercial assets.
 */
export async function fetchLiveDropFeed(
  region?: RegionCode
): Promise<LiveDropFeedResponse> {
  try {
    const query = region && region !== 'US' ? '' : '';
    const res = await fetchWithTimeout(apiUrl(`/api/v1/popmart/targets${query}`), {}, 3500);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data?.success || data?.backendOffline || !Array.isArray(data?.targets) || data.targets.length === 0) {
      throw new Error('Backend targets unavailable');
    }

    const vipUserId: string | undefined = data.targets[0]?.userId || undefined;
    let memberUserId: string | undefined;
    for (const q of data.targets[0]?.smartQueues ?? []) {
      if (q.userId && q.userId !== vipUserId) {
        memberUserId = q.userId;
        break;
      }
    }

    const localBySku = new Map(CATALOG_50_SKUS.map((s) => [s.skuCode, s]));
    const mapped: DropCatalogItem[] = data.targets.map((row: Record<string, unknown>, idx: number) => {
      const skuId = String(row.skuId || `VIORIS-${idx + 1}`).trim();
      const matched = localBySku.get(skuId) || CATALOG_50_SKUS[idx];
      const nameVi = String(row.name || matched?.nameVi || `Collectible #${idx + 1}`);
      const rawCat = String(row.category || '');
      const category: 'ART_TOYS' | 'CONCERT_TICKETS' =
        rawCat.toLowerCase().includes('concert') || nameVi.toLowerCase().includes('concert')
          ? 'CONCERT_TICKETS'
          : 'ART_TOYS';
      const retailVnd = Number(row.retailPriceVnd || matched?.retailPriceVnd || 420000);
      const resaleVnd = Number(row.resaleRefVnd || matched?.resalePriceVnd || retailVnd);
      const stockStatus = String(row.stockStatus || 'OUT_OF_STOCK');
      const availableBoxes = Number(row.availableBoxes || 0);
      const isLive = stockStatus === 'IN_STOCK' || stockStatus === 'LOW_STOCK' || availableBoxes > 0;
      const alerts = (row.dropAlertLogs as Array<{ checkoutUrl?: string }> | undefined) ?? [];
      const queues = (row.smartQueues as Array<{ checkoutUrl?: string }> | undefined) ?? [];
      const capturedCartUrl =
        queues.find((q) => q.checkoutUrl)?.checkoutUrl ||
        alerts.find((a) => a.checkoutUrl)?.checkoutUrl ||
        null;

      return {
        id: matched?.id || String(row.id || `sku-${idx + 1}`),
        backendId: String(row.id),
        rank: matched?.rank ?? idx + 1,
        brand: rawCat || matched?.brand || 'POP MART',
        category,
        nameVi,
        nameEn: matched?.nameEn || nameVi,
        skuCode: matched?.skuCode || skuId,
        retailPlatform: String(row.sourceChannel || matched?.retailPlatform || 'Pop Mart Official'),
        resaleSource: matched?.resaleSource || 'StockX',
        platformCountry: (String(row.countryCode || 'US') as RegionCode) || 'US',
        retailPriceVnd: Math.round(retailVnd),
        resalePriceVnd: Math.round(resaleVnd),
        profitVnd: Math.round(resaleVnd - retailVnd),
        roiPct: retailVnd > 0 ? Math.round(((resaleVnd - retailVnd) / retailVnd) * 100) : 0,
        imageUrl: String(row.imageUrl || matched?.imageUrl || inferImageFromBackendTarget(rawCat, nameVi)),
        status: isLive ? 'LIVE_DROP' : matched?.status || 'UPCOMING_DROP',
        countdownSec: isLive ? 0 : matched?.countdownSec || 900 + idx * 120,
        stockLabel: isLive ? Math.max(1, availableBoxes || matched?.stockLabel || 2) : 0,
        capturedCartUrl,
      };
    });

    return {
      items: mapped,
      source: 'VIORIS_BACKEND',
      discoveredUserIds: { vipUserId, memberUserId },
    };
  } catch {
    return {
      items: CATALOG_50_SKUS,
      source: 'LOCAL_SNAPSHOT',
      discoveredUserIds: {},
    };
  }
}

export async function fetchPartnerVenues(
  countryCode?: RegionCode
): Promise<{ hubs: SafeExchangeHub[]; source: 'VIORIS_BACKEND' | 'LOCAL_SNAPSHOT' }> {
  try {
    const query = countryCode ? `?countryCode=${countryCode}` : '';
    const res = await fetchWithTimeout(apiUrl(`/api/v1/fair-meet/venues${query}`), {}, 3500);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data?.success || data?.backendOffline || !Array.isArray(data?.venues) || data.venues.length === 0) {
      throw new Error('Backend venues unavailable');
    }

    const mapped: SafeExchangeHub[] = data.venues.map((v: Record<string, unknown>, idx: number) => ({
      id: String(v.id || `hub-be-${idx + 1}`),
      backendId: String(v.id),
      countryCode: (String(v.countryCode || 'VN').toUpperCase() as RegionCode) || 'VN',
      city: String(v.city || 'Ho Chi Minh'),
      district: String(v.district || ''),
      name: String(v.name || 'Safe Exchange Hub'),
      address: String(v.address || ''),
      latitude: Number(v.latitude),
      longitude: Number(v.longitude),
      rating: Number(v.rating || 4.5),
      parkingNote: String(v.securityNote || v.openHours || 'Verified CCTV & mall security'),
      googlePlaceId: v.googlePlaceId ? String(v.googlePlaceId) : undefined,
    }));

    // Merge with any US/UK hubs if backend currently only seeded VN cafes (< 65 total)
    const combined =
      mapped.length >= 65
        ? mapped
        : [
            ...mapped,
            ...VERIFIED_SAFE_HUBS.filter(
              (localHub) =>
                !mapped.some(
                  (m) =>
                    m.googlePlaceId && localHub.googlePlaceId && m.googlePlaceId === localHub.googlePlaceId
                )
            ),
          ];

    return { hubs: combined, source: 'VIORIS_BACKEND' };
  } catch {
    return {
      hubs: VERIFIED_SAFE_HUBS,
      source: 'LOCAL_SNAPSHOT',
    };
  }
}

export async function fetchC2CListings(
  currency: CurrencyCode = 'USD'
): Promise<{ listings: C2CListing[]; source: 'VIORIS_BACKEND' | 'LOCAL_SNAPSHOT' }> {
  try {
    const res = await fetchWithTimeout(apiUrl(`/api/v1/trades?currency=${currency}`), {}, 3500);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data?.success || data?.backendOffline || !Array.isArray(data?.listings) || data.listings.length === 0) {
      throw new Error('Backend trades unavailable');
    }

    const backendListings: C2CListing[] = data.listings.map(
      (row: Record<string, unknown>, idx: number) => {
        const seller = (row.seller as Record<string, unknown> | undefined) ?? {};
        const target = (row.target as Record<string, unknown> | undefined) ?? {};
        const breakdown = (row.priceBreakdown as Record<string, number> | undefined) ?? {};
        const fullName = String(seller.fullName || 'Vioris Collector');
        const initials = fullName
          .split(' ')
          .map((w) => w[0])
          .join('')
          .slice(0, 2)
          .toUpperCase();
        const cc = (String(row.countryCode || 'VN').toUpperCase() as RegionCode) || 'VN';
        const listingType = String(row.listingType || 'SELL').toUpperCase() === 'TRADE' ? 'TRADE' : 'PASS';
        const title = String(row.title || 'Collectible Listing');

        return {
          id: `be-${String(row.id || idx + 1)}`,
          backendId: String(row.id),
          sellerId: row.sellerId ? String(row.sellerId) : undefined,
          skuId: String(row.targetId || `sku-${idx + 1}`),
          skuCode: String(target.skuId || `PM-TR-${idx + 1}`),
          countryCode: cc,
          city: cc === 'UK' ? 'London' : cc === 'US' ? 'New York' : 'TP.HCM',
          type: listingType,
          titleEn: title,
          titleVi: title,
          descriptionEn: row.description ? String(row.description) : undefined,
          descriptionVi: row.description ? String(row.description) : undefined,
          wantsEn: row.wantedNote ? String(row.wantedNote) : undefined,
          wantsVi: row.wantedNote ? String(row.wantedNote) : undefined,
          sellerName: fullName,
          sellerAvatar: initials || 'VR',
          district: cc === 'UK' ? 'London' : cc === 'US' ? 'NYC' : 'TP.HCM',
          latitude: Number(row.meetupLat || seller.defaultLat || 10.7725),
          longitude: Number(row.meetupLng || seller.defaultLng || 106.698),
          priceVnd: Math.round(Number(breakdown.VND || Number(row.basePriceUsd || 25) * 25862)),
          priceUsd: Number(breakdown.USD || row.basePriceUsd || 25),
          priceGbp: Number(breakdown.GBP || Number(row.basePriceUsd || 25) * 0.765),
          condition: String(row.condition || 'SEALED'),
          imageUrl: String(
            target.imageUrl || inferImageFromBackendTarget(String(target.category || ''), title)
          ),
          verified: true,
        };
      }
    );

    // Keep full 20 Drive listings appended after live backend listings if backend only seeded 3 sample rows
    const merged =
      backendListings.length >= 10
        ? backendListings
        : [...backendListings, ...C2C_LISTINGS.slice(0, 20 - backendListings.length)];

    return { listings: merged, source: 'VIORIS_BACKEND' };
  } catch {
    return {
      listings: C2C_LISTINGS,
      source: 'LOCAL_SNAPSHOT',
    };
  }
}

export async function fetchWalletProfile(userId?: string): Promise<WalletProfile | null> {
  if (!userId) return null;
  try {
    const res = await fetchWithTimeout(apiUrl(`/api/v1/wallet/${encodeURIComponent(userId)}`), {}, 3500);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data?.success || data?.backendOffline || !data?.user) {
      throw new Error('Wallet unavailable');
    }
    const transactions: EscrowTransactionEntry[] = Array.isArray(data.transactions)
      ? data.transactions.map((tx: Record<string, unknown>) => ({
          id: String(tx.id),
          type: (String(tx.type || 'TOPUP') as EscrowTransactionEntry['type']),
          amount: Number(tx.amount || 0),
          balanceAfter: tx.balanceAfter !== undefined ? Number(tx.balanceAfter) : undefined,
          currency: (tx.currency as CurrencyCode | undefined) || 'VND',
          amountFiat: tx.amountFiat !== undefined ? Number(tx.amountFiat) : undefined,
          description: String(tx.description || ''),
          createdAt: String(tx.createdAt || new Date().toISOString()),
          referenceId: tx.referenceId ? String(tx.referenceId) : undefined,
        }))
      : [];

    return {
      userId: String(data.user.id),
      fullName: String(data.user.fullName || 'VIP Collector'),
      email: String(data.user.email || 'vip.hunter@vioris.io'),
      tier: (String(data.user.tier || 'VIP') as 'FREE' | 'VIP' | 'PRO'),
      credits: Number(data.user.credits ?? 500),
      source: 'VIORIS_BACKEND',
      transactions,
    };
  } catch {
    return null;
  }
}

export async function createPayOSTopupOrder(params: {
  userId?: string;
  amountVnd: number;
  credits: number;
  description?: string;
}): Promise<PayOSOrderResult> {
  const { userId, amountVnd, credits, description } = params;
  if (userId) {
    try {
      const res = await fetchWithTimeout(
        apiUrl('/api/v1/wallet/payos/create'),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId,
            amountVnd,
            credits,
            description: description || `VIORIS ${credits} CR`,
            returnUrl: `${window.location.origin}/?tab=wallet&payos=success`,
            cancelUrl: `${window.location.origin}/?tab=wallet&payos=cancel`,
          }),
        },
        4500
      );
      if (res.ok) {
        const data = await res.json();
        if (data?.error === 0 && data?.payment && !data?.backendOffline) {
          return {
            mode: data.mode || 'PAYOS_SANDBOX_PREVIEW',
            creditsToAdd: Number(data.creditsToAdd || credits),
            payment: data.payment,
          };
        }
      }
    } catch {
      // Fallback cleanly to deterministic VietQR preview
    }
  }

  const orderCode = Number(String(Date.now()).slice(-7));
  const desc = (description || `VIORIS ${credits} CR`).slice(0, 25);
  return {
    mode: 'OFFLINE_PREVIEW',
    creditsToAdd: credits,
    payment: {
      bin: '970422',
      checkoutUrl: `https://pay.payos.vn/web/${orderCode}`,
      accountNumber: 'VQRIOVIORIS001',
      accountName: 'VIORIS ESCROW WALLET',
      amount: amountVnd,
      description: desc,
      orderCode,
      qrCode: `00020101021238570010A000000727012700069704220113VQRIOVIORIS0010208QRIBFTTA53037045406${amountVnd}5802VN62190815${desc}6304VIOR`,
    },
  };
}

export async function processStripeGlobalTopup(params: {
  userId?: string;
  credits: number;
  amountFiat: number;
  currency: 'USD' | 'GBP';
  paymentMethod?: 'STRIPE_CARD' | 'APPLE_PAY';
}): Promise<{ fromBackend: boolean; sessionId: string; newBalance?: number }> {
  const { userId, credits, amountFiat, currency, paymentMethod = 'STRIPE_CARD' } = params;
  if (userId) {
    try {
      const createRes = await fetchWithTimeout(
        apiUrl('/api/v1/wallet/stripe/create'),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId, credits, amountFiat, currency, paymentMethod }),
        },
        4000
      );
      if (createRes.ok) {
        const createData = await createRes.json();
        const sessionId = createData?.payment?.sessionId;
        if (sessionId && !createData?.backendOffline) {
          const confirmRes = await fetchWithTimeout(
            apiUrl('/api/v1/wallet/stripe/confirm'),
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ sessionId, userId, credits, amountFiat, currency, paymentMethod }),
            },
            4000
          );
          if (confirmRes.ok) {
            const confirmData = await confirmRes.json();
            if (confirmData?.success) {
              return {
                fromBackend: true,
                sessionId,
                newBalance:
                  confirmData.newBalance !== undefined
                    ? Number(confirmData.newBalance)
                    : undefined,
              };
            }
          }
        }
      }
    } catch {
      // Fallback cleanly to local preview mode when backend is offline
    }
  }
  return {
    fromBackend: false,
    sessionId: `st_${Date.now().toString().slice(-6)}`,
  };
}

function buildSyntheticRoutesAroundHub(
  friends: FriendParticipant[],
  hub: {
    id: string;
    name: string;
    brand: string;
    address: string;
    district: string;
    latitude: number;
    longitude: number;
    rating: number;
  }
): FairMeetCalculation {
  const routes: FairMeetRoute[] = friends.map((f) => {
    const meters = Math.max(450, Math.round(haversineMeters(f, hub)));
    const minutes = Number(((meters / 1000 / 26) * 60).toFixed(1));
    const midLat = (f.latitude + hub.latitude) / 2 + 0.0014;
    const midLng = (f.longitude + hub.longitude) / 2 - 0.0012;
    return {
      participantId: f.id,
      participantName: f.name,
      origin: { latitude: f.latitude, longitude: f.longitude },
      durationSec: Math.round(minutes * 60),
      durationMin: minutes,
      distanceMeters: meters,
      distanceKm: Number((meters / 1000).toFixed(2)),
      geometry: {
        type: 'LineString',
        coordinates: [
          [f.longitude, f.latitude],
          [midLng, midLat],
          [hub.longitude, hub.latitude],
        ],
      },
    };
  });

  const durations = routes.map((r) => r.durationMin);
  const meanMin = durations.reduce((a, b) => a + b, 0) / Math.max(1, durations.length);
  const maxDiffMin = Math.max(...durations) - Math.min(...durations);
  const stdDevMin = Math.sqrt(
    durations.reduce((acc, d) => acc + (d - meanMin) ** 2, 0) / Math.max(1, durations.length)
  );
  const fairnessScore = Number(
    Math.max(12, Math.min(99.2, 100 - stdDevMin * 3.5 - meanMin * 0.8)).toFixed(1)
  );

  return {
    source: 'PRESET_STREET_CACHE',
    computedInMs: 18,
    bestCafe: {
      ...hub,
      fairnessMetrics: {
        fairnessScore,
        meanDurationMin: Number(meanMin.toFixed(1)),
        maxDiffMin: Number(maxDiffMin.toFixed(1)),
        stdDevMin: Number(stdDevMin.toFixed(2)),
      },
    },
    routes,
  };
}

export async function resolveFairMeetRoutes(
  friends: FriendParticipant[],
  overrideHub?: SafeExchangeHub
): Promise<FairMeetCalculation> {
  const started = performance.now();

  if (!overrideHub) {
    try {
      const res = await fetchWithTimeout(
        apiUrl('/api/v1/fair-meet/calculate'),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            participants: friends.map((f) => ({
              id: f.id,
              name: f.name,
              latitude: f.latitude,
              longitude: f.longitude,
            })),
          }),
        },
        4000
      );

      if (res.ok) {
        const data = await res.json();
        const hasFullGeometry =
          Array.isArray(data?.routes) &&
          data.routes.length > 0 &&
          Boolean(data.routes[0]?.origin && data.routes[0]?.geometry?.coordinates?.length);

        if (
          data?.success &&
          !data?.backendOffline &&
          data?.bestCafe &&
          hasFullGeometry
        ) {
          return {
            source: 'VIORIS_BACKEND',
            computedInMs: Number(data.computedInMs || Math.round(performance.now() - started)),
            bestCafe: {
              id: data.bestCafe.id,
              name: data.bestCafe.name,
              brand: data.bestCafe.brand || 'Partner Venue',
              address: data.bestCafe.address,
              district: data.bestCafe.district || 'Quận 3',
              latitude: data.bestCafe.latitude,
              longitude: data.bestCafe.longitude,
              rating: data.bestCafe.rating || 4.8,
              priceRange: data.bestCafe.priceRange,
              openHours: data.bestCafe.openHours,
              fairnessMetrics: {
                fairnessScore: data.bestCafe.fairnessMetrics?.fairnessScore ?? 95.8,
                meanDurationMin: data.bestCafe.fairnessMetrics?.meanDurationMin ?? 9.4,
                maxDiffMin: data.bestCafe.fairnessMetrics?.maxDiffMin ?? 3.1,
                stdDevMin: data.bestCafe.fairnessMetrics?.stdDevMin ?? 1.2,
              },
            },
            routes: data.routes,
          };
        }

        // Privacy-hardened backend returns Safe Hub bestCafe + estimates without private origins
        if (data?.success && !data?.backendOffline && data?.bestCafe) {
          overrideHub = {
            id: String(data.bestCafe.id),
            backendId: String(data.bestCafe.id),
            countryCode: (String(data.bestCafe.countryCode || 'VN') as RegionCode) || 'VN',
            city: String(data.bestCafe.city || 'Ho Chi Minh'),
            district: String(data.bestCafe.district || ''),
            name: String(data.bestCafe.name),
            address: String(data.bestCafe.address || ''),
            latitude: Number(data.bestCafe.latitude),
            longitude: Number(data.bestCafe.longitude),
            rating: Number(data.bestCafe.rating || 4.8),
            parkingNote: String(data.bestCafe.securityNote || data.bestCafe.openHours || ''),
          };
        }
      }
    } catch {
      // Backend offline -> fallback to live browser OSRM
    }
  }

  const baseHub = overrideHub
    ? {
        id: overrideHub.id,
        name: overrideHub.name,
        brand: overrideHub.name.split(' ')[0],
        address: overrideHub.address,
        district: overrideHub.district || overrideHub.city,
        latitude: overrideHub.latitude,
        longitude: overrideHub.longitude,
        rating: overrideHub.rating,
      }
    : PRESET_FAIR_MEET_CALCULATION.bestCafe;

  try {
    const osrmRoutes = await Promise.all(
      friends.map(async (friend): Promise<FairMeetRoute> => {
        const url = `${OSRM_PUBLIC_URL}/route/v1/driving/${friend.longitude},${friend.latitude};${baseHub.longitude},${baseHub.latitude}?overview=full&geometries=geojson`;
        const res = await fetchWithTimeout(url, {}, 5500);
        if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
        const json = await res.json();
        const route = json?.routes?.[0];
        if (json?.code !== 'Ok' || !route?.geometry?.coordinates?.length) {
          throw new Error('Invalid OSRM route geometry');
        }
        return {
          participantId: friend.id,
          participantName: friend.name,
          origin: { latitude: friend.latitude, longitude: friend.longitude },
          durationSec: Math.round(route.duration),
          durationMin: Number((route.duration / 60).toFixed(1)),
          distanceMeters: Math.round(route.distance),
          distanceKm: Number((route.distance / 1000).toFixed(2)),
          geometry: route.geometry,
        };
      })
    );

    const durations = osrmRoutes.map((r) => r.durationMin);
    const meanMin = durations.reduce((a, b) => a + b, 0) / durations.length;
    const maxDiffMin = Math.max(...durations) - Math.min(...durations);
    const stdDevMin = Math.sqrt(
      durations.reduce((acc, d) => acc + Math.pow(d - meanMin, 2), 0) / durations.length
    );
    const fairnessScore = Number(
      Math.max(10, Math.min(99.5, 100 - stdDevMin * 3.5 - meanMin * 0.8)).toFixed(1)
    );

    return {
      source: 'OSRM_PUBLIC_LIVE',
      computedInMs: Math.round(performance.now() - started),
      bestCafe: {
        ...baseHub,
        fairnessMetrics: {
          fairnessScore,
          meanDurationMin: Number(meanMin.toFixed(1)),
          maxDiffMin: Number(maxDiffMin.toFixed(1)),
          stdDevMin: Number(stdDevMin.toFixed(2)),
        },
      },
      routes: osrmRoutes,
    };
  } catch {
    return overrideHub
      ? buildSyntheticRoutesAroundHub(friends, baseHub)
      : PRESET_FAIR_MEET_CALCULATION;
  }
}

export interface BookFairMeetEscrowResult {
  fromBackend: boolean;
  bookingId?: string;
  buyerNewBalance?: number;
  fairMeet: FairMeetCalculation;
}

/**
 * Calls POST /api/v1/fair-meet/book-meetup (deducting 30 Credits escrow in PostgreSQL
 * when Quân's backend is running), then falls back seamlessly to live OSRM geometry.
 */
export async function bookFairMeetWithEscrowApi(params: {
  listing: C2CListing;
  friends: FriendParticipant[];
  hub: SafeExchangeHub;
  buyerId?: string;
  altBuyerId?: string;
}): Promise<BookFairMeetEscrowResult> {
  const { listing, friends, hub, buyerId, altBuyerId } = params;
  const effectiveBuyerId =
    buyerId && listing.sellerId && buyerId === listing.sellerId ? altBuyerId : buyerId;

  if (listing.backendId && effectiveBuyerId && (!listing.sellerId || effectiveBuyerId !== listing.sellerId)) {
    try {
      const scheduledAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
      const res = await fetchWithTimeout(
        apiUrl('/api/v1/fair-meet/book-meetup'),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            listingId: listing.backendId,
            buyerId: effectiveBuyerId,
            venueId: hub.backendId,
            buyerLocation: {
              lat: friends[1]?.latitude ?? friends[0].latitude,
              lng: friends[1]?.longitude ?? friends[0].longitude,
            },
            sellerLocation: {
              lat: listing.latitude,
              lng: listing.longitude,
            },
            scheduledAt,
            notes: `Fair-Meet escrow 30 CR via Vioris App (${listing.skuCode})`,
          }),
        },
        5500
      );

      if (res.ok) {
        const data = await res.json();
        if (data?.success && !data?.backendOffline) {
          const fairMeet = await resolveFairMeetRoutes(friends, hub);
          const resolvedBalance =
            data.escrow?.buyerRemainingCredits ?? data.buyerNewBalance;
          return {
            fromBackend: true,
            bookingId: data.booking?.id,
            buyerNewBalance:
              resolvedBalance !== undefined ? Number(resolvedBalance) : undefined,
            fairMeet: { ...fairMeet, source: 'VIORIS_BACKEND' },
          };
        }
      }
    } catch {
      // Backend unreachable -> fall through to OSRM live
    }
  }

  const fairMeet = await resolveFairMeetRoutes(friends, hub);
  return {
    fromBackend: false,
    fairMeet,
  };
}
