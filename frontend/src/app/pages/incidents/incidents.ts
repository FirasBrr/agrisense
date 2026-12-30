import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { RealtimeService } from '../../core/realtime.service';
import { Incident, IncidentEvent, UserSummary, Zone } from '../../core/models';

type StatusFilter = '' | 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED' | 'ACTIVE_OPEN';

@Component({
  selector: 'app-incidents',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './incidents.html',
  styleUrl: './incidents.css',
})
export class Incidents implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private realtime = inject(RealtimeService);
  auth = inject(AuthService);

  incidents = signal<Incident[]>([]);
  zones = signal<Zone[]>([]);
  users = signal<UserSummary[]>([]);

  selectedId = signal<string | null>(null);
  detail = signal<Incident | null>(null);
  detailLoading = signal(false);

  filters = {
    status: 'ACTIVE_OPEN' as StatusFilter,
    severity: '' as '' | 'CRITICAL' | 'WARNING' | 'INFO',
    assignedTo: '',
    zoneId: '',
  };

  loading = signal(true);
  saving = signal(false);
  error = signal<string | null>(null);
  toast = signal<string | null>(null);

  resolveTarget = signal<Incident | null>(null);
  resolveNote = signal('');

  private unsubs: Array<() => void> = [];
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly connected = this.realtime.connected;

  eventsDesc = computed<IncidentEvent[]>(() =>
    [...(this.detail()?.events ?? [])].reverse(),
  );

  activeCount = computed(
    () => this.incidents().filter((i) => i.status !== 'RESOLVED').length,
  );

  // Assignee options: active users in this org
  assignableUsers = computed(() =>
    this.users().filter((u) => u.status === 'ACTIVE'),
  );

  ngOnInit(): void {
    this.loadRefs();
    this.loadIncidents();
    this.realtime.connect();

    this.unsubs.push(
      this.realtime.on('incident.created', () => this.loadIncidents()),
      this.realtime.on('incident.updated', (p: any) => {
        this.loadIncidents();
        const sel = this.selectedId();
        if (sel && p?.incidentId === sel) this.loadDetail(sel, true);
      }),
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
      users: this.api.getUsers({ limit: 100 }),
    }).subscribe({
      next: (res) => {
        this.zones.set(res.zones.data);
        this.users.set(res.users.data);
      },
      error: () => {
        // /users is admin/manager-only: operator sees incidents but no names
      },
    });
  }

  loadIncidents(): void {
    this.loading.set(true);
    this.error.set(null);

    const params: Record<string, string | number | undefined> = {
      limit: 100,
      severity: this.filters.severity || undefined,
      assignedTo: this.filters.assignedTo || undefined,
      zoneId: this.filters.zoneId || undefined,
    };
    if (this.filters.status && this.filters.status !== 'ACTIVE_OPEN') {
      params['status'] = this.filters.status;
    }

    this.api.getIncidents(params).subscribe({
      next: (res) => {
        let list = res.data;
        // Backend accepts a single status; "Active queue" = OPEN + ACKNOWLEDGED
        if (this.filters.status === 'ACTIVE_OPEN') {
          list = list.filter((i) => i.status !== 'RESOLVED');
        }
        this.incidents.set(list);
        this.loading.set(false);
        const current = this.selectedId();
        const stillThere = current && list.some((i) => i.id === current);
        if (!stillThere) {
          const first = list[0]?.id ?? null;
          this.selectedId.set(first);
          if (first) this.loadDetail(first);
          else this.detail.set(null);
        }
      },
      error: (e) => {
        this.loading.set(false);
        this.error.set(this.errorMessage(e, 'Failed to load incidents'));
      },
    });
  }

  loadDetail(id: string, silent = false): void {
    if (!silent) this.detailLoading.set(true);
    this.api.getIncident(id).subscribe({
      next: (inc) => {
        this.detail.set(inc);
        this.detailLoading.set(false);
      },
      error: (e) => {
        this.detailLoading.set(false);
        if (!silent) this.error.set(this.errorMessage(e, 'Failed to load incident'));
      },
    });
  }

  // ── Filters / selection ──────────────────────────────────
  applyFilters(): void {
    this.loadIncidents();
  }

  resetFilters(): void {
    this.filters = { status: 'ACTIVE_OPEN', severity: '', assignedTo: '', zoneId: '' };
    this.loadIncidents();
  }

  select(id: string): void {
    if (this.selectedId() === id) return;
    this.selectedId.set(id);
    this.loadDetail(id);
  }

  // ── Actions ──────────────────────────────────────────────
  acknowledge(inc: Incident): void {
    this.saving.set(true);
    this.api.acknowledgeIncident(inc.id).subscribe({
      next: () => {
        this.saving.set(false);
        this.notify('Incident acknowledged');
        this.loadIncidents();
        this.loadDetail(inc.id, true);
      },
      error: (e) => {
        this.saving.set(false);
        this.error.set(this.errorMessage(e, 'Failed to acknowledge'));
      },
    });
  }

  assign(inc: Incident, userId: string): void {
    if (!userId || userId === inc.assignedTo) return;
    this.saving.set(true);
    this.api.assignIncident(inc.id, userId).subscribe({
      next: () => {
        this.saving.set(false);
        this.notify('Incident assigned');
        this.loadIncidents();
        this.loadDetail(inc.id, true);
      },
      error: (e) => {
        this.saving.set(false);
        this.error.set(this.errorMessage(e, 'Failed to assign'));
      },
    });
  }

  openResolve(inc: Incident): void {
    this.resolveNote.set('');
    this.resolveTarget.set(inc);
  }

  closeResolve(): void {
    this.resolveTarget.set(null);
  }

  confirmResolve(): void {
    const inc = this.resolveTarget();
    if (!inc) return;
    this.saving.set(true);
    const note = this.resolveNote().trim();
    this.api.resolveIncident(inc.id, note || undefined).subscribe({
      next: () => {
        this.saving.set(false);
        this.resolveTarget.set(null);
        this.notify('Incident resolved');
        this.loadIncidents();
        this.loadDetail(inc.id, true);
      },
      error: (e) => {
        this.saving.set(false);
        this.error.set(this.errorMessage(e, 'Failed to resolve'));
      },
    });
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
  shortId(id: string): string {
    return `INC-${id.slice(0, 6).toUpperCase()}`;
  }

  userName(id: string | null | undefined): string {
    if (!id) return 'Unassigned';
    const u = this.users().find((x) => x.id === id);
    return u ? u.fullName : `User ${id.slice(0, 6)}…`;
  }

  zoneName(id: string | null | undefined): string {
    if (!id) return '—';
    return this.zones().find((z) => z.id === id)?.name ?? '—';
  }

  deviceName(inc: Incident): string {
    return inc.device?.name ?? '—';
  }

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

  statusClass(s: string): string {
    if (s === 'OPEN') return 'critical';
    if (s === 'ACKNOWLEDGED') return 'warning';
    return 'neutral';
  }

  formatTime(iso: string | null | undefined): string {
    if (!iso) return '—';
    return new Date(iso).toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  formatDateTimeFull(iso: string | null | undefined): string {
    if (!iso) return '—';
    return new Date(iso).toLocaleString();
  }

  eventLabel(t: string): string {
    switch (t) {
      case 'CREATED': return 'CREATED';
      case 'ACKNOWLEDGED': return 'ACKNOWLEDGED';
      case 'ASSIGNED': return 'ASSIGNED';
      case 'RESOLVED': return 'RESOLVED';
      case 'STATUS_CHANGED': return 'STATUS CHANGED';
      default: return t;
    }
  }

  eventText(e: IncidentEvent): string {
    const who = e.user?.fullName ?? 'System';
    switch (e.eventType) {
      case 'CREATED':
        return e.note ?? 'Incident created automatically from alert';
      case 'ACKNOWLEDGED':
        return `${who} acknowledged the incident`;
      case 'ASSIGNED':
        return e.note ? `${who}: ${e.note}` : `${who} assigned the incident`;
      case 'RESOLVED':
        return `${who} resolved the incident${e.note ? ' — ' + e.note : ''}`;
      case 'STATUS_CHANGED':
        return `${who} changed status ${e.fromStatus ?? '?'} → ${e.toStatus ?? '?'}`;
      default:
        return e.note ?? e.eventType;
    }
  }

  trackIncident(_: number, i: Incident): string {
    return i.id;
  }

  trackEvent(_: number, e: IncidentEvent): string {
    return e.id;
  }

  trackById(_: number, o: { id: string }): string {
    return o.id;
  }
}