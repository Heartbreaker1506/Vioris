const express = require('express');
const {
  demoLoginHandler,
  listDemoUsersHandler,
  topupDemoHandler,
} = require('../controllers/auth.controller');

const router = express.Router();

router.post('/demo-login', demoLoginHandler);
router.get('/demo-users', listDemoUsersHandler);
router.post('/topup-demo', topupDemoHandler);

module.exports = router;
