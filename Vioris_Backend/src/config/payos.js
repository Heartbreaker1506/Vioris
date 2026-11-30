const PayOS = require('@payos/node');

let payosClient = null;

function isPayOSConfigured() {
  return Boolean(
    process.env.PAYOS_CLIENT_ID &&
      process.env.PAYOS_API_KEY &&
      process.env.PAYOS_CHECKSUM_KEY
  );
}

function getPayOSClient() {
  if (!isPayOSConfigured()) {
    return null;
  }
  if (!payosClient) {
    payosClient = new PayOS(
      process.env.PAYOS_CLIENT_ID,
      process.env.PAYOS_API_KEY,
      process.env.PAYOS_CHECKSUM_KEY
    );
  }
  return payosClient;
}

module.exports = {
  isPayOSConfigured,
  getPayOSClient,
};

