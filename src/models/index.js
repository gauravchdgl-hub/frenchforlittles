const { DataTypes } = require('sequelize');
const db = require('../config/db');

const User = db.define('User', {
  name: { type: DataTypes.STRING, allowNull: false },
  email: { type: DataTypes.STRING, allowNull: false, unique: true },
  phone: DataTypes.STRING,
  password: { type: DataTypes.STRING, allowNull: false },
  role: { type: DataTypes.STRING, defaultValue: 'parent' }, // parent | staff | admin
  verified: { type: DataTypes.BOOLEAN, defaultValue: false },
  verifyToken: DataTypes.STRING,
  resetToken: DataTypes.STRING,
  resetExpires: DataTypes.DATE,
  firebaseUid: { type: DataTypes.STRING, unique: true }
});

const Child = db.define('Child', {
  name: { type: DataTypes.STRING, allowNull: false },
  dob: { type: DataTypes.DATEONLY, allowNull: false },
  notes: DataTypes.TEXT
});

// Venue, school or online room
const Location = db.define('Location', {
  name: { type: DataTypes.STRING, allowNull: false },
  slug: { type: DataTypes.STRING, unique: true },
  type: { type: DataTypes.STRING, defaultValue: 'venue' }, // venue | school | online
  address: DataTypes.STRING,
  mapUrl: DataTypes.STRING,
  intro: DataTypes.TEXT,
  active: { type: DataTypes.BOOLEAN, defaultValue: true }
});

// A class type: Baby, Toddler, Advanced, Online, Before/After School Club, Childcare
const Program = db.define('Program', {
  name: { type: DataTypes.STRING, allowNull: false },
  slug: { type: DataTypes.STRING, unique: true },
  category: { type: DataTypes.STRING, defaultValue: 'inperson' }, // inperson | online | club | childcare
  ageMin: DataTypes.INTEGER, // months, null = no limit
  ageMax: DataTypes.INTEGER,
  ageLabel: DataTypes.STRING,
  withParent: { type: DataTypes.STRING, defaultValue: 'yes' }, // yes | no | both
  shortText: DataTypes.STRING(500),
  description: DataTypes.TEXT,
  image: DataTypes.STRING,
  color: { type: DataTypes.STRING, defaultValue: 'blush' }, // blush | butter | sky | lilac | mint
  sort: { type: DataTypes.INTEGER, defaultValue: 0 },
  active: { type: DataTypes.BOOLEAN, defaultValue: true },
  seoTitle: DataTypes.STRING,
  seoDesc: DataTypes.STRING(300)
});

const Term = db.define('Term', {
  name: { type: DataTypes.STRING, allowNull: false }, // Term 1
  year: DataTypes.INTEGER,
  startDate: { type: DataTypes.DATEONLY, allowNull: false },
  endDate: { type: DataTypes.DATEONLY, allowNull: false },
  priorityStart: DataTypes.DATEONLY, // existing families can book from
  publicStart: DataTypes.DATEONLY, // everyone can book from
  closeDate: DataTypes.DATEONLY, // booking closes
  holidays: DataTypes.STRING(500) // comma separated dates with no class
});

// A bookable slot: program + location + term + day/time
const Session = db.define('Session', {
  day: DataTypes.STRING, // Monday
  startTime: DataTypes.STRING, // 09:15
  endTime: DataTypes.STRING,
  weeks: { type: DataTypes.INTEGER, defaultValue: 10 },
  price: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0 },
  capacity: { type: DataTypes.INTEGER, defaultValue: 6 },
  teacher: DataTypes.STRING,
  title: DataTypes.STRING, // optional display name, e.g. "Term 1 (French Club after school program) Wednesday Wilkins Public school"
  startDate: DataTypes.DATEONLY, // optional – overrides term start (e.g. first Wednesday)
  endDate: DataTypes.DATEONLY,
  notes: DataTypes.STRING(500),
  active: { type: DataTypes.BOOLEAN, defaultValue: true }
});

const Order = db.define('Order', {
  ref: { type: DataTypes.STRING, unique: true },
  total: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0 },
  status: { type: DataTypes.STRING, defaultValue: 'pending' }, // pending | paid | failed | refunded
  provider: DataTypes.STRING, // stripe | paypal | test
  providerRef: DataTypes.STRING,
  billing: DataTypes.TEXT, // JSON: parent/carer, child, relationship, address, heard from, notes
  paidAt: DataTypes.DATE
});

const Booking = db.define('Booking', {
  status: { type: DataTypes.STRING, defaultValue: 'held' }, // held | confirmed | cancelled | waitlist
  holdUntil: DataTypes.DATE,
  price: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0 },
  sibling: DataTypes.STRING // free sibling under 2 (name)
});

const Review = db.define('Review', {
  name: DataTypes.STRING,
  text: DataTypes.TEXT,
  rating: { type: DataTypes.INTEGER, defaultValue: 5 },
  source: { type: DataTypes.STRING, defaultValue: 'Google' },
  active: { type: DataTypes.BOOLEAN, defaultValue: true }
});

const Enquiry = db.define('Enquiry', {
  name: DataTypes.STRING,
  email: DataTypes.STRING,
  phone: DataTypes.STRING,
  childName: DataTypes.STRING,
  childDob: DataTypes.STRING,
  message: DataTypes.TEXT,
  status: { type: DataTypes.STRING, defaultValue: 'new' }
});

const EmailLog = db.define('EmailLog', {
  to: DataTypes.STRING,
  subject: DataTypes.STRING,
  type: DataTypes.STRING,
  status: DataTypes.STRING,
  error: DataTypes.TEXT
});

const Faq = db.define('Faq', {
  question: { type: DataTypes.STRING, allowNull: false },
  answer: { type: DataTypes.TEXT, allowNull: false },
  keywords: DataTypes.STRING, // comma separated words the chatbot matches
  sort: { type: DataTypes.INTEGER, defaultValue: 0 },
  active: { type: DataTypes.BOOLEAN, defaultValue: true }
});

const Setting = db.define('Setting', {
  key: { type: DataTypes.STRING, unique: true },
  value: DataTypes.TEXT
});

User.hasMany(Child, { foreignKey: 'userId', onDelete: 'CASCADE' });
Child.belongsTo(User, { foreignKey: 'userId' });

Program.hasMany(Session, { foreignKey: 'programId' });
Session.belongsTo(Program, { foreignKey: 'programId' });
Location.hasMany(Session, { foreignKey: 'locationId' });
Session.belongsTo(Location, { foreignKey: 'locationId' });
Term.hasMany(Session, { foreignKey: 'termId' });
Session.belongsTo(Term, { foreignKey: 'termId' });

User.hasMany(Booking, { foreignKey: 'userId' });
Booking.belongsTo(User, { foreignKey: 'userId' });
Child.hasMany(Booking, { foreignKey: 'childId' });
Booking.belongsTo(Child, { foreignKey: 'childId' });
Session.hasMany(Booking, { foreignKey: 'sessionId' });
Booking.belongsTo(Session, { foreignKey: 'sessionId' });
Order.hasMany(Booking, { foreignKey: 'orderId' });
Booking.belongsTo(Order, { foreignKey: 'orderId' });
User.hasMany(Order, { foreignKey: 'userId' });
Order.belongsTo(User, { foreignKey: 'userId' });

module.exports = { db, User, Child, Location, Program, Term, Session, Order, Booking, Review, Enquiry, EmailLog, Faq, Setting };
