# client-intake-bot

A lightweight, config-driven Node.js + Express starter for Ugandan service businesses (clinics, law/audit firms, driving schools, garages, real estate brokers) to handle WhatsApp client intake, deterministic slot booking, and owner notifications on the WhatsApp Cloud API (**Graph API v27.0**).

## Project Structure

- `clients/demo_clinic.json` — Business configuration (`business_name`, `currency: "UGX"`, `services`, `working_hours`, `available_slots`, `owner_phone`)
- `src/whatsapp.js` — WhatsApp Cloud API v27.0 text sender (automatically logs `DRY-RUN` output when `WA_ACCESS_TOKEN` is unset)
- `src/llmRouter.js` — Multi-provider strict JSON intake parser (`Gemini 3.5 Flash-Lite` → `Groq openai/gpt-oss-20b` → `OpenRouter openrouter/free`; returns `null` if all fail or hit `429`)
- `src/store.js` — JSON-backed bookings store saving to `data/bookings.json` with slot availability checks, creation, cancellation, and rescheduling
- `src/server.js` — Express server with webhook verification, message-ID deduplication, zero-token deterministic menu routing (`hi`/`hello`/`menu`/`1`/`2`/`3`), LLM fallback intake, `GET /bookings`, and `POST /test-intake`

## Quick Start

1. Copy `.env.example` to `.env` and fill in any API keys you want to use:
   ```bash
   cp .env.example .env
   ```
   Leave `WA_ACCESS_TOKEN` blank to run safely in `DRY-RUN` console mode.

2. Install dependencies and start the server:
   ```bash
   npm install
   npm start
   ```

## Test Locally with `curl`

### 1. Deterministic menu (`0` LLM tokens)

```bash
curl -s -X POST http://localhost:3000/test-intake \
  -H "Content-Type: application/json" \
  -d '{"from":"+256700111222","message":"hi"}'
```

View services & fees in UGX:

```bash
curl -s -X POST http://localhost:3000/test-intake \
  -H "Content-Type: application/json" \
  -d '{"from":"+256700111222","message":"1"}'
```

View open appointment slots:

```bash
curl -s -X POST http://localhost:3000/test-intake \
  -H "Content-Type: application/json" \
  -d '{"from":"+256700111222","message":"2"}'
```

### 2. Free-form booking request (LLM fallback parser + deterministic slot check)

```bash
curl -s -X POST http://localhost:3000/test-intake \
  -H "Content-Type: application/json" \
  -d '{"from":"+256700111222","client_name":"Amina Nakato","message":"I need a dental checkup tomorrow at 10am"}'
```

Or book directly without LLM tokens:

```bash
curl -s -X POST http://localhost:3000/test-intake \
  -H "Content-Type: application/json" \
  -d '{"from":"+256700111222","client_name":"Amina Nakato","message":"book dental_checkup 2026-12-23 10:00"}'
```

### 3. Inspect all scheduled bookings

```bash
curl -s http://localhost:3000/bookings
```

Or open `http://localhost:3000/bookings` in your browser.
