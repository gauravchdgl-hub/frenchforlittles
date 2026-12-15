const { Setting } = require('../models');

const DEFAULTS = {
  siteName: 'French for Littles',
  email: 'coucou@frenchforlittles.com.au',
  phone: '0452 106 316',
  facebook: 'https://www.facebook.com/people/French-for-littles/61555364123888/',
  instagram: 'https://www.instagram.com/french.for.littles',
  youtube: 'https://www.youtube.com/@French.for.Littles',
  heroRibbon: 'Siblings under 2 years are free',
  heroTitle: 'Discover French as a Family',
  heroText: 'Play-based French classes for babies, toddlers and little learners in Sydney — songs, puppets, games and real French, with you right beside them.',
  ctaTitle: 'Book Baby, Toddler and Advanced Toddler classes',
  childcareActive: 'false',
  holdMinutes: '15',
  maxInPerson: '6',
  googleReviewsUrl: '',
  whatsapp: '',
  chatEnabled: 'true',
  chatWelcome: 'Bonjour! 👋 Questions about classes, ages, prices or term dates? Ask me!'
};

let cache = null;

async function all() {
  if (cache) return cache;
  const rows = await Setting.findAll();
  cache = { ...DEFAULTS };
  rows.forEach(r => (cache[r.key] = r.value));
  return cache;
}

async function set(values) {
  for (const [key, value] of Object.entries(values)) {
    const [row] = await Setting.findOrCreate({ where: { key }, defaults: { value } });
    if (row.value !== value) await row.update({ value });
  }
  cache = null;
}

async function get(key) {
  return (await all())[key];
}

module.exports = { all, set, get, DEFAULTS };
