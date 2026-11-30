const SUPPORTED_CURRENCIES = ['USD', 'GBP', 'VND'];
const SUPPORTED_COUNTRIES = ['US', 'UK', 'VN'];

const COUNTRY_DEFAULT_CURRENCY = {
  US: 'USD',
  UK: 'GBP',
  VN: 'VND',
};

/**
 * Get FX multipliers relative to 1 USD (base currency).
 */
function getFxRatesFromUsd() {
  const usdToVnd = Number(process.env.FX_USD_VND || 25400);
  const usdToGbp = Number(process.env.FX_USD_GBP || 0.7874);
  return {
    USD: 1,
    VND: Number.isFinite(usdToVnd) && usdToVnd > 0 ? usdToVnd : 25400,
    GBP: Number.isFinite(usdToGbp) && usdToGbp > 0 ? usdToGbp : 0.7874,
  };
}

function normalizeCurrency(input, fallback = 'USD') {
  const code = String(input || '').trim().toUpperCase();
  return SUPPORTED_CURRENCIES.includes(code) ? code : fallback;
}

function normalizeCountryCode(input, fallback = 'VN') {
  const upper = String(input || '').trim().toUpperCase();
  if (upper === 'GB') return 'UK';
  return SUPPORTED_COUNTRIES.includes(upper) ? upper : fallback;
}

function roundForCurrency(amount, currency) {
  if (currency === 'VND') return Math.round(amount);
  return Number(amount.toFixed(2));
}

/**
 * Convert any supported currency (USD, GBP, VND) to base USD.
 */
function toBaseUsd(amount, fromCurrency = 'USD') {
  const num = Number(amount);
  if (!Number.isFinite(num)) return 0;
  const currency = normalizeCurrency(fromCurrency);
  const rates = getFxRatesFromUsd();
  return Number((num / rates[currency]).toFixed(2));
}

/**
 * Convert from USD base to target currency.
 */
function fromBaseUsd(amountUsd, toCurrency = 'USD') {
  const num = Number(amountUsd);
  if (!Number.isFinite(num)) return 0;
  const currency = normalizeCurrency(toCurrency);
  const rates = getFxRatesFromUsd();
  return roundForCurrency(num * rates[currency], currency);
}

/**
 * Return formatted multi-currency price breakdown from a base USD amount.
 */
function buildPriceBreakdown(amountUsd) {
  const baseUsd = Number(Number(amountUsd || 0).toFixed(2));
  return {
    baseCurrency: 'USD',
    USD: baseUsd,
    GBP: fromBaseUsd(baseUsd, 'GBP'),
    VND: fromBaseUsd(baseUsd, 'VND'),
  };
}

module.exports = {
  SUPPORTED_CURRENCIES,
  SUPPORTED_COUNTRIES,
  COUNTRY_DEFAULT_CURRENCY,
  getFxRatesFromUsd,
  normalizeCurrency,
  normalizeCountryCode,
  toBaseUsd,
  fromBaseUsd,
  buildPriceBreakdown,
};

