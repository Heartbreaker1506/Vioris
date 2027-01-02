import { C2C_LISTINGS, haversineMeters, normalizeCityKey, OUT_OF_REGION_DISTANCE_METERS } from '../data/c2cListings';
import { CATALOG_50_SKUS } from '../data/catalogSkus';
import { PRESET_FAIR_MEET_CALCULATION } from '../data/fairMeetPresets';
import { VERIFIED_SAFE_HUBS } from '../data/safeExchangeHubs';
import type {
  C2CListing,
  CreateTradePayload,
  CurrencyCode,
  DemoPreset,
  DropCatalogItem,
  EscrowTransactionEntry,
  FairMeetCalculation,
  MeetupBookingRecord,
  PayOSOrderResult,
  QueuedSlotEntry,
  RegionCode,
  SafeExchangeHub,
  ServerWakeState,
  TopupPackageId,
  WalletProfile,
} from '../types/vioris';

const ENV_API_BASE = ((import.meta as { env?: Record<string, string> }).env?.VITE_API_URL || '').replace(
  /\/$/,
  ''
);
const OSRM_PUBLIC_URL = 'https://router.project-osrm.org';
const JWT_STORAGE_KEY = 'vioris_jwt';
const API_OVERRIDE_KEY = 'vioris_api_url';

export function getConfiguredApiBase(): string {
  try {
    const custom = window.localStorage.getItem(API_OVERRIDE_KEY);
    if (custom && /^https?:\/\//i.test(custom.trim())) {
      return custom.trim().replace(/\/$/, '');
    }
  } catch {
    // Ignore storage errors
  }
  return ENV_API_BASE;
}

export function setConfiguredApiBase(url: string | null): void {
  try {
    const cleaned = (url || '').trim().replace(/\/$/, '');
    if (cleaned && /^https?:\/\//i.test(cleaned)) {
      window.localStorage.setItem(API_OVERRIDE_KEY, cleaned);
    } else {
      window.localStorage.removeItem(API_OVERRIDE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getStoredJwt(): string | null {
  try {
    return window.localStorage.getItem(JWT_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredJwt(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(JWT_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(JWT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getStoredJwt();
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

function apiUrl(path: string): string {
  return `${getConfiguredApiBase()}${path}`;
}

function formatApiError(err: unknown, fallback = 'Backend unreachable'): string {
  if (err instanceof Error) {
    if (err.name === 'AbortError' || err.message.toLowerCase().includes('aborted')) {
      return 'Server đang khởi động (cold start) hoặc không phản hồi. Hãy thử lại sau vài giây.';
    }
    return err.message;
  }
  return fallback;
}

export async function pingKeepWarmApi(): Promise<boolean> {
  try {
    const res = await fetchWithTimeout(apiUrl('/api/v1/ping'), { method: 'GET' }, 12000);
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data?.ok || data?.success);
  } catch {
    return false;
  }
}

export async function checkBackendHealthApi(): Promise<{
  ok: boolean;
  sseSupported?: boolean;
  lastCompletedAt?: string | null;
  restockAlertsCreated?: number;
}> {
  try {
    const res = await fetchWithTimeout(apiUrl('/api/v1/health'), { headers: authHeaders() }, 15000);
    if (!res.ok) return { ok: false };
    const data = await res.json();
    if (!data?.success || data?.backendOffline) return { ok: false };
    const autoMon = data.autoMonitor as Record<string, unknown> | undefined;
    const summary = autoMon?.lastSummary as Record<string, unknown> | undefined;
    return {
      ok: true,
      sseSupported: Boolean(data?.sseSupported || autoMon?.sseSupported),
      lastCompletedAt: autoMon?.lastCompletedAt ? String(autoMon.lastCompletedAt) : null,
      restockAlertsCreated:
        summary?.restockAlertsCreated !== undefined ? Number(summary.restockAlertsCreated) : 0,
    };
  } catch {
    return { ok: false };
  }
}

export async function wakeServerWithRetryApi(
  onStatus?: (state: ServerWakeState, attempt: number, maxAttempts: number) => void,
  maxAttempts = 3
): Promise<{
  ok: boolean;
  health?: Awaited<ReturnType<typeof checkBackendHealthApi>>;
}> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    onStatus?.('waking', attempt, maxAttempts);
    const pinged = await pingKeepWarmApi();
    const health = await checkBackendHealthApi();
    if (pinged || health.ok) {
      onStatus?.('online', attempt, maxAttempts);
      return { ok: true, health };
    }
    if (attempt < maxAttempts) {
      await new Promise((resolve) => window.setTimeout(resolve, attempt * 2200));
    }
  }
  onStatus?.('offline', maxAttempts, maxAttempts);
  return { ok: false };
}

export async function triggerTestRestockAlertApi(): Promise<boolean> {
  try {
    const res = await fetchWithTimeout(
      apiUrl('/api/v1/monitor/test-alert'),
      { method: 'POST', headers: authHeaders() },
      8000
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchMonitorStatusApi(): Promise<{
  ok: boolean;
  cycleCount: number;
  lastCompletedAt: string | null;
  restockAlertsCreated: number;
}> {
  try {
    const res = await fetchWithTimeout(
      apiUrl('/api/v1/monitor/status'),
      { headers: authHeaders() },
      4000
    );
    if (!res.ok) return { ok: false, cycleCount: 0, lastCompletedAt: null, restockAlertsCreated: 0 };
    const data = await res.json();
    if (!data?.success || data?.backendOffline) {
      return { ok: false, cycleCount: 0, lastCompletedAt: null, restockAlertsCreated: 0 };
    }
    const w = (data.worker as Record<string, unknown> | undefined) ?? {};
    const summary = (w.lastSummary as Record<string, unknown> | undefined) ?? {};
    return {
      ok: true,
      cycleCount: Number(w.cycleCount || 0),
      lastCompletedAt: w.lastCompletedAt ? String(w.lastCompletedAt) : null,
      restockAlertsCreated: Number(summary.restockAlertsCreated || 0),
    };
  } catch {
    return { ok: false, cycleCount: 0, lastCompletedAt: null, restockAlertsCreated: 0 };
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 5500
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
      { headers: authHeaders() },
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
      latencyMs: 38,
      tlsProfile: 'Safari iOS 18.5 (JA4 Spoofed)',
      usedProtocol: 'HTTP/2.0',
    };
  }
}

/* ============================================================================
 * 1. Real JWT Auth (Register / Login / Me) & Internal Demo Auth
 * ============================================================================ */

export interface AuthSessionResponse {
  ok: boolean;
  fromBackend: boolean;
  accessToken?: string;
  demoToken?: string;
  error?: string;
  user?: {
    id: string;
    email: string;
    fullName: string;
    tier: 'FREE' | 'VIP' | 'PRO';
    credits: number;
    countryCode: RegionCode;
    preferredCurrency: CurrencyCode;
    defaultLat?: number;
    defaultLng?: number;
  };
}

export type DemoLoginResponse = AuthSessionResponse;

function normalizeAuthPayload(data: Record<string, unknown>): AuthSessionResponse {
  const user = (data.user as Record<string, unknown> | undefined) ?? {};
  const token = data.accessToken ? String(data.accessToken) : undefined;
  if (token) {
    setStoredJwt(token);
  }
  return {
    ok: true,
    fromBackend: true,
    accessToken: token,
    demoToken: data.demoToken ? String(data.demoToken) : undefined,
    user: {
      id: String(user.id),
      email: String(user.email),
      fullName: String(user.fullName || 'Vioris Collector'),
      tier: (String(user.tier || 'FREE') as 'FREE' | 'VIP' | 'PRO'),
      credits: Number(user.credits ?? 0),
      countryCode: (String(user.countryCode || 'VN') as RegionCode) || 'VN',
      preferredCurrency: (String(user.preferredCurrency || 'USD') as CurrencyCode) || 'USD',
      defaultLat: user.defaultLat ? Number(user.defaultLat) : undefined,
      defaultLng: user.defaultLng ? Number(user.defaultLng) : undefined,
    },
  };
}

export async function registerUserApi(params: {
  email: string;
  password: string;
  fullName?: string;
  countryCode?: RegionCode;
  preferredCurrency?: CurrencyCode;
}): Promise<AuthSessionResponse> {
  try {
    const res = await fetchWithTimeout(
      apiUrl('/api/v1/auth/register'),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      },
      15000
    );
    const data = await res.json();
    if (!res.ok || !data?.success || data?.backendOffline) {
      return {
        ok: false,
        fromBackend: !data?.backendOffline,
        error: data?.error || `HTTP ${res.status}`,
      };
    }
    return normalizeAuthPayload(data);
  } catch (err) {
    return {
      ok: false,
      fromBackend: false,
      error: formatApiError(err),
    };
  }
}

export async function loginUserApi(params: {
  email: string;
  password: string;
}): Promise<AuthSessionResponse> {
  try {
    const res = await fetchWithTimeout(
      apiUrl('/api/v1/auth/login'),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      },
      15000
    );
    const data = await res.json();
    if (!res.ok || !data?.success || data?.backendOffline) {
      return {
        ok: false,
        fromBackend: !data?.backendOffline,
        error: data?.error || `HTTP ${res.status}`,
      };
    }
    return normalizeAuthPayload(data);
  } catch (err) {
    return {
      ok: false,
      fromBackend: false,
      error: formatApiError(err),
    };
  }
}

export async function fetchMeApi(): Promise<AuthSessionResponse | null> {
  const token = getStoredJwt();
  if (!token) return null;
  try {
    const res = await fetchWithTimeout(
      apiUrl('/api/v1/auth/me'),
      { headers: authHeaders() },
      15000
    );
    if (!res.ok) {
      if (res.status === 401) setStoredJwt(null);
      return null;
    }
    const data = await res.json();
    if (!data?.success || data?.backendOffline || !data?.user) return null;
    return normalizeAuthPayload({ ...data, accessToken: token });
  } catch {
    return null;
  }
}

export function logoutUserApi(): void {
  setStoredJwt(null);
}

export async function demoLoginApi(params: {
  preset?: DemoPreset;
  email?: string;
  fullName?: string;
  countryCode?: RegionCode;
  preferredCurrency?: CurrencyCode;
  resetCredits?: boolean;
}): Promise<DemoLoginResponse | null> {
  try {
    const res = await fetchWithTimeout(
      apiUrl('/api/v1/auth/demo-login'),
      {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(params),
      },
      20000
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data?.success || data?.backendOffline || !data?.user) {
      throw new Error('Auth offline');
    }
    return normalizeAuthPayload(data);
  } catch {
    return null;
  }
}

export async function fetchWalletProfile(userId?: string): Promise<WalletProfile | null> {
  if (!userId || userId.startsWith('local-')) return null;
  try {
    const endpoint = getStoredJwt()
      ? '/api/v1/wallet/me'
      : `/api/v1/wallet/${encodeURIComponent(userId)}`;
    const res = await fetchWithTimeout(
      apiUrl(endpoint),
      { headers: authHeaders() },
      20000
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data?.success || data?.backendOffline || !data?.user) {
      throw new Error('Wallet unavailable');
    }
    const transactions: EscrowTransactionEntry[] = Array.isArray(data.transactions)
      ? data.transactions.map((tx: Record<string, unknown>) => ({
          id: String(tx.id),
          type: String(tx.type || 'TOPUP') as EscrowTransactionEntry['type'],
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
      fullName: String(data.user.fullName || 'Vioris Collector'),
      email: String(data.user.email || 'member@vioris.io'),
      tier: (String(data.user.tier || 'FREE') as 'FREE' | 'VIP' | 'PRO'),
      credits: Number(data.user.credits ?? 100),
      countryCode: (String(data.user.countryCode || 'VN') as RegionCode) || 'VN',
      preferredCurrency: (String(data.user.preferredCurrency || 'VND') as CurrencyCode) || 'VND',
      source: 'VIORIS_BACKEND',
      transactions,
    };
  } catch {
    return null;
  }
}

/* ============================================================================
 * 2. Live Drop Feed & Concerts (GET /api/v1/popmart/targets + GET /api/v1/concerts)
 * ============================================================================ */

function inferImageFromTarget(category: string, name: string): string {
  const low = `${category} ${name}`.toLowerCase();
  if (low.includes('crybaby')) return './images/crybaby-plush.jpg';
  if (low.includes('baby three')) return './images/baby-three.jpg';
  if (low.includes('skullpanda')) return './images/skullpanda-figure.jpg';
  if (
    low.includes('concert') ||
    low.includes('atsh') ||
    low.includes('tour') ||
    low.includes('ticket') ||
    low.includes('melon') ||
    low.includes('ticketbox')
  ) {
    return './images/concert-vip-ticket.jpg';
  }
  if (low.includes('energy') || low.includes('zimomo') || low.includes('fortune')) {
    return './images/labubu-energy.jpg';
  }
  return './images/labubu-macaron.jpg';
}

function resolveBackendImageUrl(
  candidates: unknown[],
  category: string,
  name: string,
  fallbackLocal?: string
): string {
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('./') || trimmed.startsWith('data:image/')) {
      return trimmed;
    }
    if (trimmed.startsWith('//')) {
      return `https:${trimmed}`;
    }
    if (trimmed.startsWith('/images/')) {
      return `.${trimmed}`;
    }
  }
  return fallbackLocal || inferImageFromTarget(category, name);
}

const OFFLINE_INTL_CONCERT_EXTRAS: DropCatalogItem[] = [
  {
    id: 'sku-concert-aespa-gb',
    rank: 51,
    brand: 'Melon Ticket Global',
    category: 'CONCERT_TICKETS',
    nameVi: 'aespa LIVE TOUR SYNK : Complæxity (The O2 Arena, London)',
    nameEn: 'aespa LIVE TOUR SYNK : Complæxity (The O2 Arena, London)',
    skuCode: 'MELON-AESPA-SYNK-GB',
    retailPlatform: 'Melon Ticket Global / AXS UK',
    resaleSource: 'StubHub UK',
    platformCountry: 'UK',
    retailPriceVnd: 5236000,
    resalePriceVnd: 6588000,
    profitVnd: 1352000,
    roiPct: 26,
    imageUrl: './images/concert-vip-ticket.jpg',
    status: 'LIVE_DROP',
    countdownSec: 0,
    stockLabel: 12,
    capturedCartUrl: null,
  },
  {
    id: 'sku-concert-or-us',
    rank: 52,
    brand: 'Melon Ticket Global',
    category: 'CONCERT_TICKETS',
    nameVi: 'Olivia Rodrigo - The Unraveled Tour (Barclays Center, NYC)',
    nameEn: 'Olivia Rodrigo - The Unraveled Tour (Barclays Center, NYC)',
    skuCode: 'MELON-OR-NYC-US',
    retailPlatform: 'Melon Ticket Global / Ticketmaster US',
    resaleSource: 'Ticketmaster Resale',
    platformCountry: 'US',
    retailPriceVnd: 12414000,
    resalePriceVnd: 13500000,
    profitVnd: 1086000,
    roiPct: 9,
    imageUrl: './images/concert-vip-ticket.jpg',
    status: 'LIVE_DROP',
    countdownSec: 0,
    stockLabel: 4,
    capturedCartUrl: null,
  },
  {
    id: 'sku-concert-ga-us',
    rank: 53,
    brand: 'Melon Ticket Global',
    category: 'CONCERT_TICKETS',
    nameVi: 'Gracie Abrams - The Look at My Life Tour (Kia Forum, LA)',
    nameEn: 'Gracie Abrams - The Look at My Life Tour (Kia Forum, LA)',
    skuCode: 'MELON-GA-LA-US',
    retailPlatform: 'Melon Ticket Global / Ticketmaster US',
    resaleSource: 'SeatGeek US',
    platformCountry: 'US',
    retailPriceVnd: 4785000,
    resalePriceVnd: 5200000,
    profitVnd: 415000,
    roiPct: 9,
    imageUrl: './images/concert-vip-ticket.jpg',
    status: 'LIVE_DROP',
    countdownSec: 0,
    stockLabel: 8,
    capturedCartUrl: null,
  },
  {
    id: 'sku-concert-iu-global',
    rank: 54,
    brand: 'Melon Ticket Global',
    category: 'CONCERT_TICKETS',
    nameVi: 'IU HEREH World Tour Encore (Melon Ticket Global)',
    nameEn: 'IU HEREH World Tour Encore (Melon Ticket Global)',
    skuCode: 'MELON-IU-HEREH-GLOBAL',
    retailPlatform: 'Melon Ticket Global',
    resaleSource: 'Viagogo Global',
    platformCountry: 'US',
    retailPriceVnd: 3750000,
    resalePriceVnd: 4800000,
    profitVnd: 1050000,
    roiPct: 28,
    imageUrl: './images/concert-vip-ticket.jpg',
    status: 'UPCOMING_DROP',
    countdownSec: 1840,
    stockLabel: 0,
    capturedCartUrl: null,
  },
];

function mapBackendTargetRow(
  row: Record<string, unknown>,
  idx: number,
  localBySku: Map<string, DropCatalogItem>,
  forceConcertCategory = false
): DropCatalogItem {
  const rawSku = String(row.skuId || row.spuExtId || `VIORIS-${idx + 1}`).trim();
  const matched = localBySku.get(rawSku);
  const nameVi = String(row.name || matched?.nameVi || `Collectible #${idx + 1}`);
  const rawCat = String(row.category || '');
  const platform = String(row.platform || '').toUpperCase();
  const isConcert =
    forceConcertCategory ||
    platform === 'TICKETBOX' ||
    platform === 'MELON_TICKET' ||
    platform === 'TICKETMASTER' ||
    platform === 'AXS' ||
    rawCat.toLowerCase().includes('concert') ||
    nameVi.toLowerCase().includes('concert');

  const category: 'ART_TOYS' | 'CONCERT_TICKETS' = isConcert
    ? 'CONCERT_TICKETS'
    : 'ART_TOYS';

  const baseUsd = Number(row.basePriceUsd || 0);
  const retailVnd = Number(
    row.retailPriceVnd || matched?.retailPriceVnd || (baseUsd > 0 ? Math.round(baseUsd * 25862) : 420000)
  );
  const resaleVnd = Number(
    row.resaleRefVnd || matched?.resalePriceVnd || Math.round(retailVnd * 1.25)
  );
  const stockStatus = String(row.stockStatus || 'OUT_OF_STOCK');
  const availableBoxes = Number(row.availableBoxes || 0);
  const isLive =
    stockStatus === 'IN_STOCK' || stockStatus === 'LOW_STOCK' || availableBoxes > 0;
  const queues = (row.smartQueues as Array<{ checkoutUrl?: string }> | undefined) ?? [];
  const alerts = (row.dropAlertLogs as Array<{ checkoutUrl?: string }> | undefined) ?? [];
  const capturedCartUrl =
    queues.find((q) => q.checkoutUrl)?.checkoutUrl ||
    alerts.find((a) => a.checkoutUrl)?.checkoutUrl ||
    null;
  const rawProductUrl = [row.productUrl, row.directUrl, row.targetUrl, row.url].find(
    (v) => typeof v === 'string' && /^https?:\/\//i.test(v.trim())
  );

  return {
    id: matched?.id || String(row.id || `sku-be-${idx + 1}`),
    backendId: String(row.id),
    rank: matched?.rank ?? idx + 1,
    brand: isConcert
      ? platform === 'MELON_TICKET'
        ? 'Melon Ticket Global'
        : platform === 'TICKETMASTER'
          ? 'Ticketmaster Global'
          : platform === 'AXS'
            ? 'AXS Official'
            : 'Ticketbox VN'
      : rawCat || matched?.brand || 'POP MART',
    category,
    nameVi,
    nameEn: matched?.nameEn || nameVi,
    skuCode: matched?.skuCode || rawSku,
    retailPlatform: String(row.sourceChannel || matched?.retailPlatform || platform || 'Pop Mart'),
    resaleSource: matched?.resaleSource || 'StockX',
    platformCountry: (String(row.countryCode || 'US') as RegionCode) || 'US',
    retailPriceVnd: Math.round(retailVnd),
    resalePriceVnd: Math.round(resaleVnd),
    profitVnd: Math.round(resaleVnd - retailVnd),
    roiPct:
      row.roiPercent !== undefined && row.roiPercent !== null
        ? Math.round(Number(row.roiPercent))
        : retailVnd > 0
          ? Math.round(((resaleVnd - retailVnd) / retailVnd) * 100)
          : 0,
    imageUrl: resolveBackendImageUrl(
      [row.imageUrl, row.image, row.thumbnailUrl, row.coverUrl, row.imgUrl],
      rawCat || platform,
      nameVi,
      matched?.imageUrl
    ),
    productUrl: rawProductUrl ? String(rawProductUrl).trim() : null,
    status: isLive ? 'LIVE_DROP' : matched?.status || 'UPCOMING_DROP',
    countdownSec: isLive ? 0 : matched?.countdownSec || 900 + idx * 120,
    stockLabel: isLive ? Math.max(1, availableBoxes || matched?.stockLabel || 2) : 0,
    capturedCartUrl,
  };
}

export interface LiveDropFeedResponse {
  items: DropCatalogItem[];
  source: 'VIORIS_BACKEND' | 'LOCAL_SNAPSHOT';
  concertCount: number;
}

export async function fetchLiveDropFeed(
  currency: CurrencyCode = 'USD'
): Promise<LiveDropFeedResponse> {
  const localBySku = new Map<string, DropCatalogItem>(
    [...CATALOG_50_SKUS, ...OFFLINE_INTL_CONCERT_EXTRAS].map((s) => [s.skuCode, s])
  );

  try {
    const [targetsRes, concertsRes] = await Promise.all([
      fetchWithTimeout(apiUrl('/api/v1/popmart/targets'), { headers: authHeaders() }, 18000),
      fetchWithTimeout(apiUrl(`/api/v1/concerts?currency=${currency}`), { headers: authHeaders() }, 18000),
    ]);

    const targetsData = targetsRes.ok ? await targetsRes.json() : null;
    const concertsData = concertsRes.ok ? await concertsRes.json() : null;

    const targetRows: Record<string, unknown>[] =
      targetsData?.success && !targetsData?.backendOffline && Array.isArray(targetsData?.targets)
        ? targetsData.targets
        : [];
    const concertRows: Record<string, unknown>[] =
      concertsData?.success && !concertsData?.backendOffline && Array.isArray(concertsData?.concerts)
        ? concertsData.concerts
        : [];

    if (targetRows.length === 0 && concertRows.length === 0) {
      throw new Error('Backend targets and concerts unavailable');
    }

    const mappedMap = new Map<string, DropCatalogItem>();
    targetRows.forEach((row, idx) => {
      const item = mapBackendTargetRow(row, idx, localBySku, false);
      mappedMap.set(item.backendId || item.skuCode, item);
    });
    concertRows.forEach((row, idx) => {
      const item = mapBackendTargetRow(row, targetRows.length + idx, localBySku, true);
      mappedMap.set(item.backendId || item.skuCode, item);
    });

    const merged = Array.from(mappedMap.values());
    merged.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'LIVE_DROP' ? -1 : 1;
      return b.roiPct - a.roiPct;
    });

    return {
      items: merged,
      source: 'VIORIS_BACKEND',
      concertCount: merged.filter((x) => x.category === 'CONCERT_TICKETS').length,
    };
  } catch {
    const offline = [...CATALOG_50_SKUS, ...OFFLINE_INTL_CONCERT_EXTRAS];
    offline.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'LIVE_DROP' ? -1 : 1;
      return b.roiPct - a.roiPct;
    });
    return {
      items: offline,
      source: 'LOCAL_SNAPSHOT',
      concertCount: offline.filter((x) => x.category === 'CONCERT_TICKETS').length,
    };
  }
}

export async function scanAllConcertsApi(currency: CurrencyCode = 'USD'): Promise<{
  fromBackend: boolean;
  concerts: DropCatalogItem[];
}> {
  try {
    await fetchWithTimeout(
      apiUrl('/api/v1/concerts/scan-all'),
      { method: 'POST', headers: authHeaders() },
      20000
    );
    const listRes = await fetchWithTimeout(
      apiUrl(`/api/v1/concerts?currency=${currency}`),
      { headers: authHeaders() },
      18000
    );
    if (!listRes.ok) throw new Error(`HTTP ${listRes.status}`);
    const listData = await listRes.json();
    if (!listData?.success || !Array.isArray(listData?.concerts)) {
      throw new Error('Concerts list failed');
    }
    const localBySku = new Map<string, DropCatalogItem>(
      [...CATALOG_50_SKUS, ...OFFLINE_INTL_CONCERT_EXTRAS].map((s) => [s.skuCode, s])
    );
    return {
      fromBackend: true,
      concerts: listData.concerts.map((row: Record<string, unknown>, idx: number) =>
        mapBackendTargetRow(row, idx, localBySku, true)
      ),
    };
  } catch {
    return {
      fromBackend: false,
      concerts: [...CATALOG_50_SKUS, ...OFFLINE_INTL_CONCERT_EXTRAS].filter(
        (x) => x.category === 'CONCERT_TICKETS'
      ),
    };
  }
}

/* ============================================================================
 * 3. SmartQueue Slots (GET /api/v1/queues, POST /queues/join, POST /queues/:id/cancel)
 * ============================================================================ */

export async function fetchUserSmartQueuesApi(userId?: string): Promise<QueuedSlotEntry[] | null> {
  if (!userId || userId.startsWith('local-')) return null;
  try {
    const endpoint = getStoredJwt()
      ? '/api/v1/queues/my'
      : `/api/v1/queues?userId=${encodeURIComponent(userId)}`;
    const res = await fetchWithTimeout(
      apiUrl(endpoint),
      { headers: authHeaders() },
      20000
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data?.success || data?.backendOffline || !Array.isArray(data?.queues)) {
      throw new Error('Queues unavailable');
    }

    const localBySku = new Map(CATALOG_50_SKUS.map((s) => [s.skuCode, s]));
    return data.queues
      .filter((q: Record<string, unknown>) => {
        const st = String(q.status || 'WAITING').toUpperCase();
        return st === 'WAITING' || st === 'MATCHED';
      })
      .map((q: Record<string, unknown>, idx: number) => {
        const target = (q.target as Record<string, unknown> | undefined) ?? {};
        const skuCode = String(target.skuId || `SKU-${idx + 1}`);
        const matched = localBySku.get(skuCode);
        const nameVi = String(target.name || matched?.nameVi || 'Collectible');
        const st = String(q.status || 'WAITING').toUpperCase();
        const isMatchedPaid = st === 'MATCHED';
        return {
          queueId: String(q.id),
          skuId: matched?.id || String(q.targetId),
          targetBackendId: String(q.targetId),
          skuCode,
          nameVi,
          nameEn: matched?.nameEn || nameVi,
          stockLabel: matched?.stockLabel ?? (String(target.stockStatus) === 'IN_STOCK' ? 2 : 0),
          profitVnd: matched?.profitVnd ?? 500000,
          imageUrl: resolveBackendImageUrl(
            [target.imageUrl, target.image, target.thumbnailUrl],
            String(target.category || ''),
            nameVi,
            matched?.imageUrl
          ),
          rank: Number(q.position || idx + 1),
          stakedCredits: Number(q.creditsStaked || 30),
          status: q.checkoutUrl || isMatchedPaid ? 'CART_CAPTURED' : 'TRACKING',
          capturedCartUrl: q.checkoutUrl ? String(q.checkoutUrl) : null,
          paidByBackend: isMatchedPaid,
          joinedAtIso: String(q.joinedAt || new Date().toISOString()),
        };
      });
  } catch {
    return null;
  }
}

export async function joinSmartQueueApi(params: {
  userId?: string;
  targetBackendId?: string;
  creditsStaked?: number;
}): Promise<{
  ok: boolean;
  fromBackend: boolean;
  queueId?: string;
  position?: number;
  remainingCredits?: number;
  error?: string;
  statusCode?: number;
}> {
  const { userId, targetBackendId, creditsStaked = 30 } = params;
  if (userId && !userId.startsWith('local-') && targetBackendId) {
    try {
      const res = await fetchWithTimeout(
        apiUrl('/api/v1/queues/join'),
        {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            userId,
            targetId: targetBackendId,
            creditsStaked,
            autoReserve: true,
          }),
        },
        25000
      );
      const data = await res.json();
      if (data?.backendOffline) {
        return {
          ok: false,
          fromBackend: false,
          error: 'Server đang khởi động hoặc ngoại tuyến. Chờ vài giây rồi bấm thử lại.',
        };
      }
      if (!res.ok) {
        return {
          ok: false,
          fromBackend: true,
          error: data?.error || `HTTP ${res.status}`,
          statusCode: res.status,
        };
      }
      return {
        ok: true,
        fromBackend: true,
        queueId: data.queue?.id ? String(data.queue.id) : undefined,
        position: data.queue?.position ? Number(data.queue.position) : 2,
        remainingCredits:
          data.remainingCredits !== undefined ? Number(data.remainingCredits) : undefined,
      };
    } catch (err) {
      return {
        ok: false,
        fromBackend: true,
        error: formatApiError(err, 'Không thể kết nối API đặt Slot. Vui lòng thử lại.'),
      };
    }
  }

  return {
    ok: true,
    fromBackend: false,
    queueId: `local-q-${Date.now()}`,
    position: 2,
  };
}

export async function cancelSmartQueueApi(
  queueId?: string
): Promise<{
  ok: boolean;
  fromBackend: boolean;
  refundedCredits?: number;
  newBalance?: number;
  error?: string;
}> {
  if (queueId && !queueId.startsWith('local-')) {
    try {
      const res = await fetchWithTimeout(
        apiUrl(`/api/v1/queues/${encodeURIComponent(queueId)}/cancel`),
        { method: 'POST', headers: authHeaders() },
        25000
      );
      const data = await res.json();
      if (res.ok && data?.success && !data?.backendOffline) {
        return {
          ok: true,
          fromBackend: true,
          refundedCredits: Number(data.refundedCredits || 30),
          newBalance: data.newBalance !== undefined ? Number(data.newBalance) : undefined,
        };
      }
      return {
        ok: false,
        fromBackend: !data?.backendOffline,
        error: data?.error || `HTTP ${res.status}`,
      };
    } catch (err) {
      return {
        ok: false,
        fromBackend: true,
        error: formatApiError(err, 'Không thể hủy Slot trên server lúc này.'),
      };
    }
  }

  return {
    ok: true,
    fromBackend: false,
    refundedCredits: 30,
  };
}

export async function payCapturedCartApi(params: {
  userId?: string;
  queueId?: string;
  targetBackendId?: string;
  skuCode: string;
  creditCost?: number;
}): Promise<{
  ok: boolean;
  fromBackend: boolean;
  alreadyPaid?: boolean;
  deductedCredits?: number;
  newBalance?: number;
  error?: string;
}> {
  const { userId, queueId, targetBackendId, skuCode, creditCost = 20 } = params;
  if (userId && !userId.startsWith('local-')) {
    try {
      const res = await fetchWithTimeout(
        apiUrl('/api/v1/queues/captured-cart/pay'),
        {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            queueId: queueId && !queueId.startsWith('local-') ? queueId : undefined,
            targetId: targetBackendId,
            skuCode,
            creditCost,
          }),
        },
        25000
      );
      const data = await res.json();
      if (data?.backendOffline) {
        return {
          ok: false,
          fromBackend: false,
          error: 'Server đang khởi động hoặc ngoại tuyến. Không thể trừ Credits vào Cloud DB.',
        };
      }
      if (!res.ok || !data?.success) {
        return {
          ok: false,
          fromBackend: true,
          error: data?.error || `HTTP ${res.status}`,
        };
      }
      return {
        ok: true,
        fromBackend: true,
        alreadyPaid: Boolean(data.alreadyPaid),
        deductedCredits: Number(data.deductedCredits ?? creditCost),
        newBalance: data.newBalance !== undefined ? Number(data.newBalance) : undefined,
      };
    } catch (err) {
      return {
        ok: false,
        fromBackend: true,
        error: formatApiError(err, 'Lỗi kết nối API Pay Captured Cart.'),
      };
    }
  }

  return {
    ok: true,
    fromBackend: false,
    deductedCredits: creditCost,
  };
}

/* ============================================================================
 * 4. C2C Listings & Safe Exchange Hubs (70 Venues VN/US/UK, 20+ Trades)
 * ============================================================================ */

export async function fetchPartnerVenues(
  countryCode?: RegionCode
): Promise<{ hubs: SafeExchangeHub[]; source: 'VIORIS_BACKEND' | 'LOCAL_SNAPSHOT' }> {
  try {
    const query = countryCode ? `?countryCode=${countryCode}` : '';
    const res = await fetchWithTimeout(
      apiUrl(`/api/v1/fair-meet/venues${query}`),
      { headers: authHeaders() },
      18000
    );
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
      googleMapsUrl:
        v.googleMapsUrl
          ? String(v.googleMapsUrl)
          : `https://www.google.com/maps/dir/?api=1&destination=${Number(v.latitude)},${Number(v.longitude)}`,
    }));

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
    const res = await fetchWithTimeout(
      apiUrl(`/api/v1/trades?currency=${currency}`),
      { headers: authHeaders() },
      18000
    );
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
        const defaultCoords =
          cc === 'UK'
            ? { lat: 51.5074, lng: -0.1278, city: 'London' }
            : cc === 'US'
              ? { lat: 40.758, lng: -73.9855, city: 'New York' }
              : { lat: 10.7725, lng: 106.698, city: 'TP.HCM' };
        const lat = Number(row.meetupLat || seller.defaultLat || defaultCoords.lat);
        const lng = Number(row.meetupLng || seller.defaultLng || defaultCoords.lng);
        const inferredCity = row.city
          ? String(row.city)
          : cc === 'UK'
            ? 'London'
            : cc === 'US'
              ? lng < -100
                ? 'Los Angeles'
                : 'New York'
              : lat > 18
                ? 'Hà Nội'
                : lat > 14
                  ? 'Đà Nẵng'
                  : 'TP.HCM';
        const inferredDistrict = row.districtLabel ? String(row.districtLabel) : inferredCity;

        return {
          id: String(row.id || `be-trade-${idx + 1}`),
          backendId: String(row.id),
          sellerId: row.sellerId ? String(row.sellerId) : undefined,
          skuId: String(row.targetId || `sku-${idx + 1}`),
          skuCode: String(target.skuId || `PM-TR-${idx + 1}`),
          countryCode: cc,
          city: inferredCity,
          type: listingType,
          titleEn: title,
          titleVi: title,
          descriptionEn: row.description ? String(row.description) : undefined,
          descriptionVi: row.description ? String(row.description) : undefined,
          wantsEn: row.wantedNote ? String(row.wantedNote) : undefined,
          wantsVi: row.wantedNote ? String(row.wantedNote) : undefined,
          sellerName: fullName,
          sellerAvatar: initials || 'VR',
          district: inferredDistrict,
          latitude: lat,
          longitude: lng,
          priceVnd: Math.round(Number(breakdown.VND || Number(row.basePriceUsd || 25) * 25862)),
          priceUsd: Number(breakdown.USD || row.basePriceUsd || 25),
          priceGbp: Number(breakdown.GBP || Number(row.basePriceUsd || 25) * 0.765),
          condition: String(row.condition || 'SEALED'),
          imageUrl: resolveBackendImageUrl(
            [row.imageUrl, target.imageUrl, target.image],
            String(target.category || ''),
            title
          ),
          verified: true,
        };
      }
    );

    return {
      listings: backendListings.length >= 10 ? backendListings : [...backendListings, ...C2C_LISTINGS],
      source: 'VIORIS_BACKEND',
    };
  } catch {
    return {
      listings: C2C_LISTINGS,
      source: 'LOCAL_SNAPSHOT',
    };
  }
}

export async function createC2CListingApi(
  payload: CreateTradePayload,
  sellerName: string
): Promise<{ listing: C2CListing; fromBackend: boolean }> {
  const {
    sellerId,
    targetId,
    title,
    description,
    listingType,
    condition,
    price,
    currency,
    countryCode,
    districtLabel,
    city,
    skuCode,
    wantedNote,
    meetupLat,
    meetupLng,
  } = payload;

  if (sellerId && !sellerId.startsWith('local-')) {
    try {
      const res = await fetchWithTimeout(
        apiUrl('/api/v1/trades'),
        {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            sellerId,
            targetId,
            title,
            description,
            listingType,
            condition,
            price,
            currency,
            countryCode,
            wantedNote,
            meetupLat,
            meetupLng,
          }),
        },
        12000
      );
      const data = await res.json();
      if (res.ok && data?.success && data?.listing && !data?.backendOffline) {
        const l = data.listing;
        const breakdown = l.priceBreakdown || {};
        return {
          fromBackend: true,
          listing: {
            id: String(l.id),
            backendId: String(l.id),
            sellerId: String(l.sellerId),
            skuId: String(l.targetId || skuCode),
            skuCode,
            countryCode,
            city,
            type: listingType === 'TRADE' ? 'TRADE' : 'PASS',
            titleEn: title,
            titleVi: title,
            descriptionEn: description,
            descriptionVi: description,
            wantsEn: wantedNote,
            wantsVi: wantedNote,
            sellerName,
            sellerAvatar: sellerName.slice(0, 2).toUpperCase() || 'ME',
            district: districtLabel,
            latitude: meetupLat,
            longitude: meetupLng,
            priceVnd: Math.round(Number(breakdown.VND || (currency === 'VND' ? price : price * 25862))),
            priceUsd: Number(breakdown.USD || (currency === 'USD' ? price : price / 25862)),
            priceGbp: Number(breakdown.GBP || (currency === 'GBP' ? price : price / 33783)),
            condition,
            imageUrl: inferImageFromTarget(skuCode, title),
            verified: true,
          },
        };
      }
    } catch {
      // Fallback locally
    }
  }

  const priceVnd =
    currency === 'VND'
      ? Math.round(price)
      : currency === 'GBP'
        ? Math.round(price * 33783)
        : Math.round(price * 25862);

  return {
    fromBackend: false,
    listing: {
      id: `local-c2c-${Date.now()}`,
      sellerId,
      skuId: targetId || skuCode,
      skuCode,
      countryCode,
      city,
      type: listingType === 'TRADE' ? 'TRADE' : 'PASS',
      titleEn: title,
      titleVi: title,
      descriptionEn: description,
      descriptionVi: description,
      wantsEn: wantedNote,
      wantsVi: wantedNote,
      sellerName,
      sellerAvatar: sellerName.slice(0, 2).toUpperCase() || 'ME',
      district: districtLabel,
      latitude: meetupLat,
      longitude: meetupLng,
      priceVnd,
      priceUsd: currency === 'USD' ? price : Number((priceVnd / 25862).toFixed(2)),
      priceGbp: currency === 'GBP' ? price : Number((priceVnd / 33783).toFixed(2)),
      condition,
      imageUrl: inferImageFromTarget(skuCode, title),
      verified: true,
    },
  };
}

/* ============================================================================
 * 5. Privacy-Safe 2-Person Fair-Meet Calculation, Booking Escrow & Confirm/NoShow
 * ============================================================================ */

export async function calculateTwoPersonFairMeet(params: {
  seller: {
    name: string;
    publicDistrict: string;
    avatarCode: string;
    latitude: number;
    longitude: number;
    city?: string;
    countryCode?: RegionCode;
  };
  buyer: {
    name: string;
    publicDistrict: string;
    avatarCode: string;
    latitude: number;
    longitude: number;
    city?: string;
  };
  hub: SafeExchangeHub;
}): Promise<FairMeetCalculation> {
  const { seller, buyer, hub } = params;
  const started = performance.now();
  const pairDistanceMeters = haversineMeters(seller, buyer);
  const pairDistanceKm = Number((pairDistanceMeters / 1000).toFixed(1));
  const sellerHubMeters = haversineMeters(seller, hub);
  const buyerHubMeters = haversineMeters(buyer, hub);
  const sellerCityNorm = normalizeCityKey(seller.city || seller.publicDistrict);
  const buyerCityNorm = normalizeCityKey(buyer.city || buyer.publicDistrict);
  const cityMismatchWithDistance =
    Boolean(sellerCityNorm && buyerCityNorm && sellerCityNorm !== buyerCityNorm) &&
    pairDistanceMeters > 50_000;

  const buildOutOfRegionResult = (
    source: FairMeetCalculation['source'],
    reason?: string,
    maxDistKm = pairDistanceKm
  ): FairMeetCalculation => {
    const sKm = Number((Math.max(100, sellerHubMeters) / 1000).toFixed(1));
    const bKm = Number((Math.max(100, buyerHubMeters) / 1000).toFixed(1));
    return {
      source,
      privacyProtected: true,
      outOfRegion: true,
      outOfRegionReason:
        reason ||
        `Người mua (${buyer.publicDistrict}) và Người bán (${seller.publicDistrict}) cách nhau ${maxDistKm.toLocaleString()} km — khác thành phố/quốc gia, không thể hẹn gặp trực tiếp.`,
      maxPairDistanceKm: maxDistKm,
      sellerCity: seller.city || seller.publicDistrict,
      buyerCity: buyer.city || buyer.publicDistrict,
      computedInMs: Math.round(performance.now() - started),
      bestCafe: {
        id: hub.id,
        name: hub.name,
        brand: hub.name.split(' ')[0],
        address: hub.address,
        district: hub.district || hub.city,
        city: hub.city,
        countryCode: hub.countryCode,
        latitude: hub.latitude,
        longitude: hub.longitude,
        rating: hub.rating,
        googleMapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${hub.latitude},${hub.longitude}`,
        fairnessMetrics: {
          fairnessScore: 0,
          meanDurationMin: 0,
          maxDiffMin: 0,
          stdDevMin: 0,
        },
      },
      parties: [
        {
          role: 'SELLER',
          participantId: 'seller',
          participantName: seller.name,
          publicDistrict: seller.publicDistrict,
          avatarCode: seller.avatarCode,
          durationSec: Math.round((sKm / 30) * 3600),
          durationMin: Number(((sKm / 30) * 60).toFixed(1)),
          distanceMeters: Math.round(sKm * 1000),
          distanceKm: sKm,
        },
        {
          role: 'BUYER',
          participantId: 'buyer',
          participantName: buyer.name,
          publicDistrict: buyer.publicDistrict,
          avatarCode: buyer.avatarCode,
          durationSec: Math.round((bKm / 30) * 3600),
          durationMin: Number(((bKm / 30) * 60).toFixed(1)),
          distanceMeters: Math.round(bKm * 1000),
          distanceKm: bKm,
        },
      ],
    };
  };

  // Privacy: Try Quân's backend POST /api/v1/fair-meet/calculate OR public OSRM Table API.
  // Never store or emit private origin lat/lng in FairMeetCalculation!
  try {
    const res = await fetchWithTimeout(
      apiUrl('/api/v1/fair-meet/calculate'),
      {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          venueId: hub.backendId,
          countryCode: seller.countryCode,
          city: seller.city,
          participants: [
            {
              id: 'seller',
              name: seller.name,
              city: seller.city,
              latitude: seller.latitude,
              longitude: seller.longitude,
            },
            {
              id: 'buyer',
              name: buyer.name,
              city: buyer.city,
              latitude: buyer.latitude,
              longitude: buyer.longitude,
            },
          ],
        }),
      },
      12000
    );
    if (res.status === 422) {
      const errData = await res.json();
      if (
        errData?.code === 'FAIRMEET_OUT_OF_REGION' ||
        errData?.code === 'FAIRMEET_NO_SAFE_HUB_IN_RADIUS'
      ) {
        return buildOutOfRegionResult(
          'VIORIS_BACKEND',
          String(errData.error || ''),
          Number(errData.maxPairDistanceKm || pairDistanceKm)
        );
      }
    }
    if (res.ok) {
      const data = await res.json();
      if (data?.success && !data?.backendOffline && data?.bestCafe) {
        const estimates = (data.travelEstimates || data.routes || []) as Array<
          Record<string, unknown>
        >;
        const sEst = estimates[0] ?? {};
        const bEst = estimates[1] ?? {};
        const cafe = data.bestCafe;
        const cafeLat = Number(cafe.latitude);
        const cafeLng = Number(cafe.longitude);

        return {
          source: 'VIORIS_BACKEND',
          privacyProtected: true,
          outOfRegion: false,
          maxPairDistanceKm: pairDistanceKm,
          sellerCity: seller.city,
          buyerCity: buyer.city,
          computedInMs: Number(data.computedInMs || Math.round(performance.now() - started)),
          bestCafe: {
            id: String(cafe.id),
            name: String(cafe.name),
            brand: String(cafe.brand || 'Safe Hub'),
            address: String(cafe.address || ''),
            district: String(cafe.district || ''),
            city: cafe.city ? String(cafe.city) : undefined,
            countryCode: (cafe.countryCode as RegionCode) || undefined,
            latitude: cafeLat,
            longitude: cafeLng,
            rating: Number(cafe.rating || 4.7),
            googleMapsUrl:
              cafe.googleMapsUrl
                ? String(cafe.googleMapsUrl)
                : `https://www.google.com/maps/dir/?api=1&destination=${cafeLat},${cafeLng}`,
            fairnessMetrics: {
              fairnessScore: Number(cafe.fairnessMetrics?.fairnessScore ?? 92.4),
              meanDurationMin: Number(cafe.fairnessMetrics?.meanDurationMin ?? 8.5),
              maxDiffMin: Number(cafe.fairnessMetrics?.maxDiffMin ?? 2.2),
              stdDevMin: Number(cafe.fairnessMetrics?.stdDevMin ?? 1.1),
            },
          },
          parties: [
            {
              role: 'SELLER',
              participantId: 'seller',
              participantName: seller.name,
              publicDistrict: seller.publicDistrict,
              avatarCode: seller.avatarCode,
              durationSec: Number(sEst.durationSec || 450),
              durationMin: Number(sEst.durationMin || 7.5),
              distanceMeters: Number(sEst.distanceMeters || 2100),
              distanceKm: Number(sEst.distanceKm || 2.1),
            },
            {
              role: 'BUYER',
              participantId: 'buyer',
              participantName: buyer.name,
              publicDistrict: buyer.publicDistrict,
              avatarCode: buyer.avatarCode,
              durationSec: Number(bEst.durationSec || 510),
              durationMin: Number(bEst.durationMin || 8.5),
              distanceMeters: Number(bEst.distanceMeters || 2500),
              distanceKm: Number(bEst.distanceKm || 2.5),
            },
          ],
        };
      }
    }
  } catch {
    // Fallback cleanly to local radius check + OSRM Table API without storing origins
  }

  if (
    pairDistanceMeters > OUT_OF_REGION_DISTANCE_METERS ||
    sellerHubMeters > 70_000 ||
    buyerHubMeters > 90_000 ||
    cityMismatchWithDistance
  ) {
    return buildOutOfRegionResult('PRESET_STREET_CACHE');
  }

  try {
    const url = `${OSRM_PUBLIC_URL}/table/v1/driving/${seller.longitude},${seller.latitude};${buyer.longitude},${buyer.latitude};${hub.longitude},${hub.latitude}?sources=0;1&destinations=2&annotations=duration,distance`;
    const res = await fetchWithTimeout(url, {}, 5000);
    if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
    const data = await res.json();
    const d0Sec = Number(data?.durations?.[0]?.[0] || 480);
    const d1Sec = Number(data?.durations?.[1]?.[0] || 520);
    const dist0M = Number(data?.distances?.[0]?.[0] || 2200);
    const dist1M = Number(data?.distances?.[1]?.[0] || 2400);

    const m0 = Number((d0Sec / 60).toFixed(1));
    const m1 = Number((d1Sec / 60).toFixed(1));
    const meanMin = (m0 + m1) / 2;
    const maxDiffMin = Math.abs(m0 - m1);
    const stdDevMin = maxDiffMin / 2;
    const fairnessScore = Number(
      Math.max(20, Math.min(99.2, 100 - stdDevMin * 3.5 - meanMin * 0.7)).toFixed(1)
    );

    return {
      source: 'OSRM_PUBLIC_LIVE',
      privacyProtected: true,
      computedInMs: Math.round(performance.now() - started),
      bestCafe: {
        id: hub.id,
        name: hub.name,
        brand: hub.name.split(' ')[0],
        address: hub.address,
        district: hub.district || hub.city,
        city: hub.city,
        countryCode: hub.countryCode,
        latitude: hub.latitude,
        longitude: hub.longitude,
        rating: hub.rating,
        googleMapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${hub.latitude},${hub.longitude}`,
        fairnessMetrics: {
          fairnessScore,
          meanDurationMin: Number(meanMin.toFixed(1)),
          maxDiffMin: Number(maxDiffMin.toFixed(1)),
          stdDevMin: Number(stdDevMin.toFixed(2)),
        },
      },
      parties: [
        {
          role: 'SELLER',
          participantId: 'seller',
          participantName: seller.name,
          publicDistrict: seller.publicDistrict,
          avatarCode: seller.avatarCode,
          durationSec: Math.round(d0Sec),
          durationMin: m0,
          distanceMeters: Math.round(dist0M),
          distanceKm: Number((dist0M / 1000).toFixed(2)),
        },
        {
          role: 'BUYER',
          participantId: 'buyer',
          participantName: buyer.name,
          publicDistrict: buyer.publicDistrict,
          avatarCode: buyer.avatarCode,
          durationSec: Math.round(d1Sec),
          durationMin: m1,
          distanceMeters: Math.round(dist1M),
          distanceKm: Number((dist1M / 1000).toFixed(2)),
        },
      ],
    };
  } catch {
    const dist0M = Math.max(500, Math.round(haversineMeters(seller, hub)));
    const dist1M = Math.max(500, Math.round(haversineMeters(buyer, hub)));
    const m0 = Number(((dist0M / 1000 / 26) * 60).toFixed(1));
    const m1 = Number(((dist1M / 1000 / 26) * 60).toFixed(1));
    const meanMin = (m0 + m1) / 2;
    const diff = Math.abs(m0 - m1);
    const fairnessScore = Number(Math.max(25, Math.min(98.5, 100 - diff * 2.5 - meanMin * 0.7)).toFixed(1));

    return {
      source: 'PRESET_STREET_CACHE',
      privacyProtected: true,
      computedInMs: 14,
      bestCafe: {
        ...PRESET_FAIR_MEET_CALCULATION.bestCafe,
        id: hub.id,
        name: hub.name,
        brand: hub.name.split(' ')[0],
        address: hub.address,
        district: hub.district || hub.city,
        city: hub.city,
        countryCode: hub.countryCode,
        latitude: hub.latitude,
        longitude: hub.longitude,
        rating: hub.rating,
        googleMapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${hub.latitude},${hub.longitude}`,
        fairnessMetrics: {
          fairnessScore,
          meanDurationMin: Number(meanMin.toFixed(1)),
          maxDiffMin: Number(diff.toFixed(1)),
          stdDevMin: Number((diff / 2).toFixed(2)),
        },
      },
      parties: [
        {
          role: 'SELLER',
          participantId: 'seller',
          participantName: seller.name,
          publicDistrict: seller.publicDistrict,
          avatarCode: seller.avatarCode,
          durationSec: Math.round(m0 * 60),
          durationMin: m0,
          distanceMeters: dist0M,
          distanceKm: Number((dist0M / 1000).toFixed(2)),
        },
        {
          role: 'BUYER',
          participantId: 'buyer',
          participantName: buyer.name,
          publicDistrict: buyer.publicDistrict,
          avatarCode: buyer.avatarCode,
          durationSec: Math.round(m1 * 60),
          durationMin: m1,
          distanceMeters: dist1M,
          distanceKm: Number((dist1M / 1000).toFixed(2)),
        },
      ],
    };
  }
}

export async function bookFairMeetWithEscrowApi(params: {
  listing: C2CListing;
  seller: {
    name: string;
    publicDistrict: string;
    avatarCode: string;
    latitude: number;
    longitude: number;
  };
  buyer: {
    name: string;
    publicDistrict: string;
    avatarCode: string;
    latitude: number;
    longitude: number;
  };
  hub: SafeExchangeHub;
  buyerId?: string;
}): Promise<{
  ok: boolean;
  fromBackend: boolean;
  bookingId: string;
  buyerNewBalance?: number;
  fairMeet?: FairMeetCalculation;
  error?: string;
}> {
  const { listing, seller, buyer, hub, buyerId } = params;

  if (
    listing.backendId &&
    buyerId &&
    !buyerId.startsWith('local-') &&
    (!listing.sellerId || buyerId !== listing.sellerId)
  ) {
    try {
      const scheduledAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
      const res = await fetchWithTimeout(
        apiUrl('/api/v1/fair-meet/book-meetup'),
        {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            listingId: listing.backendId,
            buyerId,
            venueId: hub.backendId,
            buyerLocation: { lat: buyer.latitude, lng: buyer.longitude },
            sellerLocation: { lat: seller.latitude, lng: seller.longitude },
            scheduledAt,
            notes: `Fair-Meet escrow 50 CR (${listing.skuCode})`,
          }),
        },
        25000
      );
      const data = await res.json();
      if (data?.backendOffline) {
        return {
          ok: false,
          fromBackend: false,
          bookingId: '',
          error: 'Server đang khởi động hoặc ngoại tuyến. Không thể đặt lịch Escrow.',
        };
      }
      if (!res.ok) {
        return {
          ok: false,
          fromBackend: true,
          bookingId: '',
          error: data?.error || `HTTP ${res.status}`,
        };
      }
      const cafe = data.bestCafe;
      const cafeLat = Number(cafe.latitude);
      const cafeLng = Number(cafe.longitude);
      const est = (data.travelEstimates || data.routes || []) as Array<Record<string, unknown>>;
      const sEst = est[0] ?? {};
      const bEst = est[1] ?? {};
      const resolvedBalance = data.escrow?.buyerRemainingCredits ?? data.buyerNewBalance;

      return {
        ok: true,
        fromBackend: true,
        bookingId: String(data.booking?.id),
        buyerNewBalance: resolvedBalance !== undefined ? Number(resolvedBalance) : undefined,
        fairMeet: {
          source: 'VIORIS_BACKEND',
          privacyProtected: true,
          computedInMs: 45,
          bestCafe: {
            id: String(cafe.id),
            name: String(cafe.name),
            brand: String(cafe.brand || 'Safe Hub'),
            address: String(cafe.address || ''),
            district: String(cafe.district || ''),
            latitude: cafeLat,
            longitude: cafeLng,
            rating: Number(cafe.rating || 4.7),
            googleMapsUrl:
              cafe.googleMapsUrl
                ? String(cafe.googleMapsUrl)
                : `https://www.google.com/maps/dir/?api=1&destination=${cafeLat},${cafeLng}`,
            fairnessMetrics: {
              fairnessScore: Number(cafe.fairnessMetrics?.fairnessScore ?? 93),
              meanDurationMin: Number(cafe.fairnessMetrics?.meanDurationMin ?? 8.5),
              maxDiffMin: Number(cafe.fairnessMetrics?.maxDiffMin ?? 2.1),
              stdDevMin: Number(cafe.fairnessMetrics?.stdDevMin ?? 1.05),
            },
          },
          parties: [
            {
              role: 'SELLER',
              participantId: 'seller',
              participantName: seller.name,
              publicDistrict: seller.publicDistrict,
              avatarCode: seller.avatarCode,
              durationSec: Number(sEst.durationSec || 450),
              durationMin: Number(sEst.durationMin || 7.5),
              distanceMeters: Number(sEst.distanceMeters || 2100),
              distanceKm: Number(sEst.distanceKm || 2.1),
            },
            {
              role: 'BUYER',
              participantId: 'buyer',
              participantName: buyer.name,
              publicDistrict: buyer.publicDistrict,
              avatarCode: buyer.avatarCode,
              durationSec: Number(bEst.durationSec || 510),
              durationMin: Number(bEst.durationMin || 8.5),
              distanceMeters: Number(bEst.distanceMeters || 2400),
              distanceKm: Number(bEst.distanceKm || 2.4),
            },
          ],
        },
      };
    } catch (err) {
      return {
        ok: false,
        fromBackend: true,
        bookingId: '',
        error: formatApiError(err, 'Lỗi kết nối API Fair-Meet Book Meetup.'),
      };
    }
  }

  const fairMeet = await calculateTwoPersonFairMeet({ seller, buyer, hub });
  if (fairMeet.outOfRegion) {
    return {
      ok: false,
      fromBackend: false,
      bookingId: '',
      error: fairMeet.outOfRegionReason || 'Khác khu vực, không thể đặt hẹn Fair-Meet.',
      fairMeet,
    };
  }
  return {
    ok: true,
    fromBackend: false,
    bookingId: `local-book-${Date.now()}`,
    fairMeet,
  };
}

export async function confirmMeetupBookingApi(bookingId: string): Promise<{
  ok: boolean;
  fromBackend: boolean;
  refundedEach: number;
  buyerBalance?: number;
  error?: string;
}> {
  if (bookingId && !bookingId.startsWith('local-')) {
    try {
      const res = await fetchWithTimeout(
        apiUrl(`/api/v1/fair-meet/bookings/${encodeURIComponent(bookingId)}/confirm`),
        { method: 'POST', headers: authHeaders() },
        25000
      );
      const data = await res.json();
      if (res.ok && data?.success && !data?.backendOffline) {
        return {
          ok: true,
          fromBackend: true,
          refundedEach: Number(data.refundedEach || 50),
          buyerBalance: data.buyerBalance !== undefined ? Number(data.buyerBalance) : undefined,
        };
      }
      return {
        ok: false,
        fromBackend: !data?.backendOffline,
        refundedEach: 0,
        error: data?.error || `HTTP ${res.status}`,
      };
    } catch (err) {
      return {
        ok: false,
        fromBackend: true,
        refundedEach: 0,
        error: formatApiError(err, 'Không thể xác nhận đã gặp trên server. Ví không thay đổi.'),
      };
    }
  }
  return {
    ok: true,
    fromBackend: false,
    refundedEach: 50,
  };
}

export async function reportMeetupNoShowApi(
  bookingId: string,
  absentParty: 'BUYER' | 'SELLER' = 'SELLER'
): Promise<{
  ok: boolean;
  fromBackend: boolean;
  awardedCredits: number;
  presentUserBalance?: number;
  error?: string;
}> {
  if (bookingId && !bookingId.startsWith('local-')) {
    try {
      const res = await fetchWithTimeout(
        apiUrl(`/api/v1/fair-meet/bookings/${encodeURIComponent(bookingId)}/report-noshow`),
        {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ absentParty }),
        },
        25000
      );
      const data = await res.json();
      if (res.ok && data?.success && !data?.backendOffline) {
        return {
          ok: true,
          fromBackend: true,
          awardedCredits: Number(data.presentUserAwardedCredits || 75),
          presentUserBalance:
            data.presentUserBalance !== undefined ? Number(data.presentUserBalance) : undefined,
        };
      }
      return {
        ok: false,
        fromBackend: !data?.backendOffline,
        awardedCredits: 0,
        error: data?.error || `HTTP ${res.status}`,
      };
    } catch (err) {
      return {
        ok: false,
        fromBackend: true,
        awardedCredits: 0,
        error: formatApiError(err, 'Không thể gửi báo bùng hẹn lên server.'),
      };
    }
  }
  return {
    ok: true,
    fromBackend: false,
    awardedCredits: 75,
  };
}

export async function fetchUserMeetupBookingsApi(
  userId?: string
): Promise<MeetupBookingRecord[] | null> {
  if (!userId || userId.startsWith('local-') || !getStoredJwt()) return null;
  try {
    const res = await fetchWithTimeout(
      apiUrl('/api/v1/fair-meet/bookings/my'),
      { headers: authHeaders() },
      20000
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.success || data?.backendOffline || !Array.isArray(data?.bookings)) {
      return null;
    }

    return data.bookings.map((b: Record<string, unknown>, idx: number) => {
      const venue = (b.venue as Record<string, unknown> | undefined) ?? {};
      const listing = (b.listing as Record<string, unknown> | undefined) ?? {};
      const rawStatus = String(b.escrowStatus || 'LOCKED_BOTH').toUpperCase();
      const escrowStatus: MeetupBookingRecord['escrowStatus'] =
        rawStatus === 'COMPLETED_RELEASED'
          ? 'COMPLETED_RELEASED'
          : rawStatus === 'NO_SHOW_FORFEITED'
            ? 'NO_SHOW_FORFEITED'
            : 'LOCKED_BOTH';
      const lat = Number(venue.latitude || 10.7731);
      const lng = Number(venue.longitude || 106.7011);
      return {
        id: String(b.id || `bk-${idx + 1}`),
        fromBackend: true,
        listingId: String(b.listingId || listing.id || ''),
        listingTitle: String(listing.title || b.notes || 'Fair-Meet Collectible Meetup'),
        skuCode: 'C2C-ESCROW',
        escrowStatus,
        depositCreditsEach: Number(b.depositCreditsEach || 50),
        venueName: String(venue.name || 'Safe Exchange Hub'),
        venueDistrict: String(venue.district || venue.city || 'District 1'),
        venueAddress: String(venue.address || ''),
        venueLat: lat,
        venueLng: lng,
        googleMapsUrl:
          b.googleMapsUrl
            ? String(b.googleMapsUrl)
            : `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
        fairnessScore: Number(b.fairnessScore || 92),
        scheduledAt: String(b.scheduledAt || b.createdAt || new Date().toISOString()),
        parties: [],
      };
    });
  } catch {
    return null;
  }
}

/* ============================================================================
 * 6. Unified Topup Packages (PayOS VietQR VN + Gumroad Global License Redeem)
 * ============================================================================ */

export interface TopupPackageSpec {
  packageId: TopupPackageId;
  name: string;
  credits: number;
  bonusLabel: string | null;
  vnd: number;
  usd: number;
  gbp: number;
  gumroadUrl: string;
  gumroadProductId: string;
}

export const VIORIS_TOPUP_PACKAGES: readonly TopupPackageSpec[] = [
  {
    packageId: 'PACK_STARTER',
    name: 'Starter',
    credits: 100,
    bonusLabel: null,
    vnd: 255000,
    usd: 9.99,
    gbp: 7.99,
    gumroadUrl: 'https://huychau.gumroad.com/l/vioris-starter?wanted=true',
    gumroadProductId: 'ivD4_2aBgsu-K2xfStEBpw==',
  },
  {
    packageId: 'PACK_HUNTER',
    name: 'Hunter',
    credits: 240,
    bonusLabel: '+20%',
    vnd: 510000,
    usd: 19.99,
    gbp: 15.99,
    gumroadUrl: 'https://huychau.gumroad.com/l/vioris-hunter?wanted=true',
    gumroadProductId: 'tOkVVQcnKybP_91RKNK6Hg==',
  },
  {
    packageId: 'PACK_VIP',
    name: 'VIP',
    credits: 550,
    bonusLabel: '+37%',
    vnd: 1020000,
    usd: 39.99,
    gbp: 31.99,
    gumroadUrl: 'https://huychau.gumroad.com/l/vioris-vip?wanted=true',
    gumroadProductId: '92m73laoWxXI7pMnf6Lpbg==',
  },
];

export async function createPayOSTopupOrder(params: {
  userId?: string;
  packageId?: TopupPackageId;
  amountVnd: number;
  credits: number;
  description?: string;
}): Promise<PayOSOrderResult> {
  const { userId, packageId, amountVnd, credits, description } = params;
  if (userId && !userId.startsWith('local-')) {
    try {
      const res = await fetchWithTimeout(
        apiUrl('/api/v1/wallet/payos/create'),
        {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            userId,
            packageId,
            amountVnd,
            credits,
            description: description || `VIORIS ${credits} CR`,
            returnUrl: `${window.location.origin}${window.location.pathname}?tab=wallet&payos=success`,
            cancelUrl: `${window.location.origin}${window.location.pathname}?tab=wallet&payos=cancel`,
          }),
        },
        15000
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
      // Offline preview fallback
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

export async function confirmPayOSOrderApi(params: {
  userId?: string;
  orderCode: string | number;
  fallbackCredits?: number;
}): Promise<{
  ok: boolean;
  fromBackend: boolean;
  mode?: string;
  duplicate?: boolean;
  creditsAdded?: number;
  newBalance?: number;
  error?: string;
}> {
  const { userId, orderCode, fallbackCredits = 0 } = params;
  if (userId && !userId.startsWith('local-')) {
    try {
      const res = await fetchWithTimeout(
        apiUrl('/api/v1/wallet/payos/confirm'),
        {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ orderCode }),
        },
        25000
      );
      const data = await res.json();
      if (data?.backendOffline) {
        return {
          ok: false,
          fromBackend: false,
          error: 'Server đang khởi động hoặc ngoại tuyến. Chưa xác nhận nạp PayOS được.',
        };
      }
      if (!res.ok || !data?.success) {
        return {
          ok: false,
          fromBackend: true,
          error: data?.message || data?.error || `HTTP ${res.status}`,
        };
      }
      return {
        ok: true,
        fromBackend: true,
        mode: data.mode ? String(data.mode) : undefined,
        duplicate: Boolean(data.duplicate),
        creditsAdded: Number(data.creditsAdded ?? 0),
        newBalance: data.newBalance !== undefined ? Number(data.newBalance) : undefined,
      };
    } catch (err) {
      return {
        ok: false,
        fromBackend: true,
        error: formatApiError(err, 'Lỗi kết nối API PayOS Confirm.'),
      };
    }
  }

  return {
    ok: true,
    fromBackend: false,
    mode: 'OFFLINE_PREVIEW',
    creditsAdded: fallbackCredits,
  };
}

const offlineRedeemedGumroadKeys = new Set<string>();

export async function redeemGumroadLicenseApi(params: {
  userId?: string;
  licenseKey: string;
  packageId: TopupPackageId;
  fallbackCredits?: number;
}): Promise<{
  ok: boolean;
  fromBackend: boolean;
  duplicate?: boolean;
  packageId?: TopupPackageId;
  creditsAdded?: number;
  newBalance?: number;
  error?: string;
}> {
  const cleanedKey = params.licenseKey.trim();
  if (!cleanedKey) {
    return {
      ok: false,
      fromBackend: false,
      error: 'Vui lòng nhập Gumroad License Key.',
    };
  }

  const pkg = VIORIS_TOPUP_PACKAGES.find((p) => p.packageId === params.packageId);
  const resolvedCredits = pkg?.credits ?? params.fallbackCredits ?? 100;

  if (params.userId && !params.userId.startsWith('local-')) {
    try {
      const res = await fetchWithTimeout(
        apiUrl('/api/v1/wallet/gumroad/redeem'),
        {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            licenseKey: cleanedKey,
            packageId: params.packageId,
          }),
        },
        25000
      );
      const data = await res.json();
      if (data?.backendOffline) {
        return {
          ok: false,
          fromBackend: false,
          error: 'Server đang khởi động hoặc ngoại tuyến. Chưa thể xác thực Gumroad License Key.',
        };
      }
      if (!res.ok || !data?.success) {
        return {
          ok: false,
          fromBackend: true,
          error: data?.message || data?.error || `HTTP ${res.status}`,
        };
      }
      return {
        ok: true,
        fromBackend: true,
        duplicate: Boolean(data.duplicate),
        packageId: (data.packageId as TopupPackageId) || params.packageId,
        creditsAdded: Number(data.creditsAdded ?? resolvedCredits),
        newBalance: data.newBalance !== undefined ? Number(data.newBalance) : undefined,
      };
    } catch (err) {
      return {
        ok: false,
        fromBackend: true,
        error: formatApiError(err, 'Lỗi kết nối API Gumroad Redeem.'),
      };
    }
  }

  const normalizedOfflineKey = cleanedKey.toUpperCase();
  if (offlineRedeemedGumroadKeys.has(normalizedOfflineKey)) {
    return {
      ok: false,
      fromBackend: false,
      duplicate: true,
      error: 'License Key này đã được sử dụng trong phiên QA Offline.',
    };
  }
  offlineRedeemedGumroadKeys.add(normalizedOfflineKey);

  return {
    ok: true,
    fromBackend: false,
    packageId: params.packageId,
    creditsAdded: resolvedCredits,
  };
}

export interface GlobalStripeCheckoutResult {
  ok: boolean;
  fromBackend: boolean;
  mode?: string;
  sessionId?: string;
  checkoutUrl?: string;
  error?: string;
}

/**
 * REAL Stripe Global Checkout (USD / GBP — Card / Apple Pay / Google Pay)
 * Calls POST /api/v1/wallet/global/create-checkout and returns hosted checkoutUrl.
 * Credits are ONLY added when Stripe Webhook verifies payment on the backend.
 */
export async function createGlobalStripeCheckoutApi(params: {
  credits: number;
  currency: 'USD' | 'GBP';
}): Promise<GlobalStripeCheckoutResult> {
  try {
    const baseReturn = `${window.location.origin}${window.location.pathname}`;
    const res = await fetchWithTimeout(
      apiUrl('/api/v1/wallet/global/create-checkout'),
      {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          credits: params.credits,
          currency: params.currency,
          successUrl: `${baseReturn}?tab=wallet&stripe=success&session_id={CHECKOUT_SESSION_ID}`,
          cancelUrl: `${baseReturn}?tab=wallet&stripe=cancel`,
        }),
      },
      15000
    );
    const data = await res.json();
    if (data?.backendOffline) {
      return {
        ok: false,
        fromBackend: false,
        error: 'Backend is offline. Connect Vioris Backend to process real Stripe Checkout.',
      };
    }
    if (!res.ok || !data?.payment?.checkoutUrl) {
      return {
        ok: false,
        fromBackend: true,
        error: data?.message || data?.error || `HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      fromBackend: true,
      mode: data.mode,
      sessionId: String(data.payment.sessionId),
      checkoutUrl: String(data.payment.checkoutUrl),
    };
  } catch (err) {
    return {
      ok: false,
      fromBackend: false,
      error: formatApiError(err, 'Network error creating Stripe Checkout'),
    };
  }
}

/* ============================================================================
 * 7. Real-Time Drop Restock Stream (SSE when available + Auto-Monitor Polling)
 * ============================================================================ */

export interface RealtimeDropEvent {
  skuCode: string;
  name: string;
  stockStatus?: string;
  checkoutUrl?: string | null;
}

export function subscribeRealtimeMonitor(params: {
  currency: CurrencyCode;
  enabled: boolean;
  onFeedUpdate: (items: DropCatalogItem[], source: 'VIORIS_BACKEND' | 'LOCAL_SNAPSHOT') => void;
  onRestockAlert: (event: RealtimeDropEvent) => void;
}): () => void {
  const { currency, enabled, onFeedUpdate, onRestockAlert } = params;
  if (!enabled) return () => {};

  let disposed = false;
  let eventSource: EventSource | null = null;
  let pollTimer: number | null = null;
  let lastCycleCount = -1;
  let lastAlertsCount = -1;
  const knownLiveIds = new Set<string>();

  const pollOnce = async () => {
    if (disposed) return;
    const status = await fetchMonitorStatusApi();
    if (disposed || !status.ok) return;

    const cycleAdvanced = lastCycleCount !== -1 && status.cycleCount > lastCycleCount;
    const alertTriggered = lastAlertsCount !== -1 && status.restockAlertsCreated > lastAlertsCount;
    lastCycleCount = status.cycleCount;
    lastAlertsCount = status.restockAlertsCreated;

    if (cycleAdvanced || alertTriggered || knownLiveIds.size === 0) {
      const feed = await fetchLiveDropFeed(currency);
      if (disposed) return;
      onFeedUpdate(feed.items, feed.source);

      if (knownLiveIds.size === 0) {
        feed.items.forEach((item) => {
          if (item.status === 'LIVE_DROP') knownLiveIds.add(item.id);
        });
      } else {
        const newlyLive = feed.items.find(
          (item) => item.status === 'LIVE_DROP' && !knownLiveIds.has(item.id)
        );
        feed.items.forEach((item) => {
          if (item.status === 'LIVE_DROP') knownLiveIds.add(item.id);
        });
        if (newlyLive || alertTriggered) {
          onRestockAlert({
            skuCode: newlyLive?.skuCode || 'PM-675-MAC-SEC',
            name: newlyLive?.nameVi || 'PopMart / Concert Secret Restock',
            stockStatus: 'IN_STOCK',
            checkoutUrl: newlyLive?.capturedCartUrl ?? null,
          });
        }
      }
    }
  };

  void (async () => {
    const health = await checkBackendHealthApi();
    if (disposed || !health.ok) return;

    if (health.sseSupported && typeof EventSource !== 'undefined') {
      try {
        const token = getStoredJwt();
        const streamUrl = token
          ? `${apiUrl('/api/v1/monitor/stream')}?token=${encodeURIComponent(token)}`
          : apiUrl('/api/v1/monitor/stream');
        eventSource = new EventSource(streamUrl);
        eventSource.addEventListener('restock', (ev) => {
          try {
            const payload = JSON.parse((ev as MessageEvent).data) as RealtimeDropEvent;
            onRestockAlert(payload);
            void pollOnce();
          } catch {
            // Ignore malformed SSE payload
          }
        });
      } catch {
        // Fallback smoothly to monitor polling
      }
    }

    await pollOnce();
    pollTimer = window.setInterval(() => {
      void pollOnce();
    }, 20000);
  })();

  return () => {
    disposed = true;
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  };
}
