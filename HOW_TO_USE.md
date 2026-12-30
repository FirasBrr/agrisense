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