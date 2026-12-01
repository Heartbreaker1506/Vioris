import type { CurrencyCode, RegionCode } from '../types/vioris';

export interface RegionConfig {
  code: RegionCode;
  flag: string;
  label: string;
  currency: CurrencyCode;
  symbol: string;
  language: 'en' | 'vi';
  vndPerUnit: number;
  scannerHub: string;
}

export const REGIONS: Record<RegionCode, RegionConfig> = {
  US: {
    code: 'US',
    flag: '🇺🇸',
    label: 'US',
    currency: 'USD',
    symbol: '$',
    language: 'en',
    vndPerUnit: 25400,
    scannerHub: 'PopMart US/UK · 0.18s · TLS Cleared',
  },
  UK: {
    code: 'UK',
    flag: '🇬🇧',
    label: 'UK',
    currency: 'GBP',
    symbol: '£',
    language: 'en',
    vndPerUnit: 32200,
    scannerHub: 'PopMart US/UK · 0.18s · TLS Cleared',
  },
  VN: {
    code: 'VN',
    flag: '🇻🇳',
    label: 'VN',
    currency: 'VND',
    symbol: '₫',
    language: 'vi',
    vndPerUnit: 1,
    scannerHub: 'PopMart US/UK · 0.18s · TLS Cleared',
  },
};

export function formatRegionPrice(
  amountVnd: number,
  region: RegionCode,
  withSign = false
): string {
  const cfg = REGIONS[region];
  const signPrefix = withSign && amountVnd > 0 ? '+' : amountVnd < 0 ? '-' : '';
  const absVnd = Math.abs(amountVnd);

  if (region === 'VN') {
    const formatted = new Intl.NumberFormat('vi-VN').format(Math.round(absVnd));
    return `${signPrefix}${formatted}₫`;
  }

  const converted = absVnd / cfg.vndPerUnit;
  const formatted = new Intl.NumberFormat(region === 'UK' ? 'en-GB' : 'en-US', {
    style: 'currency',
    currency: cfg.currency,
    minimumFractionDigits: converted >= 100 ? 0 : 2,
    maximumFractionDigits: converted >= 100 ? 0 : 2,
  }).format(converted);

  return `${signPrefix}${formatted}`;
}

