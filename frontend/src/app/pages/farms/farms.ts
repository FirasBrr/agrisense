import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import {
  Alert,
  AnalyticsSummary,
  Crop,
  Device,
  Farm,
  TelemetryReading,
  Zone,
} from '../../core/models';

interface LatestView {
  value: number;
  unit: string;
  recordedAt: string;
}

@Component({
  selector: 'app-farms',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './farms.html',
  styleUrl: './farms.css',
})
export class Farms implements OnInit {
  private api = inject(ApiService);
  auth = inject(AuthService);

  farms = signal<Farm[]>([]);
  zones = signal<Zone[]>([]);
  crops = signal<Crop[]>([]);
  devices = signal<Device[]>([]);
  alerts = signal<Alert[]>([]);
  summary = signal<AnalyticsSummary | null>(null);
  latest = signal<Record<string, LatestView>>({});

  selectedFarmId = signal<string | null>(null);
  activeTab = signal<'farms' | 'crops'>('farms');

  loading = signal(true);
  saving = signal(false);
  error = signal<string | null>(null);
  toast = signal<string | null>(null);

  // Modals / dialogs
  showFarmForm = signal(false);
  editingFarmId = signal<string | null>(null);
  farmForm = {
    name: '',
    locationText: '',
    areaHectares: null as number | null,
  };

  showZoneForm = signal(false);
  editingZoneId = signal<string | null>(null);
  zoneForm = {
    name: '',
    cropId: '',
    areaHectares: null as number | null,
  };

  showCropForm = signal(false);
  editingCropId = signal<string | null>(null);
  cropForm = { name: '', variety: '' };

  confirmDialog = signal<{
    title: string;
    message: string;
    confirmLabel: string;
    action: () => void;
  } | null>(null);

  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  // ── Derived portfolio metrics ────────────────────────────
  totalArea = computed(() =>
    this.farms().reduce((sum, f) => sum + (Number(f.areaHectares) || 0), 0),
  );
  activeArea = computed(() =>
    this.farms()
      .filter((f) => f.status === 'ACTIVE')
      .reduce((sum, f) => sum + (Number(f.areaHectares) || 0), 0),
  );
  archivedArea = computed(() => Math.max(0, this.totalArea() - this.activeArea()));

  activeZonesCount = computed(
    () => this.zones().filter((z) => z.status === 'ACTIVE').length,
  );
  totalZonesCount = computed(() => this.zones().length);

  sensorCoveragePct = computed(() => {
    const active = this.devices().filter((d) => d.status === 'ACTIVE');
    if (active.length === 0) return 0;
    const online = active.filter((d) => d.connectivityStatus === 'ONLINE').length;
    return (online / active.length) * 100;
  });
  onlineDevicesCount = computed(
    () =>
      this.devices().filter(
        (d) => d.status === 'ACTIVE' && d.connectivityStatus === 'ONLINE',
      ).length,
  );
  activeDevicesCount = computed(
    () => this.devices().filter((d) => d.status === 'ACTIVE').length,
  );

  avgMoisture = computed<number | null>(() => {
    const values: number[] = [];
    for (const d of this.devices()) {
      if (d.deviceType !== 'SOIL_MOISTURE' || d.status !== 'ACTIVE') continue;
      const reading = this.latest()[d.id];
      if (reading) values.push(reading.value);
    }
    if (values.length === 0) return null;
    return values.reduce((a, b) => a + b, 0) / values.length;
  });

  moistureBandLabel = computed(() => {
    const m = this.avgMoisture();
    if (m === null) return 'No moisture data';
    if (m < 25) return 'Below optimal band';
    if (m < 35) return 'Watch — low moisture';
    return 'Within optimal band';
  });

  // ── Derived per-farm / per-zone ──────────────────────────
  selectedFarm = computed<Farm | null>(() => {
    const id = this.selectedFarmId();
    return this.farms().find((f) => f.id === id) ?? null;
  });

  zonesForSelectedFarm = computed<Zone[]>(() => {
    const farmId = this.selectedFarmId();
    if (!farmId) return [];
    return this.zones().filter((z) => z.farmId === farmId);
  });

  zonesCountByFarm(farmId: string): number {
    return this.zones().filter((z) => z.farmId === farmId).length;
  }

  devicesCountByZone(zoneId: string): { total: number; online: number } {
    const list = this.devices().filter(
      (d) => d.zoneId === zoneId && d.status === 'ACTIVE',
    );
    return {
      total: list.length,
      online: list.filter((d) => d.connectivityStatus === 'ONLINE').length,
    };
  }

  devicesCountForFarm(farmId: string): number {
    const zoneIds = new Set(
      this.zones()
        .filter((z) => z.farmId === farmId)
        .map((z) => z.id),
    );
    return this.devices().filter(
      (d) => zoneIds.has(d.zoneId) && d.status === 'ACTIVE',
    ).length;
  }

  activeAlertsForFarm(farmId: string): number {
    const zoneIds = new Set(
      this.zones()
        .filter((z) => z.farmId === farmId)
        .map((z) => z.id),
    );
    return this.alerts().filter(
      (a) => a.status === 'ACTIVE' && zoneIds.has(a.zoneId),
    ).length;
  }

  moistureForZone(zoneId: string): number | null {
    const soilDevice = this.devices().find(
      (d) =>
        d.zoneId === zoneId &&
        d.deviceType === 'SOIL_MOISTURE' &&
        d.status === 'ACTIVE',
    );
    if (!soilDevice) return null;
    return this.latest()[soilDevice.id]?.value ?? null;
  }

  avgMoistureForFarm(farmId: string): number | null {
    const zoneIds = new Set(
      this.zones()
        .filter((z) => z.farmId === farmId)
        .map((z) => z.id),
    );
    const values: number[] = [];
    for (const d of this.devices()) {
      if (
        d.deviceType !== 'SOIL_MOISTURE' ||
        d.status !== 'ACTIVE' ||
        !zoneIds.has(d.zoneId)
      ) {
        continue;
      }
      const r = this.latest()[d.id];
      if (r) values.push(r.value);
    }
    if (values.length === 0) return null;
    return values.reduce((a, b) => a + b, 0) / values.length;
  }

  avgFlowForFarm(farmId: string): number | null {
    const zoneIds = new Set(
      this.zones()
        .filter((z) => z.farmId === farmId)
        .map((z) => z.id),
    );
    const values: number[] = [];
    for (const d of this.devices()) {
      if (
        d.deviceType !== 'WATER_FLOW' ||
        d.status !== 'ACTIVE' ||
        !zoneIds.has(d.zoneId)
      ) {
        continue;
      }
      const r = this.latest()[d.id];
      if (r) values.push(r.value);
    }
    if (values.length === 0) return null;
    return values.reduce((a, b) => a + b, 0) / values.length;
  }

  zonesUsingCrop(cropId: string): number {
    return this.zones().filter((z) => z.cropId === cropId).length;
  }

  // ── Lifecycle ────────────────────────────────────────────
  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    this.loading.set(true);
    this.error.set(null);

    forkJoin({
      farms: this.api.getFarms({ limit: 100 }),
      zones: this.api.getZones({ limit: 100 }),
      crops: this.api.getCrops({ limit: 100 }),
      devices: this.api.getDevices({ limit: 100 }),
      telemetry: this.api.getTelemetry({ limit: 500 }),
      alerts: this.api.getAlerts({ status: 'ACTIVE', limit: 100 }),
      summary: this.api.getSummary(),
    }).subscribe({
      next: (res) => {
        this.farms.set(res.farms.data);
        this.zones.set(res.zones.data);
        this.crops.set(res.crops.data);
        this.devices.set(res.devices.data);
        this.alerts.set(res.alerts.data);
        this.summary.set(res.summary);

        const map: Record<string, LatestView> = {};
        for (const r of res.telemetry.data as TelemetryReading[]) {
          if (!map[r.deviceId]) {
            map[r.deviceId] = {
              value: Number(r.value),
              unit: r.unit,
              recordedAt: r.recordedAt,
            };
          }
        }
        this.latest.set(map);

        if (res.farms.data.length > 0 && !this.selectedFarmId()) {
          this.selectedFarmId.set(res.farms.data[0].id);
        }
        this.loading.set(false);
      },
      error: (e) => {
        this.loading.set(false);
        this.error.set(e?.error?.message ?? 'Failed to load farms & zones');
      },
    });
  }

  selectFarm(id: string): void {
    this.selectedFarmId.set(id);
  }

  setTab(tab: 'farms' | 'crops'): void {
    this.activeTab.set(tab);
  }

  notify(msg: string): void {
    this.toast.set(msg);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(null), 3500);
  }

  dismissToast(): void {
    this.toast.set(null);
  }

  // ── Farm CRUD ────────────────────────────────────────────
  openCreateFarm(): void {
    this.editingFarmId.set(null);
    this.farmForm = { name: '', locationText: '', areaHectares: null };
    this.showFarmForm.set(true);
  }

  openEditFarm(farm: Farm): void {
    this.editingFarmId.set(farm.id);
    this.farmForm = {
      name: farm.name,
      locationText: farm.locationText ?? '',
      areaHectares: farm.areaHectares ? Number(farm.areaHectares) : null,
    };
    this.showFarmForm.set(true);
  }

  submitFarm(): void {
    if (!this.farmForm.name.trim()) return;
    this.saving.set(true);
    this.error.set(null);

    const payload = {
      name: this.farmForm.name.trim(),
      locationText: this.farmForm.locationText.trim() || undefined,
      areaHectares: this.farmForm.areaHectares ?? undefined,
    };

    const editingId = this.editingFarmId();
    const req$ = editingId
      ? this.api.updateFarm(editingId, payload)
      : this.api.createFarm(payload);

    req$.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.showFarmForm.set(false);
        if (editingId) {
          this.farms.update((list) =>
            list.map((f) => (f.id === saved.id ? { ...f, ...saved } : f)),
          );
          this.notify('Farm updated');
        } else {
          this.farms.update((list) => [saved, ...list]);
          this.selectedFarmId.set(saved.id);
          this.notify('Farm created');
        }
      },
      error: (e) => {
        this.saving.set(false);
        this.error.set(e?.error?.message ?? 'Failed to save farm');
      },
    });
  }

  requestArchiveFarm(farm: Farm): void {
    this.confirmDialog.set({
      title: 'Archive farm?',
      message: `Archiving "${farm.name}" will pause its ${this.zonesCountByFarm(farm.id)} zone(s). Historical telemetry remains available.`,
      confirmLabel: 'Archive farm',
      action: () => this.archiveFarm(farm),
    });
  }

  private archiveFarm(farm: Farm): void {
    this.api.archiveFarm(farm.id).subscribe({
      next: (updated) => {
        this.farms.update((list) =>
          list.map((f) => (f.id === updated.id ? { ...f, ...updated } : f)),
        );
        this.notify('Farm archived');
      },
      error: (e) => this.error.set(e?.error?.message ?? 'Failed to archive farm'),
    });
  }

  // ── Zone CRUD ────────────────────────────────────────────
  openCreateZone(): void {
    if (!this.selectedFarmId()) return;
    this.editingZoneId.set(null);
    this.zoneForm = { name: '', cropId: '', areaHectares: null };
    this.showZoneForm.set(true);
  }

  openEditZone(zone: Zone): void {
    this.editingZoneId.set(zone.id);
    this.zoneForm = {
      name: zone.name,
      cropId: zone.cropId ?? '',
      areaHectares: zone.areaHectares ? Number(zone.areaHectares) : null,
    };
    this.showZoneForm.set(true);
  }

  submitZone(): void {
    const farmId = this.selectedFarmId();
    if (!farmId || !this.zoneForm.name.trim()) return;
    this.saving.set(true);
    this.error.set(null);

    const editingId = this.editingZoneId();
    const payloadBase = {
      name: this.zoneForm.name.trim(),
      areaHectares: this.zoneForm.areaHectares ?? undefined,
    };

    const req$ = editingId
      ? this.api.updateZone(editingId, {
          ...payloadBase,
          cropId: this.zoneForm.cropId || null,
        })
      : this.api.createZone({
          farmId,
          ...payloadBase,
          cropId: this.zoneForm.cropId || undefined,
        });

    req$.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.showZoneForm.set(false);
        const crop = this.crops().find((c) => c.id === saved.cropId) ?? null;
        const enriched = { ...saved, crop };
        if (editingId) {
          this.zones.update((list) =>
            list.map((z) => (z.id === saved.id ? { ...z, ...enriched } : z)),
          );
          this.notify('Zone updated');
        } else {
          this.zones.update((list) => [...list, enriched]);
          this.notify('Zone created');
        }
      },
      error: (e) => {
        this.saving.set(false);
        this.error.set(e?.error?.message ?? 'Failed to save zone');
      },
    });
  }

  requestArchiveZone(zone: Zone): void {
    this.confirmDialog.set({
      title: 'Archive zone?',
      message: `Archive "${zone.name}"? Detection rules and devices linked to it will stop reporting active alerts.`,
      confirmLabel: 'Archive zone',
      action: () => this.archiveZone(zone),
    });
  }

  private archiveZone(zone: Zone): void {
    this.api.archiveZone(zone.id).subscribe({
      next: (updated) => {
        this.zones.update((list) =>
          list.map((z) => (z.id === updated.id ? { ...z, ...updated } : z)),
        );
        this.notify('Zone archived');
      },
      error: (e) => this.error.set(e?.error?.message ?? 'Failed to archive zone'),
    });
  }

  // ── Crop CRUD ────────────────────────────────────────────
  openCreateCrop(): void {
    this.editingCropId.set(null);
    this.cropForm = { name: '', variety: '' };
    this.showCropForm.set(true);
  }

  openEditCrop(crop: Crop): void {
    this.editingCropId.set(crop.id);
    this.cropForm = { name: crop.name, variety: crop.variety ?? '' };
    this.showCropForm.set(true);
  }

  submitCrop(): void {
    if (!this.cropForm.name.trim()) return;
    this.saving.set(true);
    this.error.set(null);

    const editingId = this.editingCropId();
    const payload = {
      name: this.cropForm.name.trim(),
      variety: this.cropForm.variety.trim() || undefined,
    };

    const req$ = editingId
      ? this.api.updateCrop(editingId, payload)
      : this.api.createCrop(payload);

    req$.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.showCropForm.set(false);
        if (editingId) {
          this.crops.update((list) =>
            list.map((c) => (c.id === saved.id ? saved : c)),
          );
          this.zones.update((list) =>
            list.map((z) =>
              z.cropId === saved.id ? { ...z, crop: saved } : z,
            ),
          );
          this.notify('Crop updated');
        } else {
          this.crops.update((list) => [...list, saved]);
          this.notify('Crop created');
        }
      },
      error: (e) => {
        this.saving.set(false);
        this.error.set(e?.error?.message ?? 'Failed to save crop');
      },
    });
  }

  // ── Confirm dialog helpers ───────────────────────────────
  closeConfirm(): void {
    this.confirmDialog.set(null);
  }

  runConfirm(): void {
    const dialog = this.confirmDialog();
    if (!dialog) return;
    dialog.action();
    this.confirmDialog.set(null);
  }

  // ── Template formatting helpers ──────────────────────────
  num(v: string | number | null | undefined, decimals = 1): string {
    if (v === null || v === undefined || v === '') return '—';
    return Number(v).toLocaleString(undefined, {
      maximumFractionDigits: decimals,
      minimumFractionDigits: decimals,
    });
  }

  moistureBarWidth(moisture: number | null): string {
    if (moisture === null) return '0%';
    return `${Math.min(100, Math.max(4, moisture))}%`;
  }

  moistureClass(moisture: number | null): string {
    if (moisture === null) return 'bar-none';
    if (moisture < 25) return 'bar-critical';
    if (moisture < 35) return 'bar-warning';
    return 'bar-ok';
  }

  closeFarmForm(): void {
    this.showFarmForm.set(false);
  }
  closeZoneForm(): void {
    this.showZoneForm.set(false);
  }
  closeCropForm(): void {
    this.showCropForm.set(false);
  }
}