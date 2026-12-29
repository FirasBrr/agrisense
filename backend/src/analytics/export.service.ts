import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TelemetryReading } from '../entities/telemetry-reading.entity';
import { Alert } from '../entities/alert.entity';
import { Incident } from '../entities/incident.entity';
import { AuthUser } from '../common/interfaces/auth-user.interface';
import {
  ExportAlertsQueryDto,
  ExportIncidentsQueryDto,
  ExportTelemetryQueryDto,
} from './dto/export-query.dto';

const MAX_ROWS = 10_000;

@Injectable()
export class ExportService {
  constructor(
    @InjectRepository(TelemetryReading)
    private readonly readingRepo: Repository<TelemetryReading>,
    @InjectRepository(Alert)
    private readonly alertRepo: Repository<Alert>,
    @InjectRepository(Incident)
    private readonly incidentRepo: Repository<Incident>,
  ) {}

  private csvCell(value: unknown): string {
    if (value === null || value === undefined) return '';
    let s =
      typeof value === 'string'
        ? value
        : typeof value === 'object'
          ? JSON.stringify(value)
          : String(value);

    // Prevent CSV formula injection
    if (/^[=+\-@]/.test(s)) {
      s = `'${s}`;
    }
    if (/[",\n\r]/.test(s)) {
      s = `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  private toCsv(headers: string[], rows: unknown[][]): string {
    const lines = [headers.join(',')];
    for (const row of rows) {
      lines.push(row.map((v) => this.csvCell(v)).join(','));
    }
    return lines.join('\r\n');
  }

  async telemetryCsv(
    user: AuthUser,
    query: ExportTelemetryQueryDto,
  ): Promise<{ filename: string; csv: string }> {
    const qb = this.readingRepo
      .createQueryBuilder('r')
      .leftJoinAndSelect('r.device', 'device')
      .where('r.organizationId = :orgId', { orgId: user.organizationId });

    if (query.deviceId) {
      qb.andWhere('r.deviceId = :deviceId', { deviceId: query.deviceId });
    }
    if (query.zoneId) {
      qb.andWhere('r.zoneId = :zoneId', { zoneId: query.zoneId });
    }
    if (query.from) {
      qb.andWhere('r.recordedAt >= :from', { from: new Date(query.from) });
    }
    if (query.to) {
      qb.andWhere('r.recordedAt <= :to', { to: new Date(query.to) });
    }

    qb.orderBy('r.recordedAt', 'DESC').take(MAX_ROWS);
    const rows = await qb.getMany();

    const headers = [
      'id',
      'deviceId',
      'serialNumber',
      'zoneId',
      'recordedAt',
      'receivedAt',
      'value',
      'unit',
      'quality',
    ];

    const data = rows.map((r) => [
      r.id,
      r.deviceId,
      r.device?.serialNumber ?? '',
      r.zoneId,
      r.recordedAt.toISOString(),
      r.receivedAt.toISOString(),
      r.value,
      r.unit,
      r.quality,
    ]);

    return {
      filename: `telemetry-${Date.now()}.csv`,
      csv: this.toCsv(headers, data),
    };
  }

  async alertsCsv(
    user: AuthUser,
    query: ExportAlertsQueryDto,
  ): Promise<{ filename: string; csv: string }> {
    const qb = this.alertRepo
      .createQueryBuilder('a')
      .leftJoinAndSelect('a.rule', 'rule')
      .leftJoinAndSelect('a.device', 'device')
      .leftJoinAndSelect('a.zone', 'zone')
      .where('a.organizationId = :orgId', { orgId: user.organizationId });

    if (query.status) qb.andWhere('a.status = :status', { status: query.status });
    if (query.severity) {
      qb.andWhere('a.severity = :severity', { severity: query.severity });
    }
    if (query.deviceId) {
      qb.andWhere('a.deviceId = :deviceId', { deviceId: query.deviceId });
    }
    if (query.zoneId) {
      qb.andWhere('a.zoneId = :zoneId', { zoneId: query.zoneId });
    }
    if (query.from) {
      qb.andWhere('a.triggeredAt >= :from', { from: new Date(query.from) });
    }
    if (query.to) {
      qb.andWhere('a.triggeredAt <= :to', { to: new Date(query.to) });
    }

    qb.orderBy('a.triggeredAt', 'DESC').take(MAX_ROWS);
    const rows = await qb.getMany();

    const headers = [
      'id',
      'ruleId',
      'ruleName',
      'deviceId',
      'deviceSerial',
      'zoneId',
      'severity',
      'status',
      'triggeredAt',
      'resolvedAt',
      'lastValue',
    ];

    const data = rows.map((a) => [
      a.id,
      a.ruleId,
      a.rule?.name ?? '',
      a.deviceId,
      a.device?.serialNumber ?? '',
      a.zoneId,
      a.severity,
      a.status,
      a.triggeredAt.toISOString(),
      a.resolvedAt ? a.resolvedAt.toISOString() : '',
      a.lastValue ?? '',
    ]);

    return {
      filename: `alerts-${Date.now()}.csv`,
      csv: this.toCsv(headers, data),
    };
  }

  async incidentsCsv(
    user: AuthUser,
    query: ExportIncidentsQueryDto,
  ): Promise<{ filename: string; csv: string }> {
    const qb = this.incidentRepo
      .createQueryBuilder('i')
      .leftJoinAndSelect('i.zone', 'zone')
      .leftJoinAndSelect('i.device', 'device')
      .where('i.organizationId = :orgId', { orgId: user.organizationId });

    if (query.status) qb.andWhere('i.status = :status', { status: query.status });
    if (query.severity) {
      qb.andWhere('i.severity = :severity', { severity: query.severity });
    }
    if (query.deviceId) {
      qb.andWhere('i.deviceId = :deviceId', { deviceId: query.deviceId });
    }
    if (query.zoneId) {
      qb.andWhere('i.zoneId = :zoneId', { zoneId: query.zoneId });
    }
    if (query.from) {
      qb.andWhere('i.createdAt >= :from', { from: new Date(query.from) });
    }
    if (query.to) {
      qb.andWhere('i.createdAt <= :to', { to: new Date(query.to) });
    }

    qb.orderBy('i.createdAt', 'DESC').take(MAX_ROWS);
    const rows = await qb.getMany();

    const headers = [
      'id',
      'title',
      'status',
      'severity',
      'zoneId',
      'zoneName',
      'deviceId',
      'deviceSerial',
      'createdAt',
      'acknowledgedAt',
      'resolvedAt',
      'resolutionNote',
    ];

    const data = rows.map((i) => [
      i.id,
      i.title,
      i.status,
      i.severity,
      i.zoneId,
      i.zone?.name ?? '',
      i.deviceId,
      i.device?.serialNumber ?? '',
      i.createdAt.toISOString(),
      i.acknowledgedAt ? i.acknowledgedAt.toISOString() : '',
      i.resolvedAt ? i.resolvedAt.toISOString() : '',
      i.resolutionNote ?? '',
    ]);

    return {
      filename: `incidents-${Date.now()}.csv`,
      csv: this.toCsv(headers, data),
    };
  }
}