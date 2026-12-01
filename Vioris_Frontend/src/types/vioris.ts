export type TabId = 'radar' | 'queue' | 'fairmeet';

export type RegionCode = 'US' | 'UK' | 'VN';
export type CurrencyCode = 'USD' | 'GBP' | 'VND';
export type DropCategory = 'ALL' | 'ART_TOYS' | 'CONCERT_TICKETS';

export interface DropCatalogItem {
  id: string;
  rank: number;
  brand: string;
  category: 'ART_TOYS' | 'CONCERT_TICKETS';
  nameVi: string;
  nameEn: string;
  skuCode: string;
  retailPlatform: string;
  resaleSource: string;
  retailPriceVnd: number;
  resalePriceVnd: number;
  profitVnd: number;
  roiPct: number;
  imageUrl: string;
  status: 'LIVE_DROP' | 'UPCOMING_DROP';
  countdownSec: number;
  stockLabel: number;
}

export interface SafeExchangeHub {
  id: string;
  city: string;
  district: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  rating: number;
  parkingNote: string;
}

export interface C2CListing {
  id: string;
  skuId: string;
  type: 'PASS' | 'TRADE';
  titleEn: string;
  titleVi: string;
  wantsEn?: string;
  wantsVi?: string;
  sellerName: string;
  sellerAvatar: string;
  district: string;
  latitude: number;
  longitude: number;
  priceVnd: number;
  condition: string;
  imageUrl: string;
  verified: boolean;
}

export type PopmartBoxStatus = 'AVAILABLE' | 'RESERVED' | 'BOUGHT';

export interface PopmartBoxSlot {
  boxNo: string;
  slotIndex: number;
  state: 0 | 1 | 2;
  status: PopmartBoxStatus;
  reservationUrl: string;
}

export interface PopmartDropItem {
  id: string;
  setId: number;
  skuId: string;
  name: string;
  shortName: string;
  series: string;
  imageUrl: string;
  retailPriceVnd: number;
  resalePriceVnd: number;
  estimatedProfitVnd: number;
  retailUsd: number;
  stockStatus: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
  availableBoxes: number;
  totalBoxes: number;
  httpStatus: number;
  latencyMs: number;
  tlsProfile: string;
  targetUrl: string;
  boxes: PopmartBoxSlot[];
  radarBlip: {
    angleDeg: number;
    distancePct: number;
    label: string;
  };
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

export interface GeoJsonLineString {
  type: 'LineString';
  coordinates: [number, number][];
}

export interface FairMeetRoute {
  participantId: string;
  participantName: string;
  origin: {
    latitude: number;
    longitude: number;
  };
  durationSec: number;
  durationMin: number;
  distanceMeters: number;
  distanceKm: number;
  geometry: GeoJsonLineString;
}

export interface PartnerVenue {
  id: string;
  name: string;
  brand: string;
  address: string;
  district: string;
  latitude: number;
  longitude: number;
  rating: number;
  priceRange?: string;
  openHours?: string;
  fairnessMetrics: {
    fairnessScore: number;
    meanDurationMin: number;
    maxDiffMin: number;
    stdDevMin: number;
  };
}

export interface FairMeetCalculation {
  source: 'VIORIS_BACKEND' | 'OSRM_PUBLIC_LIVE' | 'PRESET_STREET_CACHE';
  bestCafe: PartnerVenue;
  routes: FairMeetRoute[];
  computedInMs: number;
}
