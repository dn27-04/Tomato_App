# Tomato: Food Delivery with Live Rider Dispatch

A full-stack food delivery web app with four roles: **Customer, Restaurant, Rider and Admin**. A customer orders and pays, the restaurant prepares the food, the system offers the order to the nearest free rider, and the customer tracks it live on a map.

## Tech stack

| Part | Technology | Why it is used |
|---|---|---|
| Frontend | React, Vite, Tailwind CSS, Leaflet | Role-based screens and maps |
| Backend | Node.js, Express | REST API |
| Database | MongoDB (Mongoose) | Stores data; geo index finds nearby riders |
| Queue | Redis, BullMQ | Runs rider dispatch in the background |
| Real time | Socket.IO | Pushes order and location updates |
| Security | JWT, bcrypt, Zod, HMAC | Login, password hashing, input checks, webhook verification |
| AI | Google Gemini (optional) | Customer support and delay classification, with a rule-based fallback |

## Architecture

```mermaid
flowchart LR
  UI[React app] <-->|REST and Socket.IO| API[Express API]
  API <--> DB[(MongoDB)]
  API -->|adds job| R[(Redis)]
  R --> W[Dispatch worker]
  W <--> DB
  W -->|publishes events| R
  R -->|events| API
```

## Order flow

`PLACED → ACCEPTED → READY → PICKED_UP → DELIVERED` (cancellation is allowed only before pickup)

1. The customer places an order.
2. A signed payment webhook marks it paid and `ACCEPTED`.
3. The restaurant marks it `READY`, which adds a dispatch job to the queue.
4. The worker offers it to the nearest eligible rider. The offer expires after 30 seconds, then the next rider is tried.
5. The rider accepts, picks up and delivers.

## Key engineering problems solved

| Problem | Solution |
|---|---|
| Two riders accept the same order | The order is updated only if it still has no rider |
| A rider takes too many orders | Capacity is reserved with an atomic conditional increment |
| The same order is placed twice | Unique idempotency key per customer |
| The same payment webhook arrives twice | Unique event ID; repeats are ignored |
| A fake payment request | HMAC-SHA256 signature and timestamp check |
| Slow rider search blocking requests | Dispatch runs in a separate worker |
| No rider available | Retries with increasing delay, up to a limit |

## Run locally

Requirements: Node.js 20+ and Redis (on Windows, Memurai or a Redis Cloud `REDIS_URL`).

```bash
npm run install:all
cp backend/.env.example backend/.env    # Windows: copy backend\.env.example backend\.env
npm run seed:admin
npm run seed:demo
npm run dev
```

- App: http://localhost:3000
- API docs: http://localhost:5000/docs

Demo logins (local only): `customer@tomato.com` / `Customer@12345`, `restaurant@tomato.com` / `Restaurant@12345`, `rider@tomato.com` / `Rider@12345`.

## Testing

```bash
npm test
```

The backend has 23 tests in 5 suites covering authentication, orders, payments, dispatch and support.

## Project structure

```
backend/
  routes/ controllers/ services/   API layers
  models/                          database schemas
  queues/ workers/                 background dispatch
  sockets/                         live tracking
  tests/
frontend/src/
  pages/ components/ context/ services/
```

More detail: [ARCHITECTURE.md](./ARCHITECTURE.md)

## Limitations and future work

- Payments are simulated; no real payment gateway is connected.
- Arrival time is estimated from straight-line distance, not road routes.
- There are no SMS, email or push notifications.
- Next steps: a real payment gateway, road-based routing and notifications.