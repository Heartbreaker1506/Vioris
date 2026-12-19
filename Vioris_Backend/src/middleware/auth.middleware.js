const jwt = require('jsonwebtoken');
const prisma = require('../config/prisma');

function getJwtSecret() {
  return process.env.JWT_SECRET || process.env.DEMO_AUTH_SECRET || 'vioris-jwt-secret-change-me';
}

function getJwtExpiresIn() {
  return process.env.JWT_EXPIRES_IN || '7d';
}

function signJwtToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      tier: user.tier,
    },
    getJwtSecret(),
    { expiresIn: getJwtExpiresIn() }
  );
}

function extractBearerToken(req, allowQueryToken = false) {
  const header = req.headers?.authorization || '';
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  if (allowQueryToken && typeof req.query?.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

async function resolveUserFromToken(token) {
  const decoded = jwt.verify(token, getJwtSecret());
  if (!decoded || !decoded.sub) {
    throw new Error('Invalid token payload');
  }
  const user = await prisma.user.findUnique({
    where: { id: String(decoded.sub) },
    select: {
      id: true,
      email: true,
      fullName: true,
      phone: true,
      tier: true,
      credits: true,
      countryCode: true,
      preferredCurrency: true,
      defaultLat: true,
      defaultLng: true,
      isActive: true,
      createdAt: true,
    },
  });
  if (!user || !user.isActive) {
    throw new Error('User account is inactive or missing');
  }
  return user;
}

/**
 * Strict JWT Bearer auth middleware for private user resources & mutations
 */
async function requireAuth(req, res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required. Provide Authorization: Bearer <token>.',
      });
    }
    req.user = await resolveUserFromToken(token);
    return next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      error: err.name === 'TokenExpiredError' ? 'Token expired' : 'Invalid or expired Bearer token',
    });
  }
}

/**
 * Optional JWT auth middleware (populates req.user if valid Bearer token is provided)
 */
async function optionalAuth(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) return next();
  try {
    req.user = await resolveUserFromToken(token);
  } catch (_) {
    // Ignore invalid token on optional routes
  }
  return next();
}

/**
 * JWT Auth middleware for EventSource / SSE connections where browsers send `?token=...`
 */
async function requireAuthStream(req, res, next) {
  try {
    const token = extractBearerToken(req, true);
    if (!token) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required for SSE stream (?token= or Bearer header).',
      });
    }
    req.user = await resolveUserFromToken(token);
    return next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      error: err.name === 'TokenExpiredError' ? 'Token expired' : 'Invalid or expired SSE token',
    });
  }
}

module.exports = {
  getJwtSecret,
  getJwtExpiresIn,
  signJwtToken,
  requireAuth,
  optionalAuth,
  requireAuthStream,
};
