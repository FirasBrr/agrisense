import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Repository } from 'typeorm';
import { Alert, AlertStatus } from '../entities/alert.entity';
import { AuthUser } from '../common/interfaces/auth-user.interface';
import { AuditService } from '../audit/audit.service';
import { AlertQueryDto } from './dto/alert-query.dto';

@Injectable()
export class AlertsService {
  constructor(
    @InjectRepository(Alert)
    private readonly alertRepo: Repository<Alert>,
    private readonly auditService: AuditService,
  ) {}

  async findAll(user: AuthUser, query: AlertQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: FindOptionsWhere<Alert> = {
      organizationId: user.organizationId,
    };

    if (query.status) where.status = query.status;
    if (query.severity) where.severity = query.severity;
    if (query.deviceId) where.deviceId = query.deviceId;
    if (query.zoneId) where.zoneId = query.zoneId;
    if (query.ruleId) where.ruleId = query.ruleId;

    const [data, total] = await this.alertRepo.findAndCount({
      where,
      relations: { rule: true, device: true, zone: true },
      order: { triggeredAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return { data, total, page, limit };
  }

  async findOne(id: string, user: AuthUser): Promise<Alert> {
    const alert = await this.alertRepo.findOne({
      where: { id, organizationId: user.organizationId },
      relations: { rule: true, device: true, zone: true },
    });
    if (!alert) throw new NotFoundException('Alert not found');
    return alert;
  }

  async resolve(id: string, user: AuthUser): Promise<Alert> {
    const alert = await this.findOne(id, user);

    if (alert.status === AlertStatus.RESOLVED) {
      return alert;
    }

    alert.status = AlertStatus.RESOLVED;
    alert.resolvedAt = new Date();
    const saved = await this.alertRepo.save(alert);

    await this.auditService.record({
      organizationId: saved.organizationId,
      userId: user.id,
      action: 'alert.resolved',
      resourceType: 'alert',
      resourceId: saved.id,
      metadata: { severity: saved.severity },
    });

    return saved;
  }
}