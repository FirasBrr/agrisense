import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import {
  AnalyticsSummary,
  DeviceType,
  TrendPoint,
  WaterUsageResponse,
  Zone,
} from '../../core/models';

interface Series {
  points: TrendPoint[];
  max: number;
}

@Component({
  selector: 'app-analytics',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './analytics.html',
  styleUrl: './analytics.css',
})
export class Analytics implements OnInit, OnDestroy {
  private api = inject(ApiService);

  summary = signal<AnalyticsSummary | null>(null);
  zones = signal<Zone[]>([]);
  trends = signal<Series>({ points: [], max: 50 });
  water = signal<WaterUsageResponse | null>(null);

  loading = signal(true);
  error = signal<string | null>(null);
  exporting = signal<string | null>(null);

  // Filters (date inputs as YYYY-MM-DD)
  fromDate = signal<string>(this.isoDate(new Date(Date.now() - 6 * 86400_000)));
  toDate = signal<string>(this.isoDate(new Date()));
  zoneId = signal<string>('');
  bucket = signal<'hour' | 'day'>('day');
  deviceType = signal<DeviceType>('SOIL_MOISTURE');

  deviceTypes: DeviceType[] = [
    'SOIL_MOISTURE',
    'AIR_TEMPERATURE',
    'AIR_HUMIDITY',
    'WATER_FLOW',
    'RESERVOIR_LEVEL',
  ];

  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  toast = signal<string | null>(null);

  // ── Chart geometry ───────────────────────────────────────
readonly plot = { x0: 46, x1: 624, y0: 20, y1: 190 };
  readonly chartWidth = 640;
  readonly chartHeight = 230;

  chartUnit = computed(() => this.typeUnit(this.deviceType()));

  chartCaption = computed(
    () =>
      `Min / Avg / Max per ${this.bucket()} bucket for ${this.typeLabel(
        this.deviceType(),
      )} (${this.chartUnit()})`,
  );

  // y-axis ticks (5 ticks)
  yTicks = computed(() => {
    const max = this.trends().max || 1;
    const { y0, y1 } = this.plot;
    const steps = 4;
    const ticks: Array<{ y: number; label: string }> = [];
    for (let i = 0; i <= steps; i++) {
      const value = (max / steps) * i;
      ticks.push({
        y: y1 - (value / max) * (y1 - y0),
        label: this.formatTick(value),
      });
    }
    return ticks.reverse();
  });

  xLabels = computed(() => {
    const pts = this.trends().points;
    if (pts.length === 0) return [];
    const { x0, x1 } = this.plot;
    const n = pts.length;
    const pick =
      n <= 6
        ? pts.map((_, i) => i)
        : [0, Math.floor((n - 1) / 4), Math.floor((n - 1) / 2), Math.floor((3 * (n - 1)) / 4), n - 1];
    return pick.map((i) => ({
      x: n === 1 ? (x0 + x1) / 2 : x0 + (i / (n - 1)) * (x1 - x0),
      label: this.shortBucket(pts[i].bucket),
    }));
  });

  avgPolyline = computed(() => this.polyline('avgValue'));
  maxPolyline = computed(() => this.polyline('maxValue'));
  minPolyline = computed(() => this.polyline('minValue'));

  avgLastPoint = computed(() => {
    const pts = this.trends().points;
    if (pts.length === 0) return null;
    const max = this.trends().max || 1;
    const { x0, x1, y0, y1 } = this.plot;
    const i = pts.length - 1;
    const x = pts.length === 1 ? (x0 + x1) / 2 : x0 + (i / (pts.length - 1)) * (x1 - x0);
    const y = y1 - (pts[i].avgValue / max) * (y1 - y0);
    return { x, y };
  });

  // ── Lifecycle ────────────────────────────────────────────
  ngOnInit(): void {
    this.api.getZones({ limit: 100 }).subscribe({
      next: (res) => this.zones.set(res.data),
    });
    this.loadAll();
  }

  ngOnDestroy(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  loadAll(): void {
    this.loading.set(true);
    this.error.set(null);
    this.loadSummary();
    this.loadTrends();
    this.loadWater();
    this.loading.set(false);
  }

  loadSummary(): void {
    this.api.getSummary().subscribe({
      next: (s) => this.summary.set(s),
    });
  }

  loadTrends(): void {
    const from = this.isoStartOfDay(this.fromDate());
    const to = this.isoEndOfDay(this.toDate());
    const params: Record<string, string | number | undefined> = {
      bucket: this.bucket(),
      deviceType: this.deviceType(),
      from,
      to,
    };
    if (this.zoneId()) params['zoneId'] = this.zoneId();

    this.api.getTrends(params).subscribe({
      next: (res) => {
        const max = Math.max(
          1,
          ...res.points.map((p) => p.maxValue),
        );
        const nice = this.ceilNice(max);
        this.trends.set({ points: res.points, max: nice });
      },
      error: (e) =>
        this.error.set(this.errorMessage(e, 'Failed to load trends')),
    });
  }

  loadWater(): void {
    const params: Record<string, string | undefined> = {
      from: this.isoStartOfDay(this.fromDate()),
      to: this.isoEndOfDay(this.toDate()),
      zoneId: this.zoneId() || undefined,
    };
    this.api.getWaterUsage(params).subscribe({
      next: (w) => this.water.set(w),
      error: (e) =>
        this.error.set(this.errorMessage(e, 'Failed to load water usage')),
    });
  }

  applyFilters(): void {
    this.loadTrends();
    this.loadWater();
  }

  // ── CSV exports ──────────────────────────────────────────
  exportCsv(kind: 'telemetry' | 'alerts' | 'incidents'): void {
    const from = this.isoStartOfDay(this.fromDate());
    const to = this.isoEndOfDay(this.toDate());
    const params: Record<string, string | undefined> = {
      from,
      to,
      zoneId: this.zoneId() || undefined,
    };
    this.exporting.set(kind);
    const file = `${kind}.csv` as
      | 'telemetry.csv'
      | 'alerts.csv'
      | 'incidents.csv';
    this.api.downloadCsv(file, params).subscribe({
      next: () => {
        this.exporting.set(null);
        this.notify(`${file} downloaded`);
      },
      error: (e) => {
        this.exporting.set(null);
        this.error.set(this.errorMessage(e, `Failed to export ${file}`));
      },
    });
  }

  notify(msg: string): void {
    this.toast.set(msg);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(null), 3000);
  }
  dismissToast(): void {
    this.toast.set(null);
  }

  // ── Chart helpers ────────────────────────────────────────
  private polyline(key: 'avgValue' | 'minValue' | 'maxValue'): string {
    const pts = this.trends().points;
    if (pts.length === 0) return '';
    const max = this.trends().max || 1;
    const { x0, x1, y0, y1 } = this.plot;
    const n = pts.length;
    return pts
      .map((p, i) => {
        const x = n === 1 ? (x0 + x1) / 2 : x0 + (i / (n - 1)) * (x1 - x0);
        const y = y1 - (p[key] / max) * (y1 - y0);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }

  private ceilNice(max: number): number {
    if (max <= 0) return 1;
    const exp = Math.floor(Math.log10(max));
    const base = Math.pow(10, exp);
    return Math.ceil(max / base) * base;
  }

  private formatTick(v: number): string {
    if (v >= 1000) return `${(v / 1000).toFixed(1)}k`;
    return Number.isInteger(v) ? String(v) : v.toFixed(1);
  }

  private shortBucket(b: string): string {
    // 'YYYY-MM-DD HH:00:00' or 'YYYY-MM-DD'
    if (b.includes(' ')) return b.split(' ')[1].slice(0, 5);
    const parts = b.split('-');
    if (parts.length === 3) {
      const d = new Date(`${b}T00:00:00Z`);
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    }
    return b;
  }

  // ── Date helpers ─────────────────────────────────────────
  private isoDate(d: Date): string {
    return d.toISOString().slice(0, 10);
  }
  private isoStartOfDay(dateStr: string): string {
    return `${dateStr}T00:00:00.000Z`;
  }
  private isoEndOfDay(dateStr: string): string {
    return `${dateStr}T23:59:59.999Z`;
  }

  // ── Template helpers ─────────────────────────────────────
  formatLiters(n: number | null | undefined): string {
    if (n == null) return '—';
    return `${Number(n).toLocaleString(undefined, {
      maximumFractionDigits: 1,
    })} L`;
  }
  formatLitersPerHa(n: number | null | undefined): string {
    if (n == null) return '—';
    return `${Number(n).toLocaleString(undefined, {
      maximumFractionDigits: 0,
    })} L/ha`;
  }
  formatArea(n: number | null | undefined): string {
    if (n == null) return '—';
    return `${Number(n).toLocaleString(undefined, {
      maximumFractionDigits: 2,
    })} ha`;
  }

  typeLabel(t: string): string {
    switch (t) {
      case 'SOIL_MOISTURE': return 'Soil Moisture';
      case 'AIR_TEMPERATURE': return 'Air Temperature';
      case 'AIR_HUMIDITY': return 'Air Humidity';
      case 'WATER_FLOW': return 'Water Flow';
      case 'RESERVOIR_LEVEL': return 'Reservoir Level';
      default: return t;
    }
  }
  typeUnit(t: string): string {
    switch (t) {
      case 'SOIL_MOISTURE':
      case 'AIR_HUMIDITY':
      case 'RESERVOIR_LEVEL':
        return '%';
      case 'AIR_TEMPERATURE': return '°C';
      case 'WATER_FLOW': return 'L/min';
      default: return '';
    }
  }

  private errorMessage(e: any, fallback: string): string {
    const m = e?.error?.message;
    if (Array.isArray(m)) return m.join(', ');
    return typeof m === 'string' && m.length > 0 ? m : fallback;
  }

  trackById(_: number, o: { id: string }): string {
    return o.id;
  }
}