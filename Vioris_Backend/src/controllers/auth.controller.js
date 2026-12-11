const {
  registerUser,
  loginUser,
  getCurrentUserProfile,
  demoLogin,
  listDemoUsers,
  topupDemoCredits,
} = require('../services/auth.service');

async function registerHandler(req, res) {
  try {
    const result = await registerUser(req.body || {});
    return res.status(201).json(result);
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
    });
  }
}

async function loginHandler(req, res) {
  try {
    const result = await loginUser(req.body || {});
    return res.status(200).json(result);
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
    });
  }
}

async function getMeHandler(req, res) {
  try {
    const user = await getCurrentUserProfile(req.user.id);
    return res.status(200).json({ success: true, user });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
    });
  }
}

async function demoLoginHandler(req, res) {
  try {
    const result = await demoLogin(req.body || {});
    return res.status(200).json(result);
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
    });
  }
}

async function listDemoUsersHandler(req, res) {
  try {
    const data = await listDemoUsers();
    return res.status(200).json({
      success: true,
      count: data.users.length,
      ...data,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message,
    });
  }
}

async function topupDemoHandler(req, res) {
  try {
    const result = await topupDemoCredits({
      userId: req.user?.id || req.body?.userId,
      amount: req.body?.amount,
    });
    return res.status(200).json(result);
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
    });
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
