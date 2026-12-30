import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  ConnectivityStatus,
  Device,
  DeviceStatus,
  DeviceType,
} from '../entities/device.entity';
import {
  ReadingQuality,
  TelemetryReading,
} from '../entities/telemetry-reading.entity';
import { AuthUser } from '../common/interfaces/auth-user.interface';
import { IngestTelemetryDto } from './dto/ingest-telemetry.dto';
import { IngestBatchDto } from './dto/ingest-batch.dto';
import { TelemetryQueryDto } from './dto/telemetry-query.dto';
import { AlertEvaluationService } from '../alerts/alert-evaluation.service';
import { RealtimeService } from '../realtime/realtime.service';

const MAX_FUTURE_SKEW_MS = 10 * 60 * 1000;
const MAX_ABS_VALUE = 99_999_999;

@Injectable()
export class TelemetryService {
  constructor(
    @InjectRepository(TelemetryReading)
    private readonly readingRepo: Repository<TelemetryReading>,
    @InjectRepository(Device)
    private readonly deviceRepo: Repository<Device>,
    private readonly evaluationService: AlertEvaluationService,
    private readonly realtimeService: RealtimeService,
  ) {}

  private unitForDeviceType(type: DeviceType): string {
    switch (type) {
      case DeviceType.SOIL_MOISTURE:
        return '%';
      case DeviceType.AIR_TEMPERATURE:
        return '°C';
      case DeviceType.AIR_HUMIDITY:
        return '%';
      case DeviceType.WATER_FLOW:
        return 'L/min';
      case DeviceType.RESERVOIR_LEVEL:
        return '%';
    }
  }

  async ingestOne(dto: IngestTelemetryDto, user: AuthUser) {
    const device = await this.deviceRepo.findOne({
      where: {
        id: dto.deviceId,
        organizationId: user.organizationId,
        status: DeviceStatus.ACTIVE,
      },
    });
    if (!device) {
      throw new NotFoundException('Device not found');
    }

    const recordedAt = new Date(dto.recordedAt);
    recordedAt.setMilliseconds(0); 
    const now = new Date();

    if (recordedAt.getTime() > now.getTime() + MAX_FUTURE_SKEW_MS) {
      throw new BadRequestException('recordedAt is too far in the future');
    }

    if (Math.abs(dto.value) > MAX_ABS_VALUE) {
      throw new BadRequestException('value out of allowed range');
    }

    const valueStr = dto.value.toFixed(4);
    const unit = dto.unit ?? this.unitForDeviceType(device.deviceType);
    const quality = dto.quality ?? ReadingQuality.GOOD;

    const insertResult = await this.readingRepo
      .createQueryBuilder()
      .insert()
      .into(TelemetryReading)
      .values({
        organizationId: user.organizationId,
        deviceId: device.id,
        zoneId: device.zoneId,
        recordedAt,
        value: valueStr,
        unit,
        quality,
      })
      .orIgnore()
      .execute();

    const affectedRows = Number(insertResult.raw?.affectedRows ?? 0);
    const inserted = affectedRows > 0;
    const previousStatus = device.connectivityStatus;

    await this.deviceRepo.update(
      { id: device.id },
      {
        lastSeenAt: now,
        connectivityStatus: ConnectivityStatus.ONLINE,
      },
    );

    await this.evaluationService.resolveMissingAlertsForDevice(
      device.id,
      user.organizationId,
    );

    this.realtimeService.emitToOrg(user.organizationId, 'reading.created', {
      deviceId: device.id,
      zoneId: device.zoneId,
      recordedAt: recordedAt.toISOString(),
      value: Number(valueStr),
      unit,
      accepted: inserted,
      duplicate: !inserted,
    });

    if (previousStatus !== ConnectivityStatus.ONLINE) {
      this.realtimeService.emitToOrg(user.organizationId, 'device.status', {
        deviceId: device.id,
        zoneId: device.zoneId,
        connectivityStatus: ConnectivityStatus.ONLINE,
        lastSeenAt: now.toISOString(),
      });
    }

    if (inserted) {
      const savedReading = await this.readingRepo.findOne({
        where: { deviceId: device.id, recordedAt },
      });
      if (savedReading) {
        await this.evaluationService.evaluateReading(savedReading);
      }
    }

    return {
      deviceId: device.id,
      recordedAt: recordedAt.toISOString(),
      accepted: inserted,
      duplicate: !inserted,
    };
  }

  async ingestBatch(dto: IngestBatchDto, user: AuthUser) {
    const results: Array<Record<string, unknown>> = [];
    let accepted = 0;
    let duplicates = 0;
    let rejected = 0;

    for (let i = 0; i < dto.readings.length; i++) {
      try {
        const r = await this.ingestOne(dto.readings[i], user);
        if (r.accepted) accepted++;
        else duplicates++;
        results.push({ index: i, ...r });
      } catch (e: any) {
        rejected++;
        results.push({
          index: i,
          accepted: false,
          duplicate: false,
          rejected: true,
          reason: e?.message ?? 'unknown error',
        });
      }
    }

    return {
      total: dto.readings.length,
      accepted,
      duplicates,
      rejected,
      results,
    };
  }

  async query(user: AuthUser, q: TelemetryQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;

    const qb = this.readingRepo
      .createQueryBuilder('r')
      .leftJoinAndSelect('r.device', 'device')
      .where('r.organizationId = :orgId', { orgId: user.organizationId });

    if (q.deviceId) {
      qb.andWhere('r.deviceId = :deviceId', { deviceId: q.deviceId });
    }
    if (q.zoneId) {
      qb.andWhere('r.zoneId = :zoneId', { zoneId: q.zoneId });
    }
    if (q.from) {
      qb.andWhere('r.recordedAt >= :from', { from: new Date(q.from) });
    }
    if (q.to) {
      qb.andWhere('r.recordedAt <= :to', { to: new Date(q.to) });
    }

    qb.orderBy('r.recordedAt', 'DESC').addOrderBy('r.id', 'DESC');
    qb.skip((page - 1) * limit).take(limit);

    const [data, total] = await qb.getManyAndCount();

    return { data, total, page, limit };
  }
}