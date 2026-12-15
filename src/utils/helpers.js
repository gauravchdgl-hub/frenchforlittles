const crypto = require('crypto');

const today = () => new Date().toISOString().slice(0, 10);

const slugify = (s = '') =>
  s.toString().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

const token = (n = 24) => crypto.randomBytes(n).toString('hex');

const money = v => '$' + Number(v || 0).toFixed(2);

const fmtDate = d => {
  if (!d) return '';
  const x = new Date(d + (String(d).length === 10 ? 'T00:00:00' : ''));
  return x.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
};

const fmtTime = t => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

// age in months on a given date
const ageMonths = (dob, on = today()) => {
  const a = new Date(dob), b = new Date(on);
  let m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) m--;
  return m;
};

const ageText = dob => {
  const m = ageMonths(dob);
  return m < 24 ? `${m} months` : `${Math.floor(m / 12)} years`;
};

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

module.exports = { today, slugify, token, money, fmtDate, fmtTime, ageMonths, ageText, DAYS };
