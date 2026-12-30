import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { RealtimeService } from '../../core/realtime.service';
import {
  Device,
  DeviceType,
  TelemetryReading,
  Zone,
} from '../../core/models';
import { timeAgo } from '../../core/format';

interface LatestView {
  value: number;
  unit: string;
  recordedAt: string;
}

@Component({
  selector: 'app-devices',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './devices.html',
  styleUrl: './devices.css',
})
export class Devices implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private realtime = inject(RealtimeService);
  auth = inject(AuthService);

  devices = signal<Device[]>([]);
  zones = signal<Zone[]>([]);
  latest = signal<Record<string, LatestView>>({});

  selectedDeviceId = signal<string | null>(null);
  selectedReadings = signal<TelemetryReading[]>([]);
  selectedReadingsLoading = signal(false);

  filters = {
    search: '',
    zoneId: '',
    deviceType: '',
    connectivityStatus: '',
    status: 'ACTIVE',
  };

  loading = signal(true);
  saving = signal(false);
  error = signal<string | null>(null);
  toast = signal<string | null>(null);

  showForm = signal(false);
  editingDeviceId = signal<string | null>(null);

  deviceTypes: DeviceType[] = [
    'SOIL_MOISTURE',
    'AIR_TEMPERATURE',
    'AIR_HUMIDITY',
    'WATER_FLOW',
    'RESERVOIR_LEVEL',
  ];

  deviceForm = {
    zoneId: '',
    name: '',
    deviceType: 'SOIL_MOISTURE' as DeviceType,
    serialNumber: '',
  };

  confirmDialog = signal<{
    title: string;
    message: string;
    confirmLabel: string;
    action: () => void;
  } | null>(null);

  private unsubs: Array<() => void> = [];
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly connected = this.realtime.connected;

  // ── Fleet summary metrics (real data only) ───────────────
  activeDevices = computed(() =>
    this.devices().filter((d) => d.status === 'ACTIVE'),
  );
  archivedDevicesCount = computed(
    () => this.devices().filter((d) => d.status === 'ARCHIVED').length,
  );

  onlineCount = computed(
    () =>
      this.activeDevices().filter((d) => d.connectivityStatus === 'ONLINE')
        .length,
  );
  offlineCount = computed(
    () =>
      this.activeDevices().filter((d) => d.connectivityStatus === 'OFFLINE')
        .length,
  );
  unknownCount = computed(
    () =>
      this.activeDevices().filter((d) => d.connectivityStatus === 'UNKNOWN')
        .length,
  );

  onlinePct = computed(() => {
    const total = this.activeDevices().length;
    if (!total) return 0;
    return (this.onlineCount() / total) * 100;
  });

  typeBreakdown = computed(() => {
    const counts: Record<string, number> = {};
    for (const d of this.activeDevices()) {
      counts[d.deviceType] = (counts[d.deviceType] ?? 0) + 1;
    }
    const parts: string[] = [];
    if (counts['SOIL_MOISTURE'])
      parts.push(`${counts['SOIL_MOISTURE']} moisture`);
    if (counts['WATER_FLOW']) parts.push(`${counts['WATER_FLOW']} flow`);
    if (counts['AIR_TEMPERATURE'])
      parts.push(`${counts['AIR_TEMPERATURE']} temp`);
    if (counts['AIR_HUMIDITY'])
      parts.push(`${counts['AIR_HUMIDITY']} humidity`);
    if (counts['RESERVOIR_LEVEL'])
      parts.push(`${counts['RESERVOIR_LEVEL']} reservoir`);
    return parts.join(' · ') || 'No active devices';
  });

  offlineZoneNames = computed(() => {
    const names = new Set<string>();
    for (const d of this.activeDevices()) {
      if (d.connectivityStatus === 'OFFLINE') {
        const z = this.zones().find((z) => z.id === d.zoneId);
        if (z) names.add(z.name);
      }
    }
    return Array.from(names);
  });

  selectedDevice = computed<Device | null>(() => {
    const id = this.selectedDeviceId();
    return this.devices().find((d) => d.id === id) ?? null;
  });

  selectedFarmName = computed(() => {
    const dev = this.selectedDevice();
    if (!dev) return '—';
    const zone = this.zones().find((z) => z.id === dev.zoneId);
    return zone?.farm?.name ?? '—';
  });

  selectedZoneName = computed(() => {
    const dev = this.selectedDevice();
    if (!dev) return '—';
    const zone = this.zones().find((z) => z.id === dev.zoneId);
    return zone?.name ?? dev.zone?.name ?? '—';
  });

  // Sparkline + min/max for selected device
  selectedSparkline = computed(() => {
    const readings = this.selectedReadings();
    if (readings.length < 2) return '';
    const values = [...readings].reverse().map((r) => Number(r.value));
    const max = Math.max(...values);
    const min = Math.min(...values);
    const range = max - min || 1;
    const width = 250;
    const height = 32;
    const stepX = width / (values.length - 1);
    return values
      .map((v, i) => {
        const x = 4 + i * stepX;
        const y = 4 + (1 - (v - min) / range) * height;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  });

  selectedMinMax = computed(() => {
    const readings = this.selectedReadings();
    if (readings.length === 0) return null;
    const values = readings.map((r) => Number(r.value));
    return {
      min: Math.min(...values),
      max: Math.max(...values),
      unit: readings[0].unit,
    };
  });

  selectedLastPoint = computed(() => {
    const readings = this.selectedReadings();
    if (readings.length < 2) return null;
    const values = [...readings].reverse().map((r) => Number(r.value));
    const max = Math.max(...values);
    const min = Math.min(...values);
    const range = max - min || 1;
    const width = 250;
    const height = 32;
    const lastIndex = values.length - 1;
    const x = 4 + lastIndex * (width / lastIndex);
    const y = 4 + (1 - (values[lastIndex] - min) / range) * height;
    return { x, y };
  });

  // ── Lifecycle ────────────────────────────────────────────
  ngOnInit(): void {
    this.api.getZones({ limit: 100 }).subscribe({
      next: (res) => this.zones.set(res.data),
    });
    this.loadDevices();
    this.realtime.connect();

    this.unsubs.push(
      this.realtime.on('reading.created', (payload: any) => {
        const deviceId = String(payload.deviceId);
        this.latest.update((map) => ({
          ...map,
          [deviceId]: {
            value: Number(payload.value),
            unit: String(payload.unit),
            recordedAt: String(payload.recordedAt),
          },
        }));
        this.devices.update((list) =>
          list.map((d) =>
            d.id === deviceId
              ? {
                  ...d,
                  connectivityStatus: 'ONLINE',
                  lastSeenAt: payload.recordedAt,
                }
              : d,
          ),
        );
        if (this.selectedDeviceId() === deviceId) {
          this.loadSelectedReadings(deviceId);
        }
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
      }),
    );
  }

  ngOnDestroy(): void {
    this.unsubs.forEach((u) => u());
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.realtime.disconnect();
  }

  // ── Data loading ─────────────────────────────────────────
  loadDevices(): void {
    this.loading.set(true);
    this.error.set(null);

    const params: Record<string, string | number | undefined> = {
      limit: 100,
      search: this.filters.search.trim() || undefined,
      zoneId: this.filters.zoneId || undefined,
      deviceType: this.filters.deviceType || undefined,
      connectivityStatus: this.filters.connectivityStatus || undefined,
      status: this.filters.status || undefined,
    };

    forkJoin({
      devices: this.api.getDevices(params),
      telemetry: this.api.getTelemetry({ limit: 500 }),
    }).subscribe({
      next: (res) => {
        this.devices.set(res.devices.data);

        const map: Record<string, LatestView> = {};
        for (const r of res.telemetry.data) {
          if (!map[r.deviceId]) {
            map[r.deviceId] = {
              value: Number(r.value),
              unit: r.unit,
              recordedAt: r.recordedAt,
            };
          }
        }
        this.latest.set(map);
        this.loading.set(false);

        const current = this.selectedDeviceId();
        const stillExists =
          current && res.devices.data.some((d) => d.id === current);
        if (!stillExists) {
          const first = res.devices.data[0]?.id ?? null;
          this.selectedDeviceId.set(first);
          if (first) this.loadSelectedReadings(first);
        } else if (current) {
          this.loadSelectedReadings(current);
        }
      },
      error: (e) => {
        this.loading.set(false);
        this.error.set(e?.error?.message ?? 'Failed to load devices');
      },
    });
  }

  loadSelectedReadings(deviceId: string): void {
    this.selectedReadingsLoading.set(true);
    this.api.getTelemetry({ deviceId, limit: 20 }).subscribe({
      next: (res) => {
        this.selectedReadings.set(res.data);
        this.selectedReadingsLoading.set(false);
      },
      error: () => this.selectedReadingsLoading.set(false),
    });
  }

  applyFilters(): void {
    this.loadDevices();
  }

  resetFilters(): void {
    this.filters = {
      search: '',
      zoneId: '',
      deviceType: '',
      connectivityStatus: '',
      status: 'ACTIVE',
    };
    this.loadDevices();
  }

  selectDevice(device: Device): void {
    this.selectedDeviceId.set(device.id);
    this.loadSelectedReadings(device.id);
  }

  notify(msg: string): void {
    this.toast.set(msg);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(null), 3500);
  }

  dismissToast(): void {
    this.toast.set(null);
  }

  // ── Create / Edit / Archive ──────────────────────────────
  openCreate(): void {
    this.editingDeviceId.set(null);
    this.deviceForm = {
      zoneId: this.filters.zoneId || this.zones()[0]?.id || '',
      name: '',
      deviceType: 'SOIL_MOISTURE',
      serialNumber: '',
    };
    this.showForm.set(true);
  }

  openEdit(device: Device): void {
    this.editingDeviceId.set(device.id);
    this.deviceForm = {
      zoneId: device.zoneId,
      name: device.name,
      deviceType: device.deviceType,
      serialNumber: device.serialNumber,
    };
    this.showForm.set(true);
  }

  closeForm(): void {
    this.showForm.set(false);
  }

  submitDevice(): void {
    if (
      !this.deviceForm.zoneId ||
      !this.deviceForm.name.trim() ||
      !this.deviceForm.serialNumber.trim()
    ) {
      return;
    }
    this.saving.set(true);
    this.error.set(null);

    const editingId = this.editingDeviceId();
    const payload = {
      zoneId: this.deviceForm.zoneId,
      name: this.deviceForm.name.trim(),
      deviceType: this.deviceForm.deviceType,
      serialNumber: this.deviceForm.serialNumber.trim(),
    };

    const req$ = editingId
      ? this.api.updateDevice(editingId, payload)
      : this.api.createDevice(payload);

    req$.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.showForm.set(false);
        const zone = this.zones().find((z) => z.id === saved.zoneId);
        const enriched: Device = { ...saved, zone };

        if (editingId) {
          this.devices.update((list) =>
            list.map((d) => (d.id === saved.id ? { ...d, ...enriched } : d)),
          );
          this.notify('Device updated');
        } else {
          this.devices.update((list) => [enriched, ...list]);
          this.selectedDeviceId.set(saved.id);
          this.loadSelectedReadings(saved.id);
          this.notify('Device registered');
        }
      },
      error: (e) => {
        this.saving.set(false);
        this.error.set(e?.error?.message ?? 'Failed to save device');
      },
    });
  }

  requestArchive(device: Device): void {
    this.confirmDialog.set({
      title: 'Archive device?',
      message: `Archive "${device.name}" (${device.serialNumber})? It will stop accepting telemetry and alerts. Historical readings remain.`,
      confirmLabel: 'Archive device',
      action: () => this.archive(device),
    });
  }

  private archive(device: Device): void {
    this.api.archiveDevice(device.id).subscribe({
      next: (updated) => {
        this.devices.update((list) =>
          list.map((d) => (d.id === updated.id ? { ...d, ...updated } : d)),
        );
        this.notify('Device archived');
      },
      error: (e) =>
        this.error.set(e?.error?.message ?? 'Failed to archive device'),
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

  // ── Template helpers ─────────────────────────────────────
  latestFor(id: string): LatestView | null {
    return this.latest()[id] ?? null;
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
    if (s === 'OFFLINE') return '○';
    return '?';
  }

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

  formatValue(v: number | string): string {
    return Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 });
  }

  formatDate(iso: string): string {
    return new Date(iso).toLocaleString();
  }

  zoneOptionLabel(z: Zone): string {
    const farm = z.farm?.name;
    return farm ? `${farm} / ${z.name}` : z.name;
  }

  trackReading(_: number, r: TelemetryReading): string {
    return r.id;
  }
}