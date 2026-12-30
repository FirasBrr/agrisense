import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { RealtimeService } from '../../core/realtime.service';
import { Recommendation } from '../../core/models';
import { timeAgo } from '../../core/format';

interface ZoneGroup {
  zoneId: string;
  zoneName: string;
  items: Recommendation[];
}

@Component({
  selector: 'app-recommendations',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './recommendations.html',
  styleUrl: './recommendations.css',
})
export class Recommendations implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private realtime = inject(RealtimeService);

  recs = signal<Recommendation[]>([]);
  disclaimer = signal<string>('');
  generatedAt = signal<string | null>(null);

  loading = signal(true);
  error = signal<string | null>(null);

  readonly connected = this.realtime.connected;

  private unsubs: Array<() => void> = [];
  private reloadTimer: ReturnType<typeof setTimeout> | null = null;

  grouped = computed<ZoneGroup[]>(() => {
    const map = new Map<string, ZoneGroup>();
    for (const r of this.recs()) {
      const g = map.get(r.zoneId) ?? {
        zoneId: r.zoneId,
        zoneName: r.zoneName,
        items: [],
      };
      g.items.push(r);
      map.set(r.zoneId, g);
    }
    const order: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };
    for (const g of map.values()) {
      g.items.sort((a, b) => order[a.priority] - order[b.priority]);
    }
    return Array.from(map.values()).sort((a, b) => {
      const pa = order[a.items[0]?.priority ?? 'LOW'];
      const pb = order[b.items[0]?.priority ?? 'LOW'];
      return pa - pb;
    });
  });

  highCount = computed(
    () => this.recs().filter((r) => r.priority === 'HIGH').length,
  );

  ngOnInit(): void {
    this.load();
    this.realtime.connect();
    this.unsubs.push(
      this.realtime.on('alert.created', () => this.scheduleReload()),
      this.realtime.on('alert.resolved', () => this.scheduleReload()),
      this.realtime.on('alert.updated', () => this.scheduleReload()),
    );
  }

  ngOnDestroy(): void {
    this.unsubs.forEach((u) => u());
    if (this.reloadTimer) clearTimeout(this.reloadTimer);
    this.realtime.disconnect();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.getOrgRecommendations().subscribe({
      next: (res) => {
        this.recs.set(res.recommendations);
        this.disclaimer.set(res.disclaimer);
        this.generatedAt.set(new Date().toISOString());
        this.loading.set(false);
      },
      error: (e) => {
        this.loading.set(false);
        this.error.set(this.errorMessage(e, 'Failed to load recommendations'));
      },
    });
  }

  private scheduleReload(): void {
    if (this.reloadTimer) clearTimeout(this.reloadTimer);
    this.reloadTimer = setTimeout(() => this.load(), 4000);
  }

  private errorMessage(e: any, fallback: string): string {
    const m = e?.error?.message;
    if (Array.isArray(m)) return m.join(', ');
    return typeof m === 'string' && m.length > 0 ? m : fallback;
  }

  // ── Template helpers ─────────────────────────────────────
  priorityClass(p: string): string {
    if (p === 'HIGH') return 'critical';
    if (p === 'MEDIUM') return 'warning';
    return 'neutral';
  }

  priorityIcon(p: string): string {
    if (p === 'HIGH') return '▲';
    if (p === 'MEDIUM') return '●';
    return '○';
  }

  priorityLabel(p: string): string {
    return `${p} PRIORITY`;
  }

  ago(iso?: string | null): string {
    return timeAgo(iso);
  }

  /** Flattens the polymorphic supportingMeasurements objects into display rows */
  measurementRows(rec: Recommendation): Array<{ label: string; value: string }> {
    const rows: Array<{ label: string; value: string }> = [];
    for (const m of rec.supportingMeasurements) {
      const deviceName = (m['deviceName'] as string) ?? 'Device';
      const value = m['value'];
      const unit = (m['unit'] as string) ?? '';
      const threshold = m['threshold'];
      const triggeredAt = (m['triggeredAt'] as string) ?? null;
      const lastSeenAt = (m['lastSeenAt'] as string) ?? null;

      if (value !== null && value !== undefined) {
        const v = `${Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${unit}`.trim();
        const t =
          threshold !== null && threshold !== undefined
            ? `threshold ${Number(threshold).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${unit}`.trim()
            : null;
        rows.push({ label: deviceName, value: t ? `${v} (${t})` : v });
      } else if (lastSeenAt) {
        rows.push({
          label: deviceName,
          value: `Last seen ${timeAgo(lastSeenAt)} · ${triggeredAt ? 'triggered ' + timeAgo(triggeredAt) : ''}`.trim(),
        });
      } else if (triggeredAt) {
        rows.push({ label: deviceName, value: `Triggered ${timeAgo(triggeredAt)}` });
      } else {
        rows.push({ label: deviceName, value: '—' });
      }
    }
    return rows;
  }

  formatLiters(n?: number): string {
    if (n == null) return '—';
    return `${Number(n).toLocaleString(undefined, { maximumFractionDigits: 1 })} L`;
  }

  trackGroup(_: number, g: ZoneGroup): string {
    return g.zoneId;
  }
  trackRec(_: number, r: Recommendation): string {
    return `${r.zoneId}:${r.reason}`;
  }
}