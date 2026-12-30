# AgriSense — How to Use

Step-by-step user guide for every role, with demo credentials, the main workflows
(farms, devices, rules, alerts, incidents, recommendations, analytics, exports),
verification recipes and troubleshooting.

> Prerequisites: the stack is already running (see `README.md`).
>
> - Frontend: <http://localhost:4200>
> - API base: <http://localhost:3000/api/v1>
> - Swagger UI: <http://localhost:3000/api/docs>
> - Database: MySQL, seeded via `npm run seed` in `backend/`

---

## 1. Demo credentials

All demo accounts use the password **`Password123!`**. The login page has role
presets that pre-fill the email and displays the password hint.

| Email | Organization | Role | Typical use |
|---|---|---|---|
| `admin@alpha.test` | Alpha Agro | `PLATFORM_ADMIN` | Full control, audit log, delete rules |
| `manager@alpha.test` | Alpha Agro | `FARM_MANAGER` | Create/edit rules, manage farms/devices, assign incidents |
| `operator@alpha.test` | Alpha Agro | `OPERATOR` | Field response: read, resolve alerts, acknowledge/resolve incidents |
| `admin@beta.test` | Beta Farms | `PLATFORM_ADMIN` | Cross-organization isolation checks |
| `manager@beta.test` | Beta Farms | `FARM_MANAGER` | Cross-organization isolation checks |

Seeded data (after `npm run seed`):

- **Alpha Agro**: 2 farms, 4 zones (North Zone A1/A2, South Zone A3/A4), 3 crops, 20 devices (5 per zone), 5 rules.
- **Beta Farms**: 1 farm, 2 zones (Valley Zone B1/B2), 2 crops, 10 devices (5 per zone), 5 rules.
- One normal reading per device, seeded 1 minute in the past.
- Rules per organization: Low Soil Moisture (BELOW 30 %), Excessive Air Temperature
  (ABOVE 38 °C), Low Reservoir Level (BELOW 20 %), Abnormal Water Flow (ABOVE 45 L/min),
  Missing Sensor Readings (MISSING, 180 s window — seeded for soil-moisture devices).

---

## 2. Roles and permissions

All authenticated roles share the same read-only navigation. Write capabilities and
audit access are restricted per role, enforced by the server (`RolesGuard` + `@Roles`)
and mirrored in the UI. Tenant isolation applies to every query: users only ever see
their own organization's data.

| Action | ADMIN | MANAGER | OPERATOR |
|---|---|---|---|
| View Dashboard, Farms & Zones, Devices, Rules, Alerts, Incidents, Recommendations, Analytics | ✓ | ✓ | ✓ |
| Create / edit / toggle rules | ✓ | ✓ | — |
| Delete a rule (only if it has never produced alerts) | ✓ | — | — |
| Create / edit / archive farms, zones, crops, devices | ✓ | ✓ | — |
| Assign incidents | ✓ | ✓ | — |
| Acknowledge / resolve incidents, resolve alerts | ✓ | ✓ | ✓ |
| View Audit Log (`/audit`) | ✓ | — | — |
| List users (`GET /api/v1/users`) | ✓ | ✓ | — |
| Access another organization's data | — | — | — |

UI effects:

- **OPERATOR** — Rules page is read-only (no *New rule*, *Edit*, *Delete*; enable
  checkboxes disabled); no create/edit/archive buttons on Farms/Devices; no
  *Assign* control on incidents; *Audit* is hidden from the navigation and `/audit`
  redirects to `/dashboard`.
- **FARM_MANAGER** — *Delete* is hidden on the Rules table; Audit hidden.
- **PLATFORM_ADMIN** — everything.

---

## 3. Quick start (first 5 minutes)

1. Open <http://localhost:4200> → you are redirected to `/login`.
2. Click the **Admin** preset (or type `admin@alpha.test` / `Password123!`) → **Sign in**.
3. **Dashboard** loads with KPIs, the soil-moisture/flow chart, zone health and the
   live devices table. The green `LIVE` badge means the SSE stream is connected.
4. **Farms & Zones** → select *Oasis North Farm* → zones, crop, moisture bars,
   devices-per-zone counters.
5. **Devices** → filter by zone → click *View* on a device → drawer with latest
   reading, min/max, sparkline, recent readings.
6. **Rules** → the 5 seeded rules are listed.
7. Start the simulator in abnormal mode (see §8) → within a few seconds:
   - **Dashboard** readings and alerts update without refresh;
   - **Alerts** shows new rows;
   - **Incidents** shows incidents created from WARNING/CRITICAL alerts;
   - **Recommendations** populates cards.
8. Resolve an alert or walk an incident through
   **Acknowledge → Assign → Resolve** (with a note).
9. **Analytics** → trends chart, water usage card → click the CSV export buttons.
10. **Audit** (admin only) → filter by `incident.resolved` → confirm your actions are recorded.

---

## 4. Step-by-step guide per role

### 4.1 Platform Administrator (`admin@alpha.test`)

1. Log in. Nav shows **Audit** in addition to the shared pages.
2. **Rules** — full control:
   - *New rule* → configure and save (see §5.3).
   - Toggle enable/disable from the table.
   - *Delete* a rule that has no alerts; if it has alerts the server returns 409 and
     the page shows the **Deletion blocked** banner — disable the rule instead.
3. **Farms & Zones** — create/edit/archive farms, zones and crops.
4. **Devices** — register, edit, archive.
5. **Incidents** — assign incidents to any active user in the organization
   (dropdown from `GET /users`), acknowledge or resolve.
6. **Alerts** — resolve active alerts.
7. **Audit** — filter by action (e.g. `rule.created`, `incident.resolved`),
   resource type, resource ID, user, or date range; expand *View* to inspect the
   metadata JSON. Pagination with *Prev* / *Next*.

### 4.2 Farm Manager (`manager@alpha.test`)

Same pages as admin, except:

- **Rules**: *New rule*, *Edit*, toggle are available; **Delete is hidden** (admin only).
- **Audit**: not in the navigation; visiting `/audit` redirects to `/dashboard`.
- Incidents: **Assign** dropdown visible (managers can assign within the org).

### 4.3 Field Operator (`operator@alpha.test`)

1. Log in. Navigation has no **Audit**; `/audit` redirects to `/dashboard`.
2. **Dashboard** — monitor live readings and device status.
3. **Farms & Zones** / **Devices** — read-only: no *Add*, *Edit*, *Archive*,
   *Register device* buttons.
4. **Rules** — read-only: no *New rule*, *Edit*, *Delete*; enable checkboxes are disabled.
5. **Alerts** — can **Resolve** active alerts (confirmation dialog).
6. **Incidents** — can **Acknowledge** an OPEN incident and **Resolve** it with a
   resolution note; the *Assign* control is not shown.
   - The assignee dropdown and user names are loaded from `GET /users`, which is
     admin/manager-only; for an operator the request returns 403 and is handled
     gracefully (names fall back to short IDs; no assign control anyway).

### 4.4 Cross-organization checks (`admin@beta.test`, `manager@beta.test`)

1. Log in as `admin@beta.test`.
2. Only Beta data is visible: *Green Valley Farm*, *Valley Zone B1/B2*, 10 Beta devices,
   Beta rules.
3. Copy an Alpha zone UUID (from an Alpha session or from MySQL).
4. Call the API with the Beta token:
   ```bash
   curl -H "Authorization: Bearer <beta-access-token>" \
        http://localhost:3000/api/v1/zones/<alpha-zone-id>
           ```
   Expected: **404**. Same for `PATCH` and for other Alpha resource IDs
   (rules, devices, farms, alerts, incidents).
5. In the UI, Alpha IDs simply don't exist — lists are tenant-scoped by the server.

---

## 5. Workflows

### 5.1 Farms, zones and crops

- **Farms & Zones** has two tabs: *Farms & Zones* and *Crops Catalog*.
- **Add farm**: name required; location and area (ha) optional.
  Selecting a farm shows its zones, telemetry strip (avg moisture, avg flow,
  zones/alerts), and a zones table.
- **Add zone**: needs a selected farm; optional crop and area.
- **Crops**: create/edit names and varieties; zones can reference a crop.
- **Archive** (farm / zone): requires confirmation.
  Archived items are hidden from active lists; historical data remains available.
  Device ingestion only accepts readings for **ACTIVE** devices (see §5.2), so an
  archived device stops reporting.

### 5.2 Devices

- **Register device** (admin/manager): choose zone, name, device type, and a
  serial number unique within the organization.
- Filters: search (name/serial), zone, type, connectivity (`ONLINE/OFFLINE/UNKNOWN`),
  status (`ACTIVE/ARCHIVED`).
- Click **View** on a row → detail drawer:
  - latest reading, min/max and sparkline from recent telemetry;
  - recent readings list;
  - farm/zone/type/last seen/status.
- **Edit device** (admin/manager): name, zone, serial number.
- **Archive** (admin/manager): after confirmation the device stops accepting
  telemetry and alerts; historical readings remain.
- **Live updates**: when a reading arrives for a visible device, the latest value,
  last-seen time and connectivity badge update without a page refresh.

### 5.3 Rule configuration

Open **Rules → New rule** (admin/manager). The modal contains:

| Field | Notes |
|---|---|
| Rule name | required |
| Device type | `SOIL_MOISTURE`, `AIR_TEMPERATURE`, `AIR_HUMIDITY`, `WATER_FLOW`, `RESERVOIR_LEVEL` |
| Condition | `BELOW`, `ABOVE`, `EQUAL`, `MISSING` |
| Threshold | required for BELOW/ABOVE/EQUAL; unit depends on device type (`%`, `°C`, `L/min`); hidden for MISSING |
| Window (seconds) | required for MISSING (min 10); hidden otherwise |
| Severity | `INFO`, `WARNING`, `CRITICAL` |
| Cooldown (seconds) | minimum time before the same rule/device can re-trigger |
| Escalates after (minutes) | optional; if the condition persists, severity bumps INFO → WARNING → CRITICAL |
| Scope type | `DEVICE`, `ZONE`, `FARM`, `ORG` |
| Scope target | DEVICE → a device, ZONE → a zone, FARM → a farm, ORG → your organization; validated server-side |
| Enabled | checkbox |

Behavior:

- Validation is enforced both client-side (inline form error) and server-side
  (400 with message list shown in the banner).
- **Toggle** enable/disable directly from the table (admin/manager).
- **Delete** (admin only): allowed only if the rule has no alerts; otherwise the API
  returns 409 and the banner **Deletion blocked for "<rule name>"** appears. Disable
  the rule instead.
- **Escalation**: when a rule with `escalationMinutes` stays triggered, the active
  alert's severity bumps once each escalation window (INFO → WARNING → CRITICAL).

### 5.4 Alerts

- Default filter: **ACTIVE**. Additional filters: severity, zone, rule.
- Summary cards: active alerts (in current filter), critical, warning, shown.
- Row *Resolve* (confirmation):
  - If the alert has a **linked open incident** (WARNING/CRITICAL alerts create one),
    the confirm dialog resolves the **incident** — the server also resolves the
    linked alert — so no incident is left open with a resolved alert.
  - Otherwise (INFO alerts, or already-closed incidents) the alert is resolved directly.
- Detail panel: rule name, triggered time, measured-vs-threshold comparison,
  first-triggered time, linked incident card (status, title, assignee, severity) with
  a link to **Incidents**.
- Rows and summary refresh automatically on SSE events
  (`alert.created`, `alert.updated`, `alert.resolved`).

### 5.5 Incident handling

Incidents are created automatically from **WARNING** and **CRITICAL** alerts
(INFO alerts do not create incidents).

- Default view: **Open & acknowledged** queue; filters: severity, assignee, zone;
  status options include OPEN, ACKNOWLEDGED, RESOLVED, All.
- **Queue** (left) lists incidents; clicking selects it and loads the detail panel
  (right).
- Detail panel:
  - header with short incident ID, severity and status badges, title, device, zone,
    acknowledgement info;
  - actions: **Acknowledge** (only when status is `OPEN`), **Assign** dropdown
    (admin/manager; active users in the organization), **Resolve**;
  - metadata: assigned-to, created, linked alert, resolved;
  - resolution box when resolved (note + resolved-by);
  - **Incident timeline**: newest first — `CREATED`, `ACKNOWLEDGED`, `ASSIGNED`,
    `RESOLVED`, `STATUS_CHANGED` with actor, timestamp and note.
- **Resolve** opens a dialog with a resolution note (≤ 1000 characters). Resolving
  closes the incident and its linked alert.
- Transitions are guarded: acknowledging or assigning a resolved incident returns
  409 from the API (shown as an error banner); acknowledging an already
  acknowledged incident is a no-op.
- Realtime: queue and the selected incident's timeline refresh on
  `incident.created` / `incident.updated`.

### 5.6 Recommendations

- Recommendations are **advisory only** and derived from active alerts and the
  rules that produced them; there is no physical irrigation control.
- The global advisory banner uses the disclaimer string returned by the API.
- Cards are grouped by zone and sorted HIGH → MEDIUM → LOW priority. Each card shows:
  - priority badge and the "ADVISORY — not measured savings" label;
  - the reason (e.g. soil moisture below threshold, abnormal flow, missing readings);
  - **supporting measurements** from the triggering device/reading;
  - **estimated savings** block when available: baseline, formula, units,
    assumptions (expandable) and the estimated liters — labelled as an estimate,
    never as measured savings;
  - suggested action.
- When no active alerts exist the page shows an empty state explaining that
  recommendations appear once alerts exist (run the simulator in abnormal mode).

### 5.7 Analytics and CSV exports

Filters (applied to both trends and water usage):

- **From / To** dates (end date is inclusive; default: last 7 days)
- **Zone** (All or a specific zone)
- **Sensor** (device type) — required for trends so units are never mixed
- **Bucket**: Daily / Hourly

**Trends chart** — min (dashed), average (primary green) and max (secondary green)
per bucket for the selected sensor, with an auto-scaled Y axis and a current-point
marker. Empty state when no readings match the range/filter.

**Water usage card** — from `GET /analytics/water-usage`:

- total water usage (L) and efficiency (L/ha) + monitored area (ha)
- *How is this calculated?* panel with the formula (trapezoidal integration of L/min
  readings), units, flow devices count, gaps ignored, and the assumptions list
- per-zone breakdown: liters and L/ha per zone

**CSV exports** — buttons in the filter bar download filtered files:

- `Export telemetry CSV` → `/api/v1/export/telemetry.csv`
- `Export alerts CSV` → `/api/v1/export/alerts.csv`
- `Export incidents CSV` → `/api/v1/export/incidents.csv`

The current date range and zone filter are applied; the access token is attached
by the HTTP interceptor; the server caps each export at 10 000 rows. A toast
confirms the download.

### 5.8 Audit log (admin only)

- Filters: action (with suggestions such as `auth.login`, `rule.created`,
  `alert.resolved`, `incident.resolved`), resource type, resource ID, user, date
  range.
- Table columns: **When** (exact timestamp + relative), **User** (name + role),
  **Action** chip, **Resource** (type + short ID), **Metadata** (expandable JSON).
- Pagination: prev/next with total count; changing a filter resets to page 1.

---

## 6. Verification recipes (acceptance scenarios)

### 6.1 Abnormal readings → alert + visible update

1. Run the simulator in abnormal mode (§8). Wait a few seconds.
2. **Alerts** shows new ACTIVE rows; **Dashboard** counters update without refresh
   (`LIVE · updates: N` increments).
3. Open an alert row → detail panel shows the rule and measured vs threshold.

### 6.2 Repeated readings → duplicate control + cooldown

1. Run the simulator in `duplicate` mode. The log shows the second request returns
   `duplicate: true`.
2. Timestamps are stored at **second precision** (ingestion normalizes `recordedAt`
   to whole seconds), so the uniqueness key is effectively `(device, second)`.
   Only one row exists per repeated reading:
   ```sql
   SELECT COUNT(*) FROM telemetry_readings WHERE device_id = '<id>' AND recorded_at = '<ts to the second>';
   ```
3. Only one ACTIVE alert exists per rule/device at any time (DB-level unique key on
   the active alert).
4. After resolving the alert, a re-trigger inside the rule's `cooldownSeconds` is
   suppressed; once the cooldown has elapsed, the next abnormal reading creates a new
   alert. (Covered by `telemetry-alerts.e2e-spec.ts › cooldown prevents immediate
   re-trigger after resolve`.)

### 6.3 Disconnected sensor → OFFLINE + alert

1. Run the simulator in `disconnect` mode (or `SIM_TARGET_SERIAL=SN-1-SM` to skip
   only one device; see §8).
2. After the MISSING window (180 s for the seeded soil-moisture rule), the device
   transitions to `OFFLINE`, the **Devices** page badge updates live, and an offline
   (Missing Sensor Readings) alert + incident are created.
3. Note: the seeded MISSING rule targets soil-moisture devices; other device types
   transition to OFFLINE only if a MISSING rule exists for their type. Create one
   via **Rules → New rule** (condition `MISSING`, window seconds, device type) to
   cover temperature / humidity / flow / reservoir devices.

### 6.4 Cross-organization access

See §4.4. Alpha resource IDs requested with a Beta token return 404; writes are
rejected the same way.

### 6.5 Recovery after restart

1. Create a rule (or record some telemetry), then restart the backend process.
2. Reload the page — the created data is still present because MySQL persists it
   (use the compose volume; see `DEPLOYMENT.md` if you ran MySQL via `docker run`).

### 6.6 Role checks via API (quick)

With a token for each account:

| Call | As | Expected |
|---|---|---|
| `POST /api/v1/rules` | operator | 403 |
| `PATCH /api/v1/rules/:id/toggle` | operator | 403 |
| `DELETE /api/v1/rules/:id` | manager | 403 |
| `GET /api/v1/audit-logs` | manager / operator | 403 |
| `GET /api/v1/users` | operator | 403 |
| `PATCH /api/v1/incidents/:id/assign` | operator | 403 |
| `GET /api/v1/auth/me` (no token) | — | 401 |

### 6.7 Automated evidence

The backend e2e suite (`backend/test/*.e2e-spec.ts`, 46 tests) encodes all of the
above — auth, RBAC, tenant isolation, telemetry duplicate/out-of-order, rule
validation, alert dedup/cooldown, incident transitions, passwordHash exclusion.
Run from `backend/`:

```bash
npm run test:e2e
```

Output and coverage are recorded in `TESTING.md` and `docs/evidence/`.

---

## 7. URLs and endpoints

- Frontend: <http://localhost:4200>
- API: <http://localhost:3000/api/v1>
- Swagger UI: <http://localhost:3000/api/docs>
- Realtime (SSE): `GET /api/v1/events?token=<accessToken>` — events:
  `reading.created`, `device.status`, `alert.created`, `alert.updated`,
  `alert.resolved`, `incident.created`, `incident.updated`, plus a heartbeat every 25 s.

All API timestamps are UTC ISO-8601 strings. The UI renders them in the browser's
local timezone.

---

## 8. Simulator usage

From the `simulator/` directory (after seeding and with the backend running):

```bash
npm ci
npm start                              # normal mode, 5 s interval (default)
SIM_MODE=abnormal npm start            # abnormal values → alerts/incidents/recommendations
SIM_MODE=disconnect npm start          # stop sending → OFFLINE + MISSING alert after window
SIM_MODE=duplicate npm start           # same recordedAt sent twice → duplicate: true
SIM_MODE=mixed npm start               # ~80% normal / ~20% abnormal, occasional skips
```

PowerShell (Windows):

```powershell
$env:SIM_MODE = "abnormal"; npm start
```

Environment variables:

| Variable | Default | Meaning |
|---|---|---|
| `SIM_API_URL` | `http://localhost:3000/api/v1` | API base URL |
| `SIM_EMAIL` | `manager@alpha.test` | Simulator login (Alpha has 20 devices) |
| `SIM_PASSWORD` | `Password123!` | Demo password |
| `SIM_INTERVAL_MS` | `5000` | Reading interval per device |
| `SIM_MODE` | `normal` | `normal` / `abnormal` / `disconnect` / `duplicate` / `mixed` |
| `SIM_TARGET_SERIAL` | _(unset)_ | Restrict a mode to one device (e.g. `SN-1-SM`) |
| `SIM_MAX_DEVICES` | `50` | Max devices fetched per tick |

Abnormal ranges (violate seeded rules): soil moisture 12–24 %, air temperature
39–46 °C, water flow 48–70 L/min, reservoir 8–16 %. Normal ranges: moisture 35–65 %,
temperature 18–30 °C, humidity 45–75 %, flow 8–18 L/min, reservoir 50–90 %.

Notes:

- The simulator logs in as `SIM_EMAIL` and re-authenticates periodically; with very
  long intervals (> ~90 s) an access-token expiry can cause a 401 until the next
  re-auth.
- It warns if fewer than 20 active devices are loaded (Alpha has 20; Beta has 10).
- `duplicate` mode targets the first 3 devices (or `SIM_TARGET_SERIAL`).
- The simulator sends millisecond ISO timestamps; the backend normalizes them to
  second precision (see §6.2).

---

## 9. Troubleshooting

| Symptom | Cause / action |
|---|---|
| Redirected to `/login` unexpectedly | Access token expired and refresh failed → log in again. |
| Simulator logs `HTTP 401` | Wrong `SIM_EMAIL`/`SIM_PASSWORD`; or token expired before re-auth. |
| Banner **"limit must not be greater than 100"** on Farms/Devices/Dashboard | Backend pagination `limit` max must accept the 500 used for the latest-readings fetch; raise `@Max(...)` on `PaginationQueryDto.limit` (see `README.md`). |
| **Recommendations** page is empty | No ACTIVE alerts. Run simulator `abnormal`; recommendations are derived from active alerts. |
| **Alerts** is empty but **Incidents** has items | Alerts filter defaults to `ACTIVE`; switch Status to *RESOLVED* or *All*. |
| A disconnected device stays `ONLINE` | There is no `MISSING` rule for that device's type in your organization; the seeded rule only covers soil moisture. Create a MISSING rule for the type (Rules → New rule). |
| `LIVE` badge goes `OFFLINE` after switching pages | SSE stream is opened per live page; returning to a live page reconnects within ~5 s. |
| `GET /users` returns 403 | Expected for `OPERATOR`; the Assign control is only shown to admin/manager. |
| Audit page redirects to Dashboard | Account is not `PLATFORM_ADMIN`. |
| CSV downloads empty / header only | Filters exclude all rows (date range, zone) or no telemetry in range. |
| Data disappears after backend/DB restart | MySQL container was recreated without a persistent volume; use the compose setup with the `mysql_data` volume (`DEPLOYMENT.md`). |
| Rule delete shows "Deletion blocked" | The rule already produced alerts; disable it instead (by design, server returns 409). |
| Timestamps appear shifted by ~1 hour after upgrading | Older rows were written before UTC normalization (`timezone: 'Z'`); run `npm run seed` to reset, or ignore the stale rows. |
| Farm/zone archive seems to have no effect on alerts | Archiving sets status only; the UI copy describes hiding from active lists and history retention — see `LIMITATIONS.md`. |

---

## 10. Known behavior / limitations visible to users

Full list in `LIMITATIONS.md`; the ones users notice:

- Recommendations exist only while alerts are ACTIVE (no measurement-only fallback).
- Water-usage integration ignores gaps > 15 minutes (`gapsIgnored` is reported) and
  caps readings per device per request.
- Resolving an alert via the API directly (not through Alerts/Incidents UI) does not
  auto-resolve its linked incident.
- CSV exports are capped at 10 000 rows (no truncation indicator in the file).
- The live stream uses a query-string token for the browser `EventSource`; tokens in
  URLs are a documented trade-off.
- The seeded MISSING rule targets soil-moisture devices only.
- Reading timestamps are stored at second precision: two readings from the same
  device within the same second collapse into one (unique `(device_id, recorded_at)`).
- `passwordHash` is never returned by the API (`@Exclude()` + serializer); verified
  by the security e2e test.
