import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository } from 'typeorm';
import { Farm, FarmStatus } from '../entities/farm.entity';
import { Zone, ZoneStatus } from '../entities/zone.entity';
import {
  ConnectivityStatus,
  Device,
  DeviceStatus,
  DeviceType,
} from '../entities/device.entity';
import { Alert, AlertStatus } from '../entities/alert.entity';
import { Incident, IncidentStatus } from '../entities/incident.entity';
import { TelemetryReading } from '../entities/telemetry-reading.entity';
import { AuthUser } from '../common/interfaces/auth-user.interface';
import { TrendsQueryDto, WaterUsageQueryDto } from './dto/analytics-query.dto';

@Injectable()
export class AnalyticsService {
  constructor(
    @InjectRepository(Farm)
    private readonly farmRepo: Repository<Farm>,
    @InjectRepository(Zone)
    private readonly zoneRepo: Repository<Zone>,
    @InjectRepository(Device)
    private readonly deviceRepo: Repository<Device>,
    @InjectRepository(Alert)
    private readonly alertRepo: Repository<Alert>,
    @InjectRepository(Incident)
    private readonly incidentRepo: Repository<Incident>,
    @InjectRepository(TelemetryReading)
    private readonly readingRepo: Repository<TelemetryReading>,
  ) {}

  async summary(user: AuthUser) {
    const orgId = user.organizationId;

    const [
      farmsActive,
      zonesActive,
      devicesTotal,
      devicesOnline,
      devicesOffline,
      openIncidents,
    ] = await Promise.all([
      this.farmRepo.count({
        where: { organizationId: orgId, status: FarmStatus.ACTIVE },
      }),
      this.zoneRepo.count({
        where: { organizationId: orgId, status: ZoneStatus.ACTIVE },
      }),
      this.deviceRepo.count({
        where: { organizationId: orgId, status: DeviceStatus.ACTIVE },
      }),
      this.deviceRepo.count({
        where: {
          organizationId: orgId,
          status: DeviceStatus.ACTIVE,
          connectivityStatus: ConnectivityStatus.ONLINE,
        },
      }),
      this.deviceRepo.count({
        where: {
          organizationId: orgId,
          status: DeviceStatus.ACTIVE,
          connectivityStatus: ConnectivityStatus.OFFLINE,
        },
      }),
      this.incidentRepo.count({
        where: {
          organizationId: orgId,
          status: Not(IncidentStatus.RESOLVED),
        },
      }),
    ]);

    const alertRows = await this.alertRepo
      .createQueryBuilder('a')
      .select('a.severity', 'severity')
      .addSelect('COUNT(*)', 'count')
      .where('a.organizationId = :orgId', { orgId })
      .andWhere('a.status = :status', { status: AlertStatus.ACTIVE })
      .groupBy('a.severity')
      .getRawMany<{ severity: string; count: string }>();

    const activeAlertsBySeverity = { INFO: 0, WARNING: 0, CRITICAL: 0 };
    for (const row of alertRows) {
      if (row.severity in activeAlertsBySeverity) {
        activeAlertsBySeverity[
          row.severity as keyof typeof activeAlertsBySeverity
        ] = Number(row.count);
      }
    }

    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const readingsLast24h = await this.readingRepo
      .createQueryBuilder('r')
      .where('r.organizationId = :orgId', { orgId })
      .andWhere('r.recordedAt >= :since', { since: since24h })
      .getCount();

    return {
      organizationId: orgId,
      generatedAt: new Date().toISOString(),
      farmsActive,
      zonesActive,
      devices: {
        total: devicesTotal,
        online: devicesOnline,
        offline: devicesOffline,
        unknown: Math.max(0, devicesTotal - devicesOnline - devicesOffline),
      },
      activeAlerts: {
        total:
          activeAlertsBySeverity.INFO +
          activeAlertsBySeverity.WARNING +
          activeAlertsBySeverity.CRITICAL,
        ...activeAlertsBySeverity,
      },
      openIncidents,
      readingsLast24h,
    };
  }

  async trends(user: AuthUser, query: TrendsQueryDto) {
    const bucket = query.bucket ?? 'hour';
    const format =
      bucket === 'day' ? '%Y-%m-%d' : '%Y-%m-%d %H:00:00';

    const qb = this.readingRepo
      .createQueryBuilder('r')
      .select(`DATE_FORMAT(r.recordedAt, '${format}')`, 'bucket')
      .addSelect('AVG(r.value)', 'avgValue')
      .addSelect('MIN(r.value)', 'minValue')
      .addSelect('MAX(r.value)', 'maxValue')
      .addSelect('COUNT(*)', 'count')
      .where('r.organizationId = :orgId', { orgId: user.organizationId });

    if (query.deviceId) {
      qb.andWhere('r.deviceId = :deviceId', { deviceId: query.deviceId });
    }
    if (query.zoneId) {
      qb.andWhere('r.zoneId = :zoneId', { zoneId: query.zoneId });
    }
    if (query.deviceType) {
      qb.innerJoin('r.device', 'device').andWhere(
        'device.deviceType = :deviceType',
        { deviceType: query.deviceType },
      );
    }
    if (query.from) {
      qb.andWhere('r.recordedAt >= :from', { from: new Date(query.from) });
    }
    if (query.to) {
      qb.andWhere('r.recordedAt <= :to', { to: new Date(query.to) });
    }

    qb.groupBy('bucket').orderBy('bucket', 'ASC').limit(1000);

    const rows = await qb.getRawMany<{
      bucket: string;
      avgValue: string;
      minValue: string;
      maxValue: string;
      count: string;
    }>();

    return {
      bucket,
      from: query.from ?? null,
      to: query.to ?? null,
      points: rows.map((r) => ({
        bucket: r.bucket,
        avgValue: Number(r.avgValue),
        minValue: Number(r.minValue),
        maxValue: Number(r.maxValue),
        count: Number(r.count),
      })),
    };
  }

  private integrateFlowLiters(readings: TelemetryReading[]): {
    liters: number;
    gapsIgnored: number;
  } {
    let liters = 0;
    let gapsIgnored = 0;
    const MAX_GAP_MS = 15 * 60 * 1000;

    for (let i = 0; i < readings.length - 1; i++) {
      const a = readings[i];
      const b = readings[i + 1];
      const dtMs = b.recordedAt.getTime() - a.recordedAt.getTime();
      if (dtMs <= 0 || dtMs > MAX_GAP_MS) {
        gapsIgnored++;
        continue;
      }
      const avgFlowLMin = (Number(a.value) + Number(b.value)) / 2;
      liters += avgFlowLMin * (dtMs / 60_000);
    }

    return { liters, gapsIgnored };
  }

  async waterUsage(user: AuthUser, query: WaterUsageQueryDto) {
    const to = query.to ? new Date(query.to) : new Date();
    const from = query.from
      ? new Date(query.from)
      : new Date(to.getTime() - 24 * 60 * 60 * 1000);

    const deviceWhere: Record<string, unknown> = {
      organizationId: user.organizationId,
      deviceType: DeviceType.WATER_FLOW,
      status: DeviceStatus.ACTIVE,
    };
    if (query.zoneId) deviceWhere.zoneId = query.zoneId;

    const flowDevices = await this.deviceRepo.find({
      where: deviceWhere,
      relations: { zone: true },
    });

    let totalLiters = 0;
    let totalGapsIgnored = 0;
    let totalAreaHectares = 0;
    const perZone = new Map<
      string,
      { zoneId: string; zoneName: string; liters: number; areaHectares: number | null }
    >();

    for (const device of flowDevices) {
      const readings = await this.readingRepo
        .createQueryBuilder('r')
        .where('r.deviceId = :deviceId', { deviceId: device.id })
        .andWhere('r.organizationId = :orgId', { orgId: user.organizationId })
        .andWhere('r.recordedAt >= :from', { from })
        .andWhere('r.recordedAt <= :to', { to })
        .orderBy('r.recordedAt', 'ASC')
        .limit(5000)
        .getMany();

      const { liters, gapsIgnored } = this.integrateFlowLiters(readings);
      totalLiters += liters;
      totalGapsIgnored += gapsIgnored;

      const zoneArea = device.zone?.areaHectares
        ? Number(device.zone.areaHectares)
        : null;

      if (device.zone) {
        const current = perZone.get(device.zoneId) ?? {
          zoneId: device.zoneId,
          zoneName: device.zone.name,
          liters: 0,
          areaHectares: zoneArea,
        };
        current.liters += liters;
        perZone.set(device.zoneId, current);
        if (zoneArea !== null) totalAreaHectares += zoneArea;
      }
    }

    const zones = Array.from(perZone.values()).map((z) => ({
      zoneId: z.zoneId,
      zoneName: z.zoneName,
      areaHectares: z.areaHectares,
      liters: Number(z.liters.toFixed(3)),
      litersPerHectare:
        z.areaHectares && z.areaHectares > 0
          ? Number((z.liters / z.areaHectares).toFixed(3))
          : null,
    }));

    return {
      period: { from: from.toISOString(), to: to.toISOString() },
      waterConsumption: {
        totalLiters: Number(totalLiters.toFixed(3)),
        formula:
          'Σ ((flow_i + flow_{i+1}) / 2) × (Δt_seconds / 60) — trapezoidal integration of L/min readings',
        units: 'L',
        assumptions: [
          'Flow readings are in L/min.',
          'Integration uses the trapezoidal rule between consecutive readings per device.',
          'Time gaps > 15 minutes between consecutive readings are ignored (counted in gapsIgnored).',
          'Only active WATER_FLOW devices are included.',
        ],
        gapsIgnored: totalGapsIgnored,
        flowDevicesCount: flowDevices.length,
      },
      resourceEfficiency: {
        litersPerHectare:
          totalAreaHectares > 0
            ? Number((totalLiters / totalAreaHectares).toFixed(3))
            : null,
        totalAreaHectares: Number(totalAreaHectares.toFixed(2)),
        units: 'L/ha',
      },
      byZone: zones,
    };
  }
}