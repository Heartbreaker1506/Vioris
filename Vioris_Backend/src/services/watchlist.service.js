const fs = require('fs');
const path = require('path');

const DEFAULT_WATCHLIST_PATH = path.resolve(
  __dirname,
  '../../prisma/seed-data/watchlist.v2.default.json'
);

const CANDIDATE_EXTERNAL_PATHS = [
  process.env.WATCHLIST_FILE_PATH,
  path.resolve(__dirname, '../../prisma/seed-data/Watchlist_V2_ThucChien.json'),
  path.resolve(__dirname, '../../Watchlist_V2_ThucChien.json'),
  path.resolve(__dirname, '../../../Watchlist_V2_ThucChien.json'),
].filter(Boolean);

let cachedWatchlist = null;

function uniqueLowerOrRaw(arr, lowercase = false) {
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(arr) ? arr : []) {
    const val = String(raw || '').trim();
    if (!val) continue;
    const key = val.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(lowercase ? key : val);
  }
  return out;
}

/**
 * Normalize either built-in V2 schema or custom Watchlist_V2_ThucChien.json formats
 */
function normalizeWatchlistPayload(raw = {}, fallback = {}, sourcePath = DEFAULT_WATCHLIST_PATH, isExternal = false) {
  const rawMain =
    raw.mainKeywords ||
    raw.keywords ||
    raw.includeKeywords ||
    (Array.isArray(raw.items) ? raw.items.map((x) => x.keyword || x.name || x.query) : []) ||
    [];

  const rawAntiFake =
    raw.antiFakeRules?.negativeKeywords ||
    raw.negativeKeywords ||
    raw.negKeywords ||
    raw.excludeKeywords ||
    raw.antiFakeKeywords ||
    [];

  const defaultMain = fallback.mainKeywords || [];
  const defaultNeg = fallback.antiFakeRules?.negativeKeywords || [];

  const mainKeywords = uniqueLowerOrRaw([...defaultMain, ...rawMain], false);
  const negativeKeywords = uniqueLowerOrRaw([...defaultNeg, ...rawAntiFake], true);

  const popmartSets = Array.from(
    new Set(
      [
        ...(Array.isArray(fallback.popmartSets) ? fallback.popmartSets : [40, 195]),
        ...(Array.isArray(raw.popmartSets) ? raw.popmartSets : []),
      ]
        .map((n) => Number(n))
        .filter((n) => Number.isFinite(n) && n > 0)
    )
  );

  const popmartRegions = uniqueLowerOrRaw(
    raw.popmartRegions || fallback.popmartRegions || ['US', 'UK']
  ).map((r) => r.toUpperCase());

  const shopifySites = uniqueLowerOrRaw([
    ...(Array.isArray(fallback.shopifySites) ? fallback.shopifySites : []),
    ...(Array.isArray(raw.shopifySites) ? raw.shopifySites : []),
  ]);

  const concertQueries = uniqueLowerOrRaw([
    ...(Array.isArray(fallback.concertQueries) ? fallback.concertQueries : []),
    ...(Array.isArray(raw.concertQueries) ? raw.concertQueries : []),
  ]);

  return {
    version: String(raw.version || fallback.version || '2.0.0'),
    sourceType: isExternal ? 'EXTERNAL_WATCHLIST_V2' : 'DEFAULT_WATCHLIST_V2',
    sourcePath,
    loadedAt: new Date().toISOString(),
    mainKeywords,
    antiFakeRules: {
      negativeKeywords,
      minPriceRatio: Number(
        raw.antiFakeRules?.minPriceRatio ??
          raw.minPriceRatio ??
          fallback.antiFakeRules?.minPriceRatio ??
          0.45
      ),
      maxPriceRatio: Number(
        raw.antiFakeRules?.maxPriceRatio ??
          raw.maxPriceRatio ??
          fallback.antiFakeRules?.maxPriceRatio ??
          12.0
      ),
    },
    popmartSets,
    popmartRegions: popmartRegions.length > 0 ? popmartRegions : ['US', 'UK'],
    shopifySites,
    concertQueries,
    resaleQueries: Array.isArray(raw.resaleQueries)
      ? raw.resaleQueries
      : fallback.resaleQueries || [],
    customTargets: Array.isArray(raw.targets || raw.items)
      ? raw.targets || raw.items
      : [],
  };
}

function readJsonSafe(filePath) {
  const text = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(text);
}

/**
 * Load Watchlist V2 (automatically picks up Watchlist_V2_ThucChien.json if present)
 */
function loadWatchlist(forceReload = false) {
  if (cachedWatchlist && !forceReload) {
    return cachedWatchlist;
  }

  let defaultData = {};
  if (fs.existsSync(DEFAULT_WATCHLIST_PATH)) {
    defaultData = readJsonSafe(DEFAULT_WATCHLIST_PATH);
  }

  const externalCandidates = [
    process.env.WATCHLIST_FILE_PATH,
    ...CANDIDATE_EXTERNAL_PATHS,
  ].filter(Boolean);

  for (const candidatePath of externalCandidates) {
    try {
      if (fs.existsSync(candidatePath)) {
        const externalData = readJsonSafe(candidatePath);
        cachedWatchlist = normalizeWatchlistPayload(
          externalData,
          defaultData,
          candidatePath,
          true
        );
        return cachedWatchlist;
      }
    } catch (err) {
      console.warn(`[Watchlist] Failed to parse ${candidatePath}: ${err.message}`);
    }
  }

  cachedWatchlist = normalizeWatchlistPayload(
    defaultData,
    defaultData,
    DEFAULT_WATCHLIST_PATH,
    false
  );
  return cachedWatchlist;
}

function reloadWatchlist() {
  return loadWatchlist(true);
}

function normalizeMatchText(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

function isCounterfeitOrIrrelevant(candidate = {}, options = {}) {
  const watchlist = options.watchlist || loadWatchlist();
  const rules = watchlist.antiFakeRules || {};
  const negKeywords = options.negativeKeywords || rules.negativeKeywords || [];
  const minPriceRatio = Number(options.minPriceRatio ?? rules.minPriceRatio ?? 0.45);
  const maxPriceRatio = Number(options.maxPriceRatio ?? rules.maxPriceRatio ?? 12.0);
  const retailPriceVnd = Number(options.retailPriceVnd || candidate.retailPriceVnd || 0);

  const rawTitle = String(candidate.title || candidate.name || '').trim();
  const rawDesc = String(candidate.description || '').trim();
  const combinedNorm = normalizeMatchText(`${rawTitle} ${rawDesc}`);
  const combinedRawLower = `${rawTitle} ${rawDesc}`.toLowerCase();

  const reasons = [];

  if (!rawTitle) {
    reasons.push('EMPTY_TITLE');
  }

  for (const bad of negKeywords) {
    const rawBad = String(bad || '').toLowerCase().trim();
    const normBad = normalizeMatchText(bad);
    if (!normBad) continue;
    const isShortAlpha = /^[a-z0-9]{1,4}$/.test(normBad);
    let matched = false;
    if (isShortAlpha) {
      const rx = new RegExp(`(^|[^a-z0-9])${normBad.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i');
      matched = rx.test(combinedNorm) || rx.test(combinedRawLower);
    } else {
      matched = combinedNorm.includes(normBad) || combinedRawLower.includes(rawBad);
    }
    if (matched) {
      reasons.push(`ANTI_FAKE_KEYWORD:${bad}`);
    }
  }

  const priceVnd = Number(candidate.priceVnd ?? candidate.price ?? 0);
  if (retailPriceVnd > 0 && Number.isFinite(priceVnd) && priceVnd > 0) {
    const ratio = priceVnd / retailPriceVnd;
    if (ratio < minPriceRatio) {
      reasons.push(`SUSPICIOUSLY_CHEAP:${Math.round(ratio * 100)}%_OF_RETAIL`);
    } else if (ratio > maxPriceRatio) {
      reasons.push(`OUTLIER_OVERPRICED:${ratio.toFixed(1)}x_RETAIL`);
    }
  }

  return {
    authentic: reasons.length === 0,
    reasons,
  };
}

function filterAuthenticListings(candidates = [], options = {}) {
  const authenticItems = [];
  const rejectedItems = [];

  for (const item of Array.isArray(candidates) ? candidates : []) {
    const verdict = isCounterfeitOrIrrelevant(item, options);
    if (verdict.authentic) {
      authenticItems.push(item);
    } else {
      rejectedItems.push({
        title: item?.title || item?.name || '',
        priceVnd: item?.priceVnd ?? item?.price ?? null,
        reasons: verdict.reasons,
      });
    }
  }

  return {
    authenticItems,
    rejectedItems,
    stats: {
      totalChecked: authenticItems.length + rejectedItems.length,
      authenticCount: authenticItems.length,
      rejectedCount: rejectedItems.length,
    },
  };
}

function matchesMainWatchlist(text, watchlist = loadWatchlist()) {
  const hay = normalizeMatchText(text);
  const kws = Array.isArray(watchlist.mainKeywords) ? watchlist.mainKeywords : [];
  if (kws.length === 0) return true;
  return kws.some((kw) => hay.includes(normalizeMatchText(kw)));
}

module.exports = {
  DEFAULT_WATCHLIST_PATH,
  CANDIDATE_EXTERNAL_PATHS,
  loadWatchlist,
  reloadWatchlist,
  isCounterfeitOrIrrelevant,
  filterAuthenticListings,
  matchesMainWatchlist,
  normalizeMatchText,
};

