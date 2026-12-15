// Scheduled jobs: hold expiry + automatic term emails.
const cron = require('node-cron');
const { Op } = require('sequelize');
const { Term, User, Booking, Session, Setting, Child, Program, Location } = require('../models');
const booking = require('./booking');
const mail = require('./email');
const { today, fmtDate, fmtTime } = require('../utils/helpers');

const addDays = (d, n) => { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };

// run each job once per term (stored in Settings)
async function once(key, fn) {
  const [row, created] = await Setting.findOrCreate({ where: { key: 'job:' + key }, defaults: { value: new Date().toISOString() } });
  if (!created) return;
  try { await fn(); } catch (e) { await row.destroy(); throw e; }
}

async function returningParents(term) {
  const rows = await Booking.findAll({
    where: { status: 'confirmed' },
    include: [{ model: User }, { model: Session, required: true, include: [{ model: Term, required: true, where: { startDate: { [Op.lt]: term.startDate } } }] }]
  });
  const map = new Map();
  rows.forEach(r => r.User && map.set(r.User.id, r.User));
  return [...map.values()];
}

async function termEmails() {
  const d = today();
  const terms = await Term.findAll({ where: { endDate: { [Op.gte]: d } } });
  for (const t of terms) {
    const deadline = fmtDate(t.publicStart);
    if (t.priorityStart && d >= t.priorityStart && (!t.publicStart || d < t.publicStart))
      await once(`priority-open:${t.id}`, async () => {
        for (const u of await returningParents(t)) await mail.sendTemplate(u.email, 'priorityOpen', u, t, deadline);
      });
    if (t.priorityStart && t.publicStart && d >= addDays(t.publicStart, -2) && d < t.publicStart)
      await once(`priority-reminder:${t.id}`, async () => {
        for (const u of await returningParents(t)) await mail.sendTemplate(u.email, 'priorityReminder', u, t, deadline);
      });
    if (t.publicStart && d >= t.publicStart && d <= t.startDate)
      await once(`public-open:${t.id}`, async () => {
        const users = await User.findAll({ where: { role: 'parent', verified: true } });
        for (const u of users) await mail.sendTemplate(u.email, 'publicOpen', u, t);
      });
    if (d >= addDays(t.startDate, -2) && d <= t.startDate)
      await once(`class-reminder:${t.id}`, async () => {
        const rows = await Booking.findAll({
          where: { status: 'confirmed' },
          include: [{ model: User }, { model: Child }, { model: Session, required: true, where: { termId: t.id }, include: [Program, Location] }]
        });
        for (const b of rows) {
          const s = b.Session;
          await mail.sendTemplate(b.User.email, 'classReminder', b.User,
            `<b>${s.Program.name}</b> – ${b.Child.name}<br>${s.Location.name}${s.Location.address ? ', ' + s.Location.address : ''}<br>First class: ${s.day} ${fmtDate(t.startDate)} at ${fmtTime(s.startTime)}`);
        }
      });
  }
}

function start() {
  cron.schedule('* * * * *', () => booking.expireHolds().catch(e => console.error('[cron] holds', e.message)));
  cron.schedule('5 * * * *', () => termEmails().catch(e => console.error('[cron] term emails', e.message)));
  termEmails().catch(e => console.error('[cron] term emails', e.message));
}

module.exports = { start, termEmails };
