// Admin resources – one config drives admin pages AND the admin API.
const M = require('../models');
const { slugify, DAYS } = require('../utils/helpers');

const opt = list => list.map(v => (Array.isArray(v) ? { value: v[0], label: v[1] } : { value: v, label: v }));

const resources = {
  programs: {
    title: 'Classes', single: 'Class', model: 'Program', order: [['sort', 'ASC']],
    columns: ['name', 'category', 'ageLabel', 'active'],
    fields: [
      { name: 'name', label: 'Class name', required: true },
      { name: 'slug', label: 'URL slug', help: 'Leave empty to create from name' },
      { name: 'category', label: 'Type', type: 'select', options: opt([['inperson', 'In-person with parents'], ['online', 'Online'], ['club', 'Before / After School Club'], ['childcare', 'Childcare Centre']]) },
      { name: 'ageLabel', label: 'Age label', help: 'e.g. 6 months – 2 years' },
      { name: 'ageMin', label: 'Min age (months)', type: 'number', help: 'Empty = no limit' },
      { name: 'ageMax', label: 'Max age (months)', type: 'number', help: 'Empty = no limit' },
      { name: 'withParent', label: 'With parent', type: 'select', options: opt([['yes', 'Yes'], ['no', 'No'], ['both', 'With or without']]) },
      { name: 'shortText', label: 'Short text (cards)', type: 'textarea' },
      { name: 'description', label: 'Full description', type: 'textarea', rows: 6 },
      { name: 'image', label: 'Image URL', help: '/img/toddler.jpg or full URL' },
      { name: 'color', label: 'Card colour', type: 'select', options: opt(['blush', 'butter', 'sky', 'lilac', 'mint']) },
      { name: 'sort', label: 'Order', type: 'number' },
      { name: 'seoTitle', label: 'SEO title' },
      { name: 'seoDesc', label: 'SEO description', type: 'textarea' },
      { name: 'active', label: 'Show on website', type: 'checkbox' }
    ]
  },
  locations: {
    title: 'Locations & Schools', single: 'Location', model: 'Location', order: [['type', 'ASC'], ['name', 'ASC']],
    columns: ['name', 'type', 'address', 'active'],
    fields: [
      { name: 'name', label: 'Name', required: true },
      { name: 'slug', label: 'URL slug' },
      { name: 'type', label: 'Type', type: 'select', options: opt([['venue', 'Venue'], ['school', 'School'], ['online', 'Online']]) },
      { name: 'address', label: 'Address' },
      { name: 'mapUrl', label: 'Google Maps link' },
      { name: 'intro', label: 'Intro text', type: 'textarea' },
      { name: 'active', label: 'Active', type: 'checkbox' }
    ]
  },
  terms: {
    title: 'Terms', single: 'Term', model: 'Term', order: [['startDate', 'DESC']],
    columns: ['name', 'year', 'startDate', 'endDate', 'priorityStart', 'publicStart'],
    fields: [
      { name: 'name', label: 'Name', required: true, help: 'Term 1, Term 2…' },
      { name: 'year', label: 'Year', type: 'number' },
      { name: 'startDate', label: 'Term starts', type: 'date', required: true },
      { name: 'endDate', label: 'Term ends', type: 'date', required: true },
      { name: 'priorityStart', label: 'Priority booking opens (current families)', type: 'date', help: 'Empty = no priority window' },
      { name: 'publicStart', label: 'Public booking opens', type: 'date' },
      { name: 'closeDate', label: 'Booking closes', type: 'date' },
      { name: 'holidays', label: 'No-class dates', help: 'Comma separated, e.g. 2027-04-25, 2027-06-09' }
    ]
  },
  sessions: {
    title: 'Schedules', single: 'Schedule', model: 'Session', order: [['termId', 'DESC'], ['day', 'ASC'], ['startTime', 'ASC']],
    include: ['Program', 'Location', 'Term'],
    columns: ['Program.name', 'Location.name', 'Term.name', 'day', 'startTime', 'price', 'capacity', 'seats'],
    fields: [
      { name: 'programId', label: 'Class', type: 'ref', ref: 'Program', refLabel: 'name', required: true },
      { name: 'locationId', label: 'Location / School', type: 'ref', ref: 'Location', refLabel: 'name', required: true },
      { name: 'termId', label: 'Term', type: 'ref', ref: 'Term', refLabel: t => `${t.name} ${t.year || ''}`, required: true },
      { name: 'title', label: 'Product title (optional)', help: 'e.g. Term 1 (French Club after school program) Wednesday Wilkins Public school' },
      { name: 'startDate', label: 'First class date', type: 'date', help: 'Empty = term start' },
      { name: 'endDate', label: 'Last class date', type: 'date', help: 'Empty = term end' },
      { name: 'day', label: 'Day', type: 'select', options: opt(DAYS) },
      { name: 'startTime', label: 'Start time', type: 'time' },
      { name: 'endTime', label: 'End time', type: 'time' },
      { name: 'weeks', label: 'Number of weeks', type: 'number' },
      { name: 'price', label: 'Price for the term (AUD)', type: 'number', step: '0.01' },
      { name: 'capacity', label: 'Max children', type: 'number', help: 'In-person classes are always limited to 6' },
      { name: 'teacher', label: 'Teacher' },
      { name: 'notes', label: 'Notes for parents' },
      { name: 'active', label: 'Active', type: 'checkbox' }
    ]
  },
  faqs: {
    title: 'Chatbot FAQs', single: 'FAQ', model: 'Faq', order: [['sort', 'ASC']],
    columns: ['question', 'keywords', 'active'],
    fields: [
      { name: 'question', label: 'Question', required: true },
      { name: 'answer', label: 'Answer', type: 'textarea', rows: 5, required: true },
      { name: 'keywords', label: 'Keywords', help: 'Comma separated, e.g. price, cost, fee' },
      { name: 'sort', label: 'Order', type: 'number' },
      { name: 'active', label: 'Active', type: 'checkbox' }
    ]
  },
  reviews: {
    title: 'Testimonials', single: 'Testimonial', model: 'Review', order: [['createdAt', 'DESC']],
    columns: ['name', 'rating', 'source', 'active'],
    fields: [
      { name: 'name', label: 'Parent name', required: true },
      { name: 'text', label: 'Review', type: 'textarea', rows: 5 },
      { name: 'rating', label: 'Stars (1–5)', type: 'number' },
      { name: 'source', label: 'Source', type: 'select', options: opt(['Google', 'Facebook', 'Website']) },
      { name: 'active', label: 'Show on website', type: 'checkbox' }
    ]
  },
  users: {
    title: 'Parents & Staff', single: 'User', model: 'User', order: [['createdAt', 'DESC']], noCreate: true,
    columns: ['name', 'email', 'phone', 'role', 'verified'],
    hide: ['password', 'verifyToken', 'resetToken', 'resetExpires'],
    fields: [
      { name: 'name', label: 'Name', required: true },
      { name: 'email', label: 'Email', required: true },
      { name: 'phone', label: 'Phone' },
      { name: 'role', label: 'Role', type: 'select', options: opt([['parent', 'Parent'], ['staff', 'Staff (view only)'], ['admin', 'Admin']]) },
      { name: 'verified', label: 'Email verified', type: 'checkbox' }
    ]
  },
  children: {
    title: 'Children', single: 'Child', model: 'Child', order: [['name', 'ASC']], include: ['User'], noCreate: true,
    columns: ['name', 'dob', 'User.name', 'User.email'],
    fields: [
      { name: 'name', label: 'Name', required: true },
      { name: 'dob', label: 'Date of birth', type: 'date' },
      { name: 'notes', label: 'Notes', type: 'textarea' }
    ]
  },
  enquiries: {
    title: 'Enquiries', single: 'Enquiry', model: 'Enquiry', order: [['createdAt', 'DESC']], noCreate: true,
    columns: ['name', 'email', 'phone', 'childName', 'status', 'createdAt'],
    fields: [
      { name: 'name', label: 'Name' }, { name: 'email', label: 'Email' }, { name: 'phone', label: 'Phone' },
      { name: 'childName', label: 'Child' }, { name: 'childDob', label: 'Child DOB' },
      { name: 'message', label: 'Message', type: 'textarea', rows: 5 },
      { name: 'status', label: 'Status', type: 'select', options: opt(['new', 'replied', 'closed']) }
    ]
  },
  emails: {
    title: 'Email log', single: 'Email', model: 'EmailLog', order: [['createdAt', 'DESC']], readOnly: true,
    columns: ['to', 'subject', 'type', 'status', 'createdAt'], fields: []
  }
};

// turn form body into model data
function toData(res, body) {
  const data = {};
  for (const f of res.fields) {
    let v = body[f.name];
    if (f.type === 'checkbox') v = v === 'on' || v === true || v === 'true' || v === '1';
    else if (f.type === 'number' || f.type === 'ref') v = v === '' || v == null ? null : Number(v);
    else if (f.type === 'date') v = v || null;
    else if (v === undefined) continue;
    data[f.name] = v;
  }
  if ('slug' in data || res.fields.some(f => f.name === 'slug')) data.slug = slugify(data.slug || data.name || '');
  return data;
}

function validate(res, data) {
  const miss = res.fields.filter(f => f.required && (data[f.name] === null || data[f.name] === undefined || data[f.name] === ''));
  if (miss.length) throw Object.assign(new Error('Please fill: ' + miss.map(m => m.label).join(', ')), { status: 400 });
}

const model = res => M[res.model];

module.exports = { resources, toData, validate, model };
