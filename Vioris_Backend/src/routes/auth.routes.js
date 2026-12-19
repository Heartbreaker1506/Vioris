const express = require('express');
const {
  registerHandler,
  loginHandler,
  getMeHandler,
  demoLoginHandler,
  listDemoUsersHandler,
  topupDemoHandler,
} = require('../controllers/auth.controller');
const { requireAuth } = require('../middleware/auth.middleware');
const { authLimiter } = require('../middleware/rateLimit.middleware');

const router = express.Router();

// Real JWT Auth endpoints (strict rate-limited against brute-force)
router.post('/register', authLimiter, registerHandler);
router.post('/login', authLimiter, loginHandler);
router.get('/me', requireAuth, getMeHandler);

// Internal Demo/QA helpers (demo-login rate-limited; topup-demo strictly requires JWT + non-prod/opt-in)
router.post('/demo-login', authLimiter, demoLoginHandler);
router.get('/demo-users', listDemoUsersHandler);
router.post('/topup-demo', requireAuth, topupDemoHandler);

module.exports = router;
