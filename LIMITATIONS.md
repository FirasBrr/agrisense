# Limitations

## Incomplete requirements
- No API rate limiting.
- No organization management (create, update, archive).
- Vulnerability scanning covers the backend image only and does not block the pipeline.
- Test coverage figures were not collected.
- No end-to-end test of the live event stream (SSE).

## Known defects
- `/api/v1/health` returns HTTP 200 even when the database is down, so platform checks do not detect it.

## Security compromises
- Access and refresh tokens are stored in `localStorage` (exposed if XSS occurs).
- The SSE stream receives the access token in the query string, which may appear in logs.
- If the CA file is missing, the database connection falls back to unverified TLS.
- The public demo uses a shared seeded password shown on the login page.
- The database endpoint is reachable from the internet (protected by password and TLS; no IP allow list).

## Scalability and hosting
- Live updates use an in-process event emitter: one API instance only.
- Batch telemetry is processed one reading at a time (load test: 280 readings/s, p50 688 ms, p99 913 ms, 0 errors).
- The free Render API sleeps when idle. The first request is slow, and the 30-second missing-reading check does not run while asleep.
- The pipeline does not deploy the published images; Render rebuilds from source.

## Assumptions
- All sensor data is synthetic; recommendations are advisory and control no equipment.
- TODO: confirm and add your water consumption and savings assumptions.

## Future improvements
Rate limiting, organization management, bulk telemetry inserts, a queue for alert evaluation, a shared pub/sub for multiple instances, and HttpOnly cookies for refresh tokens.