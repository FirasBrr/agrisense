export type UserRole = 'PLATFORM_ADMIN' | 'FARM_MANAGER' | 'OPERATOR';

export interface AuthUser {
  id: string;
  organizationId: string;
  email: string;
  fullName: string;
  role: UserRole;
}
export interface UserSummary {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  status: 'ACTIVE' | 'DISABLED';
}
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
}

export interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}

export interface Farm {
  id: string;
  organizationId: string;
  name: string;
  locationText: string | null;
  areaHectares: string | null;
  status: 'ACTIVE' | 'ARCHIVED';
  zones?: Zone[];
}

export interface Crop {
  id: string;
  organizationId: string;
  name: string;
  variety: string | null;
}

export interface Zone {
  id: string;
  organizationId: string;
  farmId: string;
  cropId: string | null;
  name: string;
  areaHectares: string | null;
  status: 'ACTIVE' | 'ARCHIVED';
  farm?: Farm;
  crop?: Crop | null;
  devices?: Device[];
}

export type DeviceType =
  | 'SOIL_MOISTURE'
  | 'AIR_TEMPERATURE'
  | 'AIR_HUMIDITY'
  | 'WATER_FLOW'
  | 'RESERVOIR_LEVEL';

export interface Device {
  id: string;
  organizationId: string;
  zoneId: string;
  name: string;
  deviceType: DeviceType;
  serialNumber: string;
  connectivityStatus: 'ONLINE' | 'OFFLINE' | 'UNKNOWN';
  lastSeenAt: string | null;
  status: 'ACTIVE' | 'ARCHIVED';
  zone?: Zone;
}

export interface TelemetryReading {
  id: string;
  organizationId: string;
  deviceId: string;
  zoneId: string;
  recordedAt: string;
  receivedAt: string;
  value: string;
  unit: string;
  quality: 'GOOD' | 'SUSPECT' | 'BAD';
  device?: Device;
}

export interface Rule {
  id: string;
  organizationId: string;
  name: string;
  deviceType: DeviceType;
  condition: 'BELOW' | 'ABOVE' | 'EQUAL' | 'MISSING';
  threshold: string | null;
  windowSeconds: number | null;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  cooldownSeconds: number;
  escalationMinutes: number | null;
  enabled: boolean;
  scopeType: 'DEVICE' | 'ZONE' | 'FARM' | 'ORG';
  scopeId: string;
}

export interface Alert {
  id: string;
  organizationId: string;
  ruleId: string;
  deviceId: string;
  zoneId: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  status: 'ACTIVE' | 'RESOLVED';
  triggeredAt: string;
  firstTriggeredAt: string;
  resolvedAt: string | null;
  lastValue: string | null;
  rule?: Rule;
  device?: Device;
  zone?: Zone;
}

export interface IncidentEvent {
  id: string;
  incidentId: string;
  userId: string | null;
  eventType: string;
  fromStatus: string | null;
  toStatus: string | null;
  note: string | null;
  createdAt: string;
  user?: AuthUser | null;
}

export interface Incident {
  id: string;
  organizationId: string;
  alertId: string;
  zoneId: string;
  deviceId: string;
  title: string;
  description: string | null;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  status: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
  assignedTo: string | null;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  resolutionNote: string | null;
  createdAt: string;
  alert?: Alert;
  zone?: Zone;
  device?: Device;
  events?: IncidentEvent[];
  acknowledgedBy?: string | null;
  resolvedBy?: string | null;
}

export interface AuditLog {
  id: string;
  organizationId: string;
  userId: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  ipAddress: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface AnalyticsSummary {
  farmsActive: number;
  zonesActive: number;
  devices: { total: number; online: number; offline: number; unknown: number };
  activeAlerts: { total: number; INFO: number; WARNING: number; CRITICAL: number };
  openIncidents: number;
  readingsLast24h: number;
}

export interface Recommendation {
  zoneId: string;
  zoneName: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  reason: string;
  supportingMeasurements: Array<Record<string, unknown>>;
  suggestedAction: string;
  estimatedSavings: {
    baseline: string;
    formula: string;
    units: string;
    assumptions: string[];
    estimatedLiters?: number;
  } | null;
  advisory: true;
}
export interface TrendPoint {
  bucket: string;
  avgValue: number;
  minValue: number;
  maxValue: number;
  count: number;
}

export interface TrendsResponse {
  bucket: string;
  from: string | null;
  to: string | null;
  points: TrendPoint[];
}

export interface WaterUsageResponse {
  period: { from: string; to: string };
  waterConsumption: {
    totalLiters: number;
    formula: string;
    units: string;
    assumptions: string[];
    gapsIgnored: number;
    flowDevicesCount: number;
  };
  resourceEfficiency: {
    litersPerHectare: number | null;
    totalAreaHectares: number;
    units: string;
  };
  byZone: Array<{
    zoneId: string;
    zoneName: string;
    areaHectares: number | null;
    liters: number;
    litersPerHectare: number | null;
  }>;
}