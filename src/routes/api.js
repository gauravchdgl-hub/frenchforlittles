// REST API v1 – used by the mobile app (and anything else). JSON only.
// Auth: POST /api/v1/auth/login -> { token }, then send header  Authorization: Bearer <token>
const express = require('express');
const { Op } = require('sequelize');
const { rateLimit } = require('express-rate-limit');
const M = require('../models');
const booking = require('../services/booking');
const account = require('../services/account');
const payment = require('../services/payment');
const settings = require('../services/settings');
const mail = require('../services/email');
const R = require('../services/resources');
const firebase = require('../services/firebase');
const chat = require('../services/chat');
const { sign, requireAuth, requireRole } = require('../middleware/auth');
const { today } = require('../utils/helpers');

const api = express.Router();
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const authLimit = rateLimit({ windowMs: 15 * 60e3, limit: 30 });

// ---------- public ----------
api.get('/settings', wrap(async (req, res) => {
  const s = await settings.all();
  res.json({ siteName: s.siteName, email: s.email, phone: s.phone, childcareActive: s.childcareActive === 'true', heroTitle: s.heroTitle, heroText: s.heroText, heroRibbon: s.heroRibbon, maxInPerson: Number(s.maxInPerson) });
}));

api.get('/programs', wrap(async (req, res) => {
  const where = { active: true };
  if (req.query.category) where.category = req.query.category;
  res.json(await M.Program.findAll({ where, order: [['sort', 'ASC']] }));
}));

api.get('/programs/:slug', wrap(async (req, res) => {
  const p = await M.Program.findOne({ where: { slug: req.params.slug, active: true } });
  if (!p) return res.status(404).json({ error: 'Not found' });
  const sessions = await booking.listSessions({ program: p.slug });
  res.json({ program: p, sessions: sessions.map(booking.sessionJSON) });
}));

api.get('/locations', wrap(async (req, res) => {
  const where = { active: true };
  if (req.query.type) where.type = req.query.type;
  res.json(await M.Location.findAll({ where, order: [['name', 'ASC']] }));
}));

api.get('/terms', wrap(async (req, res) => {
  const terms = await M.Term.findAll({ where: { endDate: { [Op.gte]: today() } }, order: [['startDate', 'ASC']] });
  res.json(terms.map(t => ({ ...t.toJSON(), state: booking.termState(t), stateLabel: booking.STATE_LABEL[booking.termState(t)] })));
}));

// ?program=toddler-french-classes&location=erskineville&term=3&day=Monday&category=inperson
api.get('/sessions', wrap(async (req, res) => {
  const list = await booking.listSessions(req.query);
  res.json(list.map(booking.sessionJSON));
}));

api.get('/reviews', wrap(async (req, res) => res.json(await M.Review.findAll({ where: { active: true }, order: [['createdAt', 'DESC']] }))));

api.post('/enquiries', authLimit, wrap(async (req, res) => {
  const { name, email, phone, childName, childDob, message } = req.body;
  if (!name || !/^\S+@\S+\.\S+$/.test(email || '')) return res.status(400).json({ error: 'Name and a valid email are required.' });
  const e = await M.Enquiry.create({ name, email, phone, childName, childDob, message });
  const s = await settings.all();
  await mail.sendTemplate(s.email, 'enquiry', e);
  res.status(201).json({ ok: true });
}));

// ---------- auth ----------
api.post('/auth/register', authLimit, wrap(async (req, res) => {
  const user = await account.register(req.body);
  res.status(201).json({ token: sign(user), user: account.clean(user) });
}));
api.post('/auth/login', authLimit, wrap(async (req, res) => {
  const user = await account.login(req.body);
  res.json({ token: sign(user), user: account.clean(user) });
}));
// Firebase login (Google / phone OTP): send { idToken, name?, phone? } → { token, user }
api.post('/auth/firebase', authLimit, wrap(async (req, res) => {
  const user = await firebase.signIn(req.body.idToken, req.body);
  res.json({ token: sign(user), user: account.clean(user) });
}));
api.get('/firebase-config', (req, res) => res.json(firebase.webConfig()));

// chatbot: { message } → { reply, links[] }
const chatLimit = rateLimit({ windowMs: 60e3, limit: 20 });
api.post('/chat', chatLimit, wrap(async (req, res) => res.json(await chat.answer(String(req.body.message || '').slice(0, 500)))));

api.post('/auth/forgot', authLimit, wrap(async (req, res) => { await account.forgot(req.body.email); res.json({ ok: true }); }));
api.post('/auth/reset', authLimit, wrap(async (req, res) => { await account.reset(req.body.token, req.body.password); res.json({ ok: true }); }));
api.get('/me', requireAuth, (req, res) => res.json(account.clean(req.user)));
api.put('/me', requireAuth, wrap(async (req, res) => res.json(account.clean(await account.updateProfile(req.user, req.body)))));

// ---------- parent ----------
api.get('/children', requireAuth, wrap(async (req, res) => res.json(await M.Child.findAll({ where: { userId: req.user.id }, order: [['name', 'ASC']] }))));
api.post('/children', requireAuth, wrap(async (req, res) => {
  const { name, dob, notes } = req.body;
  if (!name || !dob) return res.status(400).json({ error: 'Child name and date of birth are required.' });
  res.status(201).json(await M.Child.create({ name, dob, notes, userId: req.user.id }));
}));
api.put('/children/:id', requireAuth, wrap(async (req, res) => {
  const c = await M.Child.findOne({ where: { id: req.params.id, userId: req.user.id } });
  if (!c) return res.status(404).json({ error: 'Not found' });
  const { name, dob, notes } = req.body;
  res.json(await c.update({ name, dob, notes }));
}));
api.delete('/children/:id', requireAuth, wrap(async (req, res) => {
  const busy = await M.Booking.count({ where: { childId: req.params.id, status: 'confirmed' } });
  if (busy) return res.status(400).json({ error: 'This child has bookings and cannot be removed.' });
  await M.Child.destroy({ where: { id: req.params.id, userId: req.user.id } });
  res.json({ ok: true });
}));

api.get('/cart', requireAuth, wrap(async (req, res) => {
  const { items, total } = await booking.cart(req.user);
  res.json({ total, items: items.map(b => ({ id: b.id, price: Number(b.price), holdUntil: b.holdUntil, sibling: b.sibling, child: { id: b.Child.id, name: b.Child.name }, session: booking.sessionJSON(b.Session) })) });
}));
api.post('/cart', requireAuth, wrap(async (req, res) => res.status(201).json(await booking.addToCart(req.user, req.body))));
api.delete('/cart/:id', requireAuth, wrap(async (req, res) => { await booking.removeFromCart(req.user, req.params.id); res.json({ ok: true }); }));

// returns { url } – open it in a webview / browser to pay
api.post('/checkout', requireAuth, wrap(async (req, res) => {
  const r = await payment.checkout(req.user, { gateway: req.body.gateway, billing: req.body.billing, successUrl: req.body.successUrl, cancelUrl: req.body.cancelUrl });
  res.json({ url: r.url, ref: r.order.ref, mode: r.mode });
}));
api.get('/gateways', (req, res) => res.json(payment.gateways()));
api.get('/billing-fields', (req, res) => res.json(booking.BILLING_FIELDS.map(([key, label, required]) => ({ key, label, required }))));
// app opens PayPal approve url; PayPal returns to the website which captures it.

api.get('/bookings', requireAuth, wrap(async (req, res) => {
  const list = await booking.bookingsFor(req.user.id);
  res.json(list.map(b => ({ id: b.id, status: b.status, price: Number(b.price), child: b.Child && { id: b.Child.id, name: b.Child.name }, session: booking.sessionJSON(b.Session) })));
}));
api.get('/orders', requireAuth, wrap(async (req, res) => res.json(await M.Order.findAll({ where: { userId: req.user.id, status: { [Op.ne]: 'pending' } }, order: [['createdAt', 'DESC']] }))));
api.get('/next-terms', requireAuth, wrap(async (req, res) => res.json(await booking.nextTermOffers(req.user))));

// ---------- admin (same resources as admin dashboard) ----------
const admin = express.Router();
admin.use(requireAuth, requireRole('admin', 'staff'));
const canWrite = requireRole('admin');

admin.get('/:resource', wrap(async (req, res) => {
  const r = R.resources[req.params.resource];
  if (!r) return res.status(404).json({ error: 'Unknown resource' });
  const rows = await R.model(r).findAll({ order: r.order, include: r.include, attributes: r.hide ? { exclude: r.hide } : undefined, limit: Math.min(Number(req.query.limit) || 200, 1000) });
  res.json(rows);
}));
admin.get('/:resource/:id', wrap(async (req, res) => {
  const r = R.resources[req.params.resource];
  const row = r && (await R.model(r).findByPk(req.params.id, { include: r.include, attributes: r.hide ? { exclude: r.hide } : undefined }));
  if (!row) return res.status(404).json({ error: 'Not found' });
  res.json(row);
}));
admin.post('/:resource', canWrite, wrap(async (req, res) => {
  const r = R.resources[req.params.resource];
  if (!r || r.readOnly || r.noCreate) return res.status(400).json({ error: 'Not allowed' });
  const data = R.toData(r, req.body); R.validate(r, data);
  res.status(201).json(await R.model(r).create(data));
}));
admin.put('/:resource/:id', canWrite, wrap(async (req, res) => {
  const r = R.resources[req.params.resource];
  if (!r || r.readOnly) return res.status(400).json({ error: 'Not allowed' });
  const row = await R.model(r).findByPk(req.params.id);
  if (!row) return res.status(404).json({ error: 'Not found' });
  const data = R.toData(r, { ...row.toJSON(), ...req.body }); R.validate(r, data);
  res.json(await row.update(data));
}));
admin.delete('/:resource/:id', canWrite, wrap(async (req, res) => {
  const r = R.resources[req.params.resource];
  if (!r || r.readOnly) return res.status(400).json({ error: 'Not allowed' });
  await R.model(r).destroy({ where: { id: req.params.id } });
  res.json({ ok: true });
}));
admin.post('/bookings/:id/cancel', canWrite, wrap(async (req, res) => res.json(await booking.cancelBooking(req.params.id))));

api.use('/admin', admin);

// ---------- errors ----------
api.use((req, res) => res.status(404).json({ error: 'Not found' }));
// eslint-disable-next-line no-unused-vars
api.use((err, req, res, next) => {
  if (!err.status || err.status >= 500) console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Something went wrong' });
});

module.exports = api;
