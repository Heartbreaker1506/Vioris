import type { C2CListing, FriendParticipant, SafeExchangeHub } from '../types/vioris';
import { VERIFIED_SAFE_HUBS } from './safeExchangeHubs';

export const C2C_LISTINGS: C2CListing[] = [
  {
    id: 'c2c-1',
    skuId: 'sku-3',
    type: 'PASS',
    titleEn: 'Labubu Exciting Macaron Chestnut Cocoa (Secret V1)',
    titleVi: 'Pass Labubu Macaron Chestnut Cocoa (Secret V1)',
    sellerName: 'Minh Quân',
    sellerAvatar: 'MQ',
    district: 'Quận 1 · Bến Thành',
    latitude: 10.7725,
    longitude: 106.698,
    priceVnd: 2200000,
    condition: 'New Unseal Check Card',
    imageUrl: '/images/labubu-macaron.jpg',
    verified: true,
  },
  {
    id: 'c2c-2',
    skuId: 'sku-48',
    type: 'TRADE',
    titleEn: 'ATSH Concert Pass — Fanzone A (Pair)',
    titleVi: 'Đổi vé Concert ATSH - Fanzone A',
    wantsEn: 'Fanzone B or SVIP A (top up diff)',
    wantsVi: 'Đổi sang Fanzone B hoặc SVIP A (bù chênh lệch)',
    sellerName: 'Thảo Vy',
    sellerAvatar: 'TV',
    district: 'Bình Thạnh · Landmark 81',
    latitude: 10.795,
    longitude: 106.7218,
    priceVnd: 4950000,
    condition: 'Official Ticketbox QR',
    imageUrl: '/images/concert-vip-ticket.jpg',
    verified: true,
  },
  {
    id: 'c2c-3',
    skuId: 'sku-21',
    type: 'PASS',
    titleEn: 'CRYBABY Crying Again — Baby Blonde Secret (1/144)',
    titleVi: 'Pass CRYBABY Crying Again - Baby Blonde Secret',
    sellerName: 'Lan Anh',
    sellerAvatar: 'LA',
    district: 'Phú Nhuận · Phan Xích Long',
    latitude: 10.7992,
    longitude: 106.6852,
    priceVnd: 2550000,
    condition: 'Full Box · Sealed Foil',
    imageUrl: '/images/crybaby-plush.jpg',
    verified: true,
  },
  {
    id: 'c2c-4',
    skuId: 'sku-37',
    type: 'TRADE',
    titleEn: 'SKULLPANDA Winter Symphony Series Plush',
    titleVi: 'Đổi SKULLPANDA Winter Symphony Series',
    wantsEn: "L'impressionnisme Secret or Labubu Energy V3",
    wantsVi: "Đổi sang L'impressionnisme hoặc Labubu V3",
    sellerName: 'Hoàng Nam',
    sellerAvatar: 'HN',
    district: 'Quận 10 · Sư Vạn Hạnh',
    latitude: 10.7715,
    longitude: 106.6675,
    priceVnd: 580000,
    condition: 'Check Card · Mint',
    imageUrl: '/images/skullpanda-figure.jpg',
    verified: true,
  },
];

const EARTH_RADIUS_M = 6371008.8;
function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineMeters(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number }
): number {
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) *
      Math.cos(toRad(b.latitude)) *
      Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Picks the fairest verified Safe Exchange Hub using minimax geometry
 * adapted from fair-meet-osrm-engine (`geo.js`).
 */
export function selectFairestHubForParticipants(
  participants: FriendParticipant[],
  cityFilter = 'TP.HCM'
): SafeExchangeHub {
  const pool = VERIFIED_SAFE_HUBS.filter((h) => h.city === cityFilter);
  const candidates = pool.length > 0 ? pool : VERIFIED_SAFE_HUBS;

  let best = candidates[0];
  let bestScore = Infinity;

  for (const hub of candidates) {
    const distances = participants.map((p) => haversineMeters(p, hub));
    const maxDist = Math.max(...distances);
    const sumDist = distances.reduce((acc, d) => acc + d, 0);
    // Minimax primary, total distance secondary (same ranking rule as fair-meet-osrm-engine)
    const composite = maxDist * 1.4 + sumDist * 0.25;
    if (composite < bestScore) {
      bestScore = composite;
      best = hub;
    }
  }
  return best;
}

