// Seed = classes, locations, terms, schedules, FAQs and the admin account.
// Demo data (test parents, bookings, sample reviews, sample school) only when demo = true.
//   npm run seed               -> seed if empty (demo data on local, not in production)
//   npm run seed -- --reset    -> wipe database and seed again
//   SEED_DEMO=true/false       -> force demo data on/off
require('dotenv').config();
const bcrypt = require('bcryptjs');
const M = require('./models');

async function seed({ reset = false, demo = process.env.SEED_DEMO ? process.env.SEED_DEMO === 'true' : process.env.NODE_ENV !== 'production' } = {}) {
  await M.db.sync({ force: reset });
  if (!reset && (await M.Program.count())) { console.log('[seed] data already exists – skipped'); return false; }

  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@frenchforlittles.com.au').toLowerCase();
  let adminPass = process.env.ADMIN_PASSWORD;
  if (!adminPass) {
    adminPass = process.env.NODE_ENV === 'production' ? require('crypto').randomBytes(9).toString('base64url') : 'Admin@123';
    console.log(`[seed] ADMIN_PASSWORD not set – admin password is: ${adminPass}`);
  }
  if (!(await M.User.findOne({ where: { email: adminEmail } })))
    await M.User.create({ name: 'Admin', email: adminEmail, password: await bcrypt.hash(adminPass, 10), role: 'admin', verified: true });

  const P = {};
  const programs = [
    { key: 'baby', name: 'Baby & Parent', slug: 'baby-french-classes', category: 'inperson', ageMin: 6, ageMax: 24, ageLabel: '6 months – 2 years', color: 'blush', image: '/img/baby.jpg', sort: 1,
      shortText: 'Songs, puppets and gentle games that build a warm French foundation for your little one.',
      description: 'Introduce your little ones to the beauty of French in our baby classes. With gentle activities and nurturing interactions, we create a French-language foundation in a warm and loving environment.\n\nEach class is full of songs, puppets, games and simple French vocabulary. Maximum 6 children per class.' },
    { key: 'toddler', name: 'Toddler & Parent', slug: 'toddler-french-classes', category: 'inperson', ageMin: 24, ageMax: 60, ageLabel: '2 – 5 years', color: 'butter', image: '/img/toddler.jpg', sort: 2,
      shortText: 'Songs, games, crafts and French vocabulary to spark your toddler’s curiosity.',
      description: 'Spark your toddler’s curiosity with our engaging French classes designed for their little minds.\n\nSongs, games, crafts and French vocabulary in a small group of maximum 6 children, with you right beside them.' },
    { key: 'advanced', name: 'Advanced Toddler & Parent', slug: 'advanced-toddler-french-classes', category: 'inperson', ageMin: 36, ageMax: 72, ageLabel: '3 – 6 years', color: 'lilac', image: '/img/advanced.jpg', sort: 3,
      shortText: 'Mostly-French immersion for children who already have some French.',
      description: 'Our Advanced Toddler classes continue the language learning journey. From sentence formation to everyday French at home, these classes encourage young minds to begin applying basic French fundamentals.\n\nIdeal for children with previous French exposure. Maximum 6 children.' },
    { key: 'online', name: 'Online French Classes', slug: 'online-french-classes', category: 'online', ageMin: null, ageMax: null, ageLabel: 'All ages', withParent: 'both', color: 'sky', image: '/img/cls2.jpg', sort: 4,
      shortText: 'Live French classes from home – with or without a parent, for any age.',
      description: 'Learn French from anywhere with live online classes. Children can join with a parent or on their own. Small groups, real conversation and lots of fun.' },
    { key: 'before', name: 'Before School Club', slug: 'before-school-french-club', category: 'club', ageLabel: 'School children', withParent: 'no', color: 'mint', image: '/img/cls1.jpg', sort: 5,
      shortText: 'French club inside your school, from 8:00 AM.',
      description: 'A fun French club that runs inside the school before classes start. Booked by the number of weeks.' },
    { key: 'after', name: 'French Club – After School Program', slug: 'after-school-french-club', category: 'club', ageLabel: '5+ Years', ageMin: 60, withParent: 'no', color: 'butter', image: '/img/toddler.jpg', sort: 6,
      shortText: 'French club after school, 3:00 – 4:00 PM.',
      description: 'An after-school French club in your child’s school from 3:00 to 4:00 PM.' },
    { key: 'childcare', name: 'Childcare Centre', slug: 'french-childcare-centre', category: 'childcare', ageLabel: 'From 6 months', withParent: 'no', color: 'lilac', image: '/img/baby.jpg', sort: 9, active: false,
      shortText: 'A daily 30-minute French class with caring supervision. Coming soon.',
      description: 'Our future childcare centre: little ones join a 30-minute French class and our team looks after them for the rest of the time.' }
  ];
  for (const p of programs) P[p.key] = await M.Program.create({ withParent: 'yes', active: true, ...p });

  const L = {};
  const locs = [
    { key: 'ersk', name: 'Erskineville', slug: 'erskineville', type: 'venue', address: 'Erskineville Town Hall, 104 Erskineville Rd, Erskineville NSW', intro: 'Bright hall right next to Erskineville station.' },
    { key: 'potts', name: 'Potts Point', slug: 'potts-point', type: 'venue', address: 'Potts Point NSW', intro: 'Cosy community space in Potts Point.' },
    { key: 'padd', name: 'Paddington', slug: 'paddington', type: 'venue', address: 'Paddington NSW', intro: 'Classes in the heart of Paddington.' },
    { key: 'online', name: 'Online (Zoom)', slug: 'online', type: 'online', address: 'Live on Zoom', intro: 'Join from anywhere.' },
    demo && { key: 'school', name: 'Sample Public School', slug: 'sample-public-school', type: 'school', address: 'Sydney NSW', intro: 'Before and after school French club.' },
    { key: 'wilkins', name: 'Wilkins Public School', slug: 'wilkins-public-school', type: 'school', address: 'Wilkins Public School, Marrickville NSW', intro: 'After school French club every Wednesday, 3:00 – 4:00 PM.' }
  ];
  for (const l of locs.filter(Boolean)) L[l.key] = await M.Location.create({ ...l, active: true });

  const T = {};
  const terms = [
    { key: 't4', name: 'Term 4', year: 2026, startDate: '2026-10-12', endDate: '2026-12-18', publicStart: '2026-08-01', closeDate: '2026-10-20' },
    { key: 't1', name: 'Term 1', year: 2027, startDate: '2027-02-02', endDate: '2027-04-13', publicStart: '2026-11-01', closeDate: '2027-02-15', holidays: '2027-03-09' },
    { key: 't2', name: 'Term 2', year: 2027, startDate: '2027-04-27', endDate: '2027-06-29', priorityStart: '2026-12-01', publicStart: '2027-03-21', closeDate: '2027-05-05' },
    { key: 't3', name: 'Term 3', year: 2027, startDate: '2027-07-20', endDate: '2027-09-21', priorityStart: '2027-06-01', publicStart: '2027-06-21' }
  ];
  for (const t of terms) T[t.key] = await M.Term.create(t);

  const price = w => ({ baby: { 9: 225, 10: 250, 11: 275 }, toddler: { 9: 288, 10: 320, 11: 352 }, advanced: { 9: 288, 10: 320, 11: 352 } });
  const table = [
    ['baby', 'ersk', 'Monday', '10:15', '11:00'], ['toddler', 'ersk', 'Monday', '09:15', '10:00'], ['advanced', 'ersk', 'Monday', '11:15', '12:00'],
    ['toddler', 'online', 'Tuesday', '16:00', '16:45'],
    ['baby', 'potts', 'Wednesday', '09:45', '10:15'], ['toddler', 'potts', 'Wednesday', '10:30', '11:15'],
    ['baby', 'padd', 'Thursday', '09:30', '10:15'],
    ['baby', 'ersk', 'Friday', '10:15', '11:00'], ['toddler', 'ersk', 'Friday', '11:15', '12:00'], ['advanced', 'ersk', 'Friday', '09:15', '10:00']
  ];
  const S = {};
  for (const tk of ['t4', 't1', 't2']) {
    for (const [pk, lk, day, st, en] of table) {
      const weeks = tk === 't2' ? 9 : 10;
      const pr = pk === 'online' || lk === 'online' ? 260 : price()[pk][weeks];
      S[`${tk}-${pk}-${lk}-${day}`] = await M.Session.create({
        programId: lk === 'online' ? P.online.id : P[pk].id, locationId: L[lk].id, termId: T[tk].id, day, startTime: st, endTime: en,
        weeks, price: pr, capacity: lk === 'online' ? 10 : 6, teacher: 'Priscillia', active: true
      });
    }
    if (demo) await M.Session.create({ programId: P.before.id, locationId: L.school.id, termId: T[tk].id, day: 'Tuesday', startTime: '08:00', endTime: '08:45', weeks: 8, price: 200, capacity: 12, teacher: 'Priscillia', active: true });
    if (demo) await M.Session.create({ programId: P.after.id, locationId: L.school.id, termId: T[tk].id, day: 'Thursday', startTime: '15:00', endTime: '16:00', weeks: 8, price: 220, capacity: 15, teacher: 'Priscillia', active: true });
  }

  // real product from the current website:
  // Term 1 (French Club after school program) Wednesday Wilkins Public school class 15:00-16:00 – $216
  await M.Session.create({
    programId: P.after.id, locationId: L.wilkins.id, termId: T.t1.id,
    title: 'Term 1 (French Club after school program) Wednesday Wilkins Public school class 15:00-16:00',
    day: 'Wednesday', startTime: '15:00', endTime: '16:00', weeks: 9, price: 216, capacity: 15,
    startDate: '2027-02-10', endDate: '2027-04-07', teacher: 'Priscillia',
    notes: 'Every Wednesday from 10 February to 7 April (inclusive, 9 classes)', active: true
  });

  await M.Faq.bulkCreate([
    { question: 'Do siblings pay?', answer: 'Siblings under 2 years join free when an older child is enrolled (limited to 1 additional sibling).', keywords: 'sibling,siblings,brother,sister,free', sort: 1 },
    { question: 'Can we try a class first?', answer: 'Yes! Send us a message and we’ll find a trial spot for your little one before you book the whole term.', keywords: 'trial,try,first,test,demo', sort: 2 },
    { question: 'Do parents stay in class?', answer: 'Yes – Baby, Toddler and Advanced Toddler classes are parent-and-child classes. Online classes can be with or without a parent. School clubs are children only.', keywords: 'parent,parents,stay,with,alone', sort: 3 },
    { question: 'How many children per class?', answer: 'In-person classes have a maximum of 6 children so every little one gets attention.', keywords: 'many,children,size,group,small,max', sort: 4 },
    { question: 'Does my child need to speak French?', answer: 'Not at all! Our Baby and Toddler classes are for complete beginners. Advanced Toddler is for children with some French already.', keywords: 'speak,french,beginner,beginners,need,know', sort: 5 },
    { question: 'How do I pay?', answer: 'You pay online when booking – card, Apple Pay / Google Pay (Stripe) or PayPal. Your place is confirmed straight after payment.', keywords: 'pay,payment,card,paypal,stripe,invoice', sort: 6 }
  ]);

  if (demo) {
    // demo parent with a Term 4 booking -> eligible for Term 2 priority
    const parent = await M.User.create({ name: 'Claire Martin', email: 'parent@example.com', phone: '0400 000 000', password: await bcrypt.hash('Parent@123', 10), verified: true });
    const lea = await M.Child.create({ userId: parent.id, name: 'Léa', dob: '2023-03-12' });
    await M.Child.create({ userId: parent.id, name: 'Hugo', dob: '2025-08-02' });
    const o = await M.Order.create({ userId: parent.id, ref: 'FFL-DEMO1', total: 320, status: 'paid', provider: 'test', paidAt: new Date() });
    await M.Booking.create({ userId: parent.id, childId: lea.id, sessionId: S['t4-toddler-ersk-Monday'].id, orderId: o.id, status: 'confirmed', price: 320 });
    // a few other seats so the dots look real
    for (let i = 0; i < 3; i++) {
      const u = await M.User.create({ name: `Demo Parent ${i + 1}`, email: `demo${i + 1}@example.com`, password: await bcrypt.hash('Demo@1234', 10), verified: true });
      const c = await M.Child.create({ userId: u.id, name: ['Noah', 'Ava', 'Louis'][i], dob: '2022-06-01' });
      await M.Booking.create({ userId: u.id, childId: c.id, sessionId: S['t1-toddler-ersk-Monday'].id, status: 'confirmed', price: 320 });
    }

    await M.Review.bulkCreate([
      { name: 'Sarah P.', rating: 5, text: 'My daughter now sings French songs all day long! Priscillia is warm, patient and so much fun.' },
      { name: 'James L.', rating: 5, text: 'Small groups, beautiful materials and a lovely atmosphere. The best part of our week.' },
      { name: 'Emma R.', rating: 5, text: 'We started in the baby class and moved up to toddlers – my son loves the puppets.' }
    ]);
  }

  console.log('Seed done.' + (demo ? ' (with demo data)' : ''));
  console.log(`Admin:  ${adminEmail}`);
  if (demo) console.log('Parent: parent@example.com / Parent@123');
  return true;
}

module.exports = seed;

if (require.main === module) {
  seed({ reset: process.argv.includes('--reset') })
    .then(() => process.exit(0))
    .catch(e => { console.error('[seed] failed:', e.parent ? e.parent.sqlMessage || e.parent.message : e.message); console.error(e); process.exit(1); });
}
