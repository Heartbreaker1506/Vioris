import type { FairMeetCalculation, FriendParticipant } from '../types/vioris';

/**
 * 4 demo friends in Ho Chi Minh City matching Vioris_Backend/scripts/testFairMeet.js
 */
export const DEFAULT_FRIENDS: FriendParticipant[] = [
  {
    id: 'user_1',
    name: 'Minh Quân (Q.1 · Bến Thành)',
    shortName: 'Minh Quân',
    district: 'Quận 1',
    avatarCode: 'MQ',
    latitude: 10.7725,
    longitude: 106.698,
  },
  {
    id: 'user_2',
    name: 'Lan Anh (Phú Nhuận · Phan Xích Long)',
    shortName: 'Lan Anh',
    district: 'Phú Nhuận',
    avatarCode: 'LA',
    latitude: 10.7992,
    longitude: 106.6852,
  },
  {
    id: 'user_3',
    name: 'Hoàng Nam (Q.10 · Sư Vạn Hạnh)',
    shortName: 'Hoàng Nam',
    district: 'Quận 10',
    avatarCode: 'HN',
    latitude: 10.7715,
    longitude: 106.6675,
  },
  {
    id: 'user_4',
    name: 'Thảo Vy (Bình Thạnh · Landmark 81)',
    shortName: 'Thảo Vy',
    district: 'Bình Thạnh',
    avatarCode: 'TV',
    latitude: 10.795,
    longitude: 106.7218,
  },
];

/**
 * Street-corridor fallback coordinates in HCMC (immediately replaced by live OSRM / Backend routes when online)
 */
export const PRESET_FAIR_MEET_CALCULATION: FairMeetCalculation = {
  source: 'PRESET_STREET_CACHE',
  computedInMs: 42,
  bestCafe: {
    id: 'venue-tch-signature-q3',
    name: 'The Coffee House Signature - Phạm Ngọc Thạch',
    brand: 'The Coffee House',
    address: '19B Phạm Ngọc Thạch, P. Võ Thị Sáu, Quận 3, TP.HCM',
    district: 'Quận 3',
    latitude: 10.7846,
    longitude: 106.6953,
    rating: 4.8,
    priceRange: '55.000đ - 95.000đ',
    openHours: '07:00 - 22:00',
    fairnessMetrics: {
      fairnessScore: 95.8,
      meanDurationMin: 9.4,
      maxDiffMin: 3.1,
      stdDevMin: 1.2,
    },
  },
  routes: [
    {
      participantId: 'user_1',
      participantName: 'Minh Quân (Q.1 · Bến Thành)',
      origin: { latitude: 10.7725, longitude: 106.698 },
      durationSec: 460,
      durationMin: 7.7,
      distanceMeters: 2100,
      distanceKm: 2.1,
      geometry: {
        type: 'LineString',
        coordinates: [
          [106.698, 10.7725], // Bến Thành
          [106.6991, 10.7738], // Lê Lợi / Pasteur
          [106.6996, 10.7764], // Pasteur
          [106.6984, 10.7785], // Lê Duẩn / Công Xã Paris
          [106.6968, 10.7803], // Công Trường Quốc Tế (Hồ Con Rùa)
          [106.6959, 10.7825], // Phạm Ngọc Thạch
          [106.6953, 10.7846], // The Coffee House Signature
        ],
      },
    },
    {
      participantId: 'user_2',
      participantName: 'Lan Anh (Phú Nhuận · Phan Xích Long)',
      origin: { latitude: 10.7992, longitude: 106.6852 },
      durationSec: 530,
      durationMin: 8.8,
      distanceMeters: 2550,
      distanceKm: 2.55,
      geometry: {
        type: 'LineString',
        coordinates: [
          [106.6852, 10.7992], // Phan Xích Long
          [106.6873, 10.7966], // Phan Đăng Lưu / Vạn Kiếp
          [106.6897, 10.7931], // Cầu Kiệu / Hai Bà Trưng
          [106.6908, 10.7905], // Hai Bà Trưng (Tân Định)
          [106.6924, 10.7879], // Võ Thị Sáu
          [106.6941, 10.7862], // Phạm Ngọc Thạch / Điện Biên Phủ
          [106.6953, 10.7846], // The Coffee House Signature
        ],
      },
    },
    {
      participantId: 'user_3',
      participantName: 'Hoàng Nam (Q.10 · Sư Vạn Hạnh)',
      origin: { latitude: 10.7715, longitude: 106.6675 },
      durationSec: 650,
      durationMin: 10.8,
      distanceMeters: 3750,
      distanceKm: 3.75,
      geometry: {
        type: 'LineString',
        coordinates: [
          [106.6675, 10.7715], // Sư Vạn Hạnh
          [106.6716, 10.7728], // 3 Tháng 2
          [106.6798, 10.7763], // Vòng xoay Dân Chủ
          [106.6836, 10.7794], // Võ Thị Sáu / CMT8
          [106.6889, 10.7837], // Võ Thị Sáu / Pasteur
          [106.6934, 10.7864], // Võ Thị Sáu / Phạm Ngọc Thạch
          [106.6953, 10.7846], // The Coffee House Signature
        ],
      },
    },
    {
      participantId: 'user_4',
      participantName: 'Thảo Vy (Bình Thạnh · Landmark 81)',
      origin: { latitude: 10.795, longitude: 106.7218 },
      durationSec: 615,
      durationMin: 10.3,
      distanceMeters: 3650,
      distanceKm: 3.65,
      geometry: {
        type: 'LineString',
        coordinates: [
          [106.7218, 10.795], // Landmark 81 / Nguyễn Hữu Cảnh
          [106.7158, 10.7958], // Điện Biên Phủ / Cầu Văn Thánh
          [106.7096, 10.7966], // Ngã tư Hàng Xanh
          [106.7036, 10.7924], // Điện Biên Phủ / Cầu Điện Biên Phủ
          [106.6994, 10.7892], // Điện Biên Phủ / Hai Bà Trưng
          [106.6966, 10.7868], // Điện Biên Phủ / Phạm Ngọc Thạch
          [106.6953, 10.7846], // The Coffee House Signature
        ],
      },
    },
  ],
};
