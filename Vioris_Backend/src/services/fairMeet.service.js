const prisma = require('../config/prisma');
const cacheService = require('../config/redis');

const OSRM_BASE_URL = (process.env.OSRM_BASE_URL || 'https://router.project-osrm.org').replace(/\/+$/, '');

/**
 * Built-in fallback Partner Venues in case DB has no venues near the queried coordinates
 */
const DEFAULT_PARTNER_VENUES = [
  {
    id: 'venue-tch-signature-q3',
    name: 'The Coffee House Signature - Phạm Ngọc Thạch',
    brand: 'The Coffee House',
    category: 'CAFE',
    address: '19B Phạm Ngọc Thạch, Phường Võ Thị Sáu, Quận 3, TP.HCM',
    district: 'Quận 3',
    city: 'Ho Chi Minh',
    latitude: 10.7846,
    longitude: 106.6953,
    rating: 4.8,
    priceRange: '55.000đ - 95.000đ',
    openHours: '07:00 - 22:00',
    isPartner: true,
  },
  {
    id: 'venue-every-half-q3',
    name: 'Every Half Coffee Roasters - Tú Xương',
    brand: 'Every Half',
    category: 'CAFE',
    address: '6E Tú Xương, Phường Võ Thị Sáu, Quận 3, TP.HCM',
    district: 'Quận 3',
    city: 'Ho Chi Minh',
    latitude: 10.7798,
    longitude: 106.6881,
    rating: 4.9,
    priceRange: '60.000đ - 110.000đ',
    openHours: '07:00 - 21:30',
    isPartner: true,
  },
  {
    id: 'venue-starbucks-han-thuyen-q1',
    name: 'Starbucks Reserve - Hàn Thuyên',
    brand: 'Starbucks',
    category: 'CAFE',
    address: '11-13 Hàn Thuyên, Phường Bến Nghé, Quận 1, TP.HCM',
    district: 'Quận 1',
    city: 'Ho Chi Minh',
    latitude: 10.7793,
    longitude: 106.6987,
    rating: 4.7,
    priceRange: '75.000đ - 140.000đ',
    openHours: '06:30 - 22:30',
    isPartner: true,
  },
  {
    id: 'venue-phe-la-q1',
    name: 'Phê La - Hồ Tùng Mậu',
    brand: 'Phê La',
    category: 'CAFE',
    address: '115 Hồ Tùng Mậu, Phường Bến Nghé, Quận 1, TP.HCM',
    district: 'Quận 1',
    city: 'Ho Chi Minh',
    latitude: 10.7721,
    longitude: 106.7037,
    rating: 4.7,
    priceRange: '55.000đ - 85.000đ',
    openHours: '07:00 - 22:45',
    isPartner: true,
  },
  {
    id: 'venue-cong-caphe-tan-dinh',
    name: 'Cộng Cà Phê - Tân Định (Hai Bà Trưng)',
    brand: 'Cộng Cà Phê',
    category: 'CAFE',
    address: '274 Hai Bà Trưng, Phường Tân Định, Quận 1, TP.HCM',
    district: 'Quận 1',
    city: 'Ho Chi Minh',
    latitude: 10.7894,
    longitude: 106.6901,
    rating: 4.7,
    priceRange: '45.000đ - 75.000đ',
    openHours: '07:00 - 23:00',
    isPartner: true,
  },
  {
    id: 'venue-cheese-coffee-q10',
    name: 'Cheese Coffee - Sư Vạn Hạnh',
    brand: 'Cheese Coffee',
    category: 'CAFE',
    address: '782 Sư Vạn Hạnh, Phường 12, Quận 10, TP.HCM',
    district: 'Quận 10',
    city: 'Ho Chi Minh',
    latitude: 10.7719,
    longitude: 106.6678,
    rating: 4.7,
    priceRange: '50.000đ - 85.000đ',
    openHours: '07:00 - 22:30',
    isPartner: true,
  },
  {
    id: 'venue-bosgaurus-binh-thanh',
    name: 'Bosgaurus Coffee Roasters - Saigon Pearl',
    brand: 'Bosgaurus',
    category: 'CAFE',
    address: '92 Nguyễn Hữu Cảnh, Phường 22, Quận Bình Thạnh, TP.HCM',
    district: 'Bình Thạnh',
    city: 'Ho Chi Minh',
    latitude: 10.7905,
    longitude: 106.7186,
    rating: 4.8,
    priceRange: '70.000đ - 130.000đ',
    openHours: '07:30 - 21:00',
    isPartner: true,
  },
  {
    id: 'venue-2pm-phu-nhuan',
    name: '2PM Coffee - Phan Xích Long',
    brand: '2PM Coffee',
    category: 'CAFE',
    address: '135/39 Nguyễn Hữu Cảnh / Phan Xích Long, Phú Nhuận, TP.HCM',
    district: 'Phú Nhuận',
    city: 'Ho Chi Minh',
    latitude: 10.7981,
    longitude: 106.6869,
    rating: 4.6,
    priceRange: '45.000đ - 75.000đ',
    openHours: '07:00 - 22:30',
    isPartner: true,
  },
];

/**
 * Haversine distance in kilometers between two coordinates
 */
function haversineDistanceKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371; // Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Normalize flexible participant input payload into [{ id, name, latitude, longitude }]
 * Supports:
 * - { coordinates: [{ lat, lng }, ...] }
 * - { participants: [{ latitude, longitude, name }, ...] }
 * - { locations: [[lat, lng], ...] } or [[lng, lat], ...]
 * - Raw array of 2 - 6 coordinate objects/tuples
 */
function normalizeParticipants(payload) {
  let rawList = null;

  if (Array.isArray(payload)) {
    rawList = payload;
  } else if (payload && typeof payload === 'object') {
    rawList =
      payload.coordinates ||
      payload.participants ||
      payload.locations ||
      payload.users ||
      payload.points ||
      null;
  }

  if (!Array.isArray(rawList)) {
    const err = new Error(
      'Invalid request body. Provide an array of 2 to 6 coordinates in "coordinates" or "participants".'
    );
    err.statusCode = 400;
    throw err;
  }

  if (rawList.length < 2 || rawList.length > 6) {
    const err = new Error(
      `Fair Meet requires between 2 and 6 participants (received ${rawList.length}).`
    );
    err.statusCode = 400;
    throw err;
  }

  return rawList.map((item, idx) => {
    let lat;
    let lng;
    let name = `Người #${idx + 1}`;
    let id = `user_${idx + 1}`;

    if (Array.isArray(item) && item.length >= 2) {
      const a = Number(item[0]);
      const b = Number(item[1]);
      // Auto-detect [lng, lat] (GeoJSON standard where longitude > 90 in VN) vs [lat, lng]
      if (Math.abs(a) > 90 && Math.abs(b) <= 90) {
        lng = a;
        lat = b;
      } else {
        lat = a;
        lng = b;
      }
    } else if (item && typeof item === 'object') {
      lat = Number(
        item.lat !== undefined
          ? item.lat
          : item.latitude !== undefined
          ? item.latitude
          : NaN
      );
      lng = Number(
        item.lng !== undefined
          ? item.lng
          : item.lon !== undefined
          ? item.lon
          : item.longitude !== undefined
          ? item.longitude
          : NaN
      );
      if (item.name || item.label) name = String(item.name || item.label);
      if (item.id || item.userId) id = String(item.id || item.userId);
    }

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    ) {
      const err = new Error(
        `Invalid coordinate at index ${idx}: lat=${lat}, lng=${lng}`
      );
      err.statusCode = 400;
      throw err;
    }

    return {
      id,
      name,
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lng.toFixed(6)),
    };
  });
}

const MAX_MEETUP_PARTICIPANT_SPREAD_KM = Number(
  process.env.FAIRMEET_MAX_SPREAD_KM || 100
);
const MAX_SAFE_HUB_RADIUS_KM = Number(
  process.env.FAIRMEET_MAX_HUB_RADIUS_KM || 60
);

function inferCountryCodeFromCoords(lat, lng) {
  if (lat >= 8.0 && lat <= 23.6 && lng >= 102.0 && lng <= 110.5) return 'VN';
  if (lat >= 49.8 && lat <= 61.0 && lng >= -8.6 && lng <= 2.0) return 'UK';
  if (lat >= 18.0 && lat <= 72.0 && lng >= -180.0 && lng <= -65.0) return 'US';
  return null;
}

/**
 * Guard Fair-Meet calculations & bookings so cross-city / cross-country participants
 * (e.g. TP.HCM vs Ha Noi or TP.HCM vs London) fail cleanly with 422 instead of
 * picking absurd midpoints or generating out-of-region venues.
 */
function validateParticipantsMeetupProximity(participants) {
  let maxPairDistanceKm = 0;
  const inferredCountries = new Set();

  for (let i = 0; i < participants.length; i += 1) {
    const inferred = inferCountryCodeFromCoords(
      participants[i].latitude,
      participants[i].longitude
    );
    if (inferred) inferredCountries.add(inferred);

    for (let j = i + 1; j < participants.length; j += 1) {
      const dist = haversineDistanceKm(
        participants[i].latitude,
        participants[i].longitude,
        participants[j].latitude,
        participants[j].longitude
      );
      if (dist > maxPairDistanceKm) {
        maxPairDistanceKm = dist;
      }
    }
  }

  if (inferredCountries.size > 1) {
    const roundedKm = Math.round(maxPairDistanceKm);
    const err = new Error(
      `Các bên đang ở khác quốc gia (${Array.from(inferredCountries).join(' vs ')}, cách nhau ~${roundedKm} km), không thể hẹn gặp mặt trực tiếp Fair-Meet.`
    );
    err.statusCode = 422;
    err.code = 'FAIRMEET_OUT_OF_REGION';
    throw err;
  }

  if (maxPairDistanceKm > MAX_MEETUP_PARTICIPANT_SPREAD_KM) {
    const roundedKm = Math.round(maxPairDistanceKm);
    const err = new Error(
      `Hai vị trí đang ở khác thành phố/khu vực (cách nhau ~${roundedKm} km, vượt giới hạn ${MAX_MEETUP_PARTICIPANT_SPREAD_KM} km), không thể tính điểm hẹn Fair-Meet trực tiếp.`
    );
    err.statusCode = 422;
    err.code = 'FAIRMEET_OUT_OF_REGION';
    throw err;
  }

  return {
    maxPairDistanceKm: Number(maxPairDistanceKm.toFixed(2)),
    inferredCountryCode:
      inferredCountries.size === 1 ? Array.from(inferredCountries)[0] : null,
  };
}

/**
 * Compute geographic centroid (midpoint) of N participants
 */
function calculateGeographicMidpoint(participants) {
  const count = participants.length;
  const sum = participants.reduce(
    (acc, p) => {
      acc.lat += p.latitude;
      acc.lng += p.longitude;
      return acc;
    },
    { lat: 0, lng: 0 }
  );

  return {
    latitude: Number((sum.lat / count).toFixed(6)),
    longitude: Number((sum.lng / count).toFixed(6)),
  };
}

/**
 * Load candidate cafes from PostgreSQL PartnerVenue table (with fallback),
 * strictly enforcing countryCode and max hub radius from every participant.
 */
async function getCandidateVenues(midpoint, participants = [], maxCandidates = 8, proximityInfo = null) {
  const inferredCountry = proximityInfo?.inferredCountryCode || null;
  let venues = [];
  try {
    venues = await prisma.partnerVenue.findMany({
      where: {
        isActive: true,
        ...(inferredCountry ? { countryCode: inferredCountry } : {}),
      },
    });
  } catch (_) {
    venues = [];
  }

  if (!venues || venues.length === 0) {
    venues = DEFAULT_PARTNER_VENUES.filter(
      (v) => !inferredCountry || (v.countryCode || 'VN') === inferredCountry
    );
  }

  const scored = venues
    .map((v) => {
      const distMid = haversineDistanceKm(
        midpoint.latitude,
        midpoint.longitude,
        v.latitude,
        v.longitude
      );
      const maxParticipantDistKm =
        participants.length > 0
          ? Math.max(
              ...participants.map((p) =>
                haversineDistanceKm(p.latitude, p.longitude, v.latitude, v.longitude)
              )
            )
          : distMid;
      return {
        ...v,
        distanceFromMidpointKm: Number(distMid.toFixed(3)),
        maxParticipantDistKm: Number(maxParticipantDistKm.toFixed(3)),
      };
    })
    .filter((v) => v.maxParticipantDistKm <= MAX_SAFE_HUB_RADIUS_KM)
    .sort((a, b) => a.distanceFromMidpointKm - b.distanceFromMidpointKm);

  if (scored.length > 0) {
    // Prefer venues in the same city as the nearest valid Safe Hub when dense DB hubs exist
    const anchorCity = scored[0].city;
    const sameCityVenues = anchorCity
      ? scored.filter((v) => String(v.city || '').toLowerCase() === String(anchorCity).toLowerCase())
      : scored;
    const finalPool = sameCityVenues.length >= 2 ? sameCityVenues : scored;
    return finalPool.slice(0, maxCandidates);
  }

  // Only synthesize local center cafes if participants actually live near each other in an unseeded city
  const maxSpread = proximityInfo?.maxPairDistanceKm ?? 0;
  if (maxSpread > 45) {
    const err = new Error(
      `Không tìm thấy Safe Exchange Hub nào trong bán kính ${MAX_SAFE_HUB_RADIUS_KM} km cho cả các bên tham gia.`
    );
    err.statusCode = 422;
    err.code = 'FAIRMEET_NO_SAFE_HUB_IN_RADIUS';
    throw err;
  }

  const offsets = [
    { name: 'The Coffee House - Midpoint Central', dLat: 0.0012, dLng: -0.0015, rating: 4.8 },
    { name: 'Highlands Coffee - Central Plaza', dLat: -0.0021, dLng: 0.0018, rating: 4.7 },
    { name: 'Starbucks Reserve - FairMeet Hub', dLat: 0.0025, dLng: 0.0022, rating: 4.9 },
    { name: 'Cộng Cà Phê - Giao Điểm', dLat: -0.0015, dLng: -0.0024, rating: 4.7 },
  ];
  return offsets.map((o, idx) => {
    const lat = Number((midpoint.latitude + o.dLat).toFixed(6));
    const lng = Number((midpoint.longitude + o.dLng).toFixed(6));
    return {
      id: `dynamic-venue-${idx + 1}`,
      name: o.name,
      brand: o.name.split(' - ')[0],
      category: 'CAFE',
      address: `Khu vực trung tâm (${lat}, ${lng})`,
      city: 'Local Area',
      countryCode: inferredCountry || 'VN',
      latitude: lat,
      longitude: lng,
      rating: o.rating,
      isPartner: true,
      distanceFromMidpointKm: Number(
        haversineDistanceKm(midpoint.latitude, midpoint.longitude, lat, lng).toFixed(3)
      ),
    };
  });
}

/**
 * Call OSRM Table API (/table/v1/driving/...) to compute travel durations & distances
 * from all N participants (sources) to all M candidate cafes (destinations).
 */
async function fetchOsrmTravelMatrix(participants, candidateVenues) {
  const allPoints = [
    ...participants.map((p) => `${p.longitude},${p.latitude}`),
    ...candidateVenues.map((v) => `${v.longitude},${v.latitude}`),
  ];

  const sourceIndices = participants.map((_, i) => i).join(';');
  const destIndices = candidateVenues
    .map((_, j) => participants.length + j)
    .join(';');

  const tableUrl = `${OSRM_BASE_URL}/table/v1/driving/${allPoints.join(
    ';'
  )}?sources=${sourceIndices}&destinations=${destIndices}&annotations=duration,distance`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    const response = await fetch(tableUrl, {
      method: 'GET',
      headers: {
        'User-Agent': 'Vioris-FairMeet-Engine/1.0',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!response.ok) {
      throw new Error(`OSRM Table API returned HTTP ${response.status}`);
    }

    const data = await response.json();
    if (data.code !== 'Ok' || !Array.isArray(data.durations)) {
      throw new Error(`OSRM Table API invalid code: ${data.code}`);
    }

    return {
      provider: 'OSRM_TABLE_API',
      tableUrl,
      durations: data.durations, // [participantIdx][venueIdx] in seconds
      distances: data.distances || null, // [participantIdx][venueIdx] in meters
    };
  } catch (err) {
    // Resilient fallback calculation using urban road factor (1.35x Haversine, 25 km/h urban speed)
    const durations = participants.map((p) =>
      candidateVenues.map((v) => {
        const roadKm =
          haversineDistanceKm(p.latitude, p.longitude, v.latitude, v.longitude) *
          1.35;
        return Math.round((roadKm / 25) * 3600);
      })
    );
    const distances = participants.map((p) =>
      candidateVenues.map((v) => {
        const roadKm =
          haversineDistanceKm(p.latitude, p.longitude, v.latitude, v.longitude) *
          1.35;
        return Math.round(roadKm * 1000);
      })
    );

    return {
      provider: 'OSRM_FALLBACK_ESTIMATOR',
      tableUrl,
      fallbackReason: err.message,
      durations,
      distances,
    };
  }
}

/**
 * Evaluate fairness for each candidate cafe based on OSRM Table API durations
 * Fairness balances:
 * - Standard Deviation of travel times (everyone travels a similar duration)
 * - Max difference between longest and shortest trip (Min-Max fairness)
 * - Mean travel duration (nobody has to travel excessively far)
 */
function rankVenuesByFairness(participants, candidateVenues, matrix) {
  const N = participants.length;

  const evaluated = candidateVenues.map((venue, venueIdx) => {
    const participantTrips = participants.map((p, pIdx) => {
      const rawDuration = matrix.durations?.[pIdx]?.[venueIdx];
      const rawDistance = matrix.distances?.[pIdx]?.[venueIdx];

      const fallbackKm =
        haversineDistanceKm(
          p.latitude,
          p.longitude,
          venue.latitude,
          venue.longitude
        ) * 1.35;

      const durationSec =
        typeof rawDuration === 'number' && Number.isFinite(rawDuration)
          ? Math.round(rawDuration)
          : Math.round((fallbackKm / 25) * 3600);

      const distanceMeters =
        typeof rawDistance === 'number' && Number.isFinite(rawDistance)
          ? Math.round(rawDistance)
          : Math.round(fallbackKm * 1000);

      return {
        participantId: p.id,
        participantName: p.name,
        origin: {
          latitude: p.latitude,
          longitude: p.longitude,
        },
        durationSec,
        durationMin: Number((durationSec / 60).toFixed(1)),
        distanceMeters,
        distanceKm: Number((distanceMeters / 1000).toFixed(2)),
      };
    });

    const durations = participantTrips.map((t) => t.durationSec);
    const totalDurationSec = durations.reduce((a, b) => a + b, 0);
    const meanDurationSec = totalDurationSec / N;
    const maxDurationSec = Math.max(...durations);
    const minDurationSec = Math.min(...durations);
    const maxDiffSec = maxDurationSec - minDurationSec;

    const variance =
      durations.reduce((acc, d) => acc + Math.pow(d - meanDurationSec, 2), 0) /
      N;
    const stdDevSec = Math.sqrt(variance);

    // Lower penalty = fairer meeting point
    // Combines average travel time (40%), standard deviation (40%), and max spread (20%)
    const imbalancePenalty =
      meanDurationSec * 0.4 + stdDevSec * 0.4 + maxDiffSec * 0.2;

    // Normalize into a 0 - 100 human-readable Fairness Score
    const fairnessScore = Number(
      Math.max(
        10,
        Math.min(
          99.5,
          100 - (stdDevSec / 60) * 3.5 - (meanDurationSec / 60) * 0.8
        )
      ).toFixed(1)
    );

    return {
      venue: {
        id: venue.id,
        name: venue.name,
        brand: venue.brand,
        category: venue.category,
        address: venue.address,
        district: venue.district || null,
        city: venue.city,
        countryCode: venue.countryCode || 'VN',
        latitude: venue.latitude,
        longitude: venue.longitude,
        googlePlaceId: venue.googlePlaceId || null,
        googleMapsUrl:
          venue.googleMapsUrl ||
          `https://www.google.com/maps/search/?api=1&query=${venue.latitude},${venue.longitude}`,
        rating: venue.rating,
        reviewCount: venue.reviewCount || null,
        priceRange: venue.priceRange || null,
        openHours: venue.openHours || null,
        securityNote: venue.securityNote || null,
        isPartner: venue.isPartner,
        amenities: venue.amenities || [],
        distanceFromMidpointKm: venue.distanceFromMidpointKm,
      },
      fairnessMetrics: {
        fairnessScore,
        imbalancePenalty: Number(imbalancePenalty.toFixed(2)),
        meanDurationSec: Math.round(meanDurationSec),
        meanDurationMin: Number((meanDurationSec / 60).toFixed(1)),
        totalDurationSec: Math.round(totalDurationSec),
        totalDurationMin: Number((totalDurationSec / 60).toFixed(1)),
        maxDurationSec,
        minDurationSec,
        maxDiffSec,
        maxDiffMin: Number((maxDiffSec / 60).toFixed(1)),
        stdDevSec: Number(stdDevSec.toFixed(1)),
        stdDevMin: Number((stdDevSec / 60).toFixed(2)),
      },
      participantTrips,
    };
  });

  evaluated.sort(
    (a, b) => a.fairnessMetrics.imbalancePenalty - b.fairnessMetrics.imbalancePenalty
  );

  return evaluated;
}

/**
 * Fetch exact road geometry in GeoJSON LineString format from OSRM Route API
 * for each participant -> selected fairest cafe
 */
async function fetchParticipantRoutesGeoJSON(participants, bestVenueEvaluation) {
  const destination = bestVenueEvaluation.venue;

  const routePromises = bestVenueEvaluation.participantTrips.map(
    async (trip) => {
      const { origin } = trip;
      const routeUrl = `${OSRM_BASE_URL}/route/v1/driving/${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}?overview=full&geometries=geojson&steps=false`;

      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10000);

        const res = await fetch(routeUrl, {
          method: 'GET',
          headers: {
            'User-Agent': 'Vioris-FairMeet-Engine/1.0',
            Accept: 'application/json',
          },
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (!res.ok) {
          throw new Error(`OSRM Route HTTP ${res.status}`);
        }

        const data = await res.json();
        const primaryRoute = data?.routes?.[0];
        if (data.code !== 'Ok' || !primaryRoute?.geometry) {
          throw new Error('No route geometry returned');
        }

        return {
          ...trip,
          destination: {
            name: destination.name,
            latitude: destination.latitude,
            longitude: destination.longitude,
          },
          geometry: primaryRoute.geometry, // GeoJSON { type: "LineString", coordinates: [[lng, lat], ...] }
        };
      } catch (_) {
        // Fallback straight-line GeoJSON LineString if OSRM route call fails
        return {
          ...trip,
          destination: {
            name: destination.name,
            latitude: destination.latitude,
            longitude: destination.longitude,
          },
          geometry: {
            type: 'LineString',
            coordinates: [
              [origin.longitude, origin.latitude],
              [destination.longitude, destination.latitude],
            ],
          },
        };
      }
    }
  );

  const routes = await Promise.all(routePromises);

  // Build standard GeoJSON FeatureCollection for immediate Mapbox / Leaflet rendering
  const features = [
    // Route LineString features
    ...routes.map((r, idx) => ({
      type: 'Feature',
      properties: {
        featureType: 'ROUTE_PATH',
        participantId: r.participantId,
        participantName: r.participantName,
        destinationName: destination.name,
        durationSec: r.durationSec,
        durationMin: r.durationMin,
        distanceMeters: r.distanceMeters,
        distanceKm: r.distanceKm,
        strokeColor: ['#FF3366', '#2563EB', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899'][idx % 6],
      },
      geometry: r.geometry,
    })),
    // Destination Cafe Point feature
    {
      type: 'Feature',
      properties: {
        featureType: 'FAIR_MEET_CAFE',
        venueId: destination.id,
        name: destination.name,
        address: destination.address,
        rating: destination.rating,
      },
      geometry: {
        type: 'Point',
        coordinates: [destination.longitude, destination.latitude],
      },
    },
  ];

  return {
    routes,
    geoJsonFeatureCollection: {
      type: 'FeatureCollection',
      features,
    },
    roadGeometries: routes.map((r) => ({
      participantId: r.participantId,
      participantName: r.participantName,
      durationMin: r.durationMin,
      distanceKm: r.distanceKm,
      geoJSON: r.geometry,
    })),
  };
}

function buildPrivacySafeRoutesAndGeoJSON(routes, destination) {
  const safeRoutes = routes.map((r) => ({
    participantId: r.participantId,
    participantName: r.participantName,
    durationSec: r.durationSec,
    durationMin: r.durationMin,
    distanceMeters: r.distanceMeters,
    distanceKm: r.distanceKm,
    destination: {
      venueId: destination.id,
      name: destination.name,
      latitude: destination.latitude,
      longitude: destination.longitude,
    },
  }));

  const safeGeoJSON = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {
          featureType: 'FAIR_MEET_CAFE',
          venueId: destination.id,
          name: destination.name,
          address: destination.address,
          rating: destination.rating,
        },
        geometry: {
          type: 'Point',
          coordinates: [destination.longitude, destination.latitude],
        },
      },
    ],
  };

  return {
    safeRoutes,
    safeGeoJSON,
  };
}

/**
 * Main Fair Meet calculation engine:
 * 1. Validates 2 - 6 participant coordinates
 * 2. Computes geographic centroid internally
 * 3. Fetches candidate PartnerVenues from PostgreSQL
 * 4. Calls OSRM Table API to compute real travel durations & distances
 * 5. Picks the fairest Cafe (minimizing travel time variance & average travel time)
 * 6. Returns ONLY public Safe Hub coordinates + per-participant distance/time estimates
 *    (strictly redacts private home coordinates, origin points, and OSRM table URLs)
 */
async function calculateFairMeetPoint(payload) {
  const startedAt = Date.now();
  const participants = normalizeParticipants(payload);
  const proximityInfo = validateParticipantsMeetupProximity(participants);
  const midpoint = calculateGeographicMidpoint(participants);

  // Check Redis/memory cache for identical participant coordinates
  const cacheKey = `fairmeet:calc:v3:${participants
    .map((p) => `${p.latitude},${p.longitude}`)
    .join('|')}`;
  const cached = await cacheService.get(cacheKey);
  if (cached && !payload?.skipCache) {
    return { ...cached, fromCache: true };
  }

  const candidateVenues = await getCandidateVenues(
    midpoint,
    participants,
    8,
    proximityInfo
  );
  const travelMatrix = await fetchOsrmTravelMatrix(participants, candidateVenues);
  const rankedVenues = rankVenuesByFairness(
    participants,
    candidateVenues,
    travelMatrix
  );

  const bestEvaluation = rankedVenues[0];
  const { routes } = await fetchParticipantRoutesGeoJSON(participants, bestEvaluation);
  const { safeRoutes, safeGeoJSON } = buildPrivacySafeRoutesAndGeoJSON(
    routes,
    bestEvaluation.venue
  );

  const result = {
    success: true,
    privacy: {
      coordinatesProtected: true,
      safeHubOnly: true,
      privateOriginsExposed: false,
    },
    participantCount: participants.length,
    participants: participants.map((p) => ({
      id: p.id,
      name: p.name,
      privacyRedacted: true,
    })),
    osrmEngine: {
      baseUrl: OSRM_BASE_URL,
      matrixProvider: travelMatrix.provider,
    },
    bestCafe: {
      ...bestEvaluation.venue,
      fairnessMetrics: bestEvaluation.fairnessMetrics,
    },
    travelEstimates: safeRoutes,
    routes: safeRoutes,
    geoJSON: safeGeoJSON,
    alternativeCafes: rankedVenues.slice(1, 4).map((item) => ({
      ...item.venue,
      fairnessMetrics: item.fairnessMetrics,
    })),
    computedInMs: Date.now() - startedAt,
    calculatedAt: new Date().toISOString(),
  };

  await cacheService.set(cacheKey, result, 180);
  return result;
}

const MEETUP_DEPOSIT_CREDITS_EACH = 30;

function extractCoordPoint(raw, label, fallbackUser) {
  if (raw && typeof raw === 'object') {
    const lat = Number(raw.lat ?? raw.latitude);
    const lng = Number(raw.lng ?? raw.lon ?? raw.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return { latitude: lat, longitude: lng };
    }
  }
  if (
    fallbackUser &&
    Number.isFinite(Number(fallbackUser.defaultLat)) &&
    Number.isFinite(Number(fallbackUser.defaultLng))
  ) {
    return {
      latitude: Number(fallbackUser.defaultLat),
      longitude: Number(fallbackUser.defaultLng),
    };
  }
  const err = new Error(`Missing valid coordinates for ${label}`);
  err.statusCode = 400;
  throw err;
}

/**
 * Book a C2C Fair-Meet meetup:
 * 1. Resolves Buyer & Seller coordinates + calls OSRM Fair-Meet engine for midpoint Partner Cafe & GeoJSON
 * 2. Atomically locks 30 Credits escrow from BOTH Buyer and Seller inside prisma.$transaction
 * 3. Creates MeetupBooking (LOCKED_BOTH) & marks linked TradeListing as RESERVED
 */
async function bookMeetupWithEscrow(payload = {}) {
  const {
    listingId,
    buyerId,
    sellerId: rawSellerId,
    buyerLocation,
    sellerLocation,
    scheduledAt,
    venueId,
    notes,
  } = payload;

  if (!buyerId) {
    const err = new Error('buyerId is required');
    err.statusCode = 400;
    throw err;
  }

  let listing = null;
  if (listingId) {
    listing = await prisma.tradeListing.findUnique({
      where: { id: listingId },
    });
    if (!listing) {
      const err = new Error('TradeListing not found');
      err.statusCode = 404;
      throw err;
    }
    if (listing.status !== 'ACTIVE') {
      const err = new Error(`TradeListing is not available (status=${listing.status})`);
      err.statusCode = 409;
      throw err;
    }
  }

  const sellerId = listing ? listing.sellerId : rawSellerId;
  if (!sellerId) {
    const err = new Error('sellerId or listingId is required');
    err.statusCode = 400;
    throw err;
  }

  if (buyerId === sellerId) {
    const err = new Error('Buyer and Seller cannot be the same user');
    err.statusCode = 400;
    throw err;
  }

  const [buyer, seller] = await Promise.all([
    prisma.user.findUnique({ where: { id: buyerId } }),
    prisma.user.findUnique({ where: { id: sellerId } }),
  ]);

  if (!buyer) {
    const err = new Error('Buyer account not found');
    err.statusCode = 404;
    throw err;
  }
  if (!seller) {
    const err = new Error('Seller account not found');
    err.statusCode = 404;
    throw err;
  }

  const buyerPoint = extractCoordPoint(buyerLocation, 'buyerLocation', buyer);
  const sellerPoint = extractCoordPoint(
    sellerLocation ||
      (listing && listing.meetupLat && listing.meetupLng
        ? { lat: listing.meetupLat, lng: listing.meetupLng }
        : null),
    'sellerLocation',
    seller
  );

  const internalParticipants = [
    {
      id: buyer.id,
      name: buyer.fullName || buyer.email,
      latitude: buyerPoint.latitude,
      longitude: buyerPoint.longitude,
    },
    {
      id: seller.id,
      name: seller.fullName || seller.email,
      latitude: sellerPoint.latitude,
      longitude: sellerPoint.longitude,
    },
  ];

  const proximityInfo = validateParticipantsMeetupProximity(internalParticipants);

  // Calculate OSRM Fair-Meet midpoint cafe & estimated distances/times (privacy-safe response)
  const fairMeet = await calculateFairMeetPoint({
    skipCache: true,
    participants: internalParticipants,
  });

  // Resolve persisted PartnerVenue in PostgreSQL; validate any explicit venueId is within region & radius!
  let selectedVenue = null;
  let venueOverrideApplied = false;

  if (venueId) {
    const requestedVenue = await prisma.partnerVenue.findUnique({ where: { id: venueId } });
    if (requestedVenue && requestedVenue.isActive) {
      const distBuyerKm = haversineDistanceKm(
        buyerPoint.latitude,
        buyerPoint.longitude,
        requestedVenue.latitude,
        requestedVenue.longitude
      );
      const distSellerKm = haversineDistanceKm(
        sellerPoint.latitude,
        sellerPoint.longitude,
        requestedVenue.latitude,
        requestedVenue.longitude
      );
      const countryOk =
        !proximityInfo.inferredCountryCode ||
        requestedVenue.countryCode === proximityInfo.inferredCountryCode;
      if (
        countryOk &&
        Math.max(distBuyerKm, distSellerKm) <= MAX_SAFE_HUB_RADIUS_KM
      ) {
        selectedVenue = requestedVenue;
      } else {
        venueOverrideApplied = true;
      }
    }
  }

  if (!selectedVenue) {
    selectedVenue = await prisma.partnerVenue.findUnique({
      where: { id: fairMeet.bestCafe.id },
    });
  }

  if (!selectedVenue) {
    // Pick the nearest active PartnerVenue in the same country & radius instead of arbitrary global top-rated cafe
    const midpoint = calculateGeographicMidpoint(internalParticipants);
    const localVenues = await prisma.partnerVenue.findMany({
      where: {
        isActive: true,
        ...(proximityInfo.inferredCountryCode
          ? { countryCode: proximityInfo.inferredCountryCode }
          : {}),
      },
    });
    const validLocal = localVenues
      .map((v) => ({
        venue: v,
        distMid: haversineDistanceKm(midpoint.latitude, midpoint.longitude, v.latitude, v.longitude),
        maxDist: Math.max(
          haversineDistanceKm(buyerPoint.latitude, buyerPoint.longitude, v.latitude, v.longitude),
          haversineDistanceKm(sellerPoint.latitude, sellerPoint.longitude, v.latitude, v.longitude)
        ),
      }))
      .filter((x) => x.maxDist <= MAX_SAFE_HUB_RADIUS_KM)
      .sort((a, b) => a.distMid - b.distMid);
    selectedVenue = validLocal[0]?.venue || null;
  }

  if (!selectedVenue) {
    const err = new Error(
      `Không tìm thấy điểm hẹn Partner Cafe nào trong khu vực ${proximityInfo.inferredCountryCode || ''} (bán kính ${MAX_SAFE_HUB_RADIUS_KM} km).`
    );
    err.statusCode = 422;
    err.code = 'FAIRMEET_NO_SAFE_HUB_IN_RADIUS';
    throw err;
  }

  // Re-compute OSRM routes only when the final selectedVenue matches an explicit valid requested venueId
  let finalRoutes = fairMeet.routes;
  let finalGeoJSON = fairMeet.geoJSON;
  let finalBestCafe = fairMeet.bestCafe;
  if (selectedVenue.id !== fairMeet.bestCafe.id) {
    const customMatrix = await fetchOsrmTravelMatrix(
      internalParticipants,
      [{ ...selectedVenue, distanceFromMidpointKm: 0 }]
    );
    const customEval = rankVenuesByFairness(
      internalParticipants,
      [{ ...selectedVenue, distanceFromMidpointKm: 0 }],
      customMatrix
    )[0];
    const customRouteData = await fetchParticipantRoutesGeoJSON(
      internalParticipants,
      customEval
    );
    const sanitizedCustom = buildPrivacySafeRoutesAndGeoJSON(
      customRouteData.routes,
      customEval.venue
    );
    finalRoutes = sanitizedCustom.safeRoutes;
    finalGeoJSON = sanitizedCustom.safeGeoJSON;
    finalBestCafe = {
      ...customEval.venue,
      fairnessMetrics: customEval.fairnessMetrics,
    };
  }

  const scheduledDate = scheduledAt
    ? new Date(scheduledAt)
    : new Date(Date.now() + 2 * 60 * 60 * 1000);
  if (Number.isNaN(scheduledDate.getTime())) {
    const err = new Error('Invalid scheduledAt datetime');
    err.statusCode = 400;
    throw err;
  }

  // Atomic escrow lock: deduct 30 Credits from BOTH buyer and seller
  const txOutput = await prisma.$transaction(async (tx) => {
    const buyerDebit = await tx.user.updateMany({
      where: {
        id: buyer.id,
        credits: { gte: MEETUP_DEPOSIT_CREDITS_EACH },
      },
      data: {
        credits: { decrement: MEETUP_DEPOSIT_CREDITS_EACH },
      },
    });

    if (buyerDebit.count === 0) {
      const err = new Error(
        `Buyer does not have enough credits. Requires ${MEETUP_DEPOSIT_CREDITS_EACH} Credits deposit.`
      );
      err.statusCode = 402;
      throw err;
    }

    const sellerDebit = await tx.user.updateMany({
      where: {
        id: seller.id,
        credits: { gte: MEETUP_DEPOSIT_CREDITS_EACH },
      },
      data: {
        credits: { decrement: MEETUP_DEPOSIT_CREDITS_EACH },
      },
    });

    if (sellerDebit.count === 0) {
      const err = new Error(
        `Seller does not have enough credits. Requires ${MEETUP_DEPOSIT_CREDITS_EACH} Credits deposit.`
      );
      err.statusCode = 402;
      throw err;
    }

    const [updatedBuyer, updatedSeller] = await Promise.all([
      tx.user.findUnique({ where: { id: buyer.id }, select: { id: true, credits: true } }),
      tx.user.findUnique({ where: { id: seller.id }, select: { id: true, credits: true } }),
    ]);

    if (listing) {
      const reserveRes = await tx.tradeListing.updateMany({
        where: { id: listing.id, status: 'ACTIVE' },
        data: { status: 'RESERVED' },
      });
      if (reserveRes.count === 0) {
        const err = new Error('TradeListing was already reserved by another user');
        err.statusCode = 409;
        throw err;
      }
    }

    const booking = await tx.meetupBooking.create({
      data: {
        listingId: listing ? listing.id : null,
        buyerId: buyer.id,
        sellerId: seller.id,
        venueId: selectedVenue.id,
        scheduledAt: scheduledDate,
        depositCreditsEach: MEETUP_DEPOSIT_CREDITS_EACH,
        buyerDepositLocked: true,
        sellerDepositLocked: true,
        escrowStatus: 'LOCKED_BOTH',
        buyerLat: buyerPoint.latitude,
        buyerLng: buyerPoint.longitude,
        sellerLat: sellerPoint.latitude,
        sellerLng: sellerPoint.longitude,
        fairnessScore: finalBestCafe.fairnessMetrics?.fairnessScore || null,
        routeGeoJson: finalGeoJSON,
        googleMapsUrl: finalBestCafe.googleMapsUrl,
        notes: notes ? String(notes).trim() : null,
      },
    });

    await tx.creditTransaction.createMany({
      data: [
        {
          userId: buyer.id,
          amount: -MEETUP_DEPOSIT_CREDITS_EACH,
          balanceAfter: updatedBuyer.credits,
          type: 'MEETUP_ESCROW_LOCK',
          currency: 'USD',
          referenceId: booking.id,
          description: `Khóa cọc chống bùng ${MEETUP_DEPOSIT_CREDITS_EACH} Credits (Buyer) tại ${selectedVenue.name}`,
        },
        {
          userId: seller.id,
          amount: -MEETUP_DEPOSIT_CREDITS_EACH,
          balanceAfter: updatedSeller.credits,
          type: 'MEETUP_ESCROW_LOCK',
          currency: 'USD',
          referenceId: booking.id,
          description: `Khóa cọc chống bùng ${MEETUP_DEPOSIT_CREDITS_EACH} Credits (Seller) tại ${selectedVenue.name}`,
        },
      ],
    });

    return {
      booking,
      buyerRemainingCredits: updatedBuyer.credits,
      sellerRemainingCredits: updatedSeller.credits,
    };
  });

  return {
    success: true,
    privacy: {
      coordinatesProtected: true,
      safeHubOnly: true,
      privateOriginsExposed: false,
    },
    booking: {
      id: txOutput.booking.id,
      listingId: txOutput.booking.listingId,
      buyerId: txOutput.booking.buyerId,
      sellerId: txOutput.booking.sellerId,
      venueId: txOutput.booking.venueId,
      scheduledAt: txOutput.booking.scheduledAt,
      escrowStatus: txOutput.booking.escrowStatus,
      depositCreditsEach: txOutput.booking.depositCreditsEach,
      createdAt: txOutput.booking.createdAt,
    },
    escrow: {
      depositPerParty: MEETUP_DEPOSIT_CREDITS_EACH,
      totalLockedCredits: MEETUP_DEPOSIT_CREDITS_EACH * 2,
      buyerDepositLocked: true,
      sellerDepositLocked: true,
      buyerRemainingCredits: txOutput.buyerRemainingCredits,
      sellerRemainingCredits: txOutput.sellerRemainingCredits,
    },
    osrmEngine: fairMeet.osrmEngine,
    bestCafe: finalBestCafe,
    travelEstimates: finalRoutes,
    routes: finalRoutes,
    geoJSON: finalGeoJSON,
  };
}

async function confirmMeetupBooking(bookingId, requesterId = null) {
  const booking = await prisma.meetupBooking.findUnique({
    where: { id: bookingId },
    include: { venue: true },
  });
  if (!booking) {
    const err = new Error('MeetupBooking not found');
    err.statusCode = 404;
    throw err;
  }
  if (requesterId && booking.buyerId !== requesterId && booking.sellerId !== requesterId) {
    const err = new Error('Forbidden: only buyer or seller can confirm this booking');
    err.statusCode = 403;
    throw err;
  }
  if (booking.escrowStatus !== 'LOCKED_BOTH') {
    const err = new Error(`Booking cannot be confirmed from status ${booking.escrowStatus}`);
    err.statusCode = 409;
    throw err;
  }

  const refundAmount = booking.depositCreditsEach;

  return prisma.$transaction(async (tx) => {
    const dbUpdates = [
      tx.meetupBooking.update({
        where: { id: bookingId },
        data: {
          escrowStatus: 'COMPLETED_RELEASED',
          buyerDepositLocked: false,
          sellerDepositLocked: false,
          confirmedAt: new Date(),
        },
      }),
      tx.user.update({
        where: { id: booking.buyerId },
        data: { credits: { increment: refundAmount } },
        select: { id: true, credits: true },
      }),
      tx.user.update({
        where: { id: booking.sellerId },
        data: { credits: { increment: refundAmount } },
        select: { id: true, credits: true },
      }),
    ];

    if (booking.listingId) {
      dbUpdates.push(
        tx.tradeListing.update({
          where: { id: booking.listingId },
          data: { status: 'COMPLETED' },
        })
      );
    }

    const [updatedBooking, updatedBuyer, updatedSeller] = await Promise.all(dbUpdates);

    await tx.creditTransaction.createMany({
      data: [
        {
          userId: booking.buyerId,
          amount: refundAmount,
          balanceAfter: updatedBuyer.credits,
          type: 'MEETUP_ESCROW_RELEASE',
          currency: 'USD',
          referenceId: booking.id,
          description: `Hoàn cọc ${refundAmount} Credits sau giao dịch thành công tại ${booking.venue.name}`,
        },
        {
          userId: booking.sellerId,
          amount: refundAmount,
          balanceAfter: updatedSeller.credits,
          type: 'MEETUP_ESCROW_RELEASE',
          currency: 'USD',
          referenceId: booking.id,
          description: `Hoàn cọc ${refundAmount} Credits sau giao dịch thành công tại ${booking.venue.name}`,
        },
      ],
    });

    return {
      success: true,
      booking: updatedBooking,
      refundedEach: refundAmount,
      buyerBalance: updatedBuyer.credits,
      sellerBalance: updatedSeller.credits,
    };
  });
}

async function reportMeetupNoShow(bookingId, absentParty = 'SELLER', requesterId = null) {
  const party = String(absentParty).toUpperCase();
  if (!['BUYER', 'SELLER'].includes(party)) {
    const err = new Error('absentParty must be BUYER or SELLER');
    err.statusCode = 400;
    throw err;
  }

  const booking = await prisma.meetupBooking.findUnique({
    where: { id: bookingId },
    include: { venue: true },
  });
  if (!booking) {
    const err = new Error('MeetupBooking not found');
    err.statusCode = 404;
    throw err;
  }
  if (requesterId && booking.buyerId !== requesterId && booking.sellerId !== requesterId) {
    const err = new Error('Forbidden: only buyer or seller can report no-show');
    err.statusCode = 403;
    throw err;
  }
  if (booking.escrowStatus !== 'LOCKED_BOTH') {
    const err = new Error(`Booking is already finalized (${booking.escrowStatus})`);
    err.statusCode = 409;
    throw err;
  }

  const presentUserId = party === 'BUYER' ? booking.sellerId : booking.buyerId;
  const compensation = Math.floor(booking.depositCreditsEach / 2); // 15 Credits bonus from no-show's 30
  const totalToPresent = booking.depositCreditsEach + compensation;

  return prisma.$transaction(async (tx) => {
    const updatedBooking = await tx.meetupBooking.update({
      where: { id: bookingId },
      data: {
        escrowStatus: 'NO_SHOW_FORFEITED',
        buyerDepositLocked: false,
        sellerDepositLocked: false,
      },
    });

    const updatedPresent = await tx.user.update({
      where: { id: presentUserId },
      data: { credits: { increment: totalToPresent } },
    });

    if (booking.listingId) {
      await tx.tradeListing.update({
        where: { id: booking.listingId },
        data: { status: 'ACTIVE' },
      });
    }

    await tx.creditTransaction.create({
      data: {
        userId: presentUserId,
        amount: totalToPresent,
        balanceAfter: updatedPresent.credits,
        type: 'MEETUP_ESCROW_FORFEIT',
        currency: 'USD',
        referenceId: booking.id,
        description: `Hoàn cọc ${booking.depositCreditsEach} + bồi thường ${compensation} Credits do ${party} bùng hẹn`,
      },
    });

    return {
      success: true,
      booking: updatedBooking,
      absentParty: party,
      presentUserAwardedCredits: totalToPresent,
      presentUserBalance: updatedPresent.credits,
    };
  });
}

async function getMeetupBookingById(bookingId, requesterId = null) {
  const booking = await prisma.meetupBooking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      listingId: true,
      buyerId: true,
      sellerId: true,
      venueId: true,
      scheduledAt: true,
      depositCreditsEach: true,
      buyerDepositLocked: true,
      sellerDepositLocked: true,
      escrowStatus: true,
      fairnessScore: true,
      googleMapsUrl: true,
      notes: true,
      confirmedAt: true,
      createdAt: true,
      updatedAt: true,
      venue: true,
      listing: {
        select: {
          id: true,
          title: true,
          listingType: true,
          condition: true,
          basePriceUsd: true,
          currency: true,
          countryCode: true,
          status: true,
        },
      },
      buyer: { select: { id: true, fullName: true, email: true, credits: true } },
      seller: { select: { id: true, fullName: true, email: true, credits: true } },
    },
  });
  if (!booking) {
    const err = new Error('MeetupBooking not found');
    err.statusCode = 404;
    throw err;
  }
  if (requesterId && booking.buyerId !== requesterId && booking.sellerId !== requesterId) {
    const err = new Error('Forbidden: you are not a participant of this booking');
    err.statusCode = 403;
    throw err;
  }
  return booking;
}

async function listUserMeetupBookings(userId) {
  return prisma.meetupBooking.findMany({
    where: {
      OR: [{ buyerId: userId }, { sellerId: userId }],
    },
    select: {
      id: true,
      listingId: true,
      buyerId: true,
      sellerId: true,
      venueId: true,
      scheduledAt: true,
      depositCreditsEach: true,
      buyerDepositLocked: true,
      sellerDepositLocked: true,
      escrowStatus: true,
      fairnessScore: true,
      googleMapsUrl: true,
      notes: true,
      confirmedAt: true,
      createdAt: true,
      venue: true,
      listing: {
        select: {
          id: true,
          title: true,
          basePriceUsd: true,
          currency: true,
          countryCode: true,
          status: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
    take: 25,
  });
}

module.exports = {
  normalizeParticipants,
  calculateGeographicMidpoint,
  haversineDistanceKm,
  calculateFairMeetPoint,
  bookMeetupWithEscrow,
  confirmMeetupBooking,
  reportMeetupNoShow,
  getMeetupBookingById,
  listUserMeetupBookings,
};

