import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  createTestApp, seedBaseFixture, truncateAll, login,
  seedAlphaFarmZoneDevice, seedRule, TestFixture,
} from './helpers';

describe('Security (e2e)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let fixture: TestFixture;
  let incidentId: string;
  let adminT: string;

  beforeAll(async () => {
    ({ app, dataSource: ds } = await createTestApp());
    await truncateAll(ds);
    fixture = await seedBaseFixture(ds);

    const { deviceId } = await seedAlphaFarmZoneDevice(ds, fixture.orgAlphaId);
    await seedRule(ds, fixture.orgAlphaId, fixture.adminAlphaId, {
      name: 'Security rule', condition: 'BELOW', threshold: 30, severity: 'WARNING',
    });
    adminT = (await login(app, 'admin@alpha.test')).accessToken;

    await request(app.getHttpServer())
      .post('/api/v1/telemetry').set('Authorization', `Bearer ${adminT}`)
      .send({ deviceId, recordedAt: new Date(Date.now() - 20_000).toISOString(), value: 12 })
      .expect(200);

    const [inc] = await ds.query(
      `SELECT id FROM incidents WHERE organization_id = ? LIMIT 1`,
      [fixture.orgAlphaId],
    );
    incidentId = inc.id;

    // Acknowledge as admin so the timeline has a user object in events[].user
    await request(app.getHttpServer())
      .patch(`/api/v1/incidents/${incidentId}/acknowledge`)
      .set('Authorization', `Bearer ${adminT}`)
      .expect(200);
  });

  afterAll(async () => {
    await truncateAll(ds);
    await app.close();
  });

  it('GET /incidents/:id does not leak passwordHash in events[].user', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/incidents/${incidentId}`)
      .set('Authorization', `Bearer ${adminT}`)
      .expect(200);

    const json = JSON.stringify(res.body);
    expect(json).not.toMatch(/"passwordHash"/);
    for (const e of res.body.events ?? []) {
      if (e.user) {
        expect(e.user.passwordHash).toBeUndefined();
      }
    }
  });

  it('rejects an unauthenticated request (401)', async () => {
    await request(app.getHttpServer()).get('/api/v1/farms').expect(401);
  });

  it('rejects a malformed JWT (401)', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/farms')
      .set('Authorization', 'Bearer not-a-jwt')
      .expect(401);
  });
});