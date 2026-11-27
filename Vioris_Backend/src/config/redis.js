const Redis = require('ioredis');

const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379';

// In-memory TTL fallback store when Redis daemon is not running locally
const memoryStore = new Map();
let isRedisConnected = false;
let redisInstance = null;

function initRedis() {
  if (redisInstance) return redisInstance;

  try {
    redisInstance = new Redis(REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 2000,
      retryStrategy: () => null, // Do not spam retries if local Redis is offline
    });

    redisInstance.on('connect', () => {
      isRedisConnected = true;
      console.log('[Redis] Connected successfully to', REDIS_URL);
    });

    redisInstance.on('error', () => {
      if (isRedisConnected) {
        console.warn('[Redis] Connection lost, falling back to in-memory cache');
      }
      isRedisConnected = false;
    });

    redisInstance.connect().catch(() => {
      isRedisConnected = false;
      console.log('[Redis] Local Redis daemon not detected on 6379 -> using high-speed in-memory fallback cache');
    });
  } catch (err) {
    isRedisConnected = false;
  }

  return redisInstance;
}

initRedis();

const cacheService = {
  isConnected: () => isRedisConnected,

  async get(key) {
    if (isRedisConnected && redisInstance) {
      try {
        const val = await redisInstance.get(key);
        return val ? JSON.parse(val) : null;
      } catch (_) {}
    }
    const entry = memoryStore.get(key);
    if (!entry) return null;
    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      memoryStore.delete(key);
      return null;
    }
    return entry.value;
  },

  async set(key, value, ttlSeconds = 300) {
    if (isRedisConnected && redisInstance) {
      try {
        await redisInstance.set(key, JSON.stringify(value), 'EX', ttlSeconds);
        return true;
      } catch (_) {}
    }
    memoryStore.set(key, {
      value,
      expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : null,
    });
    return true;
  },

  async del(key) {
    if (isRedisConnected && redisInstance) {
      try {
        await redisInstance.del(key);
      } catch (_) {}
    }
    memoryStore.delete(key);
    return true;
  },
};

module.exports = cacheService;

