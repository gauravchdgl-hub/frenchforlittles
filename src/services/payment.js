// Payment gateways: Stripe Checkout + PayPal Checkout (official REST API v2).
// No keys at all → "test" mode: order is confirmed straight away (for local testing only).
const booking = require('./booking');
const { fmtTime } = require('../utils/helpers');

const stripe = process.env.STRIPE_SECRET_KEY ? require('stripe')(process.env.STRIPE_SECRET_KEY) : null;
const APP = () => process.env.APP_URL || 'http://localhost:3000';
const CURRENCY = () => (process.env.CURRENCY || 'aud').toUpperCase();

const paypalOn = () => !!(process.env.PAYPAL_CLIENT_ID && process.env.PAYPAL_CLIENT_SECRET);
const paypalBase = () => (process.env.PAYPAL_MODE === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com');

function gateways() {
  const list = [];
  if (stripe) list.push({ id: 'stripe', label: 'Credit / debit card, Apple Pay, Google Pay', logo: 'Stripe' });
  if (paypalOn()) list.push({ id: 'paypal', label: 'PayPal', logo: 'PayPal' });
  if (!list.length) list.push({ id: 'test', label: 'Test mode (no payment keys set)', logo: 'Test' });
  return list;
}

const itemName = b => `${b.Session.title || b.Session.Program.name} – ${b.Child.name}`;
const itemDesc = b => `${b.Session.Term.name} · ${b.Session.Location.name} · ${b.Session.day} ${fmtTime(b.Session.startTime)} · ${b.Session.weeks} classes`;

// ---------- PayPal ----------
async function paypalToken() {
  const r = await fetch(`${paypalBase()}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_CLIENT_SECRET}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials'
  });
  const j = await r.json();
  if (!r.ok) throw new Error('PayPal auth failed: ' + (j.error_description || r.status));
  return j.access_token;
}

async function paypalCreate(order, items, user, returnUrl, cancelUrl) {
  const token = await paypalToken();
  const r = await fetch(`${paypalBase()}/v2/checkout/orders`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'PayPal-Request-Id': order.ref },
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [{
        reference_id: order.ref, custom_id: String(order.id), invoice_id: order.ref,
        amount: { currency_code: CURRENCY(), value: Number(order.total).toFixed(2), breakdown: { item_total: { currency_code: CURRENCY(), value: Number(order.total).toFixed(2) } } },
        items: items.map(b => ({ name: itemName(b).slice(0, 127), description: itemDesc(b).slice(0, 127), quantity: '1', category: 'DIGITAL_GOODS', unit_amount: { currency_code: CURRENCY(), value: Number(b.price).toFixed(2) } }))
      }],
      payment_source: { paypal: { experience_context: { brand_name: 'French for Littles', user_action: 'PAY_NOW', shipping_preference: 'NO_SHIPPING', return_url: returnUrl, cancel_url: cancelUrl } } }
    })
  });
  const j = await r.json();
  if (!r.ok) throw new Error('PayPal order failed: ' + (j.message || r.status));
  const link = (j.links || []).find(l => l.rel === 'payer-action' || l.rel === 'approve');
  return { id: j.id, url: link && link.href };
}

// called when PayPal sends the parent back (?token=PAYPAL_ORDER_ID)
async function paypalCapture(paypalOrderId) {
  const { Order } = require('../models');
  const order = await Order.findOne({ where: { provider: 'paypal', providerRef: paypalOrderId } });
  if (!order) throw Object.assign(new Error('Order not found'), { status: 404 });
  if (order.status === 'paid') return order;
  const token = await paypalToken();
  const r = await fetch(`${paypalBase()}/v2/checkout/orders/${paypalOrderId}/capture`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
  const j = await r.json();
  if (j.status === 'COMPLETED' || (j.details && j.details[0] && j.details[0].issue === 'ORDER_ALREADY_CAPTURED')) {
    const cap = j.purchase_units && j.purchase_units[0].payments && j.purchase_units[0].payments.captures[0];
    await order.update({ providerRef: cap ? `${paypalOrderId}|${cap.id}` : paypalOrderId });
    await booking.confirmOrder(order.id);
  } else {
    await booking.failOrder(order.id);
    throw Object.assign(new Error('PayPal payment was not completed.'), { status: 400 });
  }
  return order;
}

// ---------- checkout (any gateway) ----------
async function checkout(user, { gateway, billing, successUrl, cancelUrl } = {}) {
  const available = gateways().map(g => g.id);
  gateway = available.includes(gateway) ? gateway : available[0];
  const { order, items } = await booking.createOrder(user, billing);
  const success = (successUrl || `${APP()}/checkout/success`) + `?ref=${order.ref}`;
  const cancel = cancelUrl || `${APP()}/cart?cancelled=1`;

  if (gateway === 'test') {
    if (process.env.NODE_ENV === 'production') throw Object.assign(new Error('Payments are not configured yet.'), { status: 400 });
    await order.update({ provider: 'test' });
    await booking.confirmOrder(order.id, 'test');
    return { order, url: success, mode: 'test' };
  }

  if (gateway === 'paypal') {
    const pp = await paypalCreate(order, items, user, `${APP()}/checkout/paypal/return?ref=${order.ref}${successUrl ? '&next=' + encodeURIComponent(successUrl) : ''}`, cancel);
    await order.update({ provider: 'paypal', providerRef: pp.id });
    return { order, url: pp.url, mode: 'paypal' };
  }

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    customer_email: user.email,
    client_reference_id: String(order.id),
    metadata: { orderId: String(order.id), ref: order.ref },
    line_items: items.map(b => ({
      quantity: 1,
      price_data: { currency: CURRENCY().toLowerCase(), unit_amount: Math.round(Number(b.price) * 100), product_data: { name: itemName(b), description: itemDesc(b) } }
    })),
    expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
    success_url: success,
    cancel_url: cancel
  });
  await order.update({ provider: 'stripe', providerRef: session.id });
  return { order, url: session.url, mode: 'stripe' };
}

// Stripe webhook – express.raw() body
async function webhook(req, res) {
  if (!stripe) return res.status(400).send('Stripe not configured');
  let event;
  try { event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], process.env.STRIPE_WEBHOOK_SECRET); }
  catch (e) { return res.status(400).send(`Webhook error: ${e.message}`); }
  const obj = event.data.object;
  if (event.type === 'checkout.session.completed' && obj.payment_status === 'paid') await booking.confirmOrder(Number(obj.metadata.orderId), obj.payment_intent);
  if (event.type === 'checkout.session.expired' || event.type === 'checkout.session.async_payment_failed') await booking.failOrder(Number(obj.metadata.orderId));
  res.json({ received: true });
}

async function refund(order) {
  if (stripe && order.provider === 'stripe' && order.providerRef && order.providerRef.startsWith('pi_'))
    await stripe.refunds.create({ payment_intent: order.providerRef });
  if (paypalOn() && order.provider === 'paypal' && order.providerRef && order.providerRef.includes('|')) {
    const captureId = order.providerRef.split('|')[1];
    const token = await paypalToken();
    const r = await fetch(`${paypalBase()}/v2/payments/captures/${captureId}/refund`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}' });
    if (!r.ok) throw new Error('PayPal refund failed – refund it from the PayPal dashboard.');
  }
  await order.update({ status: 'refunded' });
}

module.exports = { checkout, webhook, refund, gateways, paypalCapture, enabled: () => !!stripe || paypalOn() };
