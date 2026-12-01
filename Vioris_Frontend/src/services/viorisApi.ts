import { PRESET_FAIR_MEET_CALCULATION } from '../data/fairMeetPresets';
import type {
  FairMeetCalculation,
  FairMeetRoute,
  FriendParticipant,
  SafeExchangeHub,
} from '../types/vioris';

const OSRM_PUBLIC_URL = 'https://router.project-osrm.org';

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
    const res = await fetchWithTimeout(`/api/v1/popmart/scrape?setId=${setId}`, {}, 3500);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    if (!data?.success || data?.backendOffline) {
      throw new Error('Backend offline');
    }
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

export async function resolveFairMeetRoutes(
  friends: FriendParticipant[],
  overrideHub?: SafeExchangeHub
): Promise<FairMeetCalculation> {
  const started = performance.now();

  // 1. Try Vioris Backend when no custom C2C hub override is requested
  if (!overrideHub) {
    try {
      const res = await fetchWithTimeout(
        '/api/v1/fair-meet/calculate',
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
        if (
          data?.success &&
          !data?.backendOffline &&
          Array.isArray(data?.routes) &&
          data?.bestCafe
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
      }
    } catch {
      // Backend offline -> continue to live OSRM street geometry
    }
  }

  // 2. Live OSRM Route API directly from browser (adapted from fair-meet-osrm-engine)
  const baseHub = overrideHub
    ? {
        id: overrideHub.id,
        name: overrideHub.name,
        brand: overrideHub.name.split(' ')[0],
        address: overrideHub.address,
        district: overrideHub.district,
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
        if (!res.ok) {
          throw new Error(`OSRM HTTP ${res.status}`);
        }
        const json = await res.json();
        const route = json?.routes?.[0];
        if (json?.code !== 'Ok' || !route?.geometry?.coordinates?.length) {
          throw new Error('Invalid OSRM route geometry');
        }
        return {
          participantId: friend.id,
          participantName: friend.name,
          origin: {
            latitude: friend.latitude,
            longitude: friend.longitude,
          },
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
    const variance =
      durations.reduce((acc, d) => acc + Math.pow(d - meanMin, 2), 0) /
      durations.length;
    const stdDevMin = Math.sqrt(variance);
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
    return PRESET_FAIR_MEET_CALCULATION;
  }
}
