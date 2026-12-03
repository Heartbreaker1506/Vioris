const {
  demoLogin,
  listDemoUsers,
  topupDemoCredits,
} = require('../services/auth.service');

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
    const result = await topupDemoCredits(req.body || {});
    return res.status(200).json(result);
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
    });
  }
}

module.exports = {
  demoLoginHandler,
  listDemoUsersHandler,
  topupDemoHandler,
};
