import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  createTestApp, seedBaseFixture, truncateAll, login,
  seedAlphaFarmZoneDevice, seedRule,
  TestFixture,
} from './helpers';

describe('Tenant isolation (e2e)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let fixture: TestFixture;
  let alphaZoneId: string;
  let alphaDeviceId: string;
  let alphaRuleId: string;
  let betaT: string;

  beforeAll(async () => {
    ({ app, dataSource: ds } = await createTestApp());
    await truncateAll(ds);
    fixture = await seedBaseFixture(ds);

    const created = await seedAlphaFarmZoneDevice(ds, fixture.orgAlphaId);
    alphaZoneId = created.zoneId;
    alphaDeviceId = created.deviceId;
    alphaRuleId = await seedRule(ds, fixture.orgAlphaId, fixture.adminAlphaId);

    betaT = (await login(app, 'admin@beta.test')).accessToken;
  });

  afterAll(async () => {
    await truncateAll(ds);
    await app.close();
  });

  it('beta admin GET alpha zone → 404', async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/zones/${alphaZoneId}`)
      .set('Authorization', `Bearer ${betaT}`)
      .expect(404);
  });

  it('beta admin PATCH alpha zone → 404', async () => {
    await request(app.getHttpServer())
      .patch(`/api/v1/zones/${alphaZoneId}`)
      .set('Authorization', `Bearer ${betaT}`)
      .send({ name: 'hacked' })
      .expect(404);
  });

  it('beta admin GET alpha device → 404', async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/devices/${alphaDeviceId}`)
      .set('Authorization', `Bearer ${betaT}`)
      .expect(404);
  });

  it('beta admin GET alpha rule → 404', async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/rules/${alphaRuleId}`)
      .set('Authorization', `Bearer ${betaT}`)
      .expect(404);
  });

  it('beta admin listing devices returns only beta rows', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/devices')
      .set('Authorization', `Bearer ${betaT}`)
      .expect(200);
    for (const d of res.body.data) {
      expect(d.organizationId).toBe(fixture.orgBetaId);
    }
  });

  it('beta admin cannot create a rule scoped to an alpha zone (404)', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/rules')
      .set('Authorization', `Bearer ${betaT}`)
      .send({
        name: 'Hack rule', deviceType: 'SOIL_MOISTURE', condition: 'BELOW',
        threshold: 10, severity: 'INFO', cooldownSeconds: 300,
        scopeType: 'ZONE', scopeId: alphaZoneId, enabled: true,
      })
      .expect(404);
  });
});