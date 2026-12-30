import 'reflect-metadata';
import * as argon2 from 'argon2';
import dataSource from '../data-source';
import { Organization } from '../entities/organization.entity';
import { User, UserRole, UserStatus } from '../entities/user.entity';
import { Crop } from '../entities/crop.entity';
import { Farm, FarmStatus } from '../entities/farm.entity';
import { Zone, ZoneStatus } from '../entities/zone.entity';
import {
  Device,
  DeviceType,
  DeviceStatus,
  ConnectivityStatus,
} from '../entities/device.entity';
import {
  TelemetryReading,
  ReadingQuality,
} from '../entities/telemetry-reading.entity';
import {
  Rule,
  RuleCondition,
  RuleScopeType,
  AlertSeverity,
} from '../entities/rule.entity';

async function truncateAll() {
  await dataSource.query('SET FOREIGN_KEY_CHECKS = 0');
  const tables = [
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
  for (const table of tables) {
    await dataSource.query(`TRUNCATE TABLE \`${table}\``);
  }
  await dataSource.query('SET FOREIGN_KEY_CHECKS = 1');
}

async function main() {
  await dataSource.initialize();
  const existingOrgs = await dataSource.getRepository(Organization).count();
if (existingOrgs > 0 && process.env.FORCE_SEED !== 'true') {
  console.log(`[seed] skipped: ${existingOrgs} organization(s) exist`);
  await dataSource.destroy();
  return;
}
  console.log('Connected. Resetting tables...');
  await truncateAll();

  const orgRepo = dataSource.getRepository(Organization);
  const userRepo = dataSource.getRepository(User);
  const cropRepo = dataSource.getRepository(Crop);
  const farmRepo = dataSource.getRepository(Farm);
  const zoneRepo = dataSource.getRepository(Zone);
  const deviceRepo = dataSource.getRepository(Device);
  const ruleRepo = dataSource.getRepository(Rule);
  const readingRepo = dataSource.getRepository(TelemetryReading);

  // Hash once for all demo users (same password) to keep seeding fast
  const passwordHash = await argon2.hash('Password123!', {
    type: argon2.argon2id,
  });

  // 1. Organizations
  const alpha = await orgRepo.save(
    orgRepo.create({ name: 'Alpha Agro', slug: 'alpha-agro' }),
  );
  const beta = await orgRepo.save(
    orgRepo.create({ name: 'Beta Farms', slug: 'beta-farms' }),
  );

  // 2. Users (password for all demo accounts: Password123!)
  const alphaAdmin = await userRepo.save(
    userRepo.create({
      organizationId: alpha.id,
      email: 'admin@alpha.test',
      passwordHash,
      fullName: 'Alpha Admin',
      role: UserRole.PLATFORM_ADMIN,
      status: UserStatus.ACTIVE,
    }),
  );
  const alphaManager = await userRepo.save(
    userRepo.create({
      organizationId: alpha.id,
      email: 'manager@alpha.test',
      passwordHash,
      fullName: 'Alpha Farm Manager',
      role: UserRole.FARM_MANAGER,
      status: UserStatus.ACTIVE,
    }),
  );
  await userRepo.save(
    userRepo.create({
      organizationId: alpha.id,
      email: 'operator@alpha.test',
      passwordHash,
      fullName: 'Alpha Operator',
      role: UserRole.OPERATOR,
      status: UserStatus.ACTIVE,
    }),
  );

  await userRepo.save(
    userRepo.create({
      organizationId: beta.id,
      email: 'admin@beta.test',
      passwordHash,
      fullName: 'Beta Admin',
      role: UserRole.PLATFORM_ADMIN,
      status: UserStatus.ACTIVE,
    }),
  );
  await userRepo.save(
    userRepo.create({
      organizationId: beta.id,
      email: 'manager@beta.test',
      passwordHash,
      fullName: 'Beta Farm Manager',
      role: UserRole.FARM_MANAGER,
      status: UserStatus.ACTIVE,
    }),
  );

  // 3. Crops
  const [tomatoA, wheatA, oliveA] = await cropRepo.save([
    cropRepo.create({ organizationId: alpha.id, name: 'Tomato', variety: 'Roma' }),
    cropRepo.create({ organizationId: alpha.id, name: 'Wheat', variety: 'Durum' }),
    cropRepo.create({ organizationId: alpha.id, name: 'Olive', variety: 'Chemlali' }),
  ]);

  const [citrusB, tomatoB] = await cropRepo.save([
    cropRepo.create({ organizationId: beta.id, name: 'Citrus', variety: 'Orange' }),
    cropRepo.create({ organizationId: beta.id, name: 'Tomato', variety: 'Cherry' }),
  ]);

  // 4. Farms
  const [alphaNorth, alphaSouth] = await farmRepo.save([
    farmRepo.create({
      organizationId: alpha.id,
      name: 'Oasis North Farm',
      locationText: 'Gabès North',
      areaHectares: '12.50',
      status: FarmStatus.ACTIVE,
    }),
    farmRepo.create({
      organizationId: alpha.id,
      name: 'Oasis South Farm',
      locationText: 'Gabès South',
      areaHectares: '8.00',
      status: FarmStatus.ACTIVE,
    }),
  ]);

  const betaValley = await farmRepo.save(
    farmRepo.create({
      organizationId: beta.id,
      name: 'Green Valley Farm',
      locationText: 'Médenine',
      areaHectares: '15.00',
      status: FarmStatus.ACTIVE,
    }),
  );

  // 5. Zones (5 total)
  const zones = await zoneRepo.save([
    zoneRepo.create({
      organizationId: alpha.id,
      farmId: alphaNorth.id,
      cropId: tomatoA.id,
      name: 'North Zone A1',
      areaHectares: '5.00',
      status: ZoneStatus.ACTIVE,
    }),
    zoneRepo.create({
      organizationId: alpha.id,
      farmId: alphaNorth.id,
      cropId: wheatA.id,
      name: 'North Zone A2',
      areaHectares: '4.50',
      status: ZoneStatus.ACTIVE,
    }),
    zoneRepo.create({
      organizationId: alpha.id,
      farmId: alphaSouth.id,
      cropId: oliveA.id,
      name: 'South Zone A3',
      areaHectares: '6.00',
      status: ZoneStatus.ACTIVE,
    }),
        zoneRepo.create({
      organizationId: alpha.id,
      farmId: alphaSouth.id,
      cropId: oliveA.id,
      name: 'South Zone A4',
      areaHectares: '5.50',
      status: ZoneStatus.ACTIVE,
    }),
    zoneRepo.create({
      organizationId: beta.id,
      farmId: betaValley.id,
      cropId: citrusB.id,
      name: 'Valley Zone B1',
      areaHectares: '8.00',
      status: ZoneStatus.ACTIVE,
    }),
    zoneRepo.create({
      organizationId: beta.id,
      farmId: betaValley.id,
      cropId: tomatoB.id,
      name: 'Valley Zone B2',
      areaHectares: '7.00',
      status: ZoneStatus.ACTIVE,
    }),
  ]);

  // 6. Devices: 5 sensor types per zone => 25 devices total
  const deviceSpecs: {
    type: DeviceType;
    suffix: string;
    label: string;
    unit: string;
    normalValue: number;
  }[] = [
    { type: DeviceType.SOIL_MOISTURE, suffix: 'SM', label: 'Soil Moisture', unit: '%', normalValue: 45 },
    { type: DeviceType.AIR_TEMPERATURE, suffix: 'AT', label: 'Air Temperature', unit: '°C', normalValue: 24 },
    { type: DeviceType.AIR_HUMIDITY, suffix: 'AH', label: 'Air Humidity', unit: '%', normalValue: 60 },
    { type: DeviceType.WATER_FLOW, suffix: 'WF', label: 'Water Flow', unit: 'L/min', normalValue: 12 },
    { type: DeviceType.RESERVOIR_LEVEL, suffix: 'RL', label: 'Reservoir Level', unit: '%', normalValue: 75 },
  ];

  const devices: Device[] = [];
  for (let i = 0; i < zones.length; i++) {
    const zone = zones[i];
    for (const spec of deviceSpecs) {
      devices.push(
        deviceRepo.create({
          organizationId: zone.organizationId,
          zoneId: zone.id,
          name: `${zone.name} ${spec.label}`,
          deviceType: spec.type,
          serialNumber: `SN-${i + 1}-${spec.suffix}`,
          connectivityStatus: ConnectivityStatus.ONLINE,
          lastSeenAt: new Date(),
          status: DeviceStatus.ACTIVE,
        }),
      );
    }
  }
  const savedDevices = await deviceRepo.save(devices);

  // 7. Rules (Org-scoped defaults)
  const makeOrgRules = (orgId: string, createdBy: string) => [
    ruleRepo.create({
      organizationId: orgId,
      name: 'Low Soil Moisture',
      deviceType: DeviceType.SOIL_MOISTURE,
      condition: RuleCondition.BELOW,
      threshold: '30.0000',
      windowSeconds: null,
      severity: AlertSeverity.WARNING,
      cooldownSeconds: 300,
      escalationMinutes: 15,
      enabled: true,
      scopeType: RuleScopeType.ORG,
      scopeId: orgId,
      createdBy,
    }),
    ruleRepo.create({
      organizationId: orgId,
      name: 'Excessive Air Temperature',
      deviceType: DeviceType.AIR_TEMPERATURE,
      condition: RuleCondition.ABOVE,
      threshold: '38.0000',
      windowSeconds: null,
      severity: AlertSeverity.CRITICAL,
      cooldownSeconds: 300,
      escalationMinutes: 10,
      enabled: true,
      scopeType: RuleScopeType.ORG,
      scopeId: orgId,
      createdBy,
    }),
    ruleRepo.create({
      organizationId: orgId,
      name: 'Low Reservoir Level',
      deviceType: DeviceType.RESERVOIR_LEVEL,
      condition: RuleCondition.BELOW,
      threshold: '20.0000',
      windowSeconds: null,
      severity: AlertSeverity.CRITICAL,
      cooldownSeconds: 600,
      escalationMinutes: 15,
      enabled: true,
      scopeType: RuleScopeType.ORG,
      scopeId: orgId,
      createdBy,
    }),
    ruleRepo.create({
      organizationId: orgId,
      name: 'Abnormal Water Flow',
      deviceType: DeviceType.WATER_FLOW,
      condition: RuleCondition.ABOVE,
      threshold: '45.0000',
      windowSeconds: null,
      severity: AlertSeverity.WARNING,
      cooldownSeconds: 300,
      escalationMinutes: 15,
      enabled: true,
      scopeType: RuleScopeType.ORG,
      scopeId: orgId,
      createdBy,
    }),
    ruleRepo.create({
      organizationId: orgId,
      name: 'Missing Sensor Readings',
      deviceType: DeviceType.SOIL_MOISTURE,
      condition: RuleCondition.MISSING,
      threshold: null,
      windowSeconds: 180,
      severity: AlertSeverity.WARNING,
      cooldownSeconds: 300,
      escalationMinutes: 15,
      enabled: true,
      scopeType: RuleScopeType.ORG,
      scopeId: orgId,
      createdBy,
    }),
  ];

  await ruleRepo.save([
    ...makeOrgRules(alpha.id, alphaManager.id),
    ...makeOrgRules(beta.id, alphaAdmin.id),
  ]);

  // 8. Initial readings (one per device, normal values)
  const now = Date.now();
  const readings: TelemetryReading[] = [];
  for (const device of savedDevices) {
    const spec = deviceSpecs.find((s) => s.type === device.deviceType)!;
    readings.push(
      readingRepo.create({
        organizationId: device.organizationId,
        deviceId: device.id,
        zoneId: device.zoneId,
        recordedAt: new Date(now - 60_000),
        value: String(spec.normalValue),
        unit: spec.unit,
        quality: ReadingQuality.GOOD,
      }),
    );
  }
  await readingRepo.save(readings);

  console.log('Seed complete:');
  console.log('  Organizations: 2');
  console.log('  Users: 5 (password for all: Password123!)');
  console.log('    admin@alpha.test (PLATFORM_ADMIN)');
  console.log('    manager@alpha.test (FARM_MANAGER)');
  console.log('    operator@alpha.test (OPERATOR)');
  console.log('    admin@beta.test (PLATFORM_ADMIN)');
  console.log('    manager@beta.test (FARM_MANAGER)');
  console.log(`  Devices: ${savedDevices.length}`);
  console.log(`  Readings: ${readings.length}`);

  await dataSource.destroy();
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});