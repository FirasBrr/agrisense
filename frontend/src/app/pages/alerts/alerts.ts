import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { RealtimeService } from '../../core/realtime.service';
import { Alert, Incident, Rule, Zone } from '../../core/models';
import { formatDateTime } from '../../core/format';

@Component({
  selector: 'app-alerts',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './alerts.html',
  styleUrl: './alerts.css',
})
export class Alerts implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private realtime = inject(RealtimeService);
  auth = inject(AuthService);

  alerts = signal<Alert[]>([]);
  incidents = signal<Incident[]>([]);
  zones = signal<Zone[]>([]);
  rules = signal<Rule[]>([]);

  selectedAlertId = signal<string | null>(null);

  filters = {
    status: 'ACTIVE' as Alert['status'] | '',
    severity: '' as Alert['severity'] | '',
    zoneId: '',
    ruleId: '',
  };

  loading = signal(true);
  error = signal<string | null>(null);
  toast = signal<string | null>(null);

  confirmDialog = signal<{
    title: string;
    message: string;
    confirmLabel: string;
    action: () => void;
  } | null>(null);

  private unsubs: Array<() => void> = [];
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly connected = this.realtime.connected;

  // ── Derived state ────────────────────────────────────────
  selectedAlert = computed<Alert | null>(() => {
    const id = this.selectedAlertId();
    return this.alerts().find((a) => a.id === id) ?? null;
  });

  linkedIncident = computed<Incident | null>(() => {
    const alert = this.selectedAlert();
    if (!alert) return null;
    return this.incidents().find((i) => i.alertId === alert.id) ?? null;
  });

  activeCount = computed(
    () => this.alerts().filter((a) => a.status === 'ACTIVE').length,
  );
  criticalCount = computed(
    () =>
      this.alerts().filter(
        (a) => a.status === 'ACTIVE' && a.severity === 'CRITICAL',
      ).length,
  );
  warningCount = computed(
    () =>
      this.alerts().filter(
        (a) => a.status === 'ACTIVE' && a.severity === 'WARNING',
      ).length,
  );

  // ── Lifecycle ────────────────────────────────────────────
  ngOnInit(): void {
    this.loadRefs();
    this.loadAlerts();
    this.loadIncidents();
    this.realtime.connect();

    this.unsubs.push(
      this.realtime.on('alert.created', () => this.loadAlerts()),
      this.realtime.on('alert.updated', () => this.loadAlerts()),
      this.realtime.on('alert.resolved', () => this.loadAlerts()),
      this.realtime.on('incident.created', () => this.loadIncidents()),
      this.realtime.on('incident.updated', () => this.loadIncidents()),
    );
  }

  ngOnDestroy(): void {
    this.unsubs.forEach((u) => u());
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.realtime.disconnect();
  }

  // ── Loaders ──────────────────────────────────────────────
  loadRefs(): void {
    forkJoin({
      zones: this.api.getZones({ limit: 100 }),
      rules: this.api.getRules({ limit: 100 }),
    }).subscribe({
      next: (res) => {
        this.zones.set(res.zones.data);
        this.rules.set(res.rules.data);
      },
      error: () => {},
    });
  }

  loadAlerts(): void {
    this.loading.set(true);
    this.error.set(null);

    const params: Record<string, string | number | undefined> = {
      limit: 100,
      status: this.filters.status || undefined,
      severity: this.filters.severity || undefined,
      zoneId: this.filters.zoneId || undefined,
      ruleId: this.filters.ruleId || undefined,
    };

    this.api.getAlerts(params).subscribe({
      next: (res) => {
        this.alerts.set(res.data);
        this.loading.set(false);
        const current = this.selectedAlertId();
        const stillThere = current && res.data.some((a) => a.id === current);
        if (!stillThere) {
          this.selectedAlertId.set(res.data[0]?.id ?? null);
        }
      },
      error: (e) => {
        this.loading.set(false);
        this.error.set(this.errorMessage(e, 'Failed to load alerts'));
      },
    });
  }

  loadIncidents(): void {
    this.api.getIncidents({ limit: 100 }).subscribe({
      next: (res) => this.incidents.set(res.data),
      error: () => {},
    });
  }

  // ── Filters / selection ──────────────────────────────────
  applyFilters(): void {
    this.loadAlerts();
  }

  resetFilters(): void {
    this.filters = { status: 'ACTIVE', severity: '', zoneId: '', ruleId: '' };
    this.loadAlerts();
  }

  selectAlert(alert: Alert): void {
    this.selectedAlertId.set(alert.id);
  }

  // ── Actions ──────────────────────────────────────────────
  /**
   * If the alert has a linked open incident (WARNING/CRITICAL alerts), we
   * resolve the incident — which also resolves the alert server-side.
   * Otherwise (INFO alerts, or already-closed incidents) we resolve the alert
   * directly.
   */
  requestResolve(alert: Alert): void {
    const incident = this.incidents().find((i) => i.alertId === alert.id);
    if (incident && incident.status !== 'RESOLVED') {
      this.confirmDialog.set({
        title: 'Resolve incident?',
        message: `This will resolve alert "${this.ruleName(alert)}" AND its linked incident "${incident.title}".`,
        confirmLabel: 'Resolve incident',
        action: () => this.resolveLinkedIncident(incident),
      });
    } else {
      this.confirmDialog.set({
        title: 'Resolve alert?',
        message: `Mark "${this.ruleName(alert)}" as resolved?`,
        confirmLabel: 'Resolve alert',
        action: () => this.resolveAlertOnly(alert),
      });
    }
  }

  private resolveAlertOnly(alert: Alert): void {
    this.api.resolveAlert(alert.id).subscribe({
      next: (updated) => {
        this.alerts.update((list) =>
          list.map((a) => (a.id === updated.id ? { ...a, ...updated } : a)),
        );
        this.notify('Alert resolved');
      },
      error: (e) =>
        this.error.set(this.errorMessage(e, 'Failed to resolve alert')),
    });
  }

  private resolveLinkedIncident(incident: Incident): void {
    this.api.resolveIncident(incident.id).subscribe({
      next: (updatedIncident) => {
        this.incidents.update((list) =>
          list.map((i) => (i.id === updatedIncident.id ? updatedIncident : i)),
        );
        this.loadAlerts(); // alert was also resolved server-side
        this.notify('Incident and alert resolved');
      },
      error: (e) =>
        this.error.set(this.errorMessage(e, 'Failed to resolve incident')),
    });
  }

  closeConfirm(): void {
    this.confirmDialog.set(null);
  }

  runConfirm(): void {
    const d = this.confirmDialog();
    if (!d) return;
    d.action();
    this.confirmDialog.set(null);
  }

  notify(msg: string): void {
    this.toast.set(msg);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(null), 3500);
  }

  dismissToast(): void {
    this.toast.set(null);
  }

  private errorMessage(e: any, fallback: string): string {
    const m = e?.error?.message;
    if (Array.isArray(m)) return m.join(', ');
    return typeof m === 'string' && m.length > 0 ? m : fallback;
  }

  // ── Template helpers ─────────────────────────────────────
  severityClass(s: string): string {
    if (s === 'CRITICAL') return 'critical';
    if (s === 'WARNING') return 'warning';
    return 'neutral';
  }

  severityIcon(s: string): string {
    if (s === 'CRITICAL') return '✕';
    if (s === 'WARNING') return '▲';
    return '●';
  }

  typeUnit(t: string): string {
    switch (t) {
      case 'SOIL_MOISTURE':
      case 'AIR_HUMIDITY':
      case 'RESERVOIR_LEVEL':
        return '%';
      case 'AIR_TEMPERATURE':
        return '°C';
      case 'WATER_FLOW':
        return 'L/min';
      default:
        return '';
    }
  }

  formatValue(alert: Alert): string {
    if (!alert.rule) return '—';
    if (alert.rule.condition === 'MISSING') {
      const lastSeen = alert.device?.lastSeenAt;
      if (lastSeen) {
        const gapSec = Math.max(
          0,
          Math.floor(
            (new Date(alert.triggeredAt).getTime() -
              new Date(lastSeen).getTime()) /
              1000,
          ),
        );
        return `${gapSec}s gap`;
      }
      return 'No reading';
    }
    if (alert.lastValue == null) return '—';
    const unit = this.typeUnit(alert.rule.deviceType);
    return `${Number(alert.lastValue).toLocaleString(undefined, {
      maximumFractionDigits: 2,
    })} ${unit}`;
  }

  formatMeasuredVsThreshold(alert: Alert): string {
    if (!alert.rule) return '—';
    if (alert.rule.condition === 'MISSING') {
      return `No reading for ${alert.rule.windowSeconds ?? '—'}s`;
    }
    if (alert.lastValue == null || alert.rule.threshold == null) return '—';
    const unit = this.typeUnit(alert.rule.deviceType);
    const v = Number(alert.lastValue).toLocaleString(undefined, {
      maximumFractionDigits: 2,
    });
    const t = Number(alert.rule.threshold).toLocaleString(undefined, {
      maximumFractionDigits: 2,
    });
    const op =
      alert.rule.condition === 'BELOW'
        ? '<'
        : alert.rule.condition === 'ABOVE'
          ? '>'
          : '=';
    return `${v} ${unit} ${op} ${t} ${unit}`;
  }

  formatTriggered(iso: string): string {
    const diffMin = Math.floor(
      (Date.now() - new Date(iso).getTime()) / 60000,
    );
    if (diffMin < 1) return 'just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    const hr = Math.floor(diffMin / 60);
    if (hr < 24) return `${hr}h ago`;
    const days = Math.floor(hr / 24);
    if (days === 1) return 'Yesterday';
    return `${days}d ago`;
  }

  formatTriggeredFull(iso: string): string {
    return formatDateTime(iso);
  }

  ruleName(alert: Alert): string {
    return alert.rule?.name ?? '—';
  }

  deviceName(alert: Alert): string {
    return alert.device?.name ?? '—';
  }

  zoneName(id: string): string {
    return this.zones().find((z) => z.id === id)?.name ?? '—';
  }

  shortId(id: string): string {
    return id.slice(0, 8);
  }

  incidentStatusClass(status: string): string {
    if (status === 'OPEN') return 'critical';
    if (status === 'ACKNOWLEDGED') return 'warning';
    return 'neutral';
  }

  trackAlert(_: number, a: Alert): string {
    return a.id;
  }

  trackById(_: number, o: { id: string }): string {
    return o.id;
  }
}