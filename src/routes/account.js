// Parent dashboard
const express = require('express');
const M = require('../models');
const booking = require('../services/booking');
const account = require('../services/account');
const { requireAuth } = require('../middleware/auth');
const { Op } = require('sequelize');

const r = express.Router();
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
r.use(requireAuth);

r.get('/', wrap(async (req, res) => {
  const children = await M.Child.findAll({ where: { userId: req.user.id }, order: [['name', 'ASC']] });
  const bookings = await booking.bookingsFor(req.user.id);
  const orders = await M.Order.findAll({ where: { userId: req.user.id, status: { [Op.ne]: 'pending' } }, order: [['createdAt', 'DESC']] });
  const offers = await booking.nextTermOffers(req.user);
  const { items } = await booking.cart(req.user);
  res.render('account/index', { title: 'My account', children, bookings, orders, offers, cartCount: items.length, tab: req.query.tab || 'overview' });
}));

r.post('/children', wrap(async (req, res) => {
  const { name, dob, notes } = req.body;
  if (!name || !dob) res.flash('error', 'Please add the child’s name and date of birth.');
  else { await M.Child.create({ name, dob, notes, userId: req.user.id }); res.flash('success', `${name} added.`); }
  res.redirect('/account?tab=children');
}));

r.post('/children/:id', wrap(async (req, res) => {
  const c = await M.Child.findOne({ where: { id: req.params.id, userId: req.user.id } });
  if (c) {
    if (req.body.remove) {
      const busy = await M.Booking.count({ where: { childId: c.id, status: 'confirmed' } });
      if (busy) res.flash('error', 'This child has bookings and cannot be removed.');
      else { await c.destroy(); res.flash('success', 'Child removed.'); }
    } else {
      await c.update({ name: req.body.name, dob: req.body.dob, notes: req.body.notes });
      res.flash('success', 'Saved.');
    }
  }
  res.redirect('/account?tab=children');
}));

r.post('/profile', wrap(async (req, res) => {
  try { await account.updateProfile(req.user, req.body); res.flash('success', 'Profile updated.'); }
  catch (e) { res.flash('error', e.message); }
  res.redirect('/account?tab=profile');
}));

r.get('/orders/:ref', wrap(async (req, res, next) => {
  const order = await M.Order.findOne({ where: { ref: req.params.ref, userId: req.user.id }, include: [{ model: M.Booking, include: [{ model: M.Child }, { model: M.Session, include: booking.sessionInclude }] }] });
  if (!order) return next();
  res.render('account/invoice', { title: 'Invoice ' + order.ref, order, layoutless: true });
}));

module.exports = r;
