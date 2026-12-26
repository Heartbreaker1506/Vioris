function isProductionEnv() {
  return String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production';
}

function resolveStatusCode(err) {
  if (err?.statusCode && Number.isInteger(err.statusCode)) {
    return err.statusCode;
  }
  if (err?.type === 'entity.parse.failed') {
    return 400;
  }
  if (err?.code === 'P2025') return 404;
  if (err?.code === 'P2002') return 409;
  if (err?.code === 'P2003') return 400;
  return 500;
}

/**
 * Sanitize API error payloads:
 * - Never leak stack traces (`err.stack`)
 * - In NODE_ENV=production, mask raw internal 5xx/Prisma errors
 */
function formatSafeErrorMessage(err, statusCode, fallbackMessage = 'Internal server error') {
  if (isProductionEnv() && statusCode >= 500) {
    return fallbackMessage;
  }
  if (err?.type === 'entity.parse.failed') {
    return 'Malformed JSON request body';
  }
  return err?.message || fallbackMessage;
}

function sendControllerError(res, err, fallbackMessage = 'Internal server error') {
  const statusCode = resolveStatusCode(err);
  if (statusCode >= 500) {
    console.error(`[Error ${statusCode}]`, err?.message || err);
  }
  const payload = {
    success: false,
    error: formatSafeErrorMessage(err, statusCode, fallbackMessage),
  };
  if (statusCode < 500 && err?.code && typeof err.code === 'string') {
    payload.code = err.code;
  }
  return res.status(statusCode).json(payload);
}

function notFoundHandler(req, res) {
  return res.status(404).json({
    success: false,
    error: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

function globalErrorHandler(err, req, res, _next) {
  const isCorsError = typeof err?.message === 'string' && err.message.includes('not allowed by CORS');
  const statusCode = isCorsError ? 403 : resolveStatusCode(err);

  if (statusCode >= 500) {
    console.error(`[Unhandled Error ${statusCode}] ${req.method} ${req.originalUrl}:`, err?.message || err);
  }

  if (res.headersSent) {
    return;
  }

  return res.status(statusCode).json({
    success: false,
    error: formatSafeErrorMessage(
      err,
      statusCode,
      isCorsError ? 'Origin not allowed by CORS' : 'Internal server error'
    ),
  });
}

module.exports = {
  isProductionEnv,
  resolveStatusCode,
  formatSafeErrorMessage,
  sendControllerError,
  notFoundHandler,
  globalErrorHandler,
};
