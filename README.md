# F-Commerce AI SaaS

Multi-tenant Bangladeshi F-Commerce AI Sales, Voice-to-Order & Fraud Checker backend built with Node.js, Express 5, and MongoDB (Mongoose).

## Architecture

- **Server & Database:** `src/server.js`, `src/config/db.js`
- **Models:** `Tenant.js`, `ConnectedPage.js`, `Conversation.js`, `Order.js`
- **Routes & Controllers:**
  - `/webhook` (`GET` verify, `POST` receive) — Meta Messenger, Comments, and WhatsApp Cloud API webhooks
  - `/api` (`/pages`, `/pages/connect`, `/conversations`, `/orders`) — Multi-tenant SaaS management endpoints (protected by `SAAS_API_SECRET`)
  - `/health` — Health check endpoint
- **Services:**
  - `src/services/aiAgent.service.js` — Gemini-powered sales assistant & rule-based fallback
  - `src/services/metaGraph.service.js` — Meta Graph API integration (Messenger, Comment moderation, WhatsApp replies)
  - `src/services/courierFraud.service.js` — Courier fraud check integration

## Environment Setup

Copy `.env.example` to `.env` and fill in your credentials (never commit `.env`):

```env
PORT=3000
MONGODB_URI=
META_VERIFY_TOKEN=
TEST_PAGE_ACCESS_TOKEN=
GEMINI_API_KEY=
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_ACCESS_TOKEN=
COURIER_FRAUD_API_URL=
COURIER_FRAUD_API_KEY=
SAAS_API_SECRET=
```

## Run Locally

```bash
npm install
npm start
```

## Current Status

- [x] Multi-tenant Express + MongoDB backend
- [x] Gemini AI sales replies + Bangla fallback
- [x] Messenger webhook receive, auto-reply, comment moderation & phone number extraction
- [x] WhatsApp webhook product & `messages` subscription configured
- [ ] WhatsApp phone number (`+8801411505957` or Test Number) & `WHATSAPP_ACCESS_TOKEN` setup in `.env`
- [ ] Switch Meta app from Development to Live mode for production WhatsApp messages
