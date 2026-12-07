# Lynda+ Backend API Scaffold (Coolify-Ready)

Lightweight, zero-dependency Node.js + TypeScript HTTP server located outside `src/` so the frontend Vite/TypeScript build (`tsc -b`) remains completely unaffected.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Health check and environment readiness probe for Coolify |
| `POST` | `/api/bias-audit` | Audits interview questions for leading or double-barrelled bias (uses Gemini when configured, with local heuristic fallback) |
| `POST` | `/api/synthesize` | Synthesises participant transcripts into themes and recommendations (uses Gemini when configured, with local fallback) |
| `POST` | `/api/stripe/webhook` | Receives Stripe billing webhooks with optional HMAC-SHA256 `Stripe-Signature` verification |

## Environment Variables

Configure these in your Coolify service settings (or local `.env`):

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `3001` | Port the HTTP server listens on |
| `GEMINI_API_KEY` | No | *(empty)* | Google Gemini API key for live bias-audit and synthesis |
| `STRIPE_SECRET_KEY` | No | *(empty)* | Stripe secret key for billing operations |
| `STRIPE_WEBHOOK_SECRET` | No | *(empty)* | Stripe webhook signing secret (`whsec_...`) for signature verification |
| `ALLOWED_ORIGIN` | No | `*` | CORS `Access-Control-Allow-Origin` header value |

## Running Locally

Requires Node.js 22.6+ (native TypeScript type-stripping):

```bash
node --experimental-strip-types api/server.ts
```

Or on Node.js 23.6+:

```bash
node api/server.ts
```

## Deploying on Coolify

1. Create a new **Application** in Coolify pointing to this repository.
2. Set the **Start Command** to `node api/server.ts` (using a Node 22/23 Nixpacks or Docker image).
3. Configure `PORT`, `GEMINI_API_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and `ALLOWED_ORIGIN`.
4. Set the Coolify **Health Check Path** to `/health`.
