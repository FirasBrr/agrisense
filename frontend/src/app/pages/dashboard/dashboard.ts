import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { RealtimeService } from '../../core/realtime.service';
import {
  AnalyticsSummary,
  Device,
  Recommendation,
  TelemetryReading,
  Zone,
} from '../../core/models';
import { timeAgo } from '../../core/format';

interface LatestView {
  value: number;
  unit: string;
  recordedAt: string;
  previous?: number;
}

interface ZoneHealth {
  id: string;
  name: string;
  moisture: number | null;
  status: 'ok' | 'warning' | 'critical' | 'none';
}

interface ChartPoint {
  label: string;
  value: number;
}

interface ChartSeries {
  moisture: ChartPoint[];
  flow: ChartPoint[];
  maxMoisture: number;
  maxFlow: number;
}

type RangeKey = '6h' | '24h' | '7d';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
})
export class Dashboard implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private realtime = inject(RealtimeService);

  summary = signal<AnalyticsSummary | null>(null);
  devices = signal<Device[]>([]);
  zones = signal<Zone[]>([]);
  latest = signal<Record<string, LatestView>>({});
  sparklines = signal<Record<string, string>>({});
  readingsSparkline = signal<string>('');
  chart = signal<ChartSeries>({ moisture: [], flow: [], maxMoisture: 50, maxFlow: 50 });
  recommendation = signal<Recommendation | null>(null);
  range = signal<RangeKey>('24h');

  loading = signal(true);
  error = signal<string | null>(null);
  liveUpdates = signal(0);
  readonly connected = this.realtime.connected;

  private unsubs: Array<() => void> = [];
  private chartReloadTimer: ReturnType<typeof setTimeout> | null = null;

  zoneHealth = computed<ZoneHealth[]>(() => {
    const devicesByZone = new Map<string, Device[]>();
    for (const d of this.devices()) {
      const list = devicesByZone.get(d.zoneId) ?? [];
      list.push(d);
      devicesByZone.set(d.zoneId, list);
    }

    const result: ZoneHealth[] = [];
    for (const z of this.zones()) {
      if (z.status !== 'ACTIVE') continue;
      const soilDevices = (devicesByZone.get(z.id) ?? []).filter(
        (d) => d.deviceType === 'SOIL_MOISTURE',
      );
      let moisture: number | null = null;
      for (const d of soilDevices) {
        const reading = this.latest()[d.id];
        if (reading) {
          moisture = reading.value;
          break;
        }
      }
      let status: ZoneHealth['status'] = 'none';
      if (moisture !== null) {
        if (moisture < 25) status = 'critical';
        else if (moisture < 35) status = 'warning';
        else status = 'ok';
      }
      result.push({ id: z.id, name: z.name, moisture, status });
    }
    // worst first, then zones without data
    const order: Record<ZoneHealth['status'], number> = {
      critical: 0,
      warning: 1,
      ok: 2,
      none: 3,
    };
    return result.sort((a, b) => order[a.status] - order[b.status]).slice(0, 5);
  });

  ngOnInit(): void {
    this.loadAll();
    this.realtime.connect();

    this.unsubs.push(
      this.realtime.on('reading.created', (payload: any) => {
        const deviceId = String(payload.deviceId);
        const prev = this.latest()[deviceId];
        this.latest.update((map) => ({
          ...map,
          [deviceId]: {
            value: Number(payload.value),
            unit: String(payload.unit),
            recordedAt: String(payload.recordedAt),
            previous: prev?.value,
          },
        }));
        this.devices.update((list) =>
          list.map((d) =>
            d.id === deviceId
              ? { ...d, connectivityStatus: 'ONLINE', lastSeenAt: payload.recordedAt }
              : d,
          ),
        );
        this.liveUpdates.update((n) => n + 1);

        if (this.chartReloadTimer) clearTimeout(this.chartReloadTimer);
        this.chartReloadTimer = setTimeout(() => this.loadChart(), 4000);
      }),
      this.realtime.on('device.status', (payload: any) => {
        this.devices.update((list) =>
          list.map((d) =>
            d.id === payload.deviceId
              ? {
                  ...d,
                  connectivityStatus: payload.connectivityStatus,
                  lastSeenAt: payload.lastSeenAt ?? d.lastSeenAt,
                }
              : d,
          ),
        );
        this.liveUpdates.update((n) => n + 1);
      }),
      this.realtime.on('alert.created', () => this.refreshSummary()),
      this.realtime.on('alert.updated', () => this.refreshSummary()),
      this.realtime.on('alert.resolved', () => this.refreshSummary()),
      this.realtime.on('incident.created', () => this.refreshSummary()),
      this.realtime.on('incident.updated', () => this.refreshSummary()),
    );
  }

  ngOnDestroy(): void {
    this.unsubs.forEach((u) => u());
    if (this.chartReloadTimer) clearTimeout(this.chartReloadTimer);
    this.realtime.disconnect();
  }

  loadAll(): void {
    this.loading.set(true);
    this.error.set(null);
    this.refreshSummary();

    this.api.getZones({ limit: 100 }).subscribe({
      next: (res) => this.zones.set(res.data),
    });

    this.api.getDevices({ limit: 100 }).subscribe({
      next: (res) => {
        this.devices.set(res.data);
        this.loading.set(false);
        this.loadRecentTelemetry();
      },
      error: (e) => {
        this.loading.set(false);
        this.error.set(e?.error?.message ?? 'Failed to load devices');
      },
    });

    this.loadRecommendation();
    this.loadChart();
  }

  refreshSummary(): void {
    this.api.getSummary().subscribe({
      next: (s) => this.summary.set(s),
      error: () => {},
    });
  }

  loadRecommendation(): void {
    this.api.getOrgRecommendations().subscribe({
      next: (res) => {
        const top =
          res.recommendations.find((r) => r.priority === 'HIGH') ??
          res.recommendations.find((r) => r.priority === 'MEDIUM') ??
          res.recommendations[0] ??
          null;
        this.recommendation.set(top);
      },
      error: () => {},
    });
  }

  loadRecentTelemetry(): void {
    this.api.getTelemetry({ limit: 500 }).subscribe({
      next: (res) => {
        const byDevice = new Map<string, TelemetryReading[]>();
        for (const r of res.data) {
          const list = byDevice.get(r.deviceId) ?? [];
          list.push(r);
          byDevice.set(r.deviceId, list);
        }

        const latestMap: Record<string, LatestView> = {};
        const sparkMap: Record<string, string> = {};

        byDevice.forEach((list, deviceId) => {
          // newest first in API response; latest = first
          const newest = list[0];
          const prev = list[1];
          latestMap[deviceId] = {
            value: Number(newest.value),
            unit: newest.unit,
            recordedAt: newest.recordedAt,
            previous: prev ? Number(prev.value) : undefined,
          };

          const lastPoints = list
            .slice(0, 6)
            .reverse()
            .map((r) => Number(r.value));
          if (lastPoints.length >= 2) {
            sparkMap[deviceId] = this.buildSparkline(lastPoints, 80, 20);
          }
        });

        this.latest.set(latestMap);
        this.sparklines.set(sparkMap);
      },
    });
  }

  loadChart(): void {
    const now = new Date();
    const range = this.range();
    const from =
      range === '6h'
        ? new Date(now.getTime() - 6 * 3600_000)
        : range === '7d'
          ? new Date(now.getTime() - 7 * 24 * 3600_000)
          : new Date(now.getTime() - 24 * 3600_000);
    const bucket = range === '7d' ? 'day' : 'hour';

    this.api
      .getTrends({ deviceType: 'SOIL_MOISTURE', bucket, from: from.toISOString() })
      .subscribe({
        next: (res) => {
          const moisture = res.points.map((p) => ({
            label: this.shortLabel(p.bucket, bucket),
            value: p.avgValue,
          }));
          const maxMoisture = Math.max(
            50,
            ...moisture.map((p) => Math.ceil(p.value / 10) * 10),
          );

          this.api
            .getTrends({ deviceType: 'WATER_FLOW', bucket, from: from.toISOString() })
            .subscribe({
              next: (resFlow) => {
                const flow = resFlow.points.map((p) => ({
                  label: this.shortLabel(p.bucket, bucket),
                  value: p.avgValue,
                }));
                const maxFlow = Math.max(
                  20,
                  ...flow.map((p) => Math.ceil(p.value / 10) * 10),
                );
                this.chart.set({ moisture, flow, maxMoisture, maxFlow });
              },
            });
        },
      });

    // 24h readings count sparkline in KPI card
    this.api
      .getTrends({
        bucket: 'hour',
        from: new Date(now.getTime() - 24 * 3600_000).toISOString(),
      })
      .subscribe({
        next: (res) => {
          const counts = res.points.map((p) => p.count);
          if (counts.length >= 2) {
            this.readingsSparkline.set(this.buildSparkline(counts, 120, 20));
          }
        },
      });
  }

  setRange(r: RangeKey): void {
    if (this.range() === r) return;
    this.range.set(r);
    this.loadChart();
  }

  private shortLabel(bucket: string, type: 'hour' | 'day'): string {
    if (type === 'day') {
      // "2026-12-29" -> "Dec 29"
      const parts = bucket.split('-');
      if (parts.length === 3) {
        const d = new Date(`${bucket}T00:00:00Z`);
        return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      }
      return bucket;
    }
    // "2026-12-29 14:00:00" -> "14:00"
    const timePart = bucket.split(' ')[1] ?? bucket;
    return timePart.slice(0, 5);
  }

  private buildSparkline(values: number[], width: number, height: number): string {
    if (values.length === 0) return '';
    const max = Math.max(...values);
    const min = Math.min(...values);
    const range = max - min || 1;
    const stepX = values.length > 1 ? width / (values.length - 1) : width;
    return values
      .map((v, i) => {
        const x = i * stepX;
        const y = height - ((v - min) / range) * (height - 4) - 2;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }

  // ── Chart SVG path helpers ───────────────────────────────
  private readonly plot = { x0: 44, x1: 624, y0: 20, y1: 172 };

  moisturePolyline(): string {
    const pts = this.chart().moisture;
    const max = this.chart().maxMoisture;
    return this.polyline(pts, max);
  }

  flowBars(): Array<{ x: number; y: number; w: number; h: number }> {
    const pts = this.chart().flow;
    const max = this.chart().maxFlow;
    if (pts.length === 0) return [];
    const { x0, x1, y0, y1 } = this.plot;
    const plotW = x1 - x0;
    const plotH = y1 - y0;
    const slotW = plotW / pts.length;
    const barW = Math.max(4, slotW * 0.55);
    return pts.map((p, i) => {
      const h = Math.max(2, (p.value / max) * plotH);
      return {
        x: x0 + i * slotW + (slotW - barW) / 2,
        y: y1 - h,
        w: barW,
        h,
      };
    });
  }

  moistureLastPoint(): { x: number; y: number } | null {
    const pts = this.chart().moisture;
    if (pts.length === 0) return null;
    const max = this.chart().maxMoisture;
    const { x0, x1, y0, y1 } = this.plot;
    const i = pts.length - 1;
    const x = pts.length === 1 ? (x0 + x1) / 2 : x0 + (i / (pts.length - 1)) * (x1 - x0);
    const y = y1 - (pts[i].value / max) * (y1 - y0);
    return { x, y };
  }

  xAxisLabels(): Array<{ x: number; label: string }> {
    const pts = this.chart().moisture;
    if (pts.length === 0) return [];
    const { x0, x1 } = this.plot;
    const n = pts.length;
    const pickIdx =
      n <= 5
        ? pts.map((_, i) => i)
        : [0, Math.floor((n - 1) / 4), Math.floor((n - 1) / 2), Math.floor((3 * (n - 1)) / 4), n - 1];
    return pickIdx.map((i) => ({
      x: n === 1 ? (x0 + x1) / 2 : x0 + (i / (n - 1)) * (x1 - x0),
      label: pts[i].label,
    }));
  }

  yAxisTicks(): Array<{ y: number; label: string }> {
    const max = this.chart().maxMoisture;
    const { y0, y1 } = this.plot;
    const plotH = y1 - y0;
    const steps = 4;
    const ticks: Array<{ y: number; label: string }> = [];
    for (let i = 0; i <= steps; i++) {
      const value = (max / steps) * i;
      ticks.push({
        y: y1 - (value / max) * plotH,
        label: `${Math.round(value)}%`,
      });
    }
    return ticks.reverse();
  }

  private polyline(pts: ChartPoint[], max: number): string {
    if (pts.length === 0) return '';
    const { x0, x1, y0, y1 } = this.plot;
    const n = pts.length;
    const plotH = y1 - y0;
    return pts
      .map((p, i) => {
        const x = n === 1 ? (x0 + x1) / 2 : x0 + (i / (n - 1)) * (x1 - x0);
        const y = y1 - (p.value / max) * plotH;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }

  // ── Template helpers ─────────────────────────────────────
  latestFor(id: string): LatestView | null {
    return this.latest()[id] ?? null;
  }

  sparkFor(id: string): string {
    return this.sparklines()[id] ?? '';
  }

  trendIcon(id: string): string {
    const l = this.latestFor(id);
    if (!l || l.previous === undefined) return '';
    const diff = l.value - l.previous;
    if (Math.abs(diff) < 0.05) return '→';
    return diff > 0 ? '↑' : '↓';
  }

  trendClass(id: string): string {
    const l = this.latestFor(id);
    if (!l || l.previous === undefined) return 'muted';
    const diff = l.value - l.previous;
    if (Math.abs(diff) < 0.05) return 'muted';
    return diff > 0 ? 'up' : 'down';
  }

  ago(iso?: string | null): string {
    return timeAgo(iso);
  }

  statusClass(s: string): string {
    if (s === 'ONLINE') return 'ok';
    if (s === 'OFFLINE') return 'critical';
    return 'neutral';
  }

  statusIcon(s: string): string {
    if (s === 'ONLINE') return '●';
    if (s === 'OFFLINE') return '✕';
    return '?';
  }

  deviceTypeLabel(t: string): string {
    switch (t) {
      case 'SOIL_MOISTURE': return 'Soil moisture';
      case 'AIR_TEMPERATURE': return 'Air temperature';
      case 'AIR_HUMIDITY': return 'Air humidity';
      case 'WATER_FLOW': return 'Flow rate';
      case 'RESERVOIR_LEVEL': return 'Reservoir level';
      default: return t.replaceAll('_', ' ');
    }
  }

  zoneStatusClass(s: ZoneHealth['status']): string {
    if (s === 'critical') return 'bar-critical';
    if (s === 'warning') return 'bar-warning';
    if (s === 'ok') return 'bar-ok';
    return 'bar-none';
  }

  zoneBarWidth(moisture: number | null): string {
    if (moisture === null) return '0%';
    return `${Math.min(100, Math.max(4, moisture))}%`;
  }

  recommendationsLink(): string {
    return '/recommendations';
  }

  count(n: number): string {
    return Number(n).toLocaleString();
  }
}