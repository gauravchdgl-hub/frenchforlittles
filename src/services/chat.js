// Website chatbot – answers from admin FAQs + live data (prices, term dates, locations).
// It never takes payment: it always sends parents to the normal booking pages.
const { Op } = require('sequelize');
const M = require('../models');
const settings = require('./settings');
const { today, fmtDate, money } = require('../utils/helpers');

const words = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').match(/[a-z0-9]+/g) || [];
const has = (w, list) => list.some(x => w.includes(x));

async function prices() {
  const progs = await M.Program.findAll({ where: { active: true }, include: [{ model: M.Session, where: { active: true }, required: true, include: [{ model: M.Term, where: { endDate: { [Op.gte]: today() } } }] }], order: [['sort', 'ASC']] });
  return progs.map(p => `• ${p.name} (${p.ageLabel}): from ${money(Math.min(...p.Sessions.map(s => Number(s.price))))} per term`).join('\n');
}

async function answer(message) {
  const w = words(message);
  const site = await settings.all();
  const links = [];

  if (!w.length || has(w, ['hi', 'hello', 'bonjour', 'hey', 'salut']) && w.length <= 3)
    return { reply: 'Bonjour! 👋 I can help with classes, ages, prices, term dates, locations and booking. What would you like to know?', links: [{ text: 'See classes', url: '/classes' }, { text: 'Term dates', url: '/term-dates' }] };

  // 1. admin FAQs (keyword score)
  const faqs = await M.Faq.findAll({ where: { active: true }, order: [['sort', 'ASC']] });
  let best = null, score = 0;
  for (const f of faqs) {
    const keys = (f.keywords || '').split(',').map(k => k.trim().toLowerCase()).filter(Boolean).concat(words(f.question).filter(x => x.length > 3));
    const sc = keys.filter(k => w.includes(k) || words(message).join(' ').includes(k)).length;
    if (sc > score) { score = sc; best = f; }
  }
  if (best && score >= 2) return { reply: best.answer, links };

  // 2. live data
  if (has(w, ['price', 'prices', 'cost', 'fee', 'fees', 'much', 'pay'])) {
    return { reply: `Our current prices:\n${await prices()}\n\nSiblings under 2 join free (1 per family).`, links: [{ text: 'Full timetable', url: '/classes' }] };
  }
  if (has(w, ['term', 'terms', 'date', 'dates', 'start', 'when', 'holiday'])) {
    const terms = await M.Term.findAll({ where: { endDate: { [Op.gte]: today() } }, order: [['startDate', 'ASC']], limit: 4 });
    return { reply: 'Upcoming terms:\n' + terms.map(t => `• ${t.name} ${t.year || ''}: ${fmtDate(t.startDate)} – ${fmtDate(t.endDate)}`).join('\n'), links: [{ text: 'Term dates', url: '/term-dates' }] };
  }
  if (has(w, ['where', 'location', 'locations', 'address', 'venue', 'erskineville', 'potts', 'paddington', 'online', 'zoom', 'school'])) {
    const locs = await M.Location.findAll({ where: { active: true }, order: [['type', 'ASC'], ['name', 'ASC']] });
    return { reply: 'We run classes at:\n' + locs.map(l => `• ${l.name}${l.address ? ' – ' + l.address : ''}`).join('\n'), links: [{ text: 'Locations', url: '/locations' }] };
  }
  if (has(w, ['age', 'ages', 'old', 'baby', 'toddler', 'months', 'years', 'advanced'])) {
    const progs = await M.Program.findAll({ where: { active: true, category: { [Op.ne]: 'childcare' } }, order: [['sort', 'ASC']] });
    return { reply: 'Classes by age:\n' + progs.map(p => `• ${p.name}: ${p.ageLabel}`).join('\n'), links: progs.slice(0, 3).map(p => ({ text: p.name, url: '/classes/' + p.slug })) };
  }
  if (has(w, ['book', 'booking', 'enrol', 'enroll', 'register', 'join', 'trial', 'spot', 'seat', 'seats'])) {
    return { reply: 'You can book online: pick a class, choose location, term and session, add your child and pay securely. Each in-person class has a maximum of 6 children. Want to try first? Send us a message and we’ll find a trial spot.', links: [{ text: 'Book a class', url: '/classes' }, { text: 'Ask for a trial', url: '/contact' }] };
  }
  if (has(w, ['childcare', 'daycare', 'nanny'])) {
    return { reply: 'Our Childcare Centre is coming soon – join the interest list and we’ll email you first.', links: [{ text: 'Childcare', url: '/childcare' }] };
  }
  if (has(w, ['refund', 'cancel', 'miss', 'sick', 'makeup'])) {
    return { reply: 'If you miss a class, let us know and we’ll try to offer a make-up session that week. For cancellations or refunds please contact us.', links: [{ text: 'Contact us', url: '/contact' }] };
  }

  if (best && score >= 1) return { reply: best.answer, links };

  // 3. hand over to a human
  const reply = `I’m not sure about that one. You can message us and we’ll reply soon${site.phone ? `, or call ${site.phone}` : ''}.`;
  links.push({ text: 'Send a message', url: '/contact' });
  if (site.whatsapp) links.push({ text: 'WhatsApp us', url: `https://wa.me/${site.whatsapp.replace(/\D/g, '')}` });
  return { reply, links, handover: true };
}

module.exports = { answer };
