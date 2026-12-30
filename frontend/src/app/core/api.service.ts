import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { UserSummary } from './models';
import {
  Alert,
  AnalyticsSummary,
  AuditLog,
  Crop,
  Device,
  Farm,
  Incident,
  IncidentEvent,
  Paginated,
  Recommendation,
  Rule,
  TelemetryReading,
  Zone,
} from './models';

type Query = Record<string, string | number | boolean | undefined | null>;

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);
  private api = environment.apiUrl;

  private params(obj: Query = {}): HttpParams {
    let p = new HttpParams();
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined && v !== null && v !== '') {
        p = p.set(k, String(v));
      }
    }
    return p;
  }
  getUsers(q: Query = {}) {
  return this.http.get<Paginated<UserSummary>>(`${this.api}/users`, {
    params: this.params(q),
  });
  }

  // ── Farms / Zones / Crops ────────────────────────────────
  getFarms(q: Query = {}) {
    return this.http.get<Paginated<Farm>>(`${this.api}/farms`, { params: this.params(q) });
  }
  createFarm(dto: { name: string; locationText?: string; areaHectares?: number }) {
    return this.http.post<Farm>(`${this.api}/farms`, dto);
  }
  updateFarm(id: string, dto: Partial<{ name: string; locationText: string; areaHectares: number }>) {
    return this.http.patch<Farm>(`${this.api}/farms/${id}`, dto);
  }
  archiveFarm(id: string) {
    return this.http.patch<Farm>(`${this.api}/farms/${id}/archive`, {});
  }

  getZones(q: Query = {}) {
    return this.http.get<Paginated<Zone>>(`${this.api}/zones`, { params: this.params(q) });
  }
  createZone(dto: { farmId: string; name: string; cropId?: string; areaHectares?: number }) {
    return this.http.post<Zone>(`${this.api}/zones`, dto);
  }
  updateZone(id: string, dto: Partial<{ name: string; cropId: string | null; areaHectares: number }>) {
    return this.http.patch<Zone>(`${this.api}/zones/${id}`, dto);
  }
  archiveZone(id: string) {
    return this.http.patch<Zone>(`${this.api}/zones/${id}/archive`, {});
  }

  getCrops(q: Query = {}) {
    return this.http.get<Paginated<Crop>>(`${this.api}/crops`, { params: this.params(q) });
  }
  createCrop(dto: { name: string; variety?: string }) {
    return this.http.post<Crop>(`${this.api}/crops`, dto);
  }
  updateCrop(id: string, dto: Partial<{ name: string; variety: string }>) {
    return this.http.patch<Crop>(`${this.api}/crops/${id}`, dto);
  }

  // ── Devices / Telemetry ──────────────────────────────────
  getDevices(q: Query = {}) {
    return this.http.get<Paginated<Device>>(`${this.api}/devices`, { params: this.params(q) });
  }
  createDevice(dto: {
    zoneId: string;
    name: string;
    deviceType: string;
    serialNumber: string;
    connectivityStatus?: string;
  }) {
    return this.http.post<Device>(`${this.api}/devices`, dto);
  }
  updateDevice(id: string, dto: Record<string, unknown>) {
    return this.http.patch<Device>(`${this.api}/devices/${id}`, dto);
  }
  archiveDevice(id: string) {
    return this.http.patch<Device>(`${this.api}/devices/${id}/archive`, {});
  }
  getDeviceLatest(id: string) {
    return this.http.get<{ deviceId: string; latestReading: TelemetryReading | null }>(
      `${this.api}/devices/${id}/latest`,
    );
  }
  getTelemetry(q: Query = {}) {
    return this.http.get<Paginated<TelemetryReading>>(`${this.api}/telemetry`, {
      params: this.params(q),
    });
  }

  // ── Rules / Alerts / Incidents ───────────────────────────
  getRules(q: Query = {}) {
    return this.http.get<Paginated<Rule>>(`${this.api}/rules`, { params: this.params(q) });
  }
  createRule(dto: Record<string, unknown>) {
    return this.http.post<Rule>(`${this.api}/rules`, dto);
  }
  updateRule(id: string, dto: Record<string, unknown>) {
    return this.http.patch<Rule>(`${this.api}/rules/${id}`, dto);
  }
  toggleRule(id: string) {
    return this.http.patch<Rule>(`${this.api}/rules/${id}/toggle`, {});
  }
  deleteRule(id: string) {
    return this.http.delete(`${this.api}/rules/${id}`);
  }

  getAlerts(q: Query = {}) {
    return this.http.get<Paginated<Alert>>(`${this.api}/alerts`, { params: this.params(q) });
  }
  resolveAlert(id: string) {
    return this.http.patch<Alert>(`${this.api}/alerts/${id}/resolve`, {});
  }

  getIncidents(q: Query = {}) {
    return this.http.get<Paginated<Incident>>(`${this.api}/incidents`, { params: this.params(q) });
  }
  getIncident(id: string) {
    return this.http.get<Incident>(`${this.api}/incidents/${id}`);
  }
  getIncidentEvents(id: string) {
    return this.http.get<IncidentEvent[]>(`${this.api}/incidents/${id}/events`);
  }
  acknowledgeIncident(id: string) {
    return this.http.patch<Incident>(`${this.api}/incidents/${id}/acknowledge`, {});
  }
  assignIncident(id: string, assignedTo: string) {
    return this.http.patch<Incident>(`${this.api}/incidents/${id}/assign`, { assignedTo });
  }
  resolveIncident(id: string, resolutionNote?: string) {
    return this.http.patch<Incident>(`${this.api}/incidents/${id}/resolve`, { resolutionNote });
  }

  // ── Recommendations / Analytics / Audit ──────────────────
  getOrgRecommendations() {
    return this.http.get<{ recommendations: Recommendation[]; disclaimer: string }>(
      `${this.api}/recommendations`,
    );
  }
  getZoneRecommendations(zoneId: string) {
    return this.http.get<{ recommendations: Recommendation[]; disclaimer: string; latestMeasurements: unknown[] }>(
      `${this.api}/zones/${zoneId}/recommendations`,
    );
  }

  getSummary() {
    return this.http.get<AnalyticsSummary>(`${this.api}/analytics/summary`);
  }
  getTrends(q: Query = {}) {
    return this.http.get<{ bucket: string; points: Array<{ bucket: string; avgValue: number; minValue: number; maxValue: number; count: number }> }>(
      `${this.api}/analytics/trends`,
      { params: this.params(q) },
    );
  }
  getWaterUsage(q: Query = {}) {
    return this.http.get<Record<string, unknown>>(`${this.api}/analytics/water-usage`, {
      params: this.params(q),
    });
  }

  getAuditLogs(q: Query = {}) {
    return this.http.get<Paginated<AuditLog>>(`${this.api}/audit-logs`, { params: this.params(q) });
  }
  

  // CSV downloads (uses auth interceptor for the Authorization header)
  downloadCsv(file: 'telemetry.csv' | 'alerts.csv' | 'incidents.csv', q: Query = {}) {
    return this.http
      .get(`${this.api}/export/${file}`, {
        params: this.params(q),
        responseType: 'blob',
      })
      .pipe(
        tap((blob) => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${file.replace('.csv', '')}-${Date.now()}.csv`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
        }),
      );
  }
}