require('dotenv').config();
const path = require('path');
const express = require('express');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const { Op } = require('sequelize');

const { db, Booking, Program } = require('./src/models');
const settings = require('./src/services/settings');
const payment = require('./src/services/payment');
const cron = require('./src/services/cron');
const { loadUser } = require('./src/middleware/auth');
const helpers = require('./src/utils/helpers');
const firebase = require('./src/services/firebase');

const app = express();
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Stripe webhook needs the raw body – keep before express.json()
app.post('/webhooks/stripe', express.raw({ type: 'application/json' }), (req, res, next) => payment.webhook(req, res).catch(next));

app.use(compression());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '7d' }));

// simple CORS for the mobile app / other front-ends
app.use('/api', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', process.env.API_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use(loadUser);

// defaults so every page (even error pages) can render without the database
let dbReady = false;
function setBaseLocals(req, res) {
  res.locals.site = res.locals.site || { ...settings.DEFAULTS };
  res.locals.h = helpers;
  res.locals.url = req.path;
  res.locals.appUrl = process.env.APP_URL || '';
  res.locals.navPrograms = res.locals.navPrograms || [];
  res.locals.cartCount = res.locals.cartCount || 0;
  res.locals.firebaseConfig = res.locals.firebaseConfig || null;
  if (res.locals.user === undefined) res.locals.user = req.user || null;
  if (res.locals.flash === undefined) res.locals.flash = null;
}

// health check (no secrets): /health
app.get('/health', (req, res) => res.status(dbReady ? 200 : 503).json({ ok: dbReady, db: db.dialectName, version: require('./package.json').version }));

// flash messages (one-time cookie) + shared view data
app.use(async (req, res, next) => {
  res.flash = (type, msg) => res.cookie('flash', JSON.stringify({ type, msg }), { httpOnly: true, sameSite: 'lax' });
  res.locals.flash = null;
  if (req.cookies.flash) {
    try { res.locals.flash = JSON.parse(req.cookies.flash); } catch (e) { /* ignore */ }
    res.clearCookie('flash');
  }
  if (req.path.startsWith('/api/')) return next();
  setBaseLocals(req, res);
  if (!dbReady) return res.status(503).render('pages/error', { title: 'Starting up', message: 'The website is starting – please refresh in a few seconds.' });
  try {
    res.locals.site = await settings.all();
    res.locals.h = helpers;
    res.locals.url = req.path;
    res.locals.firebaseConfig = firebase.webConfig();
    res.locals.appUrl = process.env.APP_URL || '';
    res.locals.navPrograms = await Program.findAll({ where: { active: true, category: { [Op.in]: ['inperson', 'online'] } }, order: [['sort', 'ASC']] });
    res.locals.cartCount = req.user
      ? await Booking.count({ where: { userId: req.user.id, status: 'held', holdUntil: { [Op.gt]: new Date() } } })
      : 0;
    next();
  } catch (e) { next(e); }
});

app.use('/api/v1', require('./src/routes/api'));
app.use('/admin', require('./src/routes/admin'));
app.use('/account', require('./src/routes/account'));
app.use('/', require('./src/routes/web'));

const sqlMsg = e => (e && e.parent && (e.parent.sqlMessage || e.parent.message)) || (e && e.message) || String(e);

app.use((req, res) => { setBaseLocals(req, res); res.status(404).render('pages/error', { title: 'Page not found', message: 'Oups! We couldn’t find that page.' }); });
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(`[error] ${req.method} ${req.originalUrl}:`, sqlMsg(err), '\n', err.stack);
  if (req.originalUrl.startsWith('/api/')) return res.status(status).json({ error: status < 500 ? err.message : 'Something went wrong' });
  setBaseLocals(req, res);
  const message = status < 500 ? err.message : 'Please try again in a moment.';
  res.status(status).render('pages/error', { title: 'Something went wrong', message }, (renderErr, html) => {
    if (renderErr) { console.error('[error page]', renderErr.message); return res.send(`<h1>Something went wrong</h1><p>${message}</p>`); }
    res.send(html);
  });
});

// ---------- start: listen first, then connect DB (retries), create tables, seed once ----------
const PORT = process.env.PORT || 3000;
const server = app.listen(PORT, () => console.log(`French for Littles listening on port ${PORT}`));

async function startDb(attempt = 1) {
  try {
    await db.authenticate();
    await db.sync({ alter: process.env.DB_ALTER === 'true' });
    if (process.env.AUTO_SEED !== 'false') await require('./src/seed')();
    dbReady = true;
    console.log(`Database ready (${db.dialectName})`);
    if (process.env.DISABLE_CRON !== 'true') cron.start();
  } catch (e) {
    console.error(`Database error (attempt ${attempt}):`, sqlMsg(e));
    if (/Access denied/i.test(sqlMsg(e))) console.error('→ Check DB_USER / DB_PASS / DB_NAME in environment variables.');
    if (/ENOTFOUND|ECONNREFUSED/i.test(sqlMsg(e))) console.error('→ Check DB_HOST (on Hostinger use localhost or 127.0.0.1).');
    if (/Unknown database/i.test(sqlMsg(e))) console.error('→ DB_NAME does not exist – create it in hPanel › Databases.');
    setTimeout(() => startDb(attempt + 1), Math.min(30000, attempt * 5000));
  }
}
startDb();

module.exports = { app, server };
