# AgriSense — Testing

This document describes the test strategy, how to run every suite, the actual
recorded results, the load-test findings, and the responsive verification.

Summary: **73 automated tests** — 46 backend e2e (Jest + Supertest, real
NestJS app, dedicated MySQL database) and 27 frontend unit tests (Vitest +
jsdom via the Angular CLI unit-test builder) — plus a 20 s load test against
the batch telemetry ingestion endpoint and responsive screenshots at
360 / 768 / 1280 px.

---

## 1. Strategy

| Layer | Runner | Scope |
|---|---|---|
| Backend e2e | Jest 30 + Supertest; boots the real `AppModule` against `agrisense_test` | auth, RBAC, tenant isolation, telemetry/alerts, incidents, security |
| Frontend unit | `ng test` (Angular unit-test builder → Vitest 4 + jsdom) | helpers, AuthService, auth interceptor, route guards, RealtimeService |
| Load test | autocannon 8 | `POST /api/v1/telemetry/batch` ingestion path |
| Responsive / visual | browser, DevTools device toolbar | 360 / 768 / 1280 px layouts |

No mocks on the backend: every e2e suite imports `AppModule` and exercises the
real controllers, services, guards and MySQL schema. Suites run with
`maxWorkers: 1` (`--runInBand` equivalent) because they share one database and
truncate tables in `beforeAll`/`afterAll`.

---

## 2. Prerequisites

- Node 24.x (Jest runs with `--experimental-vm-modules`; required because
  `@nestjs/*` v12 ships as ESM).
- MySQL 8.4 running (Docker), with a dedicated test database and grant:

  ```sql
  CREATE DATABASE IF NOT EXISTS agrisense_test
    CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  GRANT ALL PRIVILEGES ON agrisense_test.* TO 'agrisense'@'%';
  FLUSH PRIVILEGES;
  ```

  The helper in `backend/test/helpers.ts` (`ensureTestDb`) also creates the
  database on first run (mysql2 connection with `allowPublicKeyRetrieval: true`).
- `backend/.env` (or repo-root `.env`) with `MYSQL_*` and `JWT_ACCESS_SECRET`.
- Frontend dependencies installed (`npm ci` in `frontend/`).

The test database is separate from the demo database (`agrisense`); tests never
touch the seeded demo data.

---

## 3. Commands

### Backend e2e

```bash
cd backend
npm run test:e2e
```

`package.json`:

```json
"test:e2e": "node --experimental-vm-modules ./node_modules/jest/bin/jest.js --config ./test/jest-e2e.json"
```

Run a single file:

```bash
npm run test:e2e -- test/auth.e2e-spec.ts
```

Config: `backend/test/jest-e2e.json` (`ts-jest`, `testTimeout: 30000`,
`maxWorkers: 1`).

### Frontend unit

```bash
cd frontend
npx ng test --watch=false
```

Config: the `test` target in `angular.json` (`@angular/build:unit-test`), using
the `vitest` + `jsdom` devDependencies.

### Load test

```bash
cd backend
npm install -D autocannon          # once
npm run loadtest                   # backend + MySQL must be running, seed applied
```

`scripts/loadtest.mjs` logs in as `manager@alpha.test`, loads the active
devices, pre-generates 200 distinct batch payloads (20 readings each, distinct
device × timestamp, values in normal ranges so no alert storm), runs one manual
probe request, then runs autocannon for 20 s at 10 connections with the payload
array. It prints a single JSON summary.

Tunables: `LOAD_CONNECTIONS`, `LOAD_DURATION`, `LOAD_BATCH`, `LOAD_PAYLOADS`,
`API_URL`, `LOAD_EMAIL`, `LOAD_PASSWORD`.

After a load run, reseed to clear the inserted readings:

```bash
npm run seed
```

### Evidence capture (PowerShell)

```powershell
cd backend
npm run test:e2e *> ..\docs\evidence\test-e2e.txt
npm run loadtest 2>$null | Out-File -Encoding utf8 ..\docs\evidence\loadtest.txt
cd ..\frontend
npx ng test --watch=false *> ..\docs\evidence\frontend-test.txt
```

---

## 4. Automated tests — 73 total (46 backend e2e + 27 frontend unit)

### 4.1 Backend e2e (46)

| File | Tests | Covers |
|---|---|---|
| `test/auth.e2e-spec.ts` | 7 | valid login returns tokens (`accessToken`, `refreshToken`, `expiresIn`); wrong password → 401; unknown email → 401; `GET /auth/me` → 401 without token; `GET /auth/me` returns the authenticated user (email, role, organizationId); refresh rotation (new pair returned, old refresh token then rejected 401); logout revokes the refresh token (subsequent refresh 401) |
| `test/rbac.e2e-spec.ts` | 11 | operator cannot create rule (403); manager can create (201); manager cannot delete rule (403); admin can delete a rule with no alerts (200, `{deleted:true}`); manager can toggle a rule (enabled flips); operator cannot toggle (403); audit-logs → 403 for operator and manager, 200 for admin; `GET /users` → 403 for operator, 200 for manager with **no `passwordHash`** in any row |
| `test/tenant-isolation.e2e-spec.ts` | 6 | beta admin: `GET /zones/:alpha` → 404; `PATCH /zones/:alpha` → 404; `GET /devices/:alpha` → 404; `GET /rules/:alpha` → 404; `GET /devices` returns only beta rows (checks `organizationId`); `POST /rules` scoped to an alpha zone → 404 |
| `test/telemetry-alerts.e2e-spec.ts` | 11 | accepts a valid reading (`accepted:true, duplicate:false`); future timestamp → 400; out-of-range value → 400; duplicate `(deviceId, recordedAt)` → second call `duplicate:true`, one row in DB; **abnormal reading with millisecond timestamp → alert created** (guards the datetime precision fix); repeated triggers reuse the single ACTIVE alert (dedup); cooldown blocks immediate re-trigger after resolve and allows after cooldown (guards the UTC timezone fix); BELOW without threshold → 400; MISSING without `windowSeconds` → 400; DELETE rule that has alerts → 409; batch ingest 5/5 accepted, 0 rejected |
| `test/incidents.e2e-spec.ts` | 8 | WARNING alert auto-creates an incident (OPEN, linked `alert_id`); acknowledge → ACKNOWLEDGED, `acknowledgedBy` set, event logged; assign → `assignedTo` set, ASSIGNED event logged; operator cannot assign (403); resolve → RESOLVED, note stored, **linked alert resolved**; resolved incident rejects acknowledge (409); events endpoint returns chronological timeline (≥3 events); `GET /incidents/:id` returns detail with `alert`, `zone`, `device`, `events` |
| `test/security.e2e-spec.ts` | 3 | `GET /incidents/:id` does **not** leak `passwordHash` in `events[].user`; unauthenticated `GET /farms` → 401; malformed JWT → 401 |

### 4.2 Frontend unit (27)

Specs live under `src/app/core/tests/` (plus `src/app/app.spec.ts`).

| File | Tests | Covers |
|---|---|---|
| `src/app/app.spec.ts` | 2 | root component creates; renders a `<router-outlet>` |
| `src/app/core/tests/format.spec.ts` | 5 | `timeAgo`: "just now" for recent, minutes/hours/days buckets, em dash for null/undefined; `formatDateTime`: em dash vs formatted string; `formatNumber`: maxDecimals |
| `src/app/core/tests/auth.service.spec.ts` | 5 | `login` stores tokens + loads `/auth/me` (role computed signals: admin, manager, operator); `refresh` posts stored refresh token and stores the new pair; `logout` revokes token, clears storage, navigates to `/login` |
| `src/app/core/tests/auth.interceptor.spec.ts` | 4 | attaches `Bearer` to API requests; does not attach to `/auth/login` or `/auth/refresh`; on 401 refreshes and retries the original request with the new token; when refresh fails → logout + clear storage + navigate `/login` |
| `src/app/core/tests/auth.guard.spec.ts` | 7 | `authGuard`: allow with token+user, redirect `/login` without token, lazy `loadMe` when token present but user null (emits `true`), `loadMe` failure redirects (emits `false`); `adminGuard`: allow admin, redirect non-admin to `/dashboard`, redirect unauthenticated to `/login` |
| `src/app/core/tests/realtime.service.spec.ts` | 4 | `connect()` opens `EventSource` at `/events?token=<accessToken>`; dispatches handlers by event type; ignores events with no handler; `disconnect()` closes the EventSource and sets `connected` false |

---

## 5. Recorded results

### 5.1 Backend e2e

```
Test Suites: 6 passed, 6 total
Tests:       46 passed, 46 total
Time:        ~42 s
```

Command: `npm run test:e2e` from `backend/`.
Full output: `docs/evidence/test-e2e.txt`.

### 5.2 Frontend unit

```
 Test Files  6 passed (6)
      Tests  27 passed (27)
   Start at  12:02:56
   Duration  3.95s (transform 476ms, setup 5.70s, import 1.04s, tests 344ms, environment 13.68s)
```

Command: `npx ng test --watch=false` from `frontend/`.
Full output: `docs/evidence/frontend-test.txt`.

### 5.3 Coverage

Not collected in this run. To produce it:

```bash
cd backend && npm run test:e2e -- --coverage
cd frontend && npx ng test --watch=false --coverage
```

(Backend coverage output directory and collection patterns are the ts-jest
defaults; frontend uses the Angular builder's `coverage` option.)

---

## 6. Bugs the suite caught (and the fixes)

These are real defects that were found while bringing the suite up — kept here
because they document *why* the tests exist and what they guard against.

1. **Millisecond timestamps vs `datetime` (fsp 0)**
   - Symptom: `telemetry-alerts.e2e-spec.ts` — an abnormal reading with a
     `...123Z` timestamp produced **0 alerts**; duplicates were not detected
     (`COUNT(*)` returned 0 for the same timestamp).
   - Cause: `telemetry_readings.recorded_at` is `datetime` (second precision).
     MySQL stored the rounded second, but `TelemetryService.ingestOne` re-fetched
     with the original millisecond `Date` → lookup missed → `evaluateReading`
     never ran.
   - Fix: `recordedAt.setMilliseconds(0)` before insert + lookup in `ingestOne`.
   - Guard: `triggers an alert on an abnormal reading with millisecond timestamp`,
     `deduplicates a repeated (deviceId, recordedAt)`.
   - Documented in `DATABASE.md` (precision + unique `(device_id, recorded_at)`).

2. **Timezone mismatch on `datetime` round-trips (local vs UTC)**
   - Symptom: `cooldown prevents immediate re-trigger after resolve` — after
     resolving an alert, the next trigger never fired (expected 2 alerts, got 1).
     The API JSON showed `resolvedAt` exactly +1 h ahead of the real time.
   - Cause: Node in UTC+1 wrote `Date` as local-time components; MySQL read
     them back as UTC. `now − resolvedAt` was negative → cooldown check passed
     forever.
   - Fix: `timezone: 'Z'` in the TypeORM connection config (`app.module.ts`
     `forRootAsync` and `data-source.ts`), so application-set timestamps and
     MySQL `CURRENT_TIMESTAMP` defaults agree in UTC.
   - Guard: the cooldown test; requires a reseed of the demo DB after the change.
   - Documented in `DATABASE.md`.

3. **`passwordHash` leaked through incident relations**
   - Symptom: `security.e2e-spec.ts` — `GET /incidents/:id` returned
     `events[].user.passwordHash` (argon2 hash visible in the response).
   - Cause: `relations: { user: true }` returns the full `User` entity; no
     serializer interception.
   - Fix: `@Exclude()` on `User.passwordHash` + `ClassSerializerInterceptor`
     registered as `APP_INTERCEPTOR` in `AppModule` (applies to prod and test
     app alike).
   - Guard: `GET /incidents/:id does not leak passwordHash in events[].user`;
     also asserted for `/users` rows in `rbac.e2e-spec.ts`.
   - Documented in `SECURITY.md`.

4. **MySQL reserved words in test fixture SQL**
   - `condition` and `last_value` are MySQL 8 keywords; the entity/migration
     already quotes them with backticks, but the hand-written test fixture SQL
     did not. Fixed by backticking in `helpers.ts` (`seedRule`) and in the
     alert-lookup query. Not a product bug — included so the fixture stays
     consistent with the schema.

---

## 7. Load test

**Workload.** 10 concurrent connections, 20 s, `POST /api/v1/telemetry/batch`
with 20 readings per request. 200 distinct payloads pre-generated (unique
device × timestamp per reading, values in normal ranges so the run does not
generate alert storms), rotated across the run. Authenticated as
`manager@alpha.test`; the tenant-scoped device list resolves to the 20 Alpha
devices (Beta's 10 are not visible — confirms tenant scoping under load).

**Environment.** Windows 11, Node 24.11.1, NestJS single process on
`localhost:3000`, MySQL 8.4 in Docker on the same machine, no other traffic.

**Pre-run probe.** One manual `POST /api/v1/telemetry/batch`:

```
Probe: status=200 body={"total":20,"accepted":20,"duplicates":0,"rejected":0,...}
```

**Results** (`docs/evidence/loadtest.txt`):

| Metric | Value |
|---|---|
| Duration | 20.26 s |
| Requests total | 280 |
| Throughput (requests) | 14 req/s avg, 20 req/s max |
| Throughput (readings) | 280 readings/s avg |
| Latency p50 / p99 / max | 688 ms / 913 ms / 925 ms |
| Approx. per-reading cost | ~34 ms (688 ms ÷ 20) |
| Errors / timeouts / non-2xx | 0 / 0 / 0 |
| Throughput bytes | 42,683 B/s avg |

Raw JSON summary (as printed by `scripts/loadtest.mjs`):

```json
{
  "workload": {
    "endpoint": "POST /api/v1/telemetry/batch",
    "connections": 10,
    "durationSec": 20.26,
    "batchSize": 20,
    "distinctPayloads": 200,
    "readingsPerSecAvg": 280
  },
  "requests": {
    "total": 280,
    "perSecAvg": 14,
    "perSecMax": 20
  },
  "latencyMs": {
    "p50": 688,
    "p99": 913,
    "max": 925
  },
  "errors": 0,
  "timeouts": 0,
  "non2xx": 0,
  "throughputBytesPerSecAvg": 42683.2
}
```

**Observed bottleneck.** `TelemetryService.ingestBatch` processes each reading
sequentially through `ingestOne`, which per reading performs:

1. `INSERT … orIgnore` into `telemetry_readings`
2. `UPDATE devices` (lastSeenAt / connectivity)
3. `resolveMissingAlertsForDevice`
4. `findOne` to reload the inserted row
5. `AlertEvaluationService.evaluateReading` — latest-reading lookup,
   device/zone/farm load, enabled-rules load, alert/incident upserts

That is ≈ 6–8 database round-trips per reading, so per-request latency scales
linearly with batch size (~34 ms per reading × 20 ≈ 688 ms p50). HTTP overhead
is negligible; the ceiling is the per-request DB round-trips. The in-process
EventEmitter realtime layer is not a factor at this scale.

**Future improvements (documented, not implemented).**
- Bulk insert + single re-query instead of per-reading insert + lookup.
- Defer or batch alert evaluation (e.g. evaluate the extreme reading per
  rule/device per batch, or move evaluation to a queue).
- Tune the MySQL pool (`extra.connectionLimit`) and HTTP adapter limits.
- Beyond ~20 req/s the p99 climbs steeply; scaling requires the above, not more
  HTTP capacity.

**Cleanup.** `npm run seed` after the run (the run inserted/attempted ~5,600
readings; the 200 distinct payloads are accepted on first sight and counted as
duplicates on subsequent passes).


## 8. What is not covered automatically

- **SSE end-to-end** — the stream is covered by unit tests (`RealtimeService`
  with a fake `EventSource`) and manually on Dashboard/Devices/Alerts; no e2e
  test opens a long-lived connection and asserts pushed events.
- **Email/notification delivery** — out of scope (no email channel in the
  system).
- **Browser-level a11y audit** — Lighthouse/axe not run automatically;
  accessibility was implemented and checked manually (labels, `aria-invalid`,
  `aria-live`, `role="alertdialog"`, focus-visible, keyboard navigation).
- **Multi-replica behavior** — out of scope; the realtime layer is single
  instance (in-process `EventEmitter`), documented in `LIMITATIONS.md`.
- **Coverage numbers** — not collected in the recorded runs (see §5.3 for the
  commands).