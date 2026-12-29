import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Zone, ZoneStatus } from '../entities/zone.entity';
import { Device, DeviceType } from '../entities/device.entity';
import { Rule, RuleCondition, AlertSeverity } from '../entities/rule.entity';
import { Alert, AlertStatus } from '../entities/alert.entity';
import { TelemetryReading } from '../entities/telemetry-reading.entity';
import { AuthUser } from '../common/interfaces/auth-user.interface';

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

const DISCLAIMER =
  'Recommendations and any estimated savings are advisory estimates derived from ' +
  'current measurements and configured rules. They are not measured savings and ' +
  'do not control physical irrigation equipment.';

@Injectable()
export class RecommendationsService {
  constructor(
    @InjectRepository(Zone)
    private readonly zoneRepo: Repository<Zone>,
    @InjectRepository(Device)
    private readonly deviceRepo: Repository<Device>,
    @InjectRepository(Rule)
    private readonly ruleRepo: Repository<Rule>,
    @InjectRepository(Alert)
    private readonly alertRepo: Repository<Alert>,
    @InjectRepository(TelemetryReading)
    private readonly readingRepo: Repository<TelemetryReading>,
  ) {}

  private priorityFromSeverity(severity: AlertSeverity): 'LOW' | 'MEDIUM' | 'HIGH' {
    if (severity === AlertSeverity.CRITICAL) return 'HIGH';
    if (severity === AlertSeverity.WARNING) return 'MEDIUM';
    return 'LOW';
  }

  private buildFromAlert(alert: Alert, zone: Zone): Recommendation | null {
    const rule = alert.rule;
    if (!rule) return null;

    const deviceName = alert.device?.name ?? 'device';
    const lastValue =
      alert.lastValue !== null && alert.lastValue !== undefined
        ? Number(alert.lastValue)
        : null;
    const threshold =
      rule.threshold !== null && rule.threshold !== undefined
        ? Number(rule.threshold)
        : null;
    const priority = this.priorityFromSeverity(alert.severity);

    if (rule.condition === RuleCondition.MISSING) {
      return {
        zoneId: zone.id,
        zoneName: zone.name,
        priority,
        reason: `No telemetry received from ${deviceName} within the configured window (${rule.windowSeconds ?? 180}s).`,
        supportingMeasurements: [
          {
            deviceId: alert.deviceId,
            deviceName,
            lastSeenAt: alert.device?.lastSeenAt ?? null,
            triggeredAt: alert.triggeredAt,
          },
        ],
        suggestedAction: `Check sensor power and connectivity for ${deviceName} in zone ${zone.name}; verify gateway/network coverage.`,
        estimatedSavings: null,
        advisory: true,
      };
    }

    if (
      rule.deviceType === DeviceType.SOIL_MOISTURE &&
      rule.condition === RuleCondition.BELOW
    ) {
      return {
        zoneId: zone.id,
        zoneName: zone.name,
        priority,
        reason: `Soil moisture ${lastValue ?? '?'}% is below the configured threshold ${threshold ?? '?'}% (rule "${rule.name}").`,
        supportingMeasurements: [
          {
            deviceId: alert.deviceId,
            deviceName,
            value: lastValue,
            unit: '%',
            threshold,
            triggeredAt: alert.triggeredAt,
          },
        ],
        suggestedAction: `Start an irrigation cycle for zone ${zone.name} and re-check soil moisture after 30 minutes.`,
        estimatedSavings: null,
        advisory: true,
      };
    }

    if (
      rule.deviceType === DeviceType.WATER_FLOW &&
      rule.condition === RuleCondition.ABOVE &&
      threshold !== null &&
      lastValue !== null &&
      lastValue > threshold
    ) {
      const excessFlowLMin = Math.max(0, lastValue - threshold);
      const elapsedMinutes = Math.max(
        1,
        (Date.now() - new Date(alert.triggeredAt).getTime()) / 60_000,
      );
      const estimatedLiters = excessFlowLMin * elapsedMinutes;

      return {
        zoneId: zone.id,
        zoneName: zone.name,
        priority,
        reason: `Water flow ${lastValue} L/min exceeds threshold ${threshold} L/min (possible leak or open valve).`,
        supportingMeasurements: [
          {
            deviceId: alert.deviceId,
            deviceName,
            value: lastValue,
            unit: 'L/min',
            threshold,
            triggeredAt: alert.triggeredAt,
          },
        ],
        suggestedAction: `Inspect pipes and valves in zone ${zone.name} for leaks and close unnecessary outlets.`,
        estimatedSavings: {
          baseline: `Configured threshold ${threshold} L/min`,
          formula:
            '(observed_flow_l_min - threshold_l_min) × elapsed_minutes_since_alert',
          units: 'L',
          assumptions: [
            'Flow rate is assumed constant at the latest observed value since the alert started.',
            'Elapsed minutes are computed from alert.triggeredAt to now.',
            'Represents avoidable excess water (advisory estimate), not measured savings.',
          ],
          estimatedLiters: Number(estimatedLiters.toFixed(2)),
        },
        advisory: true,
      };
    }

    if (
      rule.deviceType === DeviceType.RESERVOIR_LEVEL &&
      rule.condition === RuleCondition.BELOW
    ) {
      return {
        zoneId: zone.id,
        zoneName: zone.name,
        priority,
        reason: `Reservoir level ${lastValue ?? '?'}% is below threshold ${threshold ?? '?'}%.`,
        supportingMeasurements: [
          {
            deviceId: alert.deviceId,
            deviceName,
            value: lastValue,
            unit: '%',
            threshold,
            triggeredAt: alert.triggeredAt,
          },
        ],
        suggestedAction: `Postpone non-critical irrigation in zone ${zone.name} and refill/verify the reservoir supply.`,
        estimatedSavings: null,
        advisory: true,
      };
    }

    if (
      rule.deviceType === DeviceType.AIR_TEMPERATURE &&
      rule.condition === RuleCondition.ABOVE
    ) {
      return {
        zoneId: zone.id,
        zoneName: zone.name,
        priority,
        reason: `Air temperature ${lastValue ?? '?'}°C exceeds threshold ${threshold ?? '?'}°C.`,
        supportingMeasurements: [
          {
            deviceId: alert.deviceId,
            deviceName,
            value: lastValue,
            unit: '°C',
            threshold,
            triggeredAt: alert.triggeredAt,
          },
        ],
        suggestedAction: `Shift irrigation to cooler hours (early morning/evening) to reduce evaporation losses in zone ${zone.name}.`,
        estimatedSavings: null,
        advisory: true,
      };
    }

    return {
      zoneId: zone.id,
      zoneName: zone.name,
      priority,
      reason: `Rule "${rule.name}" triggered on ${deviceName}.`,
      supportingMeasurements: [
        {
          deviceId: alert.deviceId,
          deviceName,
          value: lastValue,
          threshold,
          triggeredAt: alert.triggeredAt,
        },
      ],
      suggestedAction: `Investigate the alert on ${deviceName} in zone ${zone.name}.`,
      estimatedSavings: null,
      advisory: true,
    };
  }

  async forZone(zoneId: string, user: AuthUser) {
    const zone = await this.zoneRepo.findOne({
      where: { id: zoneId, organizationId: user.organizationId },
      relations: { devices: true },
    });
    if (!zone) throw new NotFoundException('Zone not found');

    const activeAlerts = await this.alertRepo.find({
      where: {
        zoneId: zone.id,
        organizationId: user.organizationId,
        status: AlertStatus.ACTIVE,
      },
      relations: { rule: true, device: true },
      order: { triggeredAt: 'DESC' },
    });

    const recommendations: Recommendation[] = [];
    for (const alert of activeAlerts) {
      const rec = this.buildFromAlert(alert, zone);
      if (rec) recommendations.push(rec);
    }

    const latestMeasurements: Array<Record<string, unknown>> = [];
    for (const device of zone.devices) {
      const latest = await this.readingRepo.findOne({
        where: { deviceId: device.id, organizationId: user.organizationId },
        order: { recordedAt: 'DESC', id: 'DESC' },
      });
      if (latest) {
        latestMeasurements.push({
          deviceId: device.id,
          deviceName: device.name,
          deviceType: device.deviceType,
          value: Number(latest.value),
          unit: latest.unit,
          recordedAt: latest.recordedAt,
        });
      }
    }

    return {
      zoneId: zone.id,
      zoneName: zone.name,
      farmId: zone.farmId,
      generatedAt: new Date().toISOString(),
      disclaimer: DISCLAIMER,
      recommendations,
      latestMeasurements,
    };
  }

  async forOrganization(user: AuthUser) {
    const zones = await this.zoneRepo.find({
      where: { organizationId: user.organizationId, status: ZoneStatus.ACTIVE },
    });

    const recommendations: Recommendation[] = [];
    for (const zone of zones) {
      const result = await this.forZone(zone.id, user);
      recommendations.push(...result.recommendations);
    }

    return {
      generatedAt: new Date().toISOString(),
      disclaimer: DISCLAIMER,
      recommendations,
    };
  }
}