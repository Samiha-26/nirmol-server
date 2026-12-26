# Nirmol — Smart Waste Collection & Recycling Platform (Server)

Backend REST API for **Nirmol**, built with **Node.js**, **Express.js**, **MongoDB + Mongoose**, **Better Auth JWT/JWKS verification**, **Stripe Checkout**, **Cloudinary**, and **Google Gemini AI**.

---

## Tech Stack

* **Runtime & Framework:** Node.js (ESM), Express.js
* **Database & ODM:** MongoDB, Mongoose
* **Authentication & RBAC:** `jose` (Better Auth remote JWKS verification + live MongoDB role/status check)
* **Payments:** Stripe Checkout Sessions, Server-Side Verification, Webhooks
* **Image Uploads:** Cloudinary + Multer (memory storage, JPEG/PNG/WebP up to 5MB)
* **AI Assistant:** Google Gemini API (`@google/genai` — `gemini-3.5-flash-lite`)
* **Validation:** Zod

---

## API Endpoint Reference

### Health & Auth
* `GET /` — Server status message
* `GET /health` — Health check (`status`, `uptime`, `timestamp`)
* `GET /api/auth/verify` — Verify Better Auth `Authorization: Bearer <token>`

### Public Endpoints
* `GET /api/categories` — List active waste categories & per-kg BDT rates
* `GET /api/categories/:id` — Single category details
* `GET /api/areas` — List active Admin-managed service areas
* `POST /api/ai/chat` — Gemini Waste Management & Recycling Assistant

### Shared Authenticated Endpoints
* `GET /api/profile` / `PATCH /api/profile` — View & update own profile (`name`, `phone`, `address`, `image`)
* `GET /api/notifications` — Fetch own in-app notifications & unread count
* `PATCH /api/notifications/:id/read` / `PATCH /api/notifications/read-all` — Mark notifications read
* `POST /api/upload` — Upload validated image to Cloudinary (`categories`, `profiles`, `waste`, `proofs`)
* `GET /api/recycling-centers` — List active recycling recovery centers

### Customer Endpoints (`role: customer`)
* `GET /api/customer/overview` — 6 KPI cards, status breakdown, awaiting-payment invoice, recent requests
* `POST /api/requests` — Submit multi-category pickup request (locks unit prices, `REQUESTED` + `UNPAID`)
* `GET /api/requests` — List own requests (search, status filter, sort, pagination)
* `GET /api/requests/:id` — View own request details & recycling summary
* `PATCH /api/requests/:id/cancel` — Cancel own request before collection (`REQUESTED`, `APPROVED`, `SCHEDULED`)
* `POST /api/payments/create-checkout-session` — Create Stripe Checkout session
* `POST /api/payments/verify-session` — Server-side Stripe verification (idempotent, duplicate-guarded)
* `POST /api/payments/cancel-session` — Mark cancelled checkout retryable
* `GET /api/payments` / `GET /api/payments/:id` — Payment history & transaction details

### Operator Endpoints (`role: operator`)
* `GET /api/operator/overview` — 6 KPI cards + 3 chart datasets
* `GET /api/operator/requests` / `GET /api/operator/requests/:id` — Own assigned requests only
* `PATCH /api/operator/requests/:id/schedule` — Confirm pickup date & slot (`APPROVED → SCHEDULED`)
* `PATCH /api/operator/requests/:id/collect` — Record actual weight, proof & notes; backend auto-calculates final fee from locked rates (`COLLECTED → AWAITING_PAYMENT`)
* `GET /api/operator/recycling` — Paid & completed collections for sorting
* `PATCH /api/operator/requests/:id/recycling` — Save recyclable vs. non-recyclable weights (validates sum equals actual weight; marks category `PROCESSED`)
* `PATCH /api/operator/requests/:id/complete` — Mark request `COMPLETED` once all categories are `PROCESSED`

### Admin Endpoints (`role: admin`)
* `GET /api/admin/overview` — 9 KPI cards + 7 MongoDB aggregation datasets (monthly requests/revenue, category distribution, recycled vs. non-recycled, status distribution, area stats, recycling center performance)
* `GET/POST/PATCH/DELETE /api/admin/categories` — Full CRUD with safe deactivation when used in requests
* `GET/POST/PATCH/DELETE /api/admin/operators` — Admin-only Operator creation, stats, activate/deactivate, safe delete
* `GET/POST/PATCH/DELETE /api/admin/areas` — Active service areas CRUD
* `GET/POST/PATCH /api/admin/recycling-centers` — Recycling centers management
* `GET /api/admin/requests` — Search, status & paymentStatus filters, sort, pagination
* `PATCH /api/admin/requests/:id/approve` — Approve & assign active Operator
* `PATCH /api/admin/requests/:id/reassign` — Reassign Operator before collection starts
* `PATCH /api/admin/requests/:id/reject` — Reject with required reason before collection starts

### Stripe Webhook
* `POST /api/stripe/webhook` — Verifies Stripe signature (`checkout.session.completed`, `checkout.session.expired`)

---

## Local Setup

1. Install dependencies:
```bash
npm install
```

2. Create a `.env` file in `nirmol-server`:
```env
PORT=5000
NODE_ENV=development
MONGODB_URL=your_mongodb_connection_string
DB_NAME=nirmol
CLIENT_URL=http://localhost:3000
BETTER_AUTH_SECRET=your_shared_auth_secret
GEMINI_API_KEY=your_gemini_api_key
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
```

3. Seed initial demo accounts, categories, service areas, and sample requests:
```bash
npm run seed
```

4. Start the server:
```bash
npm run dev
```

---

## Vercel Deployment
Configured via `vercel.json` (`@vercel/node` → `index.js`) with serverless-cached Mongoose connections. Set all environment variables above in Vercel Project Settings and point `CLIENT_URL` to your deployed frontend domain.
