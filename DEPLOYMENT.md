# Deployment

## Live URLs
| Item | URL |
|---|---|
| Web | https://agrisense-web-zwkt.onrender.com |
| API | https://agrisense-api-iigk.onrender.com/api/v1 |
| Swagger | https://agrisense-api-iigk.onrender.com/api/docs |
| Health | https://agrisense-api-iigk.onrender.com/api/v1/health |

## Architecture and provider choice
| Component | Hosting |
|---|---|
| Frontend | Render static site (Angular build, SPA rewrite, security headers) |
| Backend | Render web service, Docker, Frankfurt, free instance |
| Database | Aiven for MySQL over TLS (CA in `backend/certs/aiven-ca.pem`) |

Render was chosen for Git-based Docker and static deploys with HTTPS included. Aiven provides managed, persistent MySQL.

## Local setup
```bash
cp .env.example .env        # then edit the values
docker compose up --build   # web :8080, API :3000
docker compose exec backend npm run seed:prod
docker compose --profile simulator up simulator
```
<!-- TODO: run these from a fresh clone and correct anything that fails -->

## Cloud setup
1. Create the Aiven MySQL service.
2. In Render, create a Blueprint from `render.yaml`.
3. Set the variables below on `agrisense-api`.
4. Set `apiUrl` in `frontend/src/environments/environment.prod.ts` and redeploy the web service.

| Variable | Value |
|---|---|
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE` | from Aiven (secret, set in dashboard) |
| `MYSQL_SSL`, `MYSQL_SSL_CA_PATH` | set in `render.yaml` |
| `MYSQL_CONNECTION_LIMIT` | 3 |
| `JWT_ACCESS_SECRET` | random, 32+ characters (secret) |
| `CORS_ORIGIN` | web URL, no trailing slash |
| `RUN_SEED` / `FORCE_SEED` | true / false. Seeding is skipped if data exists; `FORCE_SEED=true` wipes all tables |

Migrations run on every container start (`docker-entrypoint.sh`).

## CI/CD pipeline (`.github/workflows/ci.yml`)
1. Backend: install, lint, end-to-end tests against MySQL 8.4, build.
2. Frontend: install, lint, unit tests, production build.
3. Images: build and push to GHCR, then Trivy scan of the backend image (advisory, does not block).
4. Deploy: trigger Render deploy hooks (`RENDER_DEPLOY_HOOK_API`, `RENDER_DEPLOY_HOOK_WEB`), then smoke-check API health and web root.

Failed checks in steps 1-2 block steps 3-4.

**Successful run:** TODO: paste link

## Registry and image versioning
`ghcr.io/firasbrr/agrisense-api` and `ghcr.io/firasbrr/agrisense-web`, tagged `latest` and with the commit SHA. Render currently builds from the Git repository, not from these images.

## HTTPS and health checks
Render terminates TLS. Render checks `/api/v1/health`; Docker Compose has health checks for MySQL and the backend.

## Estimated costs
| Item | Monthly cost |
|---|---|
| Render web service (free) and static site | $0 |
| Aiven MySQL | TODO: plan shown in Billing, price, any trial credit |

## Rollback
1. In Render, open the service, go to its deploy history and roll back to the last good deploy. Do this for API and web as needed.
2. Or `git revert <sha>` and push.

Database migrations are not reverted automatically. Use `npm run migration:revert` only after checking the data impact.

## Vulnerability scan results
TODO: paste the CRITICAL/HIGH summary from the Trivy step, with date and commit SHA.