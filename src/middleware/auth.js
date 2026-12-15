// Same auth for website (httpOnly cookie) and mobile app (Authorization: Bearer <token>)
const jwt = require('jsonwebtoken');
const { User } = require('../models');

const SECRET = () => process.env.JWT_SECRET || 'dev-secret-change-me';

const sign = user => jwt.sign({ id: user.id, role: user.role }, SECRET(), { expiresIn: '30d' });

const setCookie = (res, tok) =>
  res.cookie('token', tok, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 30 * 864e5 });

async function loadUser(req, res, next) {
  const header = req.headers.authorization || '';
  const tok = header.startsWith('Bearer ') ? header.slice(7) : req.cookies && req.cookies.token;
  req.user = null;
  if (tok) {
    try {
      const data = jwt.verify(tok, SECRET());
      req.user = await User.findByPk(data.id, { attributes: { exclude: ['password', 'verifyToken', 'resetToken'] } });
    } catch (e) { /* invalid token */ }
  }
  res.locals.user = req.user;
  next();
}

const isApi = req => req.originalUrl.startsWith('/api/');

function requireAuth(req, res, next) {
  if (req.user) return next();
  if (isApi(req)) return res.status(401).json({ error: 'Please log in' });
  res.redirect('/login?next=' + encodeURIComponent(req.originalUrl));
}

const requireRole = (...roles) => (req, res, next) => {
  if (req.user && roles.includes(req.user.role)) return next();
  if (isApi(req)) return res.status(403).json({ error: 'Not allowed' });
  if (!req.user) return res.redirect('/login?next=' + encodeURIComponent(req.originalUrl));
  res.status(403).render('pages/error', { title: 'Not allowed', message: 'You do not have access to this page.' });
};

module.exports = { sign, setCookie, loadUser, requireAuth, requireRole };
