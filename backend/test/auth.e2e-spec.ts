import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { createTestApp, seedBaseFixture, truncateAll, login, TestFixture, TEST_PASSWORD } from './helpers';

describe('Auth (e2e)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let fixture: TestFixture;

  beforeAll(async () => {
    ({ app, dataSource: ds } = await createTestApp());
    await truncateAll(ds);
    fixture = await seedBaseFixture(ds);
  });

  afterAll(async () => {
    await truncateAll(ds);
    await app.close();
  });

  it('POST /auth/login returns tokens for valid credentials', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@alpha.test', password: TEST_PASSWORD })
      .expect(200);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeTruthy();
    expect(res.body.expiresIn).toBeTruthy();
  });

  it('POST /auth/login returns 401 for wrong password', async () => {
  await request(app.getHttpServer())
    .post('/api/v1/auth/login')
    .send({ email: 'admin@alpha.test', password: 'wrongPassword123' })
    .expect(401);
});

  it('POST /auth/login returns 401 for unknown email', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@alpha.test', password: TEST_PASSWORD })
      .expect(401);
  });

  it('GET /auth/me returns 401 without token', async () => {
    await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
  });

  it('GET /auth/me returns authenticated user', async () => {
    const { accessToken } = await login(app, 'admin@alpha.test');
    const res = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(res.body.email).toBe('admin@alpha.test');
    expect(res.body.role).toBe('PLATFORM_ADMIN');
    expect(res.body.organizationId).toBe(fixture.orgAlphaId);
  });

  it('POST /auth/refresh rotates tokens and old token is rejected', async () => {
    const { refreshToken } = await login(app, 'admin@alpha.test');
    const r1 = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken })
      .expect(200);
    expect(r1.body.refreshToken).not.toBe(refreshToken);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken })
      .expect(401);
  });

  it('POST /auth/logout revokes the refresh token', async () => {
    const { refreshToken } = await login(app, 'admin@alpha.test');
    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .send({ refreshToken })
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken })
      .expect(401);
  });
});