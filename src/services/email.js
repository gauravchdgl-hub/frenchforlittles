const nodemailer = require('nodemailer');
const { EmailLog } = require('../models');

const transport = process.env.SMTP_HOST
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
    })
  : nodemailer.createTransport({ jsonTransport: true });

const APP = () => process.env.APP_URL || 'http://localhost:3000';

// one branded layout for every email
function layout({ title, body, button }) {
  return `<!doctype html><html><body style="margin:0;background:#fff8f3;font-family:'Baloo 2',Arial,sans-serif;color:#2b2f45">
  <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
  <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:24px;overflow:hidden">
    <tr><td align="center" style="background:#bcd5e8;padding:28px"><img src="${APP()}/img/logo.jpg" width="80" style="border-radius:50%" alt="French for Littles"></td></tr>
    <tr><td style="padding:32px 36px;font-size:17px;line-height:1.6">
      <h1 style="color:#1f2a5a;font-size:26px;margin:0 0 14px">${title}</h1>
      ${body}
      ${button ? `<p style="margin:26px 0 8px"><a href="${button.url}" style="background:#ea4b3c;color:#fff;text-decoration:none;font-weight:700;padding:14px 30px;border-radius:40px;display:inline-block">${button.text}</a></p>` : ''}
      <p style="margin-top:28px">Merci,<br><b>French for Littles</b></p>
    </td></tr>
    <tr><td align="center" style="background:#1f2a5a;color:#c9d0ea;font-size:13px;padding:18px">French for Littles · Sydney · coucou@frenchforlittles.com.au</td></tr>
  </table></td></tr></table></body></html>`;
}

const box = html => `<div style="background:#fef1d6;border-radius:16px;padding:14px 18px;margin:14px 0">${html}</div>`;

async function send(to, subject, html, type = 'general') {
  try {
    await transport.sendMail({ from: process.env.MAIL_FROM || 'French for Littles <no-reply@localhost>', to, subject, html });
    await EmailLog.create({ to, subject, type, status: process.env.SMTP_HOST ? 'sent' : 'logged' });
    if (!process.env.SMTP_HOST) console.log(`[email] ${type} → ${to}: ${subject}`);
  } catch (e) {
    await EmailLog.create({ to, subject, type, status: 'failed', error: e.message });
    console.error('[email] failed', e.message);
  }
}

const templates = {
  verify: (u, link) => ({
    subject: 'Please confirm your email',
    html: layout({ title: `Bonjour ${u.name}!`, body: '<p>Thanks for joining French for Littles. Please confirm your email address.</p>', button: { text: 'Confirm email', url: link } })
  }),
  reset: (u, link) => ({
    subject: 'Reset your password',
    html: layout({ title: 'Reset your password', body: '<p>Click the button below to choose a new password. The link is valid for 1 hour.</p>', button: { text: 'Reset password', url: link } })
  }),
  bookingConfirmed: (u, order, lines) => ({
    subject: `Booking confirmed – ${order.ref}`,
    html: layout({
      title: 'Your place is confirmed! 🎉',
      body: `<p>Hi ${u.name}, thank you for your booking.</p>${lines.map(l => box(l)).join('')}<p><b>Total paid: $${Number(order.total).toFixed(2)}</b> · Ref ${order.ref}</p>`,
      button: { text: 'View my classes', url: `${APP()}/account` }
    })
  }),
  priorityOpen: (u, term, deadline) => ({
    subject: `${term.name} registrations are now open for current families`,
    html: layout({
      title: `${term.name} registrations are open!`,
      body: `<p>Hi ${u.name}, we hope your little one enjoyed this term!</p><p>As a current family you have <b>priority access</b> to book ${term.name} until <b>${deadline}</b>, before places open to the public.</p><p>Places are limited to 6 children per class.</p>`,
      button: { text: 'Re-enrol now', url: `${APP()}/account` }
    })
  }),
  priorityReminder: (u, term, deadline) => ({
    subject: `Reminder: priority booking for ${term.name} ends ${deadline}`,
    html: layout({ title: 'Don’t miss your place', body: `<p>Hi ${u.name}, priority booking for ${term.name} closes on <b>${deadline}</b>. After that, remaining seats open to everyone.</p>`, button: { text: 'Book now', url: `${APP()}/account` } })
  }),
  publicOpen: (u, term) => ({
    subject: `${term.name} bookings are open`,
    html: layout({ title: `${term.name} is open for bookings`, body: `<p>Hi ${u.name}, bookings for ${term.name} are now open to everyone. Seats are limited.</p>`, button: { text: 'See classes', url: `${APP()}/classes` } })
  }),
  classReminder: (u, line) => ({
    subject: 'Your French class starts soon',
    html: layout({ title: 'À bientôt! Class starts soon', body: `<p>Hi ${u.name}, a quick reminder:</p>${box(line)}` })
  }),
  cancelled: (u, line) => ({
    subject: 'Booking cancelled',
    html: layout({ title: 'Booking cancelled', body: `<p>Hi ${u.name}, the following booking has been cancelled:</p>${box(line)}<p>If a refund applies it will appear on your card in 5–10 business days.</p>` })
  }),
  enquiry: e => ({
    subject: `New enquiry from ${e.name}`,
    html: layout({ title: 'New website enquiry', body: box(`<b>${e.name}</b><br>${e.email} · ${e.phone || ''}<br>Child: ${e.childName || '-'} ${e.childDob || ''}<br><br>${e.message || ''}`) })
  })
};

async function sendTemplate(to, name, ...args) {
  const t = templates[name](...args);
  return send(to, t.subject, t.html, name);
}

module.exports = { send, sendTemplate, layout };
