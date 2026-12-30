import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  createTestApp, seedBaseFixture, truncateAll, login,
  TestFixture,
} from './helpers';

describe('RBAC (e2e)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let fixture: TestFixture;
  let adminT: string;
  let managerT: string;
  let operatorT: string;

  beforeAll(async () => {
    ({ app, dataSource: ds } = await createTestApp());
    await truncateAll(ds);
    fixture = await seedBaseFixture(ds);
    adminT = (await login(app, 'admin@alpha.test')).accessToken;
    managerT = (await login(app, 'manager@alpha.test')).accessToken;
    operatorT = (await login(app, 'operator@alpha.test')).accessToken;
  });

  afterAll(async () => {
    await truncateAll(ds);
    await app.close();
  });

  const rulePayload = () => ({
    name: `RBAC rule ${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    deviceType: 'SOIL_MOISTURE',
    condition: 'BELOW',
    threshold: 25,
    severity: 'WARNING',
    cooldownSeconds: 300,
    scopeType: 'ORG',
    scopeId: fixture.orgAlphaId,
    enabled: true,
  });

  it('operator cannot create a rule (403)', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/rules')
      .set('Authorization', `Bearer ${operatorT}`)
      .send(rulePayload())
      .expect(403);
  });

  it('manager can create a rule (201)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/rules')
      .set('Authorization', `Bearer ${managerT}`)
      .send(rulePayload())
      .expect(201);
    expect(res.body.id).toBeTruthy();
  });

  it('manager cannot delete a rule (403)', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/rules')
      .set('Authorization', `Bearer ${adminT}`)
      .send(rulePayload())
      .expect(201);
    await request(app.getHttpServer())
      .delete(`/api/v1/rules/${created.body.id}`)
      .set('Authorization', `Bearer ${managerT}`)
      .expect(403);
  });

  it('admin can delete a rule with no alerts (200)', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/rules')
      .set('Authorization', `Bearer ${adminT}`)
      .send(rulePayload())
      .expect(201);
    const res = await request(app.getHttpServer())
      .delete(`/api/v1/rules/${created.body.id}`)
      .set('Authorization', `Bearer ${adminT}`)
      .expect(200);
    expect(res.body.deleted).toBe(true);
  });

  it('manager can toggle a rule', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/rules')
      .set('Authorization', `Bearer ${adminT}`)
      .send(rulePayload())
      .expect(201);
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/rules/${created.body.id}/toggle`)
      .set('Authorization', `Bearer ${managerT}`)
      .expect(200);
    expect(res.body.enabled).toBe(false);
  });

  it('operator cannot toggle a rule (403)', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/rules')
      .set('Authorization', `Bearer ${adminT}`)
      .send(rulePayload())
      .expect(201);
    await request(app.getHttpServer())
      .patch(`/api/v1/rules/${created.body.id}/toggle`)
      .set('Authorization', `Bearer ${operatorT}`)
      .expect(403);
  });

  it('operator cannot read audit logs (403)', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${operatorT}`)
      .expect(403);
  });

  it('manager cannot read audit logs (403)', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${managerT}`)
      .expect(403);
  });

  it('admin can read audit logs (200)', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${adminT}`)
      .expect(200);
    expect(Array.isArray(res.body.data)).toBe(true);
  });

  it('operator cannot list users (403)', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${operatorT}`)
      .expect(403);
  });

  it('manager can list users (200) and passwordHash is not present', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${managerT}`)
      .expect(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    for (const u of res.body.data) {
      expect(u.passwordHash).toBeUndefined();
    }
  });
});