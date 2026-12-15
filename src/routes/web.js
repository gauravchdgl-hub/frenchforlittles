// Public website, login/register, cart and checkout (server rendered for SEO)
const express = require('express');
const { Op } = require('sequelize');
const { rateLimit } = require('express-rate-limit');
const M = require('../models');
const booking = require('../services/booking');
const account = require('../services/account');
const payment = require('../services/payment');
const settings = require('../services/settings');
const mail = require('../services/email');
const firebase = require('../services/firebase');
const { sign, setCookie, requireAuth } = require('../middleware/auth');
const { today } = require('../utils/helpers');

const web = express.Router();
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const formLimit = rateLimit({ windowMs: 15 * 60e3, limit: 40 });

const programs = (where = {}) => M.Program.findAll({ where: { active: true, ...where }, order: [['sort', 'ASC']] });
const reviews = () => M.Review.findAll({ where: { active: true }, order: [['createdAt', 'DESC']], limit: 9 });
const upcomingTerms = () => M.Term.findAll({ where: { endDate: { [Op.gte]: today() } }, order: [['startDate', 'ASC']] });
const safeNext = n => (typeof n === 'string' && n.startsWith('/') && !n.startsWith('//') ? n : null);

// ---------- pages ----------
web.get('/', wrap(async (req, res) => {
  const allSessions = (await booking.listSessions({ category: 'inperson' })).concat(await booking.listSessions({ category: 'online' }));
  const sessions = allSessions.filter(s => s.state !== 'upcoming').slice(0, 6);
  res.render('pages/home', {
    allSessions,
    title: 'French Classes for Babies & Toddlers in Sydney',
    description: 'Play-based French classes for babies, toddlers and little learners with their parents in Erskineville, Potts Point, Paddington and online.',
    programs: await programs({ category: 'inperson' }),
    sessions,
    locations: await M.Location.findAll({ where: { active: true, type: { [Op.ne]: 'school' } } }),
    terms: await upcomingTerms(),
    reviews: await reviews()
  });
}));

web.get('/classes', wrap(async (req, res) => {
  const { location, program, day, term } = req.query;
  res.render('pages/classes', {
    title: 'French Classes – Timetable & Booking',
    description: 'Find a French class for your child by location, age, day and term.',
    programs: await programs(),
    locations: await M.Location.findAll({ where: { active: true }, order: [['name', 'ASC']] }),
    terms: await upcomingTerms(),
    sessions: await booking.listSessions({ location, program, day, term }),
    q: req.query
  });
}));

web.get('/classes/:slug', wrap(async (req, res, next) => {
  const program = await M.Program.findOne({ where: { slug: req.params.slug, active: true } });
  if (!program) return next();
  const s = await settings.all();
  if (program.category === 'childcare' && s.childcareActive !== 'true') return res.redirect('/childcare');
  const sessions = await booking.listSessions({ program: program.slug });
  const children = req.user ? await M.Child.findAll({ where: { userId: req.user.id } }) : [];
  res.render('pages/program', {
    title: program.seoTitle || `${program.name} French Classes in Sydney`,
    description: program.seoDesc || program.shortText,
    program, sessions, children, query: req.query,
    others: await programs({ id: { [Op.ne]: program.id }, category: { [Op.ne]: 'childcare' } }),
    reviews: await reviews()
  });
}));

web.get('/online-french-classes', wrap(async (req, res) => {
  const p = await M.Program.findOne({ where: { category: 'online', active: true }, order: [['sort', 'ASC']] });
  res.redirect(p ? `/classes/${p.slug}` : '/classes');
}));

web.get('/school-clubs', wrap(async (req, res) => {
  res.render('pages/clubs', {
    title: 'Before & After School French Clubs',
    description: 'French clubs run inside schools before and after school.',
    programs: await programs({ category: 'club' }),
    sessions: await booking.listSessions({ category: 'club' }),
    schools: await M.Location.findAll({ where: { type: 'school', active: true } })
  });
}));

web.get('/locations', wrap(async (req, res) => {
  res.render('pages/locations', {
    title: 'Class Locations in Sydney', description: 'French classes in Erskineville, Potts Point, Paddington and online.',
    locations: await M.Location.findAll({ where: { active: true, type: { [Op.ne]: 'school' } }, order: [['name', 'ASC']] }),
    location: null, sessions: []
  });
}));

web.get('/locations/:slug', wrap(async (req, res, next) => {
  const location = await M.Location.findOne({ where: { slug: req.params.slug, active: true } });
  if (!location) return next();
  res.render('pages/locations', {
    title: `French Classes in ${location.name}`, description: `Baby and toddler French classes in ${location.name}, Sydney.`,
    locations: await M.Location.findAll({ where: { active: true, type: { [Op.ne]: 'school' } }, order: [['name', 'ASC']] }),
    location, sessions: await booking.listSessions({ location: location.slug })
  });
}));

web.get('/term-dates', wrap(async (req, res) => {
  const terms = await upcomingTerms();
  res.render('pages/terms', { title: 'Term Dates', description: 'French for Littles term dates and booking windows.', terms: terms.map(t => ({ t, state: booking.termState(t), label: booking.STATE_LABEL[booking.termState(t)] })) });
}));

web.get('/about', wrap(async (req, res) => res.render('pages/about', { title: 'About Us', description: 'Founder, teacher, mum and lover of all things French.', reviews: await reviews() })));
web.get('/childcare', (req, res) => res.render('pages/childcare', { title: 'Childcare Centre – Coming Soon', description: 'French for Littles childcare centre is coming soon.', query: req.query }));
web.get('/contact', (req, res) => res.render('pages/contact', { title: 'Contact Us', description: 'Talk to us about French classes for your child.', sent: req.query.sent }));

web.post('/contact', formLimit, wrap(async (req, res) => {
  const { name, email, phone, childName, childDob, message, interest } = req.body;
  if (interest) {
    if (/^\S+@\S+\.\S+$/.test(email || '')) await M.Enquiry.create({ name: 'Childcare interest', email, message: 'Childcare interest list' });
    return res.redirect('/childcare?joined=1');
  }
  if (!name || !/^\S+@\S+\.\S+$/.test(email || '')) { res.flash('error', 'Please add your name and a valid email.'); return res.redirect('/contact'); }
  const e = await M.Enquiry.create({ name, email, phone, childName, childDob, message });
  await mail.sendTemplate((await settings.all()).email, 'enquiry', e);
  res.redirect('/contact?sent=1');
}));

// ---------- auth ----------
web.get('/login', (req, res) => res.render('auth/login', { title: 'Login', next: safeNext(req.query.next) || '' }));
web.post('/login', formLimit, wrap(async (req, res) => {
  try {
    const user = await account.login(req.body);
    setCookie(res, sign(user));
    res.redirect(safeNext(req.body.next) || (user.role === 'parent' ? '/account' : '/admin'));
  } catch (e) {
    res.status(400).render('auth/login', { title: 'Login', next: safeNext(req.body.next) || '', error: e.message, email: req.body.email });
  }
}));
web.get('/register', (req, res) => res.render('auth/register', { title: 'Create account', next: safeNext(req.query.next) || '', form: {} }));
web.post('/register', formLimit, wrap(async (req, res) => {
  try {
    const user = await account.register(req.body);
    setCookie(res, sign(user));
    res.flash('success', 'Welcome! Please check your email to confirm your account. Now add your child below.');
    res.redirect(safeNext(req.body.next) || '/account#children');
  } catch (e) {
    res.status(400).render('auth/register', { title: 'Create account', next: safeNext(req.body.next) || '', error: e.message, form: req.body });
  }
}));
// browser Firebase sign-in posts the ID token here; we set our normal login cookie
web.post('/auth/firebase', formLimit, wrap(async (req, res) => {
  try {
    const user = await firebase.signIn(req.body.idToken, req.body);
    setCookie(res, sign(user));
    res.json({ ok: true, next: safeNext(req.body.next) || (user.role === 'parent' ? '/account' : '/admin') });
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
}));
web.get('/logout', (req, res) => { res.clearCookie('token'); res.redirect('/'); });
web.get('/verify/:token', wrap(async (req, res) => {
  const u = await account.verify(req.params.token);
  res.flash(u ? 'success' : 'error', u ? 'Your email is confirmed. Merci!' : 'This link is invalid or already used.');
  res.redirect(req.user ? '/account' : '/login');
}));
web.get('/forgot', (req, res) => res.render('auth/forgot', { title: 'Forgot password' }));
web.post('/forgot', formLimit, wrap(async (req, res) => {
  await account.forgot(req.body.email);
  res.render('auth/forgot', { title: 'Forgot password', done: true });
}));
web.get('/reset/:token', (req, res) => res.render('auth/reset', { title: 'New password', token: req.params.token }));
web.post('/reset/:token', formLimit, wrap(async (req, res) => {
  try {
    const user = await account.reset(req.params.token, req.body.password);
    setCookie(res, sign(user));
    res.flash('success', 'Password updated.');
    res.redirect('/account');
  } catch (e) {
    res.status(400).render('auth/reset', { title: 'New password', token: req.params.token, error: e.message });
  }
}));

// ---------- cart & checkout ----------
web.get('/cart', requireAuth, wrap(async (req, res) => {
  const { items, total } = await booking.cart(req.user);
  const last = await M.Order.findOne({ where: { userId: req.user.id, billing: { [Op.ne]: null } }, order: [['createdAt', 'DESC']] });
  let saved = {};
  try {
    if (req.cookies.billing) saved = JSON.parse(req.cookies.billing);
    else if (last) { saved = JSON.parse(last.billing); delete saved.childName; delete saved.childDob; delete saved.notes; } // child comes from this cart
  } catch (e) { saved = {}; }
  res.clearCookie('billing');
  res.render('pages/cart', { title: 'Checkout', items, total, gateways: payment.gateways(), cancelled: req.query.cancelled, billing: saved, fields: booking.BILLING_FIELDS });
}));
web.post('/cart', requireAuth, wrap(async (req, res) => {
  try {
    await booking.addToCart(req.user, req.body);
    res.flash('success', 'Added to your cart. Your seat is held for 15 minutes.');
    res.redirect('/cart');
  } catch (e) {
    if (e.status && e.status < 500) { res.flash('error', e.message); return res.redirect(req.get('referer') || '/classes'); }
    throw e;
  }
}));
web.post('/cart/:id/remove', requireAuth, wrap(async (req, res) => { await booking.removeFromCart(req.user, req.params.id); res.redirect('/cart'); }));
web.post('/checkout', requireAuth, wrap(async (req, res) => {
  try {
    const r = await payment.checkout(req.user, { gateway: req.body.gateway, billing: req.body });
    res.redirect(r.url);
  } catch (e) {
    if (e.status && e.status < 500) {
      res.flash('error', e.message);
      res.cookie('billing', JSON.stringify(req.body).slice(0, 3000), { httpOnly: true, sameSite: 'lax', maxAge: 60000 });
      return res.redirect('/cart');
    }
    throw e;
  }
}));
web.get('/checkout/paypal/return', requireAuth, wrap(async (req, res) => {
  try {
    const order = await payment.paypalCapture(req.query.token);
    const next = safeNext(req.query.next);
    res.redirect((next || '/checkout/success') + '?ref=' + order.ref);
  } catch (e) {
    res.flash('error', e.message);
    res.redirect('/cart');
  }
}));
web.get('/checkout/success', requireAuth, wrap(async (req, res) => {
  const order = await M.Order.findOne({ where: { ref: req.query.ref || '', userId: req.user.id } });
  res.render('pages/success', { title: 'Booking confirmed', order });
}));

// ---------- SEO ----------
web.get('/robots.txt', (req, res) => res.type('text').send(`User-agent: *\nDisallow: /admin\nDisallow: /account\nDisallow: /cart\nSitemap: ${process.env.APP_URL || ''}/sitemap.xml\n`));
web.get('/sitemap.xml', wrap(async (req, res) => {
  const base = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
  const urls = ['/', '/classes', '/school-clubs', '/locations', '/term-dates', '/about', '/contact', '/childcare'];
  (await programs()).forEach(p => urls.push('/classes/' + p.slug));
  (await M.Location.findAll({ where: { active: true, type: { [Op.ne]: 'school' } } })).forEach(l => urls.push('/locations/' + l.slug));
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u => `<url><loc>${base}${u}</loc></url>`).join('')}</urlset>`);
}));

module.exports = web;
