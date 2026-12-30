import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Device, DeviceType, Farm, Rule, Zone } from '../../core/models';

@Component({
  selector: 'app-rules',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './rules.html',
  styleUrl: './rules.css',
})
export class Rules implements OnInit {
  private api = inject(ApiService);
  auth = inject(AuthService);

  rules = signal<Rule[]>([]);
  devices = signal<Device[]>([]);
  zones = signal<Zone[]>([]);
  farms = signal<Farm[]>([]);

  loading = signal(true);
  saving = signal(false);
  error = signal<string | null>(null);
  toast = signal<string | null>(null);

  showForm = signal(false);
  editingId = signal<string | null>(null);
  formError = signal<string | null>(null);

  // Set from HTTP 409 when deleting a rule that already produced alerts
  deleteBlocked = signal<{ ruleName: string; message: string } | null>(null);

  confirmDialog = signal<{
    title: string;
    message: string;
    confirmLabel: string;
    action: () => void;
  } | null>(null);

  deviceTypes: DeviceType[] = [
    'SOIL_MOISTURE',
    'AIR_TEMPERATURE',
    'AIR_HUMIDITY',
    'WATER_FLOW',
    'RESERVOIR_LEVEL',
  ];
  conditions: Rule['condition'][] = ['BELOW', 'ABOVE', 'EQUAL', 'MISSING'];
  severities: Rule['severity'][] = ['INFO', 'WARNING', 'CRITICAL'];
  scopeTypes: Rule['scopeType'][] = ['DEVICE', 'ZONE', 'FARM', 'ORG'];

  form = this.emptyForm();

  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    this.load();
    this.loadRefs();
  }

  // ── Data loading ─────────────────────────────────────────
  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.getRules({ limit: 100 }).subscribe({
      next: (res) => {
        this.rules.set(res.data);
        this.loading.set(false);
      },
      error: (e) => {
        this.loading.set(false);
        this.error.set(this.errorMessage(e, 'Failed to load rules'));
      },
    });
  }

  // Reference lists for scope picker + label resolution (include archived)
  loadRefs(): void {
    forkJoin({
      devices: this.api.getDevices({ limit: 100 }),
      zones: this.api.getZones({ limit: 100 }),
      farms: this.api.getFarms({ limit: 100 }),
    }).subscribe({
      next: (res) => {
        this.devices.set(res.devices.data);
        this.zones.set(res.zones.data);
        this.farms.set(res.farms.data);
      },
      error: () => {
        // Non-blocking: table still works, scope labels fall back to short ids
      },
    });
  }

  // ── Modal state ──────────────────────────────────────────
  private emptyForm() {
    return {
      name: '',
      deviceType: 'SOIL_MOISTURE' as DeviceType,
      condition: 'BELOW' as Rule['condition'],
      threshold: null as number | null,
      windowSeconds: null as number | null,
      severity: 'WARNING' as Rule['severity'],
      cooldownSeconds: 300 as number | null,
      escalationMinutes: null as number | null,
      scopeType: 'ORG' as Rule['scopeType'],
      scopeId: '',
      enabled: true,
    };
  }

  openCreate(): void {
    this.editingId.set(null);
    this.form = this.emptyForm();
    this.form.scopeType = 'ORG';
    this.form.scopeId = this.auth.user()?.organizationId ?? '';
    this.formError.set(null);
    this.showForm.set(true);
  }

  openEdit(rule: Rule): void {
    this.editingId.set(rule.id);
    this.form = {
      name: rule.name,
      deviceType: rule.deviceType,
      condition: rule.condition,
      threshold: rule.threshold != null ? Number(rule.threshold) : null,
      windowSeconds: rule.windowSeconds,
      severity: rule.severity,
      cooldownSeconds: rule.cooldownSeconds,
      escalationMinutes: rule.escalationMinutes,
      scopeType: rule.scopeType,
      scopeId: rule.scopeId,
      enabled: rule.enabled,
    };
    this.formError.set(null);
    this.showForm.set(true);
  }

  closeForm(): void {
    this.showForm.set(false);
  }

  onConditionChange(): void {
    if (this.form.condition === 'MISSING') {
      this.form.threshold = null;
    } else {
      this.form.windowSeconds = null;
    }
  }

  onScopeTypeChange(): void {
    const opts = this.scopeOptions();
    this.form.scopeId = opts[0]?.id ?? '';
  }

  scopeOptions(): Array<{ id: string; name: string }> {
    switch (this.form.scopeType) {
      case 'ORG': {
        const orgId = this.auth.user()?.organizationId;
        return orgId ? [{ id: orgId, name: 'Whole organization' }] : [];
      }
      case 'ZONE':
        return this.zones().map((z) => ({ id: z.id, name: z.name }));
      case 'FARM':
        return this.farms().map((f) => ({ id: f.id, name: f.name }));
      case 'DEVICE':
        return this.devices().map((d) => ({
          id: d.id,
          name: `${d.name} (${d.serialNumber})`,
        }));
      default:
        return [];
    }
  }

  private validateForm(): string | null {
    const f = this.form;
    if (!f.name.trim()) return 'Rule name is required.';
    if (f.condition === 'MISSING') {
      if (f.windowSeconds == null || Number(f.windowSeconds) < 10) {
        return 'Window must be at least 10 seconds for MISSING rules.';
      }
    } else if (f.threshold == null || Number.isNaN(Number(f.threshold))) {
      return 'Threshold is required for BELOW / ABOVE / EQUAL rules.';
    }
    if (!f.scopeId) return 'Select a scope target.';
    if (f.cooldownSeconds == null || Number(f.cooldownSeconds) < 0) {
      return 'Cooldown must be 0 or more seconds.';
    }
    if (f.escalationMinutes != null && Number(f.escalationMinutes) < 1) {
      return 'Escalation must be at least 1 minute.';
    }
    return null;
  }

  submit(): void {
    const err = this.validateForm();
    if (err) {
      this.formError.set(err);
      return;
    }
    this.saving.set(true);
    this.formError.set(null);

    const f = this.form;
    const payload = {
      name: f.name.trim(),
      deviceType: f.deviceType,
      condition: f.condition,
      threshold: f.condition === 'MISSING' ? null : Number(f.threshold),
      windowSeconds:
        f.condition === 'MISSING' ? Number(f.windowSeconds) : null,
      severity: f.severity,
      cooldownSeconds: Number(f.cooldownSeconds ?? 300),
      escalationMinutes:
        f.escalationMinutes != null ? Number(f.escalationMinutes) : null,
      enabled: f.enabled,
      scopeType: f.scopeType,
      scopeId: f.scopeId,
    };

    const id = this.editingId();
    const req$ = id
      ? this.api.updateRule(id, payload)
      : this.api.createRule(payload);

    req$.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.showForm.set(false);
        if (id) {
          this.rules.update((list) =>
            list.map((r) => (r.id === saved.id ? saved : r)),
          );
          this.notify('Rule updated');
        } else {
          this.rules.update((list) => [saved, ...list]);
          this.notify('Rule created');
        }
      },
      error: (e) => {
        this.saving.set(false);
        this.formError.set(this.errorMessage(e, 'Failed to save rule'));
      },
    });
  }

  toggle(rule: Rule): void {
    if (!this.auth.canManage()) return;
    this.api.toggleRule(rule.id).subscribe({
      next: (updated) => {
        this.rules.update((list) =>
          list.map((r) => (r.id === updated.id ? updated : r)),
        );
        this.notify(updated.enabled ? 'Rule enabled' : 'Rule disabled');
      },
      error: (e) => {
        this.error.set(this.errorMessage(e, 'Failed to toggle rule'));
        this.load(); // revert checkbox to server state
      },
    });
  }

  requestDelete(rule: Rule): void {
    this.confirmDialog.set({
      title: 'Delete rule?',
      message: `Delete "${rule.name}"? Rules that already produced alerts cannot be deleted — disable instead.`,
      confirmLabel: 'Delete rule',
      action: () => this.doDelete(rule),
    });
  }

  private doDelete(rule: Rule): void {
    this.api.deleteRule(rule.id).subscribe({
      next: () => {
        this.rules.update((list) => list.filter((r) => r.id !== rule.id));
        this.notify('Rule deleted');
      },
      error: (e) => {
        if (e?.status === 409) {
          this.deleteBlocked.set({
            ruleName: rule.name,
            message:
              e?.error?.message ??
              'This rule has already produced alerts and cannot be deleted. Disable it instead.',
          });
        } else {
          this.error.set(this.errorMessage(e, 'Failed to delete rule'));
        }
      },
    });
  }

  closeConfirm(): void {
    this.confirmDialog.set(null);
  }

  runConfirm(): void {
    const dialog = this.confirmDialog();
    if (!dialog) return;
    dialog.action();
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
  typeLabel(t: string): string {
    switch (t) {
      case 'SOIL_MOISTURE':
        return 'Soil Moisture';
      case 'AIR_TEMPERATURE':
        return 'Air Temp';
      case 'AIR_HUMIDITY':
        return 'Air Humidity';
      case 'WATER_FLOW':
        return 'Flow Rate';
      case 'RESERVOIR_LEVEL':
        return 'Reservoir Level';
      default:
        return t.replaceAll('_', ' ');
    }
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

  formatThreshold(rule: Rule): string {
    if (rule.condition === 'MISSING') {
      return `${rule.windowSeconds ?? '—'}s window`;
    }
    if (rule.threshold == null) return '—';
    return `${Number(rule.threshold).toLocaleString(undefined, {
      maximumFractionDigits: 2,
    })} ${this.typeUnit(rule.deviceType)}`;
  }

  formatCooldown(seconds: number): string {
    if (seconds == null) return '—';
    if (seconds < 60) return `${seconds}s`;
    const m = seconds / 60;
    return Number.isInteger(m) ? `${m}m` : `${m.toFixed(1)}m`;
  }

  formatEscalation(minutes: number | null): string {
    return minutes == null ? '—' : `${minutes}m`;
  }

  scopeLabel(rule: Rule): string {
    if (rule.scopeType === 'ORG') return 'Organization';
    const id = rule.scopeId;
    if (rule.scopeType === 'ZONE') {
      return this.zones().find((z) => z.id === id)?.name ?? this.shortId(id);
    }
    if (rule.scopeType === 'FARM') {
      return this.farms().find((f) => f.id === id)?.name ?? this.shortId(id);
    }
    if (rule.scopeType === 'DEVICE') {
      return this.devices().find((d) => d.id === id)?.name ?? this.shortId(id);
    }
    return this.shortId(id);
  }

  private shortId(id: string): string {
    return `${id.slice(0, 8)}…`;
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

  dismissDeleteBlocked(): void {
    this.deleteBlocked.set(null);
  }

  trackRule(_: number, r: Rule): string {
    return r.id;
  }

  trackById(_: number, o: { id: string }): string {
    return o.id;
  }
}