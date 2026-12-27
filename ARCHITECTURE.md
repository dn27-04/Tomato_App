# Tomato Architecture

This document explains how the Tomato food delivery platform is put together, why the main correctness rules hold under concurrency, and where the boundaries are.

## 1. Goals and principles

- **One backend source of truth.** Order status, payment status, rider assignment, capacity and ETA come from the API and MongoDB. The browser never decides that an order is paid, assigned or delivered.
- **Dispatch never runs inside HTTP.** Marking an order `READY` only enqueues a job. A separate BullMQ worker selects riders, creates offers and schedules expiry.
- **Correctness is enforced in the database.** Conditional updates, atomic increments and unique partial indexes protect one-order-one-rider, rider capacity, one open offer per order and offer expiry.
- **Honest AI.** Gemini is the only AI provider. It receives only verified tool data, never other customers' records or direct personal identifiers. When no key is configured, the server answers with a deterministic fallback and labels the source truthfully.
- **Role-scoped APIs.** Every protected route checks the authenticated user's role and ownership before returning or changing data.
- **One shared configuration.** API and worker read the same environment variables for MongoDB, Redis, webhook secret, dispatch policy and Gemini.

## 2. Runtime topology

```text
                    ┌─────────────────────────────────────────────┐
                    │              Browser (React SPA)            │
                    │  Customer · Restaurant · Rider · Admin      │
                    │  Axios (cookies) · Socket.IO client          │
                    └───────────────┬─────────────────────────────┘
                                    │ HTTPS / WSS
                     ┌──────────────▼──────────────┐
                     │       Express API process    │
                     │  REST /api/* · /docs         │
                     │  JWT auth · Zod validation   │
                     │  Socket.IO server            │
                     └───┬───────────┬──────────┬───┘
                         │           │          │
                 reads/writes        │          │ Redis pub/sub bridge
                         │           │          │ (order/rider/restaurant/admin rooms)
              ┌──────────▼───┐   ┌───▼───────┐  │
              │   MongoDB    │   │   Redis   │◀─┘
              │  (Mongoose)  │   │  BullMQ   │
              └──────────▲───┘   └───▲───────┘
                         │           │ jobs: dispatch-order, expire-offer
                         │           │
                     ┌───┴───────────┴─────────────┐
                     │   Dispatch worker process   │
                     │  nearest-rider geo search   │
                     │  offers, expiry, retries    │
                     └──────────────────┬──────────┘
                                        │ publishes events to Redis
                                        ▼
                    Redis pub/sub ──▶ API Socket.IO ──▶ subscribed clients
```

- In local development, `scripts/dev.mjs` starts a **shared** local MongoDB and Redis first, then starts the API, worker and Vite as separate processes with the same `MONGO_URI` and `REDIS_URL`.
- In production, MongoDB (Atlas) and Redis are managed services. The API and worker are separate processes that can scale independently.

## 3. Backend structure

```text
backend/
├── app.js              createApp(): middleware, routes, Swagger, error handler
├── server.js           HTTP server, Socket.IO, realtime bridge, offline sweep, reconciliation
├── config/
│   ├── env.js          typed environment with production assertions
│   ├── db.js           Mongoose connection; local persistent memory MongoDB when MONGO_URI empty
│   └── redis.js        ioredis connection; local Redis helper when REDIS_URL empty
├── models/             User, Restaurant, Rider, Order, Payment, WebhookEvent, RiderOffer, DelayClassification
├── routes/             thin Express routers with auth, role, validation and rate-limit middleware
├── controllers/        HTTP handlers; parse request → call services → shape response
├── services/
│   ├── orderService.js       createOrder, transitionOrder, actor permission checks, side effects
│   ├── dispatchService.js    dispatchOrder, expireOffer, acceptOffer, rejectOffer, retry, reconciliation
│   ├── locationService.js    rider pings, freshness, sweep, nearby-rider geo query
│   ├── etaService.js         tracking snapshot, route, distance, ETA estimates
│   ├── paymentService.js     HMAC signing/verification, webhook handling, mock checkout
│   └── geminiService.js      support tools, Gemini calls, grounded fallback, delay classification
├── queues/dispatchQueue.js    BullMQ queue, job names, enqueue helpers
├── workers/dispatchWorker.js  worker factory + standalone process entry
├── sockets/trackingSocket.js  JWT handshake, role rooms, track:subscribe authorization
├── utils/              constants, order/offer views, geo, ETA math, realtime pub/sub, tokens
├── middleware/         auth, roles, Zod validation, error handler
├── docs/openapi.js     OpenAPI 3 document
├── scripts/            seedAdmin, seedDemo, localServices, loadSimulation
└── tests/              Jest suites + runner + helpers
```

Controllers stay thin. All state transitions and concurrency rules live in services and MongoDB atomic operations.

## 4. Data model

| Collection | Key fields | Purpose and indexes |
| --- | --- | --- |
| `users` | name, email (unique, lowercase), password hash, phone, role (`customer`, `restaurant`, `rider`, `admin`), isActive | Login and RBAC. Password hashed with bcryptjs and excluded from queries by default. |
| `restaurants` | ownerId, name, address, `location` (GeoJSON Point), cuisine, image, deliveryFee, prepTimeMinutes, isAvailable, rating, menu[] | Menu items embedded with name, price, category, image, isAvailable. Owner is unique per restaurant. |
| `riders` | userId, `currentLocation` (GeoJSON Point, 2dsphere), availability (`online`/`offline`), capacity, activeOrders, totalDeliveries, lastLocationUpdate, vehicle | Geo query and atomic capacity guard. A capacity update is rejected if `capacity < activeOrders`. |
| `orders` | customerId, restaurantId, riderId (nullable), items[], subtotal, deliveryFee, tax, total, currency, status, paymentStatus, deliveryAddress, `deliveryLocation` (GeoJSON Point), timeline[], dispatchStatus, dispatchAttempts, timestamps | Unique index on `{customerId, idempotencyKey}` makes order placement idempotent. Other indexes support customer, restaurant, rider and status queries plus a `2dsphere` index on `deliveryLocation`; a TTL index removes orders after five years. Conditional updates use status, riderId and paymentStatus. |
| `payments` | orderId, amount, currency, paymentStatus (`pending`/`paid`/`failed`/`refunded`), provider, webhookEventId, paidAt, refundedAt | One payment record per order. Updated only by verified webhook processing or refund on cancellation. |
| `webhookevents` | eventId (unique), type | Replay protection. Duplicate event IDs are acknowledged without side effects. |
| `ridheroffers` | riderId, orderId, status (`pending`/`accepted`/`rejected`/`expired`/`cancelled`), expiresAt, distanceKm, etaMinutes, attempt, expiryReason, respondedAt | Unique index on `{orderId, riderId}` means a rider is offered a given order at most once. A unique partial index on pending `orderId` allows at most one open offer per order. A TTL index removes offers seven days after `expiresAt`. A rider can hold pending offers for different orders at the same time, but capacity is enforced when accepting. |
| `delayclassifications` | orderId (one upserted row per order), reason, confidence, explanation, source, delayMinutes | Latest AI/fallback delay classification per order for the admin view. |

## 5. Order lifecycle and permissions

```text
PLACED ──▶ ACCEPTED ──▶ READY ──▶ PICKED_UP ──▶ DELIVERED
   │           │           │
   └───────────┴───────────┴──▶ CANCELLED
```

| Target | Who may perform it |
| --- | --- |
| `ACCEPTED` | Owning restaurant or admin; also applied automatically by a verified paid webhook on a `PLACED` order |
| `READY` | Owning restaurant or admin (order must be paid) |
| `PICKED_UP` | Rider assigned to the order, or admin |
| `DELIVERED` | Rider assigned to the order, or admin |
| `CANCELLED` | Customer or owning restaurant while `PLACED`/`ACCEPTED`; owning restaurant while `READY`; admin at any point before pickup. Never allowed after pickup or delivery. |

Every transition is an atomic `findOneAndUpdate` filtered on the previous status (and on `riderId` for pickup/deliver). This makes concurrent transitions safe: the second one gets `CONCURRENT_UPDATE` instead of applying an illegal move.

Side effects of transitions:

- **READY:** cancel any pending offers for the order, set `dispatchStatus = waiting`, enqueue a dispatch job. Dispatch selection is never done in the request.
- **DELIVERED:** decrement the assigned rider's `activeOrders` (floor 0) and increment `totalDeliveries`, then publish tracking/order/restaurant/admin updates.
- **CANCELLED:** cancel open offers, free the assigned rider's slot if any, mark a `paid` payment `refunded`, then publish updates.
- **Payment webhook paid:** set the order to `ACCEPTED`, store `acceptedAt`, record timeline entry, publish events. A second webhook for the same event or an already-paid order has no additional effect.

## 6. Dispatch engine

### Enqueue and work

- Queue name: `tomato-dispatch`.
- Job types: `dispatch-order` (`{orderId, attempt, reason}`) and `expire-offer` (`{offerId, orderId}`).
- `enqueueOfferExpiry` uses deterministic job id `expire-offer-<offerId>`; dispatch jobs use unique ids so the queue never deduplicates valid retries. Idempotency is enforced by MongoDB state, not by the queue.
- Worker concurrency defaults to 20 (`DISPATCH_WORKER_CONCURRENCY`). The worker embeds no HTTP server.
- API reconciliation every 15 seconds requeues READY waiting orders and recreates missing expiry jobs if Redis or the worker was interrupted.

### dispatchOrder(orderId, {attempt})

1. Load order. Skip if not `READY`, not `paid`, or already has a rider.
2. Expire stale pending offers for the order and notify those riders (`offer:expired`).
3. If an unexpired pending offer exists, return `already_offered`. This makes duplicate jobs harmless.
4. Load the restaurant and delivery locations.
5. Collect riders already offered this order (any status). Run a `$geoNear` query for riders within `DISPATCH_RADIUS_KM` who are online and fresh (last ping within `RIDER_SILENCE_SECONDS`). Filter out already-offered riders and riders with `activeOrders >= capacity`. Results are sorted by distance; the nearest eligible rider is chosen.
6. If nobody is eligible:
   - Increment attempts. If `attempt + 1 >= DISPATCH_MAX_ATTEMPTS`, set the order to `dispatchStatus: exhausted`, publish `dispatch_exhausted` to admins, and stop.
   - Otherwise set `dispatchStatus: waiting` and enqueue another job after an exponential delay: `min(base * 2^(attempt-1), max)` (`DISPATCH_RETRY_BASE_MS` = 2000 ms, `DISPATCH_RETRY_MAX_MS` = 30000 ms by default).
7. Create the offer with `expiresAt = now + OFFER_EXPIRY_SECONDS`. The unique partial index guarantees at most one open offer per order; a duplicate-key race resolves to `already_offered` or a short retry.
8. Confirm the order is still `READY`, paid and unassigned before publishing. Schedule the expiry job. Publish `offer:new` to the rider and `dispatch:update` to admins.

A manual admin retry calls `POST /api/admin/dispatch/:orderId/retry` with `{ "force": true }` to reset an exhausted order and queue a new job.

### acceptOffer({rider, offerId})

Acceptance touches three collections and must stay safe under concurrent requests:

1. Validate that the offer exists, belongs to this rider, is still `pending` and has not expired. If it has expired, mark it `expired`, queue the next dispatch and return `OFFER_EXPIRED`. If it is already `accepted` for this rider on this order, return idempotently (`alreadyAccepted: true`).
2. **Reserve capacity:** `Rider.findOneAndUpdate({ _id, availability: 'online', $expr: { $lt: ['$activeOrders', '$capacity'] } }, { $inc: { activeOrders: 1 } })`. Failure yields `RIDER_AT_CAPACITY` or `RIDER_OFFLINE`.
3. **Claim the order:** `Order.findOneAndUpdate({ _id, status: READY, paymentStatus: paid, $or: [{ riderId: null }, { riderId: { $exists: false } }] }, { $set: { riderId, assignedAt, dispatchStatus: 'assigned' }, $push: timeline })`. If the claim fails, decrement the reserved capacity and return `ORDER_ALREADY_ASSIGNED`, `ORDER_NOT_ASSIGNABLE`, or a suitable conflict.
4. **Accept the offer:** flip it from `pending` to `accepted` only if `expiresAt > now`. If this fails (for example the expiry job won the race), roll back the order claim to `riderId: null` and decrement the rider's `activeOrders`.
5. Publish tracking and dispatch updates and return the shaped order.

The combination of a conditional capacity increment, a conditional order claim and compensating rollbacks gives the three core guarantees:

- an order can never have two riders;
- a rider can never exceed capacity;
- an expired or already-accepted offer can never assign an order.

Rejecting an offer marks it `rejected` and immediately queues dispatch to the next eligible rider. The expiry job marks an overdue pending offer `expired`, publishes `offer:expired` to the rider and queues dispatch again.

### Rider presence

- Riders send `POST /api/riders/:id/location` every 5 seconds while online. The API stores the geo point, updates `lastLocationUpdate`, pushes location snapshots to active order rooms and notifies admins.
- The API process sweeps riders every `OFFLINE_SWEEP_INTERVAL_MS` (15s): online riders silent for more than `RIDER_SILENCE_SECONDS` (60s) are set to `offline` and admins are notified.
- Effective rider status for dashboards: `offline` if not online or stale; `busy` if online with active orders (including at capacity); `available` otherwise.
- A rider must have a fresh location before going online through the UI; the browser shares its position when the rider toggles online.

## 7. Payments and webhook security

`POST /api/payments/webhook` is authenticated by signature, not by JWT:

1. `express.json({ verify })` captures the exact raw bytes before JSON parsing.
2. The `X-Signature` header has the form `t=<unix-seconds>,v1=<hex hmac>`.
3. The server recomputes `HMAC-SHA256(WEBHOOK_SECRET, "<t>.<rawBody>")` and compares in constant time. A missing, malformed or wrong signature is rejected without changing state.
4. The timestamp must be within `WEBHOOK_TOLERANCE_SECONDS` (default 300s) to reject stale or far-future requests.
5. The event ID is inserted into `webhookevents` (unique). If it already exists, the webhook is acknowledged as a duplicate and no state change is repeated.
6. For `payment.succeeded`, the event `data.amount` and `data.currency` must match the stored order and payment. A mismatch is rejected.
7. The payment and webhook event are marked paid, and a `PLACED` order moves to `ACCEPTED`. `payment.failed` marks the payment failed while the order stays `PLACED`.

`POST /api/payments/mock-checkout` exists for the demo. It accepts only `{orderId}` from the authenticated customer, loads the trusted amount from the database, signs a real webhook payload **server-side** with `WEBHOOK_SECRET`, and runs the same webhook processing path. It returns the webhook result, not a direct order mutation.

`Payment` summary and records are exposed to admins; customers see only their own payments via `GET /api/payments/my`.

## 8. Real-time layer

Socket.IO runs inside the API process (`server.js`). The worker has no Socket.IO server; it publishes events to Redis channels, and the API's realtime bridge forwards them to rooms.

- **Authentication:** the Socket.IO handshake reads the same httpOnly cookie (or auth token) and verifies the JWT. Unauthenticated sockets are rejected.
- **Automatic rooms:** after connection, a restaurant owner joins `restaurant:{restaurantId}`, a rider joins `rider:{riderId}`, and an admin joins `admin:dispatch`. Riders and admins may also emit `rider:subscribe` / `admin:subscribe`, which re-checks their role. Customers do not join a personal room automatically.
- **Order tracking rooms:** `track:subscribe` with `{orderId}` is allowed only if the user is the order's customer, the owning restaurant's owner, the assigned rider, or an admin. The server then joins `order:{orderId}` and emits a `tracking:snapshot`. Customers join order rooms only through this authorised subscription.
- **Events:** `offer:new`, `offer:expired`, `order:update`, `rider:location`, `tracking:snapshot`, `restaurant:order`, `dispatch:update`, `ai:update` (see `utils/realtime.js` and the publishing services).
- **Fallback:** dashboards also poll or refresh on a timer as a backup if a socket event is missed.

## 9. Tracking, routes and ETA

`buildTrackingSnapshot(orderId)` (in `services/etaService.js`) produces the data used by REST `/api/orders/:id/track`, Socket.IO `tracking:snapshot` events and the customer tracking page:

- order and restaurant summary, restaurant location, delivery location;
- assigned rider summary, rider location and last ping time;
- route points for the remaining leg — rider → restaurant for `READY`, restaurant → customer when not picked up, rider → customer after pickup;
- remaining straight-line distance and ETA in minutes;
- milestone timeline and progress percent;
- `etaIsEstimate` and an explanatory `etaNote`.

ETA math is deliberately simple and transparent: straight-line distance at `AVERAGE_RIDER_SPEED_KMH` (22 km/h default), plus restaurant preparation allowance when the order is not yet ready, plus a small fixed buffer. The UI always labels it as an estimate.

The map uses React Leaflet with OpenStreetMap tiles (no API key). Markers show restaurants, available/busy/offline riders and active deliveries; routes are drawn as polylines.

## 10. Gemini AI: support and delay classification

Both AI features live in `services/geminiService.js`. The model name comes from `GEMINI_MODEL` (default `gemini-2.5-flash`). There is no alternate provider.

### Customer support (`POST /api/support/ask`)

1. The controller passes the authenticated customer's ID, the question and an optional `orderId`.
2. **Tools first:** the service loads only orders owned by that customer. If `orderId` is provided but belongs to someone else, it is rejected/handled as not found for that customer. For the selected order (or the latest active order), it gathers status, payment state, restaurant, assigned rider, rider location freshness, timeline, dispatch status and ETA estimate. It also gathers the customer's recent orders.
3. If Gemini is configured, the model receives a system prompt that forbids inventing facts and requires it to answer only from the supplied tool data. If the model call fails, the service falls back to a deterministic tool summary.
4. If no key is configured, the deterministic summary is returned directly.
5. Every response carries the real `source` (`gemini`, `gemini-mock` in tests, or `tool-fallback`), the grounded facts/meta and notices so the UI can label fallback answers honestly.

### Delay classification (`POST /api/admin/ai/classify`, `GET /api/admin/ai/operations`)

- Candidate orders: active (`ACCEPTED`, `READY`, `PICKED_UP`) orders past their estimated delivery time, orders delivered late in the last 24 hours, and `PLACED` orders older than 2 minutes.
- For each order the service builds operational features: status, timestamps, payment delay, prep duration, assignment wait, pickup wait, ride duration, expected ride time, expired/rejected/total offers, dispatch retries and dispatch status, whether a rider is assigned, rider location freshness, and delay minutes.
- Gemini receives only these features and must return JSON with a reason from the fixed list, a confidence between 0 and 1, and a one-sentence explanation. Unknown labels fall back to the deterministic classifier for that order.
- Deterministic rules use the same features (for example long kitchen prep time → `Restaurant preparation delay`, offers expiring or no rider/retries → `Rider unavailable`, long pickup wait → `Rider unavailable`, long ride time → `Traffic delay`, stale rider location → `Location issue`, long payment delay → `Payment delay`, otherwise `Other`).
- Results are upserted into `delayclassifications` with their real source: `gemini`, `gemini-mock` (test-only mock generator), or `fallback`.
- The admin UI shows a clear configured / fallback-mode banner and never presents fallback results as Gemini output.
- Classification is advisory and never changes orders, payments, dispatch or riders.

## 11. Frontend architecture

- **Entry:** `main.jsx` mounts `BrowserRouter` with providers in this order: `ThemeProvider` → `ToastProvider` → `AuthProvider` → `TrackingProvider` → `CartProvider` → `App`.
- **Routing:** `App.jsx` defines public routes (`/`, `/login`, `/register`, `/admin/login`) and a protected shell (`ProtectedRoute` → `DashboardLayout`) containing `/profile` and role-scoped route groups guarded by `RoleBasedRoute`. Unknown routes render a 404 page. `/dashboard` redirects each signed-in role to its workspace home.
- **Auth:** `AuthProvider` bootstraps from `GET /api/auth/me`; a 401 means signed out. Axios sends cookies with `withCredentials`. A 401 with `TOKEN_EXPIRED`, `INVALID_TOKEN` or `UNAUTHORIZED` dispatches `tomato:session-expired`, clears the session and shows a toast. The bootstrap effect is StrictMode-safe: each run owns an `active` flag, so the dev double-mount still settles `loading`.
- **Sockets:** `TrackingContext` opens a Socket.IO connection after login, joins the role rooms and provides `subscribeToOrder(orderId, onUpdate)` for the tracking page. `DashboardLayout` includes `RiderLocationAgent`, which sends a browser location ping every 5 seconds while the signed-in rider's profile says `online`, and broadcasts `tomato:rider-location` / `tomato:rider-location-error` window events that the rider pages listen to.
- **Cart:** stored in `localStorage` under `tomato-cart-v1`; adding an item from another restaurant replaces the cart. Totals: subtotal, restaurant delivery fee, 5% tax, total.
- **Services:** thin Axios wrappers in `src/services/` normalise errors to `{ message, code, status, details }`.
- **Pages by role:**
  - Public: landing, login (customer/restaurant/rider tabs), register, admin login.
  - Customer: dashboard, restaurants, food menu, cart, checkout with map pin picker and stable `Idempotency-Key`, order confirmation with mock payment, my orders, tracking list/live view, payment history, AI support.
  - Restaurant: dashboard (live new-order alerts, charts), orders (accept/READY/cancel, delivery status modal), menu management, history, analytics.
  - Rider: dashboard (online toggle with geolocation, live offers), offers (server-synced 30s countdown, accept/reject), active delivery (multi-order route, pickup/deliver), history.
  - Admin: overview, live dispatch, orders, customers, restaurants, riders, payments, AI operations, analytics, settings.
  - Shared: profile with personal details, password change and role-specific restaurant fields.
- **UI system:** Tailwind CSS with CSS variables for light/dark themes; brand red `#E53935`, dark red `#C62828`, navy `#172033`, success `#16A34A`, warning `#F59E0B`. Recharts renders analytics; Lucide supplies icons; toasts come from `ToastProvider`.
- **Dev proxy:** Vite runs on `0.0.0.0:3000` and proxies `/api`, `/docs`, `/socket.io` to the API on `http://localhost:5000`. Extra preview hostnames are supplied per process through `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS` (or `VITE_ALLOWED_HOSTS`), read by `vite.config.js` as an explicit allow-list. Wildcards are not used.

## 12. Local development runtime

- `scripts/dev.mjs` starts `backend/scripts/localServices.js` first. That helper:
  - connects to MongoDB, starting a persistent standalone `mongodb-memory-server` under `.data/mongo` when `MONGO_URI` is empty;
  - resolves Redis, starting `.local/bin/redis-server` (or a system binary) on `127.0.0.1:6379` with AOF under `.data/redis` when `REDIS_URL` is empty and no local Redis is reachable;
  - prints a single ready line containing both URLs and stays alive.
- The launcher waits for both services, then starts the API, worker and Vite with those URLs in the environment. This prevents the API and worker from racing to open the same local MongoDB data directory.
- Each child runs in its own process group so stopping `npm run dev` reliably stops Vite, the API, the worker and the local MongoDB instance.
- `seedAdmin.js` and `seedDemo.js` connect through the same config helpers; when MongoDB is not running they start and stop their own local instance. `seedDemo.js` creates 5 customers, 4 restaurants, 6 riders and 121 historical orders, then runs the delay classification pipeline once.

## 13. Testing and load simulation

### Automated tests (`npm test`)

`backend/tests/runTests.js` starts a disposable `redis-server` on a free port and runs Jest serially with `NODE_ENV=test`, a test JWT secret, the webhook secret and short dispatch retry timings. Each suite creates its own `mongodb-memory-server` and uses Supertest against the real Express app; dispatch tests start a real BullMQ worker. The five suites cover auth, orders, payments, dispatch and support (23 tests in total).

### Load simulation (`npm run test:load`)

`backend/scripts/loadSimulation.js` is a self-contained harness:

1. Starts disposable MongoDB and Redis on free ports, the real Express app on an ephemeral HTTP port and an in-process BullMQ worker.
2. Creates actors through `POST /api/eval/actors` (default 100 riders, 10 restaurants, 30 customers, capacity 3).
3. Spawns one async client loop per rider that pings location every 5 seconds, polls offers, accepts (every 7th accepted offer is sent twice concurrently), marks `PICKED_UP` and `DELIVERED`.
4. Produces 300 orders spread over a nominal 120-second window. Each order is placed with an `Idempotency-Key`, paid through a properly signed webhook, then marked `READY` by the restaurant.
5. Drains until no active orders remain (or only exhausted orders remain), then stops the clients.
6. Queries MongoDB and checks the invariants listed in the README; a 1-second monitor also samples `activeOrders > capacity`.

**Full default run result (in this workspace):** 300 placed, 300 paid, 300 READY, 300 delivered; 300 offers accepted; 40 concurrent duplicate accept pairs each resulted in one acceptance and one `ORDER_ALREADY_ASSIGNED`; 39,874 offer polls and 2,805 pings with zero errors; max observed active orders per rider was 2 of capacity 3; all 11 invariants held; exit code 0. The producer finished in 148.2s (nominal 120s) and total elapsed time was 149.3s, giving 2.01 orders/second end to end on one shared CPU. This is a single-machine, in-process simulation, not an external soak test.

## 14. Security

- Passwords are hashed with bcryptjs and never returned by queries.
- JWTs are stored in httpOnly cookies (or sent as Bearer tokens by API clients); the frontend never reads the token.
- Admin credentials come only from backend environment variables. The admin password is never shipped to or displayed by the frontend.
- Role and ownership checks run on every protected route. Socket rooms and tracking subscriptions repeat ownership checks.
- Zod validates request bodies and query parameters; errors use a uniform `{ success: false, message, error: { code } }` shape.
- Helmet headers, CORS restricted to `FRONTEND_URL` (plus local origins in development), and rate limits on login/register and support endpoints.
- Payment webhooks use constant-time HMAC comparison over raw bytes, timestamp tolerance, unique event IDs and amount/currency matching.
- Evaluation actor creation is disabled unless `ENABLE_EVAL_ACTORS=true`; production configuration asserts it is off and that required secrets are present.
- Admin settings expose only whether the webhook secret and Gemini key are configured, never their values.

## 15. Production deployment and scaling

`render.yaml` provisions:

- `tomato-api` — web service from `backend/`, health check `/api/health`, `npm start`.
- `tomato-worker` — background worker from `backend/`, `npm run worker`.

Both services need `MONGO_URI` and `REDIS_URL`. The API additionally needs `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (used once for seeding), `WEBHOOK_SECRET`, `FRONTEND_URL`, and optionally `GEMINI_API_KEY`. The blueprint enforces `NODE_ENV=production` and `ENABLE_EVAL_ACTORS=false`. The frontend is a static Vercel deployment from `frontend/` with `VITE_API_URL` pointing at the API origin; `frontend/vercel.json` rewrites routes to `index.html`.

Scaling notes:

- The API is stateless apart from Socket.IO connections; run multiple API instances behind a load balancer and enable a Socket.IO Redis adapter if clients must reach any instance. Events already fan out through Redis pub/sub to the API's bridge.
- The worker can be scaled by increasing `DISPATCH_WORKER_CONCURRENCY` or running multiple worker processes; correctness comes from MongoDB conditional updates and unique indexes, not from a single worker.
- MongoDB should have the `2dsphere` indexes on rider and restaurant locations, the unique indexes on orders (`customerId + idempotencyKey`) and offers (`orderId + riderId`, plus one pending offer per order); Mongoose creates them on startup in non-production and `syncIndexes` is used in tests/load runs. Create them explicitly in production migrations if auto-index is disabled.
- Reconciliation and offline sweeps run inside the API process on timers (15s). With multiple API instances, these are idempotent and safe to run concurrently.
- Redis persistence is not required for correctness of active HTTP orders, but losing Redis delays dispatch until reconciliation requeues READY waiting orders; offer expiry jobs are also recreated by reconciliation.

## 16. Deliberate limitations

- **Live Gemini was not verified here.** The environment had no `GEMINI_API_KEY`; the fallback path ran instead and was labelled as such. The Gemini HTTP path needs to be exercised with a real key before relying on it.
- **Local MongoDB is an in-memory-server binary with persisted files.** It is convenient for development and tests, not a production database.
- **Mock payments only.** There is no real payment gateway integration or payout handling.
- **No email, SMS or push notification channel.** Updates are delivered in-app and by Socket.IO.
- **ETA is a straight-line estimate.** Real road routing/traffic would require a routing provider, which is out of scope.
- **Load numbers are from one machine.** The measured 2.01 orders/second reflects this container with producer, API, worker, MongoDB and Redis sharing CPU; it is not a capacity claim for a deployed cluster.
