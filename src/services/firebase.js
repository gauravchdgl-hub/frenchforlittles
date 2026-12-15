// Firebase Authentication (Google sign-in, phone OTP, email link) – optional.
// The browser / mobile app signs in with Firebase and sends the ID token here;
// we verify it with firebase-admin and log the parent into our own account system.
const { User } = require('../models');
const bcrypt = require('bcryptjs');
const { token } = require('../utils/helpers');

let admin = null;

function enabled() {
  return !!(process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY);
}

function app() {
  if (admin) return admin;
  admin = require('firebase-admin');
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        // .env keeps the key on one line with \n
        privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
      })
    });
  }
  return admin;
}

// public config for the browser SDK (safe to expose)
function webConfig() {
  if (!process.env.FIREBASE_API_KEY) return null;
  return {
    apiKey: process.env.FIREBASE_API_KEY,
    authDomain: process.env.FIREBASE_AUTH_DOMAIN || `${process.env.FIREBASE_PROJECT_ID}.firebaseapp.com`,
    projectId: process.env.FIREBASE_PROJECT_ID,
    appId: process.env.FIREBASE_APP_ID
  };
}

async function signIn(idToken, extra = {}) {
  if (!enabled()) throw Object.assign(new Error('Firebase login is not configured.'), { status: 400 });
  let data;
  try { data = await app().auth().verifyIdToken(idToken); }
  catch (e) { throw Object.assign(new Error('Login expired, please try again.'), { status: 401 }); }

  let user = await User.findOne({ where: { firebaseUid: data.uid } });
  if (!user && data.email) user = await User.findOne({ where: { email: data.email.toLowerCase() } });
  if (!user && data.phone_number) user = await User.findOne({ where: { phone: data.phone_number } });

  if (!user) {
    const email = (data.email || `${data.uid}@phone.frenchforlittles.local`).toLowerCase();
    user = await User.create({
      name: extra.name || data.name || 'Parent',
      email,
      phone: data.phone_number || extra.phone || null,
      password: await bcrypt.hash(token(16), 10), // random – they log in with Firebase
      verified: !!data.email_verified || !!data.phone_number,
      firebaseUid: data.uid
    });
  } else {
    const upd = {};
    if (!user.firebaseUid) upd.firebaseUid = data.uid;
    if (!user.verified && (data.email_verified || data.phone_number)) upd.verified = true;
    if (!user.phone && data.phone_number) upd.phone = data.phone_number;
    if (Object.keys(upd).length) await user.update(upd);
  }
  return user;
}

module.exports = { enabled, webConfig, signIn };
