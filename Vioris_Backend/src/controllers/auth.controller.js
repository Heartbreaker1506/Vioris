const {
  registerUser,
  loginUser,
  getCurrentUserProfile,
  demoLogin,
  listDemoUsers,
  topupDemoCredits,
} = require('../services/auth.service');
const {
  sendControllerError,
  isProductionEnv,
} = require('../middleware/error.middleware');

function isDemoAuthAllowed() {
  if (process.env.ALLOW_DEMO_AUTH === 'false') return false;
  if (isProductionEnv() && process.env.ALLOW_DEMO_AUTH !== 'true') return false;
  return true;
}

async function registerHandler(req, res) {
  try {
    const result = await registerUser(req.body || {});
    return res.status(201).json(result);
  } catch (err) {
    return sendControllerError(res, err, 'Registration failed');
  }
}

async function loginHandler(req, res) {
  try {
    const result = await loginUser(req.body || {});
    return res.status(200).json(result);
  } catch (err) {
    return sendControllerError(res, err, 'Login failed');
  }
}

async function getMeHandler(req, res) {
  try {
    const user = await getCurrentUserProfile(req.user.id);
    return res.status(200).json({ success: true, user });
  } catch (err) {
    return sendControllerError(res, err, 'Failed to fetch user profile');
  }
}

async function demoLoginHandler(req, res) {
  if (!isDemoAuthAllowed()) {
    return res.status(403).json({
      success: false,
      error: 'Demo login is disabled in production mode',
    });
  }
  try {
    const result = await demoLogin(req.body || {});
    return res.status(200).json(result);
  } catch (err) {
    return sendControllerError(res, err, 'Demo login failed');
  }
}

async function listDemoUsersHandler(req, res) {
  if (!isDemoAuthAllowed()) {
    return res.status(403).json({
      success: false,
      error: 'Demo user listing is disabled in production mode',
    });
  }
  try {
    const data = await listDemoUsers();
    return res.status(200).json({
      success: true,
      count: data.users.length,
      ...data,
    });
  } catch (err) {
    return sendControllerError(res, err, 'Failed to list demo users');
  }
}

async function topupDemoHandler(req, res) {
  if (!isDemoAuthAllowed()) {
    return res.status(403).json({
      success: false,
      error: 'Demo topup is disabled in production mode',
    });
  }
  try {
    const result = await topupDemoCredits({
      userId: req.user.id,
      amount: req.body?.amount,
    });
    return res.status(200).json(result);
  } catch (err) {
    return sendControllerError(res, err, 'Demo topup failed');
  }
}

module.exports = {
  registerHandler,
  loginHandler,
  getMeHandler,
  demoLoginHandler,
  listDemoUsersHandler,
  topupDemoHandler,
};
