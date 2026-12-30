import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import * as argon2 from 'argon2';
import { createConnection } from 'mysql2/promise';
import request from 'supertest';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(__dirname, '..', '..', '.env') , quiet: true });
dotenv.config({ path: path.resolve(__dirname, '..', '.env') , quiet: true }); 

export const TEST_DB = process.env.MYSQL_TEST_DATABASE || 'agrisense_test';
export const TEST_PASSWORD = 'Password123!';

async function ensureTestDb(): Promise<void> {
  const conn = await createConnection({
    host: process.env.MYSQL_HOST ?? '127.0.0.1',
    port: Number(process.env.MYSQL_PORT ?? 3306),
    user: process.env.MYSQL_USER ?? 'agrisense',
    password: process.env.MYSQL_PASSWORD ?? 'agrisense',
    allowPublicKeyRetrieval: true,  
  });
  await conn.query(
    `CREATE DATABASE IF NOT EXISTS \`${TEST_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  );
  await conn.end();
}

export async function createTestApp(): Promise<{
  app: INestApplication;
  dataSource: DataSource;
}> {
  // Must set env BEFORE AppModule is imported (dynamic import defers it)
  process.env.MYSQL_DATABASE = TEST_DB;
  process.env.JWT_ACCESS_SECRET =
    process.env.JWT_ACCESS_SECRET ?? 'test-access-secret-min-32-characters-long';
  process.env.JWT_ACCESS_EXPIRES_IN = process.env.JWT_ACCESS_EXPIRES_IN ?? '15m';

  await ensureTestDb();

  const { AppModule } = await import('../src/app.module');
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  await app.init();

  const dataSource = app.get(DataSource);
  // Run migrations if not already applied (idempotent).
  const ran = await dataSource.runMigrations();
  // eslint-disable-next-line no-console
  if (ran.length) console.log(`Ran ${ran.length} migration(s) on ${TEST_DB}`);

  return { app, dataSource };
}

const TABLES = [
  'incident_events',
  'incidents',
  'alerts',
  'audit_logs',
  'telemetry_readings',
  'rules',
  'refresh_tokens',
  'devices',
  'zones',
  'farms',
  'crops',
  'users',
  'organizations',
];

export async function truncateAll(ds: DataSource): Promise<void> {
  await ds.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const t of TABLES) {
    await ds.query(`TRUNCATE TABLE \`${t}\``);
  }
  await ds.query('SET FOREIGN_KEY_CHECKS = 1');
}

export interface TestFixture {
  orgAlphaId: string;
  orgBetaId: string;
  adminAlphaId: string;
  managerAlphaId: string;
  operatorAlphaId: string;
  adminBetaId: string;
}

export async function seedBaseFixture(ds: DataSource): Promise<TestFixture> {
  const q = async (sql: string, params: unknown[]) => {
  return (await ds.query(sql, params)) as any;
  };

  const orgRowsA = await q(
    `INSERT INTO organizations (id, name, slug) VALUES (UUID(), 'Alpha Agro', 'alpha-agro')`,
    [],
  );
  const orgRowsB = await q(
    `INSERT INTO organizations (id, name, slug) VALUES (UUID(), 'Beta Farms', 'beta-farms')`,
    [],
  );
  const [orgA] = await q(`SELECT id FROM organizations WHERE slug = 'alpha-agro'`, []);
  const [orgB] = await q(`SELECT id FROM organizations WHERE slug = 'beta-farms'`, []);

  const mkHash = () => argon2.hash(TEST_PASSWORD, { type: argon2.argon2id });

  const insertUser = async (
    orgId: string,
    email: string,
    fullName: string,
    role: string,
  ): Promise<string> => {
    const id = (await q(`SELECT UUID() AS id`, []))[0].id as string;
    await q(
      `INSERT INTO users (id, organization_id, email, password_hash, full_name, role, status)
       VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')`,
      [id, orgId, email, await mkHash(), fullName, role],
    );
    return id;
  };

  const adminAlphaId = await insertUser(orgA.id, 'admin@alpha.test', 'Alpha Admin', 'PLATFORM_ADMIN');
  const managerAlphaId = await insertUser(orgA.id, 'manager@alpha.test', 'Alpha Manager', 'FARM_MANAGER');
  const operatorAlphaId = await insertUser(orgA.id, 'operator@alpha.test', 'Alpha Operator', 'OPERATOR');
  const adminBetaId = await insertUser(orgB.id, 'admin@beta.test', 'Beta Admin', 'PLATFORM_ADMIN');

  return {
    orgAlphaId: orgA.id,
    orgBetaId: orgB.id,
    adminAlphaId,
    managerAlphaId,
    operatorAlphaId,
    adminBetaId,
  };
}

export async function login(
  app: INestApplication,
  email: string,
  password = TEST_PASSWORD,
): Promise<{ accessToken: string; refreshToken: string }> {
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/login')
    .send({ email, password })
    .expect(200);
  return { accessToken: res.body.accessToken, refreshToken: res.body.refreshToken };
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/** Minimal domain fixtures used by several test files */
export async function seedAlphaFarmZoneDevice(
  ds: DataSource,
  orgId: string,
): Promise<{ farmId: string; zoneId: string; deviceId: string }> {
  const [f] = await ds.query(
    `SELECT UUID() AS id`,
    [],
  );
  const farmId = (f as any).id;
  await ds.query(
    `INSERT INTO farms (id, organization_id, name, status) VALUES (?, ?, 'Test Farm', 'ACTIVE')`,
    [farmId, orgId],
  );

  const [z] = await ds.query(`SELECT UUID() AS id`, []);
  const zoneId = (z as any).id;
  await ds.query(
    `INSERT INTO zones (id, organization_id, farm_id, name, status) VALUES (?, ?, ?, 'Test Zone', 'ACTIVE')`,
    [zoneId, orgId, farmId],
  );

  const [d] = await ds.query(`SELECT UUID() AS id`, []);
  const deviceId = (d as any).id;
  await ds.query(
    `INSERT INTO devices (id, organization_id, zone_id, name, device_type, serial_number, connectivity_status, status)
     VALUES (?, ?, ?, 'Test Device', 'SOIL_MOISTURE', 'TEST-SM-1', 'ONLINE', 'ACTIVE')`,
    [deviceId, orgId, zoneId],
  );

  return { farmId, zoneId, deviceId };
}

export async function seedRule(
  ds: DataSource,
  orgId: string,
  createdBy: string,
  overrides: Partial<{
    name: string;
    deviceType: string;
    condition: string;
    threshold: number | null;
    windowSeconds: number | null;
    severity: string;
    cooldownSeconds: number;
    escalationMinutes: number | null;
    scopeType: string;
    scopeId: string;
    enabled: boolean;
  }> = {},
): Promise<string> {
  const r = {
    name: `Test Rule ${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    deviceType: 'SOIL_MOISTURE',
    condition: 'BELOW',
    threshold: 30,
    windowSeconds: null,
    severity: 'WARNING',
    cooldownSeconds: 300,
    escalationMinutes: null,
    scopeType: 'ORG',
    scopeId: orgId,
    enabled: true,
    ...overrides,
  };

  const [row] = await ds.query(`SELECT UUID() AS id`, []);
  const id = (row as any).id;
  await ds.query(
  `INSERT INTO rules
    (id, organization_id, name, device_type, \`condition\`, threshold, window_seconds,
     severity, cooldown_seconds, escalation_minutes, enabled, scope_type, scope_id, created_by)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  [
    id,
    orgId,
    r.name,
    r.deviceType,
    r.condition,
    r.threshold != null ? String(r.threshold) : null,
    r.windowSeconds,
    r.severity,
    r.cooldownSeconds,
    r.escalationMinutes,
    r.enabled ? 1 : 0,
    r.scopeType,
    r.scopeId,
    createdBy,
  ],
);
  return id;
}