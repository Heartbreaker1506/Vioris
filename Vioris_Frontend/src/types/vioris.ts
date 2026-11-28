export type TabId = 'radar' | 'queue' | 'fairmeet';

export type PopmartBoxStatus = 'AVAILABLE' | 'RESERVED' | 'BOUGHT';

export interface PopmartBoxSlot {
  boxNo: string;
  slotIndex: number;
  state: 0 | 1 | 2; // 0 = SUCCESS (Available), 1 = BOUGHT, 2 = RESERVED (from popmart-bot-api)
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
