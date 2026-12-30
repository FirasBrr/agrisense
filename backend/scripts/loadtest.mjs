import autocannon from 'autocannon';

const API = process.env.API_URL ?? 'http://localhost:3000/api/v1';
const EMAIL = process.env.LOAD_EMAIL ?? 'manager@alpha.test';
const PASSWORD = process.env.LOAD_PASSWORD ?? 'Password123!';

const CONNECTIONS = Number(process.env.LOAD_CONNECTIONS ?? 10);
const DURATION = Number(process.env.LOAD_DURATION ?? 20);
const BATCH = Number(process.env.LOAD_BATCH ?? 20);
const DISTINCT_PAYLOADS = Number(process.env.LOAD_PAYLOADS ?? 200);

const normalByType = {
  SOIL_MOISTURE: 45,
  AIR_TEMPERATURE: 25,
  AIR_HUMIDITY: 60,
  WATER_FLOW: 12,
  RESERVOIR_LEVEL: 70,
};

async function main() {
  // 1) Login
  const loginRes = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  if (!loginRes.ok) {
    console.error('Login failed:', loginRes.status, await loginRes.text());
    process.exit(1);
  }
  const { accessToken } = await loginRes.json();

  // 2) Get devices
  const devRes = await fetch(`${API}/devices?limit=100`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const { data: devices } = await devRes.json();
  if (!devices?.length) {
    console.error('No active devices — run `npm run seed` first');
    process.exit(1);
  }
  console.log(`Loaded ${devices.length} devices, generating ${DISTINCT_PAYLOADS} distinct payloads of ${BATCH} readings each`);

  // 3) Pre-generate payloads with distinct timestamps.
  const requests = [];
  const baseTime = Date.now() - 72 * 3600_000; // 72 h ago
  for (let i = 0; i < DISTINCT_PAYLOADS; i++) {
    const readings = [];
    for (let j = 0; j < BATCH; j++) {
      const n = i * BATCH + j;
      const dev = devices[n % devices.length];
      readings.push({
        deviceId: dev.id,
        recordedAt: new Date(baseTime + n * 1000).toISOString(),
        value: normalByType[dev.deviceType] ?? 40,
      });
    }
    requests.push({ body: JSON.stringify({ readings }) });
  }

  // 4) Probe one request manually — prints the actual error if there is one.
  {
    const probe = await fetch(`${API}/telemetry/batch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: requests[0].body,
    });
    const text = await probe.text();
    console.log(`Probe: status=${probe.status} body=${text.slice(0, 300)}`);
    if (!probe.ok) {
      console.error('Probe failed — aborting load test. Fix the 4xx above first.');
      process.exit(1);
    }
  }

  // 5) Run autocannon with the pre-generated requests array.
  const instance = autocannon(
    {
      url: `${API}/telemetry/batch`,
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${accessToken}`,
      },
      connections: CONNECTIONS,
      duration: DURATION,
      requests,
    },
    (err, result) => {
      if (err) {
        console.error(err);
        process.exit(1);
      }
      const summary = {
        workload: {
          endpoint: 'POST /api/v1/telemetry/batch',
          connections: CONNECTIONS,
          durationSec: result.duration,
          batchSize: BATCH,
          distinctPayloads: DISTINCT_PAYLOADS,
          readingsPerSecAvg: Math.round(result.requests.average * BATCH),
        },
        requests: {
          total: result.requests.total,
          perSecAvg: result.requests.average,
          perSecMax: result.requests.max,
        },
        latencyMs: {
          p50: result.latency.p50,
          p95: result.latency.p95,
          p99: result.latency.p99,
          max: result.latency.max,
        },
        errors: result.errors,
        timeouts: result.timeouts,
        non2xx: result.non2xx,
        throughputBytesPerSecAvg: result.throughput.average,
      };
      console.log(JSON.stringify(summary, null, 2));
    },
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});