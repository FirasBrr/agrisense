import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  createTestApp, seedBaseFixture, truncateAll, login,
  seedAlphaFarmZoneDevice, seedRule, TestFixture,
} from './helpers';

describe('Telemetry & alerts (e2e)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let fixture: TestFixture;
  let deviceId: string;
  let token: string;
  let ruleId: string;

  beforeAll(async () => {
    ({ app, dataSource: ds } = await createTestApp());
    await truncateAll(ds);
    fixture = await seedBaseFixture(ds);

    const created = await seedAlphaFarmZoneDevice(ds, fixture.orgAlphaId);
    deviceId = created.deviceId;

    ruleId = await seedRule(ds, fixture.orgAlphaId, fixture.adminAlphaId, {
      name: 'Low Moisture Test',
      condition: 'BELOW',
      threshold: 30,
      severity: 'WARNING',
      cooldownSeconds: 300,
    });

    token = (await login(app, 'admin@alpha.test')).accessToken;
  });

  afterAll(async () => {
    await truncateAll(ds);
    await app.close();
  });

  const activeAlertCount = async () => {
    const [{ c }] = await ds.query(
      `SELECT COUNT(*) AS c FROM alerts WHERE device_id = ? AND status = 'ACTIVE'`,
      [deviceId],
    );
    return Number(c);
  };

  it('accepts a valid reading', async () => {
    const ts = new Date(Date.now() - 60_000).toISOString();
    const res = await request(app.getHttpServer())
      .post('/api/v1/telemetry')
      .set('Authorization', `Bearer ${token}`)
      .send({ deviceId, recordedAt: ts, value: 50 })
      .expect(200);
    expect(res.body.accepted).toBe(true);
    expect(res.body.duplicate).toBe(false);
  });

  it('rejects a future timestamp (400)', async () => {
    const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await request(app.getHttpServer())
      .post('/api/v1/telemetry')
      .set('Authorization', `Bearer ${token}`)
      .send({ deviceId, recordedAt: future, value: 50 })
      .expect(400);
  });

  it('rejects an out-of-range value (400)', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/telemetry')
      .set('Authorization', `Bearer ${token}`)
      .send({ deviceId, recordedAt: new Date().toISOString(), value: 999_999_999 })
      .expect(400);
  });

  it('deduplicates a repeated (deviceId, recordedAt)', async () => {
  const tsDate = new Date(Date.now() - 2 * 60_000);
  tsDate.setMilliseconds(0);
  const ts = tsDate.toISOString();

  const r1 = await request(app.getHttpServer())
    .post('/api/v1/telemetry').set('Authorization', `Bearer ${token}`)
    .send({ deviceId, recordedAt: ts, value: 50 }).expect(200);
  const r2 = await request(app.getHttpServer())
    .post('/api/v1/telemetry').set('Authorization', `Bearer ${token}`)
    .send({ deviceId, recordedAt: ts, value: 50 }).expect(200);

  expect(r1.body.accepted).toBe(true);
  expect(r2.body.duplicate).toBe(true);

  const [{ c }] = await ds.query(
    `SELECT COUNT(*) AS c FROM telemetry_readings WHERE device_id = ? AND recorded_at = ?`,
    [deviceId, tsDate],
  );
  expect(Number(c)).toBe(1);
});

  it('triggers an alert on an abnormal reading with millisecond timestamp', async () => {
    // This test guards against the datetime precision bug (fsp=0 column vs ms `Date`)
    const ts = new Date(Date.now() - 30_000).toISOString(); // includes ms
    await request(app.getHttpServer())
      .post('/api/v1/telemetry').set('Authorization', `Bearer ${token}`)
      .send({ deviceId, recordedAt: ts, value: 15 }).expect(200);

    expect(await activeAlertCount()).toBeGreaterThanOrEqual(1);
    const [alert] = await ds.query(
      `SELECT \`last_value\` FROM alerts WHERE device_id = ? AND status = 'ACTIVE' LIMIT 1`,
      [deviceId],
    );
    expect(Number(alert.last_value)).toBeLessThan(30);
  });

  it('repeated triggers reuse the same ACTIVE alert (dedup)', async () => {
    const before = await activeAlertCount();
    const [current] = await ds.query(
      `SELECT id FROM alerts WHERE device_id = ? AND status = 'ACTIVE' LIMIT 1`,
      [deviceId],
    );

    await request(app.getHttpServer())
      .post('/api/v1/telemetry').set('Authorization', `Bearer ${token}`)
      .send({ deviceId, recordedAt: new Date(Date.now() - 10_000).toISOString(), value: 14 })
      .expect(200);

    const after = await activeAlertCount();
    expect(after).toBe(before);

    const [sameRow] = await ds.query(
      `SELECT id FROM alerts WHERE device_id = ? AND status = 'ACTIVE' LIMIT 1`,
      [deviceId],
    );
    expect(sameRow.id).toBe(current.id);
  });

  it('cooldown prevents immediate re-trigger after resolve', async () => {
    // Create a rule with very short cooldown
    const shortRuleId = await seedRule(ds, fixture.orgAlphaId, fixture.adminAlphaId, {
      name: 'Short Cooldown Test',
      condition: 'BELOW',
      threshold: 10,
      severity: 'INFO',
      cooldownSeconds: 2,
      scopeType: 'DEVICE',
      scopeId: deviceId,
    });

    // Trigger a first alert via abnormal reading
    await request(app.getHttpServer())
      .post('/api/v1/telemetry').set('Authorization', `Bearer ${token}`)
      .send({ deviceId, recordedAt: new Date(Date.now() - 5000).toISOString(), value: 5 })
      .expect(200);

    const [a1] = await ds.query(
      `SELECT id FROM alerts WHERE rule_id = ? AND device_id = ? AND status = 'ACTIVE' LIMIT 1`,
      [shortRuleId, deviceId],
    );
    expect(a1).toBeTruthy();

    // Resolve via API
    await request(app.getHttpServer())
      .patch(`/api/v1/alerts/${a1.id}/resolve`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    // Immediately trigger again — should NOT create a new alert (cooldown)
    await request(app.getHttpServer())
      .post('/api/v1/telemetry').set('Authorization', `Bearer ${token}`)
      .send({ deviceId, recordedAt: new Date(Date.now() - 1000).toISOString(), value: 4 })
      .expect(200);

    const [{ c: within }] = await ds.query(
      `SELECT COUNT(*) AS c FROM alerts WHERE rule_id = ? AND device_id = ?`,
      [shortRuleId, deviceId],
    );
    expect(Number(within)).toBe(1);

    // Wait past cooldown, trigger again → new alert
    await new Promise((r) => setTimeout(r, 2200));
    await request(app.getHttpServer())
      .post('/api/v1/telemetry').set('Authorization', `Bearer ${token}`)
      .send({ deviceId, recordedAt: new Date().toISOString(), value: 3 })
      .expect(200);

    const [{ c: after }] = await ds.query(
      `SELECT COUNT(*) AS c FROM alerts WHERE rule_id = ? AND device_id = ?`,
      [shortRuleId, deviceId],
    );
    expect(Number(after)).toBe(2);
  });

  it('rejects a BELOW rule without a threshold (400)', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/rules').set('Authorization', `Bearer ${token}`)
      .send({
        name: 'no threshold', deviceType: 'SOIL_MOISTURE', condition: 'BELOW',
        severity: 'WARNING', cooldownSeconds: 300,
        scopeType: 'ORG', scopeId: fixture.orgAlphaId, enabled: true,
      })
      .expect(400);
  });

  it('rejects a MISSING rule without windowSeconds (400)', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/rules').set('Authorization', `Bearer ${token}`)
      .send({
        name: 'no window', deviceType: 'SOIL_MOISTURE', condition: 'MISSING',
        severity: 'WARNING', cooldownSeconds: 300,
        scopeType: 'ORG', scopeId: fixture.orgAlphaId, enabled: true,
      })
      .expect(400);
  });

  it('DELETE a rule that produced alerts returns 409', async () => {
    await request(app.getHttpServer())
      .delete(`/api/v1/rules/${ruleId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(409);
  });

  it('batch ingest accepts multiple readings', async () => {
    const readings = Array.from({ length: 5 }, (_, i) => ({
      deviceId,
      recordedAt: new Date(Date.now() - (i + 1) * 5 * 60_000).toISOString(),
      value: 50,
    }));
    const res = await request(app.getHttpServer())
      .post('/api/v1/telemetry/batch')
      .set('Authorization', `Bearer ${token}`)
      .send({ readings })
      .expect(200);
    expect(res.body.accepted).toBe(5);
    expect(res.body.rejected).toBe(0);
  });
});