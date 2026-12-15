// register / login / verify / reset – shared by website and API
const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const { User } = require('../models');
const mail = require('./email');
const { token } = require('../utils/helpers');
const { BookingError } = require('./booking');

const APP = () => process.env.APP_URL || 'http://localhost:3000';
const clean = u => { const j = u.toJSON ? u.toJSON() : u; delete j.password; delete j.verifyToken; delete j.resetToken; delete j.resetExpires; return j; };

async function register({ name, email, phone, password }) {
  email = String(email || '').trim().toLowerCase();
  if (!name || !email || !password) throw new BookingError('Name, email and password are required.');
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new BookingError('Please enter a valid email.');
  if (String(password).length < 8) throw new BookingError('Password must be at least 8 characters.');
  if (await User.findOne({ where: { email } })) throw new BookingError('An account with this email already exists. Please log in.');
  const user = await User.create({ name: name.trim(), email, phone, password: await bcrypt.hash(password, 10), verifyToken: token() });
  await mail.sendTemplate(email, 'verify', user, `${APP()}/verify/${user.verifyToken}`);
  return user;
}

async function login({ email, password }) {
  const user = await User.findOne({ where: { email: String(email || '').trim().toLowerCase() } });
  if (!user || !(await bcrypt.compare(String(password || ''), user.password))) throw new BookingError('Wrong email or password.', 401);
  return user;
}

async function verify(tok) {
  const user = await User.findOne({ where: { verifyToken: tok } });
  if (!user) return null;
  await user.update({ verified: true, verifyToken: null });
  return user;
}

async function forgot(email) {
  const user = await User.findOne({ where: { email: String(email || '').trim().toLowerCase() } });
  if (!user) return; // do not reveal
  await user.update({ resetToken: token(), resetExpires: new Date(Date.now() + 3600e3) });
  await mail.sendTemplate(user.email, 'reset', user, `${APP()}/reset/${user.resetToken}`);
}

async function reset(tok, password) {
  if (String(password || '').length < 8) throw new BookingError('Password must be at least 8 characters.');
  const user = await User.findOne({ where: { resetToken: tok, resetExpires: { [Op.gt]: new Date() } } });
  if (!user) throw new BookingError('This reset link has expired. Please request a new one.');
  await user.update({ password: await bcrypt.hash(password, 10), resetToken: null, resetExpires: null, verified: true });
  return user;
}

async function updateProfile(user, { name, phone, password }) {
  const u = await User.findByPk(user.id);
  const data = {};
  if (name) data.name = name;
  if (phone !== undefined) data.phone = phone;
  if (password) {
    if (password.length < 8) throw new BookingError('Password must be at least 8 characters.');
    data.password = await bcrypt.hash(password, 10);
  }
  await u.update(data);
  return u;
}

module.exports = { register, login, verify, forgot, reset, updateProfile, clean };
