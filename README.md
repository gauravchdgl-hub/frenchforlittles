# French for Littles v1 – Website + Booking + Dashboards + API

Node.js + Express + EJS + Sequelize. One codebase for:

- **Website** (server-rendered, SEO-friendly): home, classes, class pages with booking, school clubs, locations, term dates, about, contact, childcare (coming soon), cart, checkout.
- **Parent dashboard** `/account`: children, classes, next-term re-enrol, payments & receipts, profile.
- **Admin dashboard** `/admin`: KPIs, occupancy, bookings (CSV export, cancel), payments (refund), schedules, classes, terms, locations & schools, parents, children, enquiries, testimonials, email log, settings (childcare on/off).
- **REST API** `/api/v1`: same logic as the website, ready for a mobile app (Flutter / React Native).

## Quick start

```bash
npm install
npm run setup               # creates .env, builds sqlite3, creates tables + demo data
npm start                   # http://localhost:3000
```
Windows: just double-click **start-windows.bat** (does everything and opens the browser).
`npm run setup:reset` wipes the local database and seeds again.

Demo logins (from seed):
- Admin: `admin@frenchforlittles.com.au` / `Admin@123` (change in `.env` before seeding)
- Parent: `parent@example.com` / `Parent@123`

`npm run seed -- --reset` wipes and re-seeds the database.

## Folder structure

```
server.js                  app setup, middleware, routes
src/config/db.js           Sequelize (sqlite / mysql / postgres)
src/models/index.js        all tables + relations
src/services/booking.js    term windows, seats, priority booking, cart, orders  ← main business logic
src/services/payment.js    Stripe Checkout + webhook + refunds (test mode without key)
src/services/email.js      branded email templates + email log
src/services/cron.js       hold expiry + automatic term emails
src/services/account.js    register / login / verify / reset password
src/services/resources.js  admin resources config (drives admin pages AND admin API)
src/services/settings.js   site settings stored in DB
src/routes/web.js          website pages, auth, cart, checkout, sitemap
src/routes/account.js      parent dashboard
src/routes/admin.js        admin dashboard
src/routes/api.js          REST API v1
views/                     EJS templates (partials, pages, auth, account, admin)
public/                    css, js, images
```

## Booking rules (built in)

| Rule | Where |
|---|---|
| In-person classes: max 6 children (setting `maxInPerson`) | `booking.capacityOf` |
| Online & school clubs: capacity set per schedule by admin | Admin › Schedules |
| Term windows: **upcoming → priority → public → closed** | `booking.termState` |
| Priority: only families with a confirmed booking in an earlier term | `booking.isReturningFamily` |
| Age check by child DOB at term start | `booking.checkAge` |
| Same child cannot be booked twice in a class | `booking.addToCart` |
| Seat held 15 min in cart, 30 min while paying, auto-released | `cron` + `expireHolds` |
| Seat confirmed only after successful payment (Stripe webhook) | `payment.webhook` → `confirmOrder` |
| Row lock on schedule so two parents can't take the last seat (MySQL/Postgres) | `addToCart` transaction |
| Childcare hidden until Admin › Settings › Childcare ON | settings `childcareActive` |

### Term setup example (Admin › Terms)
- **Term 1**: start/end, *Public booking opens* = today → everyone can book.
- **Term 2**: *Priority opens* = 1 March, *Public opens* = 21 March → Term 1 families get an email and can re-enrol from their dashboard; after 21 March remaining seats open to all.
- Add schedules for each term in **Admin › Schedules** (use **Duplicate** to copy last term's schedule and change the term).

## Automatic emails
Verify email, password reset, booking confirmation + receipt, priority booking open, priority deadline reminder (2 days before), public booking open, class reminder (2 days before term), cancellation, new enquiry (to admin). All logged in **Admin › Email log**. Without `SMTP_HOST` emails are only logged to console (safe for testing).

## Payments (Stripe)
1. Add `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in `.env`, `CURRENCY=aud`.
2. Stripe dashboard › Webhooks › add endpoint `https://YOUR-DOMAIN/webhooks/stripe` with events `checkout.session.completed`, `checkout.session.expired`.
3. Without a key the site runs in **test mode** – checkout confirms the booking immediately.

## Payment gateways
| Gateway | Status | .env keys |
|---|---|---|
| **Stripe** (official, Stripe Checkout) – cards, Apple Pay, Google Pay | active when key set | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` |
| **PayPal** (official REST API v2 Orders – no plugin) | active when keys set | `PAYPAL_MODE`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET` |
| Test mode | only when no keys and `NODE_ENV` ≠ production | – |

Parents choose the gateway on the checkout page. PayPal returns to `/checkout/paypal/return`, where the payment is captured and the booking confirmed. Refunds from Admin › Payments work for both (PayPal via capture refund API).

## Checkout billing fields (same as old WooCommerce)
Parent/Carer name*, Child's full name*, Date of birth*, Relationship*, Email*, Phone*, Suburb, State, Country/Region*, Postcode, How did you hear about us?*, Additional information (online class dates). Saved on the order (`Order.billing` JSON), shown in Admin › Payments and on the receipt. API: `GET /api/v1/billing-fields`, send `billing: {...}` with `POST /api/v1/checkout`.

## Firebase login
Optional Google sign-in and mobile OTP on login/register pages. Fill the `FIREBASE_*` values; in Firebase console enable **Authentication → Sign-in method → Google + Phone** and add your domain under **Authorized domains**. Mobile app: sign in with Firebase SDK, then `POST /api/v1/auth/firebase { idToken }` → our token. Emails (booking confirmation etc.) are still sent by SMTP – Firebase does not send these.

## Chatbot
Bear button bottom-right on every page. Answers from **Admin › Chatbot FAQs** plus live prices, term dates, ages and locations; hands over to the contact form / WhatsApp (Admin › Settings). On/off and welcome text in Settings. API: `POST /api/v1/chat { message }`.

## Database
- Local: `DB_DIALECT=sqlite` (file in `./data`).
- Hostinger / cPanel MySQL: `DB_DIALECT=mysql` + `DB_HOST DB_NAME DB_USER DB_PASS`.
- Postgres: `npm i pg pg-hstore`, `DB_DIALECT=postgres`.
- Tables are created on start. After changing models once, run with `DB_ALTER=true` to update columns.

## Deploy (Hostinger VPS / any Node host)
```bash
git clone … && cd french-for-littles
npm install --omit=dev
cp .env.example .env && nano .env   # NODE_ENV=production, APP_URL=https://frenchforlittles.com.au, strong JWT_SECRET
npm run seed
npm i -g pm2 && pm2 start server.js --name ffl && pm2 save
```
Put Nginx / Hostinger proxy in front on port 3000 with SSL. On Hostinger shared "Node.js app", set entry file `server.js` and add the env variables in the panel.

## REST API (for the mobile app)

Base: `/api/v1` · JSON · Auth header: `Authorization: Bearer <token>`

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/settings` | – | site name, contact, childcare flag |
| GET | `/programs?category=inperson` | – | class types |
| GET | `/programs/:slug` | – | class + open sessions with seats |
| GET | `/locations?type=venue` | – | venues / schools / online |
| GET | `/terms` | – | upcoming terms + state |
| GET | `/sessions?program=&location=&term=&day=&category=` | – | timetable with `seats {capacity,taken,left}` and `state` |
| GET | `/reviews` | – | testimonials |
| POST | `/chat` | – | `{message}` → `{reply,links}` |
| GET | `/gateways` · `/billing-fields` · `/firebase-config` | – | checkout setup |
| POST | `/auth/firebase` | – | `{idToken}` → `{token,user}` |
| POST | `/enquiries` | – | `{name,email,phone,childName,childDob,message}` |
| POST | `/auth/register` | – | `{name,email,phone,password}` → `{token,user}` |
| POST | `/auth/login` | – | `{email,password}` → `{token,user}` |
| POST | `/auth/forgot` · `/auth/reset` | – | `{email}` · `{token,password}` |
| GET/PUT | `/me` | ✔ | profile |
| GET/POST | `/children` | ✔ | `{name,dob,notes}` |
| PUT/DELETE | `/children/:id` | ✔ | |
| GET | `/cart` | ✔ | held seats + total |
| POST | `/cart` | ✔ | `{sessionId,childId,sibling?}` (errors are human-readable) |
| DELETE | `/cart/:id` | ✔ | |
| POST | `/checkout` | ✔ | `{gateway:'stripe'|'paypal', billing:{...}, successUrl?, cancelUrl?}` → `{url,ref,mode}` – open `url` in a webview |
| GET | `/bookings` · `/orders` · `/next-terms` | ✔ | dashboard data |
| GET/POST | `/admin/:resource` | admin | resources: programs, locations, terms, sessions, reviews, users, children, enquiries, emails |
| GET/PUT/DELETE | `/admin/:resource/:id` | admin | staff role = read only |
| POST | `/admin/bookings/:id/cancel` | admin | frees the seat + emails parent |

Errors always look like `{ "error": "message" }` with a proper HTTP status.

Example:
```bash
curl -X POST localhost:3000/api/v1/auth/login -H "Content-Type: application/json" \
  -d '{"email":"parent@example.com","password":"Parent@123"}'
curl localhost:3000/api/v1/cart -H "Authorization: Bearer <token>"
```

## Editing content
- Texts on home (hero, ribbon, banner), contact details, social links → **Admin › Settings**
- Classes (name, age range, text, image, colour, SEO) → **Admin › Classes**
- Images: put files in `public/img/` and use `/img/name.jpg` in the Image field.

Author: Gaurav Chadgal – BhavDeva Tech
