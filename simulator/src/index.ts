/**
 * AgriSense Virtual Sensor Simulator
 *
 * Assumptions (documented for the assessment):
 * - Timestamps are generated in UTC ISO 8601 format (`new Date().toISOString()`).
 * - Normal ranges per sensor type:
 *     SOIL_MOISTURE   : 35–65 %
 *     AIR_TEMPERATURE : 18–30 °C
 *     AIR_HUMIDITY    : 45–75 %
 *     WATER_FLOW      : 8–18 L/min
 *     RESERVOIR_LEVEL : 50–90 %
 * - Abnormal ranges intentionally violate the seeded org rules:
 *     SOIL_MOISTURE   : 12–24 %  (< 30 threshold)
 *     AIR_TEMPERATURE : 39–46 °C (> 38 threshold)
 *     WATER_FLOW      : 48–70 L/min (> 45 threshold)
 *     RESERVOIR_LEVEL : 8–16 %   (< 20 threshold)
 * - Modes:
 *     normal     : all devices emit normal values
 *     abnormal   : all devices emit abnormal values (triggers alerts/incidents)
 *     disconnect : stop sending for target devices (default all) so backend marks them OFFLINE
 *     duplicate  : send the same recordedAt twice to demonstrate idempotent ingest
 *     mixed      : ~80% normal, ~20% abnormal, occasional duplicates, occasional skips
 */
import * as dotenv from 'dotenv';
dotenv.config();
type DeviceType =
  | 'SOIL_MOISTURE'
  | 'AIR_TEMPERATURE'
  | 'AIR_HUMIDITY'
  | 'WATER_FLOW'
  | 'RESERVOIR_LEVEL';

interface DeviceDto {
  id: string;
  organizationId: string;
  zoneId: string;
  name: string;
  deviceType: DeviceType;
  serialNumber: string;
  status: string;
}

interface EnvConfig {
  apiUrl: string;
  email: string;
  password: string;
  intervalMs: number;
  mode: 'normal' | 'abnormal' | 'disconnect' | 'duplicate' | 'mixed';
  targetSerial?: string;
  maxDevices: number;
}

function readConfig(): EnvConfig {
  const modeRaw = (process.env.SIM_MODE ?? 'normal').toLowerCase();
  const mode = (
    ['normal', 'abnormal', 'disconnect', 'duplicate', 'mixed'].includes(modeRaw)
      ? modeRaw
      : 'normal'
  ) as EnvConfig['mode'];

  return {
    apiUrl: (process.env.SIM_API_URL ?? 'http://localhost:3000/api/v1').replace(
      /\/$/,
      '',
    ),
    email: process.env.SIM_EMAIL ?? 'manager@alpha.test',
    password: process.env.SIM_PASSWORD ?? 'Password123!',
    intervalMs: Number(process.env.SIM_INTERVAL_MS ?? 5000),
    mode,
    targetSerial: process.env.SIM_TARGET_SERIAL,
    maxDevices: Number(process.env.SIM_MAX_DEVICES ?? 50),
  };
}

function randBetween(min: number, max: number, decimals = 2): number {
  const value = Math.random() * (max - min) + min;
  return Number(value.toFixed(decimals));
}

function unitFor(type: DeviceType): string {
  switch (type) {
    case 'SOIL_MOISTURE':
    case 'AIR_HUMIDITY':
    case 'RESERVOIR_LEVEL':
      return '%';
    case 'AIR_TEMPERATURE':
      return '°C';
    case 'WATER_FLOW':
      return 'L/min';
  }
}

function normalValue(type: DeviceType): number {
  switch (type) {
    case 'SOIL_MOISTURE':
      return randBetween(35, 65, 1);
    case 'AIR_TEMPERATURE':
      return randBetween(18, 30, 1);
    case 'AIR_HUMIDITY':
      return randBetween(45, 75, 1);
    case 'WATER_FLOW':
      return randBetween(8, 18, 1);
    case 'RESERVOIR_LEVEL':
      return randBetween(50, 90, 1);
  }
}

function abnormalValue(type: DeviceType): number {
  switch (type) {
    case 'SOIL_MOISTURE':
      return randBetween(12, 24, 1);
    case 'AIR_TEMPERATURE':
      return randBetween(39, 46, 1);
    case 'AIR_HUMIDITY':
      return randBetween(10, 20, 1);
    case 'WATER_FLOW':
      return randBetween(48, 70, 1);
    case 'RESERVOIR_LEVEL':
      return randBetween(8, 16, 1);
  }
}

async function apiFetch<T>(
  url: string,
  options: RequestInit & { token?: string } = {},
): Promise<T> {
  const { token, headers, ...rest } = options;
  const res = await fetch(url, {
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers ?? {}),
    },
  });

  const text = await res.text();
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }

  if (!res.ok) {
    throw new Error(
      `HTTP ${res.status} ${res.statusText} for ${url}: ${JSON.stringify(body)}`,
    );
  }

  return body as T;
}

async function login(cfg: EnvConfig): Promise<string> {
  const res = await apiFetch<{ accessToken: string }>(
    `${cfg.apiUrl}/auth/login`,
    {
      method: 'POST',
      body: JSON.stringify({ email: cfg.email, password: cfg.password }),
    },
  );
  return res.accessToken;
}

async function fetchDevices(
  cfg: EnvConfig,
  token: string,
): Promise<DeviceDto[]> {
  const res = await apiFetch<{ data: DeviceDto[]; total: number }>(
    `${cfg.apiUrl}/devices?limit=${cfg.maxDevices}`,
    { method: 'GET', token },
  );
  return res.data.filter((d) => d.status === 'ACTIVE');
}

interface ReadingPayload {
  deviceId: string;
  recordedAt: string;
  value: number;
  unit: string;
}

async function ingestReading(
  cfg: EnvConfig,
  token: string,
  payload: ReadingPayload,
): Promise<unknown> {
  return apiFetch(`${cfg.apiUrl}/telemetry`, {
    method: 'POST',
    token,
    body: JSON.stringify(payload),
  });
}

async function run(): Promise<void> {
  const cfg = readConfig();
  console.log('=== AgriSense Simulator ===');
  console.log(`API:        ${cfg.apiUrl}`);
  console.log(`Account:    ${cfg.email}`);
  console.log(`Mode:       ${cfg.mode}`);
  console.log(`Interval:   ${cfg.intervalMs} ms`);
  if (cfg.targetSerial) {
    console.log(`Target SN:  ${cfg.targetSerial}`);
  }

  let token = await login(cfg);
  let devices = await fetchDevices(cfg, token);

  console.log(`Loaded ${devices.length} active device(s).`);
  if (devices.length < 20) {
    console.warn(
      `Warning: brief requires at least 20 virtual sensors; currently ${devices.length}. Check seed data / org account.`,
    );
  }

  let lastDuplicateByDevice = new Map<string, ReadingPayload>();
  let tick = 0;

  const loop = async () => {
    tick++;
    try {
      // Refresh token/login if needed every 10 ticks (~50s) to avoid 15m expiry during long runs
      if (tick % 10 === 1) {
        try {
          token = await login(cfg);
          devices = await fetchDevices(cfg, token);
        } catch (err) {
          console.error('Re-auth failed, will retry next tick:', err);
          return;
        }
      }

      const nowIso = new Date().toISOString();

      // Disconnect mode: skip sending so backend missing-readings job marks OFFLINE after window
      if (cfg.mode === 'disconnect') {
        const skipped = cfg.targetSerial
          ? devices.filter((d) => d.serialNumber === cfg.targetSerial)
          : devices;
        console.log(
          `[tick ${tick}] DISCONNECT mode — skipped ${skipped.length} device(s) at ${nowIso}`,
        );
        return;
      }

      // Duplicate mode: resend previous payload for target device(s) with exact same recordedAt
      if (cfg.mode === 'duplicate') {
        const targets = cfg.targetSerial
          ? devices.filter((d) => d.serialNumber === cfg.targetSerial)
          : devices.slice(0, 3);

        for (const device of targets) {
          const prev = lastDuplicateByDevice.get(device.id);
          const payload: ReadingPayload =
            prev ??
            {
              deviceId: device.id,
              recordedAt: nowIso,
              value: normalValue(device.deviceType),
              unit: unitFor(device.deviceType),
            };

          const first = await ingestReading(cfg, token, payload);
          const second = await ingestReading(cfg, token, payload);
          console.log(
            `[tick ${tick}] DUPLICATE sent for ${device.serialNumber}: first=${JSON.stringify(first)} second=${JSON.stringify(second)}`,
          );
        }
        return;
      }

      let sent = 0;
      let abnormalCount = 0;

      for (const device of devices) {
        // In mixed mode, occasionally skip a device to simulate intermittent gap
        if (cfg.mode === 'mixed' && Math.random() < 0.1) {
          continue;
        }

        const isAbnormal =
          cfg.mode === 'abnormal' ||
          (cfg.mode === 'mixed' && Math.random() < 0.2);

        const value = isAbnormal
          ? abnormalValue(device.deviceType)
          : normalValue(device.deviceType);

        const payload: ReadingPayload = {
          deviceId: device.id,
          recordedAt: new Date().toISOString(),
          value,
          unit: unitFor(device.deviceType),
        };

        await ingestReading(cfg, token, payload);
        lastDuplicateByDevice.set(device.id, payload);
        sent++;
        if (isAbnormal) abnormalCount++;
      }

      console.log(
        `[tick ${tick}] ${cfg.mode}: sent=${sent}, abnormal=${abnormalCount} at ${nowIso}`,
      );
    } catch (err) {
      console.error(`[tick ${tick}] Error:`, err);
    }
  };

  await loop();
  setInterval(loop, cfg.intervalMs);
}

run().catch((err) => {
  console.error('Simulator fatal error:', err);
  process.exit(1);
});