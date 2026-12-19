const { execFile } = require('child_process');
const { promisify } = require('util');
const {
  initTLS,
  destroyTLS,
  Session,
  ClientIdentifier,
} = require('node-tls-client');

const execFileAsync = promisify(execFile);

/**
 * Primary Safari iOS 15+ profiles (Layer 1 - fast & deterministic Akamai bypass)
 */
const PRIMARY_TLS_PROFILES = [
  {
    name: 'Safari iPhone 15 (iOS 17.0)',
    layer: 'PRIMARY_NODE_TLS',
    clientIdentifier: ClientIdentifier.safari_ios_17_0,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    headerOrder: [
      'host',
      'sec-fetch-dest',
      'user-agent',
      'accept',
      'sec-fetch-site',
      'sec-fetch-mode',
      'accept-language',
      'accept-encoding',
    ],
  },
  {
    name: 'Safari iPhone 15 Pro (iOS 18.0)',
    layer: 'PRIMARY_NODE_TLS',
    clientIdentifier: ClientIdentifier.safari_ios_18_0,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    headerOrder: [
      'host',
      'sec-fetch-dest',
      'user-agent',
      'accept',
      'sec-fetch-site',
      'sec-fetch-mode',
      'accept-language',
      'accept-encoding',
    ],
  },
  {
    name: 'Safari iPhone 15 Pro Max (iOS 18.5)',
    layer: 'PRIMARY_NODE_TLS',
    clientIdentifier: ClientIdentifier.safari_ios_18_5,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
    headerOrder: [
      'host',
      'sec-fetch-dest',
      'user-agent',
      'accept',
      'sec-fetch-site',
      'sec-fetch-mode',
      'accept-language',
      'accept-encoding',
    ],
  },
];

/**
 * Fallback TLS rotation pool (Layer 2 - invoked automatically on HTTP 403/429 or timeout).
 * Profiles verified against Source_mẫu/tls-client-engine/profiles/profiles.go and curl-impersonate/browsers.json.
 */
const FALLBACK_TLS_PROFILES = [
  {
    name: 'Chrome 133 Desktop (Win11 TLS Fallback)',
    layer: 'FALLBACK_TLS_ROTATION',
    clientIdentifier: ClientIdentifier.chrome_133,
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
    headerOrder: [
      'host',
      'sec-ch-ua',
      'sec-ch-ua-mobile',
      'sec-ch-ua-platform',
      'upgrade-insecure-requests',
      'user-agent',
      'accept',
      'sec-fetch-site',
      'sec-fetch-mode',
      'sec-fetch-user',
      'sec-fetch-dest',
      'accept-encoding',
      'accept-language',
    ],
  },
  {
    name: 'Safari iOS 26.0 (Apple Mobile Fallback)',
    layer: 'FALLBACK_TLS_ROTATION',
    clientIdentifier: ClientIdentifier.safari_ios_26_0,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1',
    headerOrder: PRIMARY_TLS_PROFILES[0].headerOrder,
  },
  {
    name: 'Desktop Safari 16.0 (macOS Fallback)',
    layer: 'FALLBACK_TLS_ROTATION',
    clientIdentifier: ClientIdentifier.safari_16_0,
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Safari/605.1.15',
    headerOrder: PRIMARY_TLS_PROFILES[0].headerOrder,
  },
  {
    name: 'Firefox 133 (JA3/H2 Diversity Fallback)',
    layer: 'FALLBACK_TLS_ROTATION',
    clientIdentifier: ClientIdentifier.firefox_133,
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
    headerOrder: [
      'host',
      'user-agent',
      'accept',
      'accept-language',
      'accept-encoding',
      'upgrade-insecure-requests',
      'sec-fetch-dest',
      'sec-fetch-mode',
      'sec-fetch-site',
    ],
  },
];

let tlsInitialized = false;

const tlsTelemetry = {
  totalRequests: 0,
  primarySuccessCount: 0,
  rotatedSuccessCount: 0,
  fallback403Triggers: 0,
  curlImpersonateUsedCount: 0,
  failedRequests: 0,
  lastUsedProfile: null,
  lastRotationAt: null,
};

async function ensureTLSInitialized() {
  if (!tlsInitialized) {
    await initTLS();
    tlsInitialized = true;
  }
}

async function shutdownTLS() {
  if (tlsInitialized) {
    await destroyTLS();
    tlsInitialized = false;
  }
}

function resolveProxyUrl(customProxy) {
  if (customProxy) return customProxy;
  const list = (process.env.SCRAPER_PROXY_LIST || process.env.SCRAPER_PROXY_URL || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.length === 0) return undefined;
  return list[Math.floor(Math.random() * list.length)];
}

function createSessionFromProfile(profile, customOptions = {}) {
  const timeoutMs = Number(customOptions.timeoutMs || customOptions.timeout || 14000);
  const acceptLanguage = customOptions.acceptLanguage || 'en-US,en;q=0.9';
  const proxyUrl = resolveProxyUrl(customOptions.proxy);

  const baseHeaders = {
    accept:
      customOptions.accept ||
      'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'accept-language': acceptLanguage,
    'accept-encoding': 'gzip, deflate, br',
    'user-agent': profile.userAgent,
    'sec-fetch-dest': 'document',
    'sec-fetch-mode': 'navigate',
    'sec-fetch-site': 'none',
    ...(customOptions.headers || {}),
  };

  const sessionConfig = {
    clientIdentifier: profile.clientIdentifier,
    timeout: timeoutMs,
    randomTlsExtensionOrder: false,
    headers: baseHeaders,
    headerOrder: profile.headerOrder,
  };
  if (proxyUrl) {
    sessionConfig.proxy = proxyUrl;
  }

  const session = new Session(sessionConfig);
  return { session, profile };
}

function withHardTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
    if (timer.unref) timer.unref();
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function trySingleTlsRequest(url, profile, options = {}) {
  const timeoutMs = Number(options.timeoutMs || 14000);
  const method = String(options.method || 'GET').toUpperCase();
  const { session } = createSessionFromProfile(profile, {
    ...options,
    timeoutMs,
  });
  const startedAt = Date.now();

  try {
    const reqPromise =
      method === 'POST'
        ? session.post(url, {
            body: options.body,
            headers: options.headers,
            followRedirects: options.followRedirects !== false,
          })
        : session.get(url, {
            headers: options.headers,
            followRedirects: options.followRedirects !== false,
          });

    const response = await withHardTimeout(
      reqPromise,
      timeoutMs + 1500,
      `TLS ${method} ${profile.name}`
    );
    const bodyText = await response.text();
    return {
      ok: response.status >= 200 && response.status < 400,
      status: response.status,
      bodyText,
      usedProtocol: response.usedProtocol || 'HTTP/2.0',
      cookiesCount: Object.keys(response.cookies || {}).length,
      headersCount: Object.keys(response.headers || {}).length,
      latencyMs: Date.now() - startedAt,
      profile,
    };
  } finally {
    await session.close().catch(() => {});
  }
}

/**
 * Layer 3 fallback invoking curl-impersonate binary if configured via CURL_IMPERSONATE_BIN
 * (e.g. curl_chrome116 / curl_safari15_5 from Source_mẫu/curl-impersonate/browsers.json).
 */
async function tryCurlImpersonateGet(url, options = {}) {
  const binary = (process.env.CURL_IMPERSONATE_BIN || '').trim();
  if (!binary) {
    return null;
  }

  const startedAt = Date.now();
  const timeoutSec = Math.max(5, Math.ceil(Number(options.timeoutMs || 14000) / 1000));
  const args = [
    '-sS',
    '-L',
    '--max-time',
    String(timeoutSec),
    '-H',
    `Accept-Language: ${options.acceptLanguage || 'en-US,en;q=0.9'}`,
    '-w',
    '\n__VIORIS_STATUS__:%{http_code}',
    url,
  ];

  const { stdout } = await execFileAsync(binary, args, {
    maxBuffer: 4 * 1024 * 1024,
    timeout: (timeoutSec + 2) * 1000,
  });

  const markerIdx = stdout.lastIndexOf('\n__VIORIS_STATUS__:');
  const statusCode =
    markerIdx >= 0 ? Number(stdout.slice(markerIdx + '\n__VIORIS_STATUS__:'.length).trim()) : 200;
  const bodyText = markerIdx >= 0 ? stdout.slice(0, markerIdx) : stdout;

  tlsTelemetry.curlImpersonateUsedCount += 1;

  return {
    ok: statusCode >= 200 && statusCode < 400,
    status: statusCode,
    bodyText,
    usedProtocol: 'HTTP/2.0 (curl-impersonate)',
    cookiesCount: 0,
    headersCount: 0,
    latencyMs: Date.now() - startedAt,
    profile: {
      name: `curl-impersonate (${binary})`,
      layer: 'FALLBACK_CURL_IMPERSONATE',
      clientIdentifier: 'curl-impersonate',
      userAgent: 'curl-impersonate',
    },
  };
}

/**
 * Multi-layer HTTP request with automatic TLS profile rotation when 403/429/error occurs:
 * Layer 1: Primary Safari iPhone 15 profile
 * Layer 2: Chrome / Safari iOS 26 / macOS Safari / Firefox rotation
 * Layer 3: Optional curl-impersonate CLI binary if CURL_IMPERSONATE_BIN is set
 */
async function executeTlsGetWithFallback(url, options = {}) {
  await ensureTLSInitialized();
  tlsTelemetry.totalRequests += 1;

  const primaryIdx = Math.abs(Number(options.profileIndex || 0)) % PRIMARY_TLS_PROFILES.length;
  const maxRotations = Number(options.maxFallbackRotations ?? 2);
  const rotationDelayMs = Number(options.rotationDelayMs ?? 350);

  const primaryProfile = PRIMARY_TLS_PROFILES[primaryIdx];
  const attemptTrace = [];
  let bestResult = null;

  try {
    const first = await trySingleTlsRequest(url, primaryProfile, options);
    bestResult = first;
    attemptTrace.push({
      profile: primaryProfile.name,
      layer: primaryProfile.layer,
      status: first.status,
      latencyMs: first.latencyMs,
    });

    if (first.status !== 403 && first.status !== 429 && first.status < 500) {
      tlsTelemetry.primarySuccessCount += 1;
      tlsTelemetry.lastUsedProfile = primaryProfile.name;
      return {
        ...first,
        rotated: false,
        attemptTrace,
      };
    }

    if (first.status === 403 || first.status === 429) {
      tlsTelemetry.fallback403Triggers += 1;
    }
  } catch (err) {
    attemptTrace.push({
      profile: primaryProfile.name,
      layer: primaryProfile.layer,
      error: err.message,
    });
  }

  const fallbackCandidates = FALLBACK_TLS_PROFILES.slice(0, Math.max(0, maxRotations));
  for (const fallbackProfile of fallbackCandidates) {
    if (rotationDelayMs > 0) {
      await new Promise((r) => setTimeout(r, rotationDelayMs));
    }

    try {
      const attempt = await trySingleTlsRequest(url, fallbackProfile, options);
      attemptTrace.push({
        profile: fallbackProfile.name,
        layer: fallbackProfile.layer,
        status: attempt.status,
        latencyMs: attempt.latencyMs,
      });

      if (!bestResult || attempt.ok) {
        bestResult = attempt;
      }

      if (attempt.ok) {
        tlsTelemetry.rotatedSuccessCount += 1;
        tlsTelemetry.lastUsedProfile = fallbackProfile.name;
        tlsTelemetry.lastRotationAt = new Date().toISOString();
        return {
          ...attempt,
          rotated: true,
          attemptTrace,
        };
      }
    } catch (err) {
      attemptTrace.push({
        profile: fallbackProfile.name,
        layer: fallbackProfile.layer,
        error: err.message,
      });
    }
  }

  if (String(options.method || 'GET').toUpperCase() === 'GET') {
    try {
      const curlRes = await tryCurlImpersonateGet(url, options);
      if (curlRes) {
        attemptTrace.push({
          profile: curlRes.profile.name,
          layer: curlRes.profile.layer,
          status: curlRes.status,
          latencyMs: curlRes.latencyMs,
        });
        if (curlRes.ok) {
          tlsTelemetry.rotatedSuccessCount += 1;
          tlsTelemetry.lastUsedProfile = curlRes.profile.name;
          tlsTelemetry.lastRotationAt = new Date().toISOString();
          return {
            ...curlRes,
            rotated: true,
            attemptTrace,
          };
        }
        bestResult = curlRes;
      }
    } catch (err) {
      attemptTrace.push({
        profile: 'curl-impersonate',
        layer: 'FALLBACK_CURL_IMPERSONATE',
        error: err.message,
      });
    }
  }

  if (bestResult) {
    tlsTelemetry.lastUsedProfile = bestResult.profile.name;
    if (!bestResult.ok) tlsTelemetry.failedRequests += 1;
    return {
      ...bestResult,
      rotated: attemptTrace.length > 1,
      attemptTrace,
    };
  }

  tlsTelemetry.failedRequests += 1;
  throw new Error(
    `All TLS attempts failed for ${url}: ${JSON.stringify(attemptTrace)}`
  );
}

async function executeTlsPostWithFallback(url, body, options = {}) {
  return executeTlsGetWithFallback(url, {
    ...options,
    method: 'POST',
    body,
  });
}

function getTlsRotationStats() {
  return {
    ...tlsTelemetry,
    primaryProfilesCount: PRIMARY_TLS_PROFILES.length,
    fallbackProfilesCount: FALLBACK_TLS_PROFILES.length,
    curlImpersonateEnabled: Boolean((process.env.CURL_IMPERSONATE_BIN || '').trim()),
  };
}

module.exports = {
  PRIMARY_TLS_PROFILES,
  FALLBACK_TLS_PROFILES,
  ensureTLSInitialized,
  shutdownTLS,
  createSessionFromProfile,
  executeTlsGetWithFallback,
  executeTlsPostWithFallback,
  getTlsRotationStats,
};

