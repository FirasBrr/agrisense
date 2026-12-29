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
import {
  ConnectivityStatus,
  Device,
  DeviceStatus,
} from '../entities/device.entity';
import { Zone } from '../entities/zone.entity';
import { TelemetryReading } from '../entities/telemetry-reading.entity';
import { Incident, IncidentStatus } from '../entities/incident.entity';
import {
  IncidentEvent,
  IncidentEventType,
} from '../entities/incident-event.entity';
import { RealtimeService } from '../realtime/realtime.service';

const DEFAULT_OFFLINE_SECONDS = 180;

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
    private readonly realtimeService: RealtimeService,
  ) {}

  private bumpSeverity(severity: AlertSeverity): AlertSeverity {
    if (severity === AlertSeverity.INFO) return AlertSeverity.WARNING;
    return AlertSeverity.CRITICAL;
  }

  private conditionMatches(rule: Rule, value: number): boolean {
    if (rule.condition === RuleCondition.MISSING) return false;
    const threshold = Number(rule.threshold);
    if (rule.condition === RuleCondition.BELOW) return value < threshold;
    if (rule.condition === RuleCondition.ABOVE) return value > threshold;
    if (rule.condition === RuleCondition.EQUAL) return value === threshold;
    return false;
  }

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
      toEvaluate.push(
        ...list.filter((r) => specificity(r.scopeType) === maxSpec),
      );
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

  async evaluateMissingReadings(): Promise<void> {
    const now = new Date();
    const rules = await this.ruleRepo.find({
      where: { enabled: true, condition: RuleCondition.MISSING },
    });
    if (rules.length === 0) return;

    const devices = await this.deviceRepo.find({
      where: { status: DeviceStatus.ACTIVE },
      relations: { zone: { farm: true } },
    });

    for (const device of devices) {
      if (!device.zone) continue;

      const matching = rules.filter(
        (r) =>
          r.deviceType === device.deviceType &&
          this.scopeContains(r, device, device.zone!),
      );
      if (matching.length === 0) continue;

      const minWindow = Math.min(
        ...matching.map((r) => r.windowSeconds ?? DEFAULT_OFFLINE_SECONDS),
      );

      const effectiveLastMs = device.lastSeenAt
        ? device.lastSeenAt.getTime()
        : device.createdAt.getTime();

      const stale = now.getTime() - effectiveLastMs > minWindow * 1000;
      if (!stale) continue;

      if (device.connectivityStatus !== ConnectivityStatus.OFFLINE) {
        await this.deviceRepo.update(
          { id: device.id },
          { connectivityStatus: ConnectivityStatus.OFFLINE },
        );
        device.connectivityStatus = ConnectivityStatus.OFFLINE;
        this.realtimeService.emitToOrg(device.organizationId, 'device.status', {
          deviceId: device.id,
          zoneId: device.zoneId,
          connectivityStatus: ConnectivityStatus.OFFLINE,
        });
      }

      for (const rule of matching) {
        const windowSec = rule.windowSeconds ?? DEFAULT_OFFLINE_SECONDS;
        if (now.getTime() - effectiveLastMs <= windowSec * 1000) continue;
        await this.handleMissingTriggered(rule, device);
      }
    }
  }

  async resolveMissingAlertsForDevice(
    deviceId: string,
    organizationId: string,
  ): Promise<void> {
    const activeAlerts = await this.alertRepo.find({
      where: { deviceId, organizationId, status: AlertStatus.ACTIVE },
      relations: { rule: true },
    });

    const missingAlerts = activeAlerts.filter(
      (a) => a.rule?.condition === RuleCondition.MISSING,
    );
    if (missingAlerts.length === 0) return;

    const now = new Date();
    for (const alert of missingAlerts) {
      alert.status = AlertStatus.RESOLVED;
      alert.resolvedAt = now;
      await this.alertRepo.save(alert);

      this.realtimeService.emitToOrg(organizationId, 'alert.resolved', {
        alertId: alert.id,
        deviceId,
      });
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

      const updated = await this.alertRepo.save(active);

      this.realtimeService.emitToOrg(device.organizationId, 'alert.updated', {
        alertId: updated.id,
        severity: updated.severity,
        lastValue: updated.lastValue,
      });

      await this.ensureIncident(updated, rule, device);
      return;
    }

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
      return;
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
    let isNew = true;
    try {
      saved = await this.alertRepo.save(created);
    } catch (err: any) {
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
          isNew = false;
        } else {
          this.logger.warn(`Duplicate active alert race for ${dedupKey}`);
          return;
        }
      } else {
        throw err;
      }
    }

    if (isNew) {
      this.realtimeService.emitToOrg(device.organizationId, 'alert.created', {
        alertId: saved.id,
        ruleId: rule.id,
        deviceId: device.id,
        zoneId: device.zoneId,
        severity: saved.severity,
        lastValue: saved.lastValue,
      });
    } else {
      this.realtimeService.emitToOrg(device.organizationId, 'alert.updated', {
        alertId: saved.id,
        severity: saved.severity,
        lastValue: saved.lastValue,
      });
    }

    await this.ensureIncident(saved, rule, device);
  }

  private async handleMissingTriggered(rule: Rule, device: Device) {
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
      if (
        rule.escalationMinutes &&
        now.getTime() - active.firstTriggeredAt.getTime() >=
          rule.escalationMinutes * 60_000
      ) {
        const escalatedSeverity = this.bumpSeverity(active.severity);
        if (escalatedSeverity !== active.severity) {
          active.severity = escalatedSeverity;
          const updated = await this.alertRepo.save(active);
          this.realtimeService.emitToOrg(device.organizationId, 'alert.updated', {
            alertId: updated.id,
            severity: updated.severity,
            lastValue: updated.lastValue,
          });
          await this.ensureIncident(updated, rule, device);
        }
      }
      return;
    }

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
      return;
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
      lastValue: null,
      lastReadingId: null,
    });

    let saved: Alert;
    let isNew = true;
    try {
      saved = await this.alertRepo.save(created);
    } catch (err: any) {
      if (err?.code === 'ER_DUP_ENTRY') {
        const existing = await this.alertRepo.findOne({
          where: {
            ruleId: rule.id,
            deviceId: device.id,
            status: AlertStatus.ACTIVE,
          },
        });
        if (!existing) return;
        saved = existing;
        isNew = false;
      } else {
        throw err;
      }
    }

    if (isNew) {
      this.realtimeService.emitToOrg(device.organizationId, 'alert.created', {
        alertId: saved.id,
        ruleId: rule.id,
        deviceId: device.id,
        zoneId: device.zoneId,
        severity: saved.severity,
        lastValue: null,
      });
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
    const saved = await this.alertRepo.save(active);

    this.realtimeService.emitToOrg(device.organizationId, 'alert.resolved', {
      alertId: saved.id,
      ruleId: rule.id,
      deviceId: device.id,
    });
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

    this.realtimeService.emitToOrg(alert.organizationId, 'incident.created', {
      incidentId: incident.id,
      alertId: alert.id,
      zoneId: incident.zoneId,
      deviceId: incident.deviceId,
      severity: incident.severity,
      title: incident.title,
    });
  }
}