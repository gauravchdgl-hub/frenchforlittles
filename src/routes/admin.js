// Admin dashboard
const express = require('express');
const { Op } = require('sequelize');
const M = require('../models');
const R = require('../services/resources');
const booking = require('../services/booking');
const payment = require('../services/payment');
const settings = require('../services/settings');
const { requireRole } = require('../middleware/auth');
const { today } = require('../utils/helpers');

const r = express.Router();
const wrap = fn2 => (req, res, next) => Promise.resolve(fn2(req, res, next)).catch(next);
r.use(requireRole('admin', 'staff'));
const write = requireRole('admin');
r.use((req, res, next) => { res.locals.resources = R.resources; res.locals.path = req.path; next(); });

// ---------- dashboard ----------
r.get('/', wrap(async (req, res) => {
  const d = today();
  const current = await M.Term.findOne({ where: { startDate: { [Op.lte]: d }, endDate: { [Op.gte]: d } } })
    || await M.Term.findOne({ where: { endDate: { [Op.gte]: d } }, order: [['startDate', 'ASC']] });
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const revenueMonth = await M.Order.sum('total', { where: { status: 'paid', paidAt: { [Op.gte]: monthStart } } }) || 0;
  const revenueAll = await M.Order.sum('total', { where: { status: 'paid' } }) || 0;
  const activeChildren = current ? await M.Booking.count({ distinct: true, col: 'childId', where: { status: 'confirmed' }, include: [{ model: M.Session, required: true, where: { termId: current.id } }] }) : 0;
  const parents = await M.User.count({ where: { role: 'parent' } });
  const newParents = await M.User.count({ where: { role: 'parent', createdAt: { [Op.gte]: new Date(Date.now() - 7 * 864e5) } } });
  const pending = await M.Order.count({ where: { status: 'pending' } });
  const newEnquiries = await M.Enquiry.count({ where: { status: 'new' } });

  const sessions = current ? await booking.listSessions({ term: current.id, includeClosed: true }) : [];
  const cap = sessions.reduce((a, s) => a + s.seats.capacity, 0);
  const taken = sessions.reduce((a, s) => a + s.seats.taken, 0);

  const terms = await M.Term.findAll({ where: { endDate: { [Op.gte]: d } }, order: [['startDate', 'ASC']] });
  const recent = await M.Booking.findAll({ where: { status: { [Op.in]: ['confirmed', 'cancelled'] } }, include: [M.User, M.Child, { model: M.Session, include: booking.sessionInclude }], order: [['updatedAt', 'DESC']], limit: 8 });

  res.render('admin/dashboard', {
    title: 'Dashboard', current, sessions, terms: terms.map(t => ({ t, label: booking.STATE_LABEL[booking.termState(t)], state: booking.termState(t) })), recent,
    kpi: { revenueMonth, revenueAll, activeChildren, parents, newParents, pending, newEnquiries, occupancy: cap ? Math.round((taken / cap) * 100) : 0 }
  });
}));

// ---------- bookings ----------
r.get('/bookings', wrap(async (req, res) => {
  const where = {};
  where.status = req.query.status || { [Op.in]: ['confirmed', 'cancelled', 'held'] };
  const sWhere = {};
  if (req.query.term) sWhere.termId = req.query.term;
  if (req.query.session) sWhere.id = req.query.session;
  const rows = await M.Booking.findAll({
    where, include: [M.User, M.Child, M.Order, { model: M.Session, required: true, where: sWhere, include: booking.sessionInclude }],
    order: [['createdAt', 'DESC']], limit: 500
  });
  if (req.query.format === 'csv') {
    const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['Ref', 'Status', 'Parent', 'Email', 'Phone', 'Child', 'DOB', 'Class', 'Location', 'Term', 'Day', 'Time', 'Price', 'Sibling'].join(',')]
      .concat(rows.map(b => [b.Order && b.Order.ref, b.status, b.User.name, b.User.email, b.User.phone, b.Child.name, b.Child.dob, b.Session.Program.name, b.Session.Location.name, b.Session.Term.name, b.Session.day, b.Session.startTime, b.price, b.sibling].map(esc).join(',')));
    res.setHeader('Content-Disposition', 'attachment; filename="bookings.csv"');
    return res.type('text/csv').send(lines.join('\n'));
  }
  res.render('admin/bookings', { title: 'Bookings', rows, terms: await M.Term.findAll({ order: [['startDate', 'DESC']] }), q: req.query });
}));
r.post('/bookings/:id/cancel', write, wrap(async (req, res) => {
  await booking.cancelBooking(req.params.id, { notify: !!req.body.notify });
  res.flash('success', 'Booking cancelled and seat released.');
  res.redirect(req.get('referer') || '/admin/bookings');
}));

// roster for one class (print for teacher)
r.get('/sessions/:id/roster', wrap(async (req, res, next) => {
  const s = await M.Session.findByPk(req.params.id, { include: booking.sessionInclude });
  if (!s) return next();
  const rows = await M.Booking.findAll({ where: { sessionId: s.id, status: 'confirmed' }, include: [M.User, M.Child], order: [[M.Child, 'name', 'ASC']] });
  res.render('admin/roster', { title: 'Class roster', s, rows, seats: await booking.seatsFor(s) });
}));

// ---------- orders ----------
r.get('/orders', wrap(async (req, res) => {
  const where = req.query.status ? { status: req.query.status } : {};
  const rows = await M.Order.findAll({ where, include: [M.User, { model: M.Booking, include: [M.Child] }], order: [['createdAt', 'DESC']], limit: 300 });
  res.render('admin/orders', { title: 'Payments', rows, q: req.query });
}));
r.post('/orders/:id/refund', write, wrap(async (req, res) => {
  const o = await M.Order.findByPk(req.params.id);
  if (o && o.status === 'paid') {
    await payment.refund(o);
    if (req.body.cancel) for (const b of await M.Booking.findAll({ where: { orderId: o.id, status: 'confirmed' } })) await booking.cancelBooking(b.id);
    res.flash('success', `Order ${o.ref} refunded.`);
  }
  res.redirect('/admin/orders');
}));

// ---------- settings ----------
r.get('/settings', wrap(async (req, res) => res.render('admin/settings', { title: 'Settings', s: await settings.all(), gateways: payment.gateways(), firebaseOn: require('../services/firebase').enabled() })));
r.post('/settings', write, wrap(async (req, res) => {
  const data = {};
  Object.keys(settings.DEFAULTS).forEach(k => { if (req.body[k] !== undefined) data[k] = String(req.body[k]); });
  data.childcareActive = req.body.childcareActive === 'on' ? 'true' : 'false';
  data.chatEnabled = req.body.chatEnabled === 'on' ? 'true' : 'false';
  await settings.set(data);
  // childcare program follows the switch
  await M.Program.update({ active: data.childcareActive === 'true' }, { where: { category: 'childcare' } });
  res.flash('success', 'Settings saved.');
  res.redirect('/admin/settings');
}));

// ---------- generic resources ----------
const getRes = (req, res, next) => {
  req.res0 = R.resources[req.params.resource];
  if (!req.res0) return next('route');
  next();
};

async function refOptions(resource) {
  const out = {};
  for (const f of resource.fields.filter(x => x.type === 'ref')) {
    const rows = await M[f.ref].findAll({ order: [['id', 'DESC']] });
    out[f.name] = rows.map(x => ({ value: x.id, label: typeof f.refLabel === 'function' ? f.refLabel(x) : x[f.refLabel] }));
  }
  return out;
}

r.get('/:resource', getRes, wrap(async (req, res) => {
  const re = req.res0;
  let rows = await R.model(re).findAll({ order: re.order, include: re.include, attributes: re.hide ? { exclude: re.hide } : undefined, limit: 500 });
  if (req.params.resource === 'sessions') {
    rows = await Promise.all(rows.map(async s => { s.seatsText = (x => `${x.taken}/${x.capacity}`)(await booking.seatsFor(s)); return s; }));
  }
  const qs = (req.query.q || '').toLowerCase();
  if (qs) rows = rows.filter(x => JSON.stringify(x.toJSON()).toLowerCase().includes(qs));
  res.render('admin/list', { title: re.title, re, key: req.params.resource, rows, q: req.query.q || '' });
}));

r.get('/:resource/new', getRes, write, wrap(async (req, res) => {
  const re = req.res0;
  if (re.readOnly || re.noCreate) return res.redirect('/admin/' + req.params.resource);
  const defaults = { active: true, capacity: 6, weeks: 10, rating: 5, color: 'blush', category: 'inperson', type: 'venue', withParent: 'yes', year: new Date().getFullYear() + 1 };
  res.render('admin/form', { title: 'New ' + re.single, re, key: req.params.resource, row: { ...defaults, ...req.query }, refs: await refOptions(re) });
}));

r.get('/:resource/:id', getRes, wrap(async (req, res, next) => {
  const re = req.res0;
  const row = await R.model(re).findByPk(req.params.id, { attributes: re.hide ? { exclude: re.hide } : undefined });
  if (!row) return next();
  res.render('admin/form', { title: 'Edit ' + re.single, re, key: req.params.resource, row: row.toJSON(), refs: await refOptions(re) });
}));

r.post('/:resource', getRes, write, wrap(async (req, res) => {
  const re = req.res0;
  if (re.readOnly || re.noCreate) return res.redirect('/admin/' + req.params.resource);
  const data = R.toData(re, req.body);
  try { R.validate(re, data); await R.model(re).create(data); }
  catch (e) { return res.status(400).render('admin/form', { title: 'New ' + re.single, re, key: req.params.resource, row: { ...req.body }, refs: await refOptions(re), error: e.errors ? e.errors.map(x => x.message).join(', ') : e.message }); }
  res.flash('success', `${re.single} created.`);
  res.redirect('/admin/' + req.params.resource);
}));

r.post('/:resource/:id', getRes, write, wrap(async (req, res, next) => {
  const re = req.res0;
  const row = await R.model(re).findByPk(req.params.id);
  if (!row) return next();
  if (req.body._delete) {
    try { await row.destroy(); res.flash('success', `${re.single} deleted.`); }
    catch (e) { res.flash('error', 'Cannot delete – it is used by other records. Set it inactive instead.'); }
    return res.redirect('/admin/' + req.params.resource);
  }
  if (req.body._duplicate) {
    const copy = row.toJSON(); delete copy.id; delete copy.createdAt; delete copy.updatedAt;
    if (copy.slug) copy.slug += '-copy';
    const created = await R.model(re).create(copy);
    res.flash('success', 'Duplicated – edit the copy below.');
    return res.redirect(`/admin/${req.params.resource}/${created.id}`);
  }
  const data = R.toData(re, req.body);
  try { R.validate(re, data); await row.update(data); }
  catch (e) { return res.status(400).render('admin/form', { title: 'Edit ' + re.single, re, key: req.params.resource, row: { id: row.id, ...req.body }, refs: await refOptions(re), error: e.errors ? e.errors.map(x => x.message).join(', ') : e.message }); }
  res.flash('success', 'Saved.');
  res.redirect('/admin/' + req.params.resource);
}));

module.exports = r;
