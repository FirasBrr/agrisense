import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  createTestApp, seedBaseFixture, truncateAll, login,
  seedAlphaFarmZoneDevice, seedRule, TestFixture,
} from './helpers';

describe('Incidents (e2e)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let fixture: TestFixture;
  let deviceId: string;
  let adminT: string;
  let managerT: string;
  let operatorT: string;
  let incidentId: string;
  let linkedAlertId: string;

  beforeAll(async () => {
    ({ app, dataSource: ds } = await createTestApp());
    await truncateAll(ds);
    fixture = await seedBaseFixture(ds);

    const created = await seedAlphaFarmZoneDevice(ds, fixture.orgAlphaId);
    deviceId = created.deviceId;

    await seedRule(ds, fixture.orgAlphaId, fixture.adminAlphaId, {
      name: 'Incident Rule',
      condition: 'BELOW',
      threshold: 30,
      severity: 'WARNING',
      cooldownSeconds: 300,
    });

    adminT = (await login(app, 'admin@alpha.test')).accessToken;
    managerT = (await login(app, 'manager@alpha.test')).accessToken;
    operatorT = (await login(app, 'operator@alpha.test')).accessToken;

    // Trigger an abnormal reading → alert → incident
    await request(app.getHttpServer())
      .post('/api/v1/telemetry').set('Authorization', `Bearer ${adminT}`)
      .send({ deviceId, recordedAt: new Date(Date.now() - 20_000).toISOString(), value: 12 })
      .expect(200);

    const [inc] = await ds.query(
      `SELECT id, alert_id FROM incidents WHERE organization_id = ? AND status = 'OPEN' LIMIT 1`,
      [fixture.orgAlphaId],
    );
    expect(inc).toBeTruthy();
    incidentId = inc.id;
    linkedAlertId = inc.alert_id;
  });

  afterAll(async () => {
    await truncateAll(ds);
    await app.close();
  });

  it('WARNING alert auto-created an incident', async () => {
    const [inc] = await ds.query(
      `SELECT id, alert_id, status FROM incidents WHERE id = ?`,
      [incidentId],
    );
    expect(inc.status).toBe('OPEN');
    expect(inc.alert_id).toBe(linkedAlertId);
  });

  it('acknowledge transitions OPEN → ACKNOWLEDGED and logs an event', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/incidents/${incidentId}/acknowledge`)
      .set('Authorization', `Bearer ${operatorT}`)
      .expect(200);
    expect(res.body.status).toBe('ACKNOWLEDGED');
    expect(res.body.acknowledgedBy).toBe(fixture.operatorAlphaId);

    const [row] = await ds.query(
      `SELECT COUNT(*) AS c FROM incident_events WHERE incident_id = ? AND event_type = 'ACKNOWLEDGED'`,
      [incidentId],
    );
    expect(Number(row.c)).toBeGreaterThanOrEqual(1);
  });

  it('assign sets assignedTo and logs an ASSIGNED event', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/incidents/${incidentId}/assign`)
      .set('Authorization', `Bearer ${managerT}`)
      .send({ assignedTo: fixture.operatorAlphaId })
      .expect(200);
    expect(res.body.assignedTo).toBe(fixture.operatorAlphaId);

    const [row] = await ds.query(
      `SELECT COUNT(*) AS c FROM incident_events WHERE incident_id = ? AND event_type = 'ASSIGNED'`,
      [incidentId],
    );
    expect(Number(row.c)).toBeGreaterThanOrEqual(1);
  });

  it('operator cannot assign incidents (403)', async () => {
    await request(app.getHttpServer())
      .patch(`/api/v1/incidents/${incidentId}/assign`)
      .set('Authorization', `Bearer ${operatorT}`)
      .send({ assignedTo: fixture.operatorAlphaId })
      .expect(403);
  });

  it('resolve sets RESOLVED, stores note, and resolves the linked alert', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/incidents/${incidentId}/resolve`)
      .set('Authorization', `Bearer ${managerT}`)
      .send({ resolutionNote: 'Replaced sensor and verified reading' })
      .expect(200);
    expect(res.body.status).toBe('RESOLVED');
    expect(res.body.resolutionNote).toBe('Replaced sensor and verified reading');

    const [alert] = await ds.query(
      `SELECT status FROM alerts WHERE id = ?`,
      [linkedAlertId],
    );
    expect(alert.status).toBe('RESOLVED');
  });

  it('resolved incident rejects acknowledge (409)', async () => {
    await request(app.getHttpServer())
      .patch(`/api/v1/incidents/${incidentId}/acknowledge`)
      .set('Authorization', `Bearer ${operatorT}`)
      .expect(409);
  });

  it('timeline endpoint returns events in chronological order', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/incidents/${incidentId}/events`)
      .set('Authorization', `Bearer ${adminT}`)
      .expect(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThanOrEqual(3);
    // events should be ascending by createdAt
    const times = res.body.map((e: any) => new Date(e.createdAt).getTime());
    for (let i = 1; i < times.length; i++) {
      expect(times[i]).toBeGreaterThanOrEqual(times[i - 1]);
    }
  });

  it('GET /incidents/:id returns detail with alert, zone, device relations', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/incidents/${incidentId}`)
      .set('Authorization', `Bearer ${adminT}`)
      .expect(200);
    expect(res.body.id).toBe(incidentId);
    expect(res.body.alert).toBeTruthy();
    expect(res.body.zone).toBeTruthy();
    expect(res.body.device).toBeTruthy();
    expect(Array.isArray(res.body.events)).toBe(true);
  });
});