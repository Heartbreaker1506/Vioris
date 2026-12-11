const express = require('express');
const {
  registerHandler,
  loginHandler,
  getMeHandler,
  demoLoginHandler,
  listDemoUsersHandler,
  topupDemoHandler,
} = require('../controllers/auth.controller');
const { requireAuth, optionalAuth } = require('../middleware/auth.middleware');

const router = express.Router();

// Real JWT Auth endpoints
router.post('/register', registerHandler);
router.post('/login', loginHandler);
router.get('/me', requireAuth, getMeHandler);

// Internal Demo/QA helpers
router.post('/demo-login', demoLoginHandler);
router.get('/demo-users', listDemoUsersHandler);
router.post('/topup-demo', optionalAuth, topupDemoHandler);

module.exports = router;
