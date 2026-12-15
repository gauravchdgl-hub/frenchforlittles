const { Op } = require('sequelize');
const { db, Booking, Session, Program, Location, Term, Child, Order, User } = require('../models');
const settings = require('./settings');
const mail = require('./email');
const { today, ageMonths, fmtDate, fmtTime, token } = require('../utils/helpers');

class BookingError extends Error {
  constructor(msg, code = 400) { super(msg); this.status = code; }
}

// ---------- term windows ----------
// closed     : term finished or booking close date passed
// upcoming   : booking not open yet
// priority   : only families with a confirmed booking in an earlier term
// public     : everyone
function termState(term, on = today()) {
  if (!term) return 'closed';
  if (on > term.endDate || (term.closeDate && on > term.closeDate)) return 'closed';
  const pub = term.publicStart;
  const pri = term.priorityStart;
  if (pub && on >= pub) return 'public';
  if (pri && on >= pri) return 'priority';
  if (!pub && !pri) return 'public';
  return 'upcoming';
}

const STATE_LABEL = { closed: 'Booking closed', upcoming: 'Opens soon', priority: 'Priority booking', public: 'Booking open' };

// active = confirmed, or held and still inside hold time
const activeSeatWhere = () => ({
  [Op.or]: [{ status: 'confirmed' }, { status: 'held', holdUntil: { [Op.gt]: new Date() } }]
});

async function capacityOf(session, program) {
  program = program || session.Program || (await Program.findByPk(session.programId));
  const max = Number(await settings.get('maxInPerson')) || 6;
  return program && program.category === 'inperson' ? Math.min(session.capacity, max) : session.capacity;
}

async function seatsFor(session, transaction) {
  const capacity = await capacityOf(session);
  const taken = await Booking.count({ where: { sessionId: session.id, ...activeSeatWhere() }, transaction });
  return { capacity, taken, left: Math.max(capacity - taken, 0) };
}

const sessionInclude = [
  { model: Program },
  { model: Location },
  { model: Term }
];

// list sessions for website / API
async function listSessions({ program, location, term, day, category, includeClosed } = {}) {
  const where = { active: true };
  if (day) where.day = day;
  const inc = [
    { model: Program, where: { active: true, ...(program ? { slug: program } : {}), ...(category ? { category } : {}) } },
    { model: Location, where: location ? { slug: location } : undefined },
    { model: Term, where: { endDate: { [Op.gte]: today() }, ...(term ? { id: term } : {}) } }
  ];
  const rows = await Session.findAll({ where, include: inc, order: [[Term, 'startDate', 'ASC'], ['day', 'ASC'], ['startTime', 'ASC']] });
  const order = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  rows.sort((a, b) => a.Term.startDate.localeCompare(b.Term.startDate) || order.indexOf(a.day) - order.indexOf(b.day) || a.startTime.localeCompare(b.startTime));
  const out = [];
  for (const s of rows) {
    const state = termState(s.Term);
    if (!includeClosed && state === 'closed') continue;
    out.push({ ...s.toJSON(), seats: await seatsFor(s), state, stateLabel: STATE_LABEL[state] });
  }
  return out;
}

function sessionJSON(s) {
  return {
    id: s.id, title: s.title, startDate: s.startDate || (s.Term && s.Term.startDate), endDate: s.endDate || (s.Term && s.Term.endDate), day: s.day, startTime: s.startTime, endTime: s.endTime, weeks: s.weeks, price: Number(s.price), teacher: s.teacher, notes: s.notes,
    seats: s.seats, state: s.state, stateLabel: s.stateLabel,
    program: s.Program && { id: s.Program.id, name: s.Program.name, slug: s.Program.slug, category: s.Program.category, ageLabel: s.Program.ageLabel },
    location: s.Location && { id: s.Location.id, name: s.Location.name, slug: s.Location.slug, type: s.Location.type, address: s.Location.address },
    term: s.Term && { id: s.Term.id, name: s.Term.name, year: s.Term.year, startDate: s.Term.startDate, endDate: s.Term.endDate }
  };
}

// has this user got a confirmed booking in any term before this one?
async function isReturningFamily(userId, term) {
  const n = await Booking.count({
    where: { userId, status: 'confirmed' },
    include: [{ model: Session, required: true, include: [{ model: Term, required: true, where: { startDate: { [Op.lt]: term.startDate } } }] }]
  });
  return n > 0;
}

async function checkWindow(user, term) {
  const state = termState(term);
  if (state === 'closed') throw new BookingError('Bookings for this term are closed.');
  if (state === 'upcoming') throw new BookingError(`Bookings for ${term.name} open on ${fmtDate(term.priorityStart || term.publicStart)}.`);
  if (state === 'priority' && !(await isReturningFamily(user.id, term)))
    throw new BookingError(`${term.name} is in priority booking for current families until ${fmtDate(term.publicStart)}. Public booking opens then.`);
}

function checkAge(program, child, term) {
  if (program.ageMin == null && program.ageMax == null) return;
  const m = ageMonths(child.dob, term.startDate);
  if ((program.ageMin != null && m < program.ageMin) || (program.ageMax != null && m > program.ageMax))
    throw new BookingError(`${child.name} is not in the age range for ${program.name} (${program.ageLabel || ''}).`);
}

async function addToCart(user, { sessionId, childId, sibling }) {
  const holdMin = Number(await settings.get('holdMinutes')) || 15;
  return db.transaction(async t => {
    // lock the session row so two parents cannot take the last seat at the same time (MySQL/Postgres)
    await Session.findByPk(sessionId, { transaction: t, lock: true });
    const session = await Session.findByPk(sessionId, { include: sessionInclude, transaction: t });
    if (!session || !session.active) throw new BookingError('Class not found.', 404);
    if (session.Program.category === 'childcare' && (await settings.get('childcareActive')) !== 'true')
      throw new BookingError('Childcare bookings are not open yet.');
    const child = await Child.findOne({ where: { id: childId, userId: user.id }, transaction: t });
    if (!child) throw new BookingError('Please choose one of your children.');

    await checkWindow(user, session.Term);
    checkAge(session.Program, child, session.Term);

    const dup = await Booking.findOne({ where: { childId, sessionId, ...activeSeatWhere() }, transaction: t });
    if (dup) throw new BookingError(dup.status === 'confirmed' ? `${child.name} is already booked in this class.` : `${child.name} is already in your cart for this class.`);

    const seats = await seatsFor(session, t);
    if (seats.left < 1) throw new BookingError('Sorry, this class is full.');

    return Booking.create({
      userId: user.id, childId, sessionId, status: 'held',
      holdUntil: new Date(Date.now() + holdMin * 60000),
      price: session.price, sibling: sibling || null
    }, { transaction: t });
  });
}

async function cart(user) {
  const items = await Booking.findAll({
    where: { userId: user.id, status: 'held', holdUntil: { [Op.gt]: new Date() } },
    include: [{ model: Child }, { model: Session, include: sessionInclude }],
    order: [['createdAt', 'ASC']]
  });
  const total = items.reduce((a, b) => a + Number(b.price), 0);
  return { items, total };
}

async function removeFromCart(user, id) {
  const b = await Booking.findOne({ where: { id, userId: user.id, status: 'held' } });
  if (b) await b.destroy();
}

const lineText = b => {
  const s = b.Session;
  return `<b>${s.title || s.Program.name}</b> – ${b.Child ? b.Child.name : ''}<br>${s.Location.name} · ${s.day} ${fmtTime(s.startTime)}–${fmtTime(s.endTime)}<br>${s.Term.name}: ${fmtDate((s.startDate || s.Term.startDate))} – ${fmtDate((s.endDate || s.Term.endDate))} (${s.weeks} weeks)${b.sibling ? `<br>Free sibling: ${b.sibling}` : ''}`;
};

// billing details – same fields as the old WooCommerce checkout
const BILLING_FIELDS = [
  ['parentName', 'Parent/Carer name', true], ['childName', "Child's full name", true], ['childDob', 'Date of birth of the child', true],
  ['relationship', 'Relationship', true], ['email', 'Email address', true], ['phone', 'Phone', true],
  ['suburb', 'Suburb', false], ['state', 'State', false], ['country', 'Country / Region', true], ['postcode', 'Postcode', false],
  ['heardFrom', 'How did you hear about us?', true], ['notes', 'Additional information', false]
];

function cleanBilling(user, items, b = {}) {
  const kids = [...new Map(items.map(i => [i.Child.id, i.Child])).values()];
  const out = {
    parentName: user.name, email: user.email, phone: user.phone, country: 'Australia',
    childName: kids.map(k => k.name).join(', '), childDob: kids.map(k => k.dob).join(', ')
  };
  BILLING_FIELDS.forEach(([k]) => { if (b[k] !== undefined && String(b[k]).trim() !== '') out[k] = String(b[k]).trim().slice(0, 500); });
  const miss = BILLING_FIELDS.filter(([k, , req]) => req && !out[k]).map(f => f[1]);
  if (miss.length) throw new BookingError('Please fill: ' + miss.join(', '));
  if (!/^\S+@\S+\.\S+$/.test(out.email)) throw new BookingError('Please enter a valid email address.');
  return out;
}

// create a pending order from the cart; seats get 30 more minutes while paying
async function createOrder(user, billing) {
  const { items, total } = await cart(user);
  if (!items.length) throw new BookingError('Your cart is empty.');
  const bill = cleanBilling(user, items, billing);
  for (const b of items) {
    await checkWindow(user, b.Session.Term);
    const seats = await seatsFor(b.Session);
    if (seats.taken > seats.capacity) throw new BookingError(`${b.Session.Program.name} (${b.Session.day}) just filled up. Please remove it.`);
  }
  const order = await Order.create({ userId: user.id, total, ref: 'FFL-' + Date.now().toString(36).toUpperCase() + token(2).toUpperCase(), status: 'pending', billing: JSON.stringify(bill) });
  const until = new Date(Date.now() + 30 * 60000);
  await Booking.update({ orderId: order.id, holdUntil: until }, { where: { id: items.map(i => i.id) } });
  return { order, items };
}

async function confirmOrder(orderId, providerRef) {
  const order = await Order.findByPk(orderId, { include: [User] });
  if (!order || order.status === 'paid') return order;
  await order.update({ status: 'paid', paidAt: new Date(), providerRef: providerRef || order.providerRef });
  await Booking.update({ status: 'confirmed', holdUntil: null }, { where: { orderId: order.id, status: 'held' } });
  const items = await Booking.findAll({ where: { orderId: order.id }, include: [{ model: Child }, { model: Session, include: sessionInclude }] });
  await mail.sendTemplate(order.User.email, 'bookingConfirmed', order.User, order, items.map(lineText));
  return order;
}

async function failOrder(orderId) {
  const order = await Order.findByPk(orderId);
  if (!order || order.status !== 'pending') return;
  await order.update({ status: 'failed' });
  await Booking.update({ status: 'cancelled' }, { where: { orderId, status: 'held' } });
}

async function cancelBooking(id, { notify = true } = {}) {
  const b = await Booking.findByPk(id, { include: [{ model: User }, { model: Child }, { model: Session, include: sessionInclude }] });
  if (!b) throw new BookingError('Booking not found', 404);
  await b.update({ status: 'cancelled' });
  if (notify && b.User) await mail.sendTemplate(b.User.email, 'cancelled', b.User, lineText(b));
  return b;
}

async function expireHolds() {
  const n = await Booking.update({ status: 'cancelled' }, { where: { status: 'held', holdUntil: { [Op.lt]: new Date() } } });
  return n[0];
}

// bookings for parent dashboard
async function bookingsFor(userId) {
  return Booking.findAll({
    where: { userId, status: { [Op.in]: ['confirmed', 'cancelled'] } },
    include: [{ model: Child }, { model: Session, include: sessionInclude }],
    order: [['createdAt', 'DESC']]
  });
}

// next terms the family can re-enrol into (priority or public)
async function nextTermOffers(user) {
  const terms = await Term.findAll({ where: { endDate: { [Op.gte]: today() } }, order: [['startDate', 'ASC']] });
  const out = [];
  for (const t of terms) {
    const state = termState(t);
    if (state === 'priority' || state === 'public') {
      const returning = await isReturningFamily(user.id, t);
      if (state === 'public' || returning) out.push({ term: t, state, returning, label: STATE_LABEL[state] });
    }
  }
  return out;
}

module.exports = {
  BookingError, termState, STATE_LABEL, seatsFor, capacityOf, listSessions, sessionJSON, isReturningFamily,
  addToCart, cart, removeFromCart, createOrder, confirmOrder, failOrder, cancelBooking, expireHolds,
  bookingsFor, nextTermOffers, lineText, sessionInclude, BILLING_FIELDS
};
