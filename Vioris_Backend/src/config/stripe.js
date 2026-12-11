const Stripe = require('stripe');

let stripeInstance = null;

function isStripeConfigured() {
  return Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_SECRET_KEY.trim());
}

function isStripeWebhookConfigured() {
  return Boolean(process.env.STRIPE_WEBHOOK_SECRET && process.env.STRIPE_WEBHOOK_SECRET.trim());
}

function getStripeClient() {
  if (!isStripeConfigured()) {
    return null;
  }
  if (!stripeInstance) {
    stripeInstance = new Stripe(process.env.STRIPE_SECRET_KEY.trim());
  }
  return stripeInstance;
}

module.exports = {
  isStripeConfigured,
  isStripeWebhookConfigured,
  getStripeClient,
};
