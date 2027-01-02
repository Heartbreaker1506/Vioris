export type TabId = 'radar' | 'queue' | 'fairmeet' | 'wallet';

export type RegionCode = 'US' | 'UK' | 'VN';
export type CurrencyCode = 'USD' | 'GBP' | 'VND';
export type DropCategory = 'ALL' | 'ART_TOYS' | 'CONCERT_TICKETS';
export type DropStatusFilter = 'ALL' | 'LIVE_DROP' | 'UPCOMING_DROP';
export type DemoPreset = 'BUYER_VN' | 'SELLER_VN' | 'BUYER_US' | 'SELLER_UK';
export type TopupPackageId = 'PACK_STARTER' | 'PACK_HUNTER' | 'PACK_VIP';

export interface DropCatalogItem {
  id: string;
  backendId?: string;
  rank: number;
  brand: string;
  category: 'ART_TOYS' | 'CONCERT_TICKETS';
  nameVi: string;
  nameEn: string;
  skuCode: string;
  retailPlatform: string;
  resaleSource: string;
  platformCountry?: RegionCode;
  retailPriceVnd: number;
  resalePriceVnd: number;
  profitVnd: number;
  roiPct: number;
  imageUrl: string;
  productUrl?: string | null;
  status: 'LIVE_DROP' | 'UPCOMING_DROP';
  countdownSec: number;
  stockLabel: number;
  capturedCartUrl?: string | null;
}

export interface SafeExchangeHub {
  id: string;
  backendId?: string;
  countryCode: RegionCode;
  city: string;
  district: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  rating: number;
  parkingNote: string;
  googlePlaceId?: string;
  googleMapsUrl?: string;
}

export interface DistrictOption {
  id: string;
  countryCode: RegionCode;
  city: string;
  labelVi: string;
  labelEn: string;
  latitude: number;
  longitude: number;
}

export interface C2CListing {
  id: string;
  backendId?: string;
  sellerId?: string;
  skuId: string;
  skuCode: string;
  countryCode: RegionCode;
  city: string;
  type: 'PASS' | 'TRADE';
  titleEn: string;
  titleVi: string;
  descriptionVi?: string;
  descriptionEn?: string;
  wantsEn?: string;
  wantsVi?: string;
  sellerName: string;
  sellerAvatar: string;
  district: string;
  suggestedHubName?: string;
  latitude: number;
  longitude: number;
  priceVnd: number;
  priceUsd?: number;
  priceGbp?: number;
  condition: string;
  imageUrl: string;
  verified: boolean;
}

export interface QueuedSlotEntry {
  queueId?: string;
  skuId: string;
  targetBackendId?: string;
  skuCode: string;
  nameVi: string;
  nameEn: string;
  stockLabel: number;
  profitVnd: number;
  imageUrl: string;
  rank: number;
  stakedCredits: number;
  status: 'TRACKING' | 'CART_CAPTURED';
  capturedCartUrl?: string | null;
  paidByBackend?: boolean;
  joinedAtIso: string;
}

export interface EscrowTransactionEntry {
  id: string;
  type:
    | 'TOPUP'
    | 'PAYOS_TOPUP'
    | 'GUMROAD_TOPUP'
    | 'STRIPE_TOPUP'
    | 'MEETUP_ESCROW_LOCK'
    | 'MEETUP_ESCROW_RELEASE'
    | 'MEETUP_ESCROW_FORFEIT'
    | 'CART_CAPTURE_PAYMENT'
    | 'STAKE_QUEUE'
    | 'FAIR_MEET_BOOST'
    | 'REFUND'
    | 'BONUS';
  amount: number;
  balanceAfter?: number;
  currency?: CurrencyCode;
  amountFiat?: number;
  description: string;
  createdAt: string;
  referenceId?: string;
}

export interface WalletProfile {
  userId: string;
  fullName: string;
  email: string;
  tier: 'FREE' | 'VIP' | 'PRO';
  credits: number;
  countryCode?: RegionCode;
  preferredCurrency?: CurrencyCode;
  source: 'VIORIS_BACKEND' | 'LOCAL_SNAPSHOT';
  transactions: EscrowTransactionEntry[];
}

export interface PayOSOrderResult {
  mode: 'PAYOS_LIVE' | 'PAYOS_SANDBOX_PREVIEW' | 'OFFLINE_PREVIEW';
  creditsToAdd: number;
  payment: {
    bin: string;
    checkoutUrl: string;
    accountNumber: string;
    accountName: string;
    amount: number;
    description: string;
    orderCode: number | string;
    qrCode: string;
  };
}

export interface MeetupPartyEstimate {
  role: 'SELLER' | 'BUYER';
  participantId: string;
  participantName: string;
  publicDistrict: string;
  avatarCode: string;
  durationSec: number;
  durationMin: number;
  distanceMeters: number;
  distanceKm: number;
}

export interface PartnerVenue {
  id: string;
  name: string;
  brand: string;
  address: string;
  district: string;
  city?: string;
  countryCode?: RegionCode;
  latitude: number;
  longitude: number;
  rating: number;
  priceRange?: string;
  openHours?: string;
  googleMapsUrl?: string;
  fairnessMetrics: {
    fairnessScore: number;
    meanDurationMin: number;
    maxDiffMin: number;
    stdDevMin: number;
  };
}

export type ServerWakeState = 'online' | 'waking' | 'offline';

export interface FairMeetCalculation {
  source: 'VIORIS_BACKEND' | 'OSRM_PUBLIC_LIVE' | 'PRESET_STREET_CACHE';
  privacyProtected: boolean;
  outOfRegion?: boolean;
  outOfRegionReason?: string;
  maxPairDistanceKm?: number;
  sellerCity?: string;
  buyerCity?: string;
  bestCafe: PartnerVenue;
  parties: MeetupPartyEstimate[];
  computedInMs: number;
}

export interface MeetupBookingRecord {
  id: string;
  fromBackend: boolean;
  listingId: string;
  listingTitle: string;
  skuCode: string;
  escrowStatus: 'LOCKED_BOTH' | 'COMPLETED_RELEASED' | 'NO_SHOW_FORFEITED';
  depositCreditsEach: number;
  venueName: string;
  venueDistrict: string;
  venueAddress: string;
  venueLat: number;
  venueLng: number;
  googleMapsUrl: string;
  fairnessScore: number;
  scheduledAt: string;
  parties: MeetupPartyEstimate[];
}

export interface CreateTradePayload {
  sellerId?: string;
  targetId?: string;
  title: string;
  description: string;
  listingType: 'SELL' | 'TRADE' | 'BOTH';
  condition: 'SEALED' | 'OPENED_BOX' | 'TICKET_TRANSFER';
  price: number;
  currency: CurrencyCode;
  countryCode: RegionCode;
  districtLabel: string;
  city: string;
  skuCode: string;
  wantedNote?: string;
  meetupLat: number;
  meetupLng: number;
}

// Legacy compatibility types (kept minimal if referenced)
export interface GeoJsonLineString {
  type: 'LineString';
  coordinates: [number, number][];
}

export interface FairMeetRoute {
  participantId: string;
  participantName: string;
  origin: { latitude: number; longitude: number };
  durationSec: number;
  durationMin: number;
  distanceMeters: number;
  distanceKm: number;
  geometry: GeoJsonLineString;
}

export interface FriendParticipant {
  id: string;
  name: string;
  shortName: string;
  district: string;
  avatarCode: string;
  latitude: number;
  longitude: number;
}
