import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  AlertSeverity,
  Rule,
  RuleCondition,
  RuleScopeType,
} from '../entities/rule.entity';
import { Alert, AlertStatus } from '../entities/alert.entity';
import { Device } from '../entities/device.entity';
import { Zone } from '../entities/zone.entity';
import { TelemetryReading } from '../entities/telemetry-reading.entity';
import {
  Incident,
  IncidentStatus,
} from '../entities/incident.entity';
import {
  IncidentEvent,
  IncidentEventType,
} from '../entities/incident-event.entity';

@Injectable()
export class AlertEvaluationService {
  private readonly logger = new Logger(AlertEvaluationService.name);

  constructor(
    @InjectRepository(Rule)
    private readonly ruleRepo: Repository<Rule>,
    @InjectRepository(Alert)
    private readonly alertRepo: Repository<Alert>,
    @InjectRepository(Device)
    private readonly deviceRepo: Repository<Device>,
    @InjectRepository(Zone)
    private readonly zoneRepo: Repository<Zone>,
    @InjectRepository(TelemetryReading)
    private readonly readingRepo: Repository<TelemetryReading>,
    @InjectRepository(Incident)
    private readonly incidentRepo: Repository<Incident>,
    @InjectRepository(IncidentEvent)
    private readonly eventRepo: Repository<IncidentEvent>,
  ) {}

  private bumpSeverity(severity: AlertSeverity): AlertSeverity {
    if (severity === AlertSeverity.INFO) return AlertSeverity.WARNING;
    return AlertSeverity.CRITICAL;
  }

  private conditionMatches(
    rule: Rule,
    value: number,
  ): boolean {
    if (rule.condition === RuleCondition.MISSING) return false;
    const threshold = Number(rule.threshold);
    if (rule.condition === RuleCondition.BELOW) return value < threshold;
    if (rule.condition === RuleCondition.ABOVE) return value > threshold;
    if (rule.condition === RuleCondition.EQUAL) return value === threshold;
    return false;
  }

  /**
   * Evaluates enabled non-MISSING rules against a newly accepted reading.
   *
   * Late/out-of-order handling: if a newer reading already exists for the
   * device, this reading is stored but does NOT change alert state.
   */
  async evaluateReading(reading: TelemetryReading): Promise<void> {
    const latest = await this.readingRepo.findOne({
      where: { deviceId: reading.deviceId },
      order: { recordedAt: 'DESC', id: 'DESC' },
    });

    if (
      latest &&
      latest.id !== reading.id &&
      latest.recordedAt.getTime() > reading.recordedAt.getTime()
    ) {
      // Late reading does not alter alert state; it only remains in history.
      return;
    }

    const device = await this.deviceRepo.findOne({
      where: { id: reading.deviceId },
      relations: { zone: { farm: true } },
    });
    if (!device || !device.zone) return;

    const rules = await this.ruleRepo.find({
      where: {
        organizationId: reading.organizationId,
        deviceType: device.deviceType,
        enabled: true,
      },
    });

    const matching = rules.filter((rule) =>
      this.scopeContains(rule, device, device.zone!),
    );

    // Most specific scope wins, per condition type.
    const specificity = (scope: RuleScopeType) =>
      scope === RuleScopeType.DEVICE
        ? 4
        : scope === RuleScopeType.ZONE
          ? 3
          : scope === RuleScopeType.FARM
            ? 2
            : 1;

    const byCondition = new Map<RuleCondition, Rule[]>();
    for (const rule of matching) {
      if (rule.condition === RuleCondition.MISSING) continue;
      const list = byCondition.get(rule.condition) ?? [];
      list.push(rule);
      byCondition.set(rule.condition, list);
    }

    const toEvaluate: Rule[] = [];
    for (const list of byCondition.values()) {
      const maxSpec = Math.max(...list.map((r) => specificity(r.scopeType)));
      toEvaluate.push(...list.filter((r) => specificity(r.scopeType) === maxSpec));
    }

    const value = Number(reading.value);
    for (const rule of toEvaluate) {
      if (this.conditionMatches(rule, value)) {
        await this.handleTriggered(rule, device, reading, value);
      } else {
        await this.handleRecovered(rule, device, reading);
      }
    }
  }

  private scopeContains(rule: Rule, device: Device, zone: Zone): boolean {
    if (rule.scopeType === RuleScopeType.DEVICE) {
      return rule.scopeId === device.id;
    }
    if (rule.scopeType === RuleScopeType.ZONE) {
      return rule.scopeId === device.zoneId;
    }
    if (rule.scopeType === RuleScopeType.FARM) {
      return rule.scopeId === zone.farmId;
    }
    if (rule.scopeType === RuleScopeType.ORG) {
      return rule.scopeId === device.organizationId;
    }
    return false;
  }

  private async handleTriggered(
    rule: Rule,
    device: Device,
    reading: TelemetryReading,
    value: number,
  ) {
    const now = new Date();
    const dedupKey = `${rule.id}:${device.id}`;

    const active = await this.alertRepo.findOne({
      where: {
        ruleId: rule.id,
        deviceId: device.id,
        status: AlertStatus.ACTIVE,
      },
    });

    if (active) {
      active.lastValue = value.toFixed(4);
      active.lastReadingId = reading.id;

      if (
        rule.escalationMinutes &&
        now.getTime() - active.firstTriggeredAt.getTime() >=
          rule.escalationMinutes * 60_000
      ) {
        const nextSeverity = this.bumpSeverity(active.severity);
        if (nextSeverity !== active.severity) {
          active.severity = nextSeverity;
        }
      }

      await this.alertRepo.save(active);
      await this.ensureIncident(active, rule, device);
      return;
    }

    // Cooldown check against most recent RESOLVED alert for same rule+device.
    const latestAny = await this.alertRepo.findOne({
      where: { ruleId: rule.id, deviceId: device.id },
      order: { triggeredAt: 'DESC' },
    });

    if (
      latestAny &&
      latestAny.status === AlertStatus.RESOLVED &&
      latestAny.resolvedAt &&
      now.getTime() - latestAny.resolvedAt.getTime() <
        rule.cooldownSeconds * 1000
    ) {
      return; // still within cooldown
    }

    let firstTriggeredAt = now;
    let severity = rule.severity;

    if (
      latestAny &&
      rule.escalationMinutes &&
      now.getTime() - latestAny.firstTriggeredAt.getTime() <=
        rule.escalationMinutes * 60_000
    ) {
      firstTriggeredAt = latestAny.firstTriggeredAt;
      severity = this.bumpSeverity(latestAny.severity);
    }

    const created = this.alertRepo.create({
      organizationId: device.organizationId,
      ruleId: rule.id,
      deviceId: device.id,
      zoneId: device.zoneId,
      severity,
      status: AlertStatus.ACTIVE,
      dedupKey,
      triggeredAt: now,
      firstTriggeredAt,
      resolvedAt: null,
      lastValue: value.toFixed(4),
      lastReadingId: reading.id,
    });

    let saved: Alert;
    try {
      saved = await this.alertRepo.save(created);
    } catch (err: any) {
      // Unique active_key race: another evaluation created the active alert.
      if (err?.code === 'ER_DUP_ENTRY') {
        const existing = await this.alertRepo.findOne({
          where: {
            ruleId: rule.id,
            deviceId: device.id,
            status: AlertStatus.ACTIVE,
          },
        });
        if (existing) {
          existing.lastValue = value.toFixed(4);
          existing.lastReadingId = reading.id;
          saved = await this.alertRepo.save(existing);
        } else {
          this.logger.warn(`Duplicate active alert race for ${dedupKey}`);
          return;
        }
      } else {
        throw err;
      }
    }

    await this.ensureIncident(saved, rule, device);
  }

  private async handleRecovered(
    rule: Rule,
    device: Device,
    reading: TelemetryReading,
  ) {
    const active = await this.alertRepo.findOne({
      where: {
        ruleId: rule.id,
        deviceId: device.id,
        status: AlertStatus.ACTIVE,
      },
    });

    if (!active) return;

    active.status = AlertStatus.RESOLVED;
    active.resolvedAt = new Date();
    active.lastValue = reading.value;
    await this.alertRepo.save(active);
  }

  private async ensureIncident(
    alert: Alert,
    rule: Rule,
    device: Device,
  ) {
    if (
      alert.severity !== AlertSeverity.WARNING &&
      alert.severity !== AlertSeverity.CRITICAL
    ) {
      return;
    }

    const existing = await this.incidentRepo.findOne({
      where: { alertId: alert.id },
    });

    if (existing) {
      if (existing.severity !== alert.severity) {
        existing.severity = alert.severity;
        await this.incidentRepo.save(existing);
      }
      return;
    }

    const incident = await this.incidentRepo.save(
      this.incidentRepo.create({
        organizationId: alert.organizationId,
        alertId: alert.id,
        zoneId: alert.zoneId,
        deviceId: alert.deviceId,
        title: `${rule.name} — ${device.name}`,
        description: `Rule "${rule.name}" triggered on device ${device.serialNumber}`,
        severity: alert.severity,
        status: IncidentStatus.OPEN,
        assignedTo: null,
        acknowledgedBy: null,
        acknowledgedAt: null,
        resolvedBy: null,
        resolvedAt: null,
        resolutionNote: null,
      }),
    );

    await this.eventRepo.save(
      this.eventRepo.create({
        incidentId: incident.id,
        userId: null,
        eventType: IncidentEventType.CREATED,
        fromStatus: null,
        toStatus: IncidentStatus.OPEN,
        note: 'Incident created automatically from alert',
      }),
    );
  }
}