import type { PopmartDropItem } from '../types/vioris';

export const INITIAL_POPMART_DROPS: PopmartDropItem[] = [
  {
    id: 'drop-macaron-40',
    setId: 40,
    skuId: 'PM-LABUBU-MACARON-40',
    name: 'THE MONSTERS - Exciting Macaron Vinyl Face Blind Box',
    shortName: 'Labubu Exciting Macaron',
    series: 'THE MONSTERS · POP-NOW SET #40',
    imageUrl: '/images/labubu-macaron.jpg',
    retailPriceVnd: 450000,
    resalePriceVnd: 1650000,
    estimatedProfitVnd: 1200000,
    retailUsd: 17.99,
    stockStatus: 'IN_STOCK',
    availableBoxes: 3,
    totalBoxes: 6,
    httpStatus: 200,
    latencyMs: 38,
    tlsProfile: 'Safari iOS 18.5 (JA4)',
    targetUrl: 'https://www.popmart.com/us/pop-now/set/40',
    boxes: [
      {
        boxNo: '40-001',
        slotIndex: 1,
        state: 1,
        status: 'BOUGHT',
        reservationUrl: 'https://www.popmart.com/us/pop-now/box/40?boxNo=40-001',
      },
      {
        boxNo: '40-002',
        slotIndex: 2,
        state: 0,
        status: 'AVAILABLE',
        reservationUrl: 'https://www.popmart.com/us/pop-now/box/40?boxNo=40-002',
      },
      {
        boxNo: '40-003',
        slotIndex: 3,
        state: 2,
        status: 'RESERVED',
        reservationUrl: 'https://www.popmart.com/us/pop-now/box/40?boxNo=40-003',
      },
      {
        boxNo: '40-004',
        slotIndex: 4,
        state: 0,
        status: 'AVAILABLE',
        reservationUrl: 'https://www.popmart.com/us/pop-now/box/40?boxNo=40-004',
      },
      {
        boxNo: '40-005',
        slotIndex: 5,
        state: 2,
        status: 'RESERVED',
        reservationUrl: 'https://www.popmart.com/us/pop-now/box/40?boxNo=40-005',
      },
      {
        boxNo: '40-006',
        slotIndex: 6,
        state: 0,
        status: 'AVAILABLE',
        reservationUrl: 'https://www.popmart.com/us/pop-now/box/40?boxNo=40-006',
      },
    ],
    radarBlip: {
      angleDeg: 42,
      distancePct: 58,
      label: 'MACARON #40',
    },
  },
  {
    id: 'drop-energy-195',
    setId: 195,
    skuId: 'PM-LABUBU-ENERGY-195',
    name: 'THE MONSTERS - Big Into Energy Series Blind Box',
    shortName: 'Labubu Big Into Energy V3',
    series: 'THE MONSTERS · POP-NOW SET #195',
    imageUrl: '/images/labubu-energy.jpg',
    retailPriceVnd: 550000,
    resalePriceVnd: 2150000,
    estimatedProfitVnd: 1600000,
    retailUsd: 21.99,
    stockStatus: 'LOW_STOCK',
    availableBoxes: 2,
    totalBoxes: 6,
    httpStatus: 200,
    latencyMs: 44,
    tlsProfile: 'Safari iOS 18.0 (JA4)',
    targetUrl: 'https://www.popmart.com/us/pop-now/set/195',
    boxes: [
      {
        boxNo: '195-001',
        slotIndex: 1,
        state: 1,
        status: 'BOUGHT',
        reservationUrl: 'https://www.popmart.com/us/pop-now/box/195?boxNo=195-001',
      },
      {
        boxNo: '195-002',
        slotIndex: 2,
        state: 1,
        status: 'BOUGHT',
        reservationUrl: 'https://www.popmart.com/us/pop-now/box/195?boxNo=195-002',
      },
      {
        boxNo: '195-003',
        slotIndex: 3,
        state: 0,
        status: 'AVAILABLE',
        reservationUrl: 'https://www.popmart.com/us/pop-now/box/195?boxNo=195-003',
      },
      {
        boxNo: '195-004',
        slotIndex: 4,
        state: 2,
        status: 'RESERVED',
        reservationUrl: 'https://www.popmart.com/us/pop-now/box/195?boxNo=195-004',
      },
      {
        boxNo: '195-005',
        slotIndex: 5,
        state: 0,
        status: 'AVAILABLE',
        reservationUrl: 'https://www.popmart.com/us/pop-now/box/195?boxNo=195-005',
      },
      {
        boxNo: '195-006',
        slotIndex: 6,
        state: 2,
        status: 'RESERVED',
        reservationUrl: 'https://www.popmart.com/us/pop-now/box/195?boxNo=195-006',
      },
    ],
    radarBlip: {
      angleDeg: 208,
      distancePct: 72,
      label: 'ENERGY #195',
    },
  },
];

export function formatVnd(amount: number, withSign = false): string {
  const absFormatted = new Intl.NumberFormat('vi-VN').format(Math.abs(amount));
  if (withSign && amount > 0) {
    return `+${absFormatted}đ`;
  }
  return `${absFormatted}đ`;
}
