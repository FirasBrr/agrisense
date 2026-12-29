import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { AuditLog } from '../entities/audit-log.entity';
import { AuthUser } from '../common/interfaces/auth-user.interface';
import { AuditQueryDto } from './dto/audit-query.dto';

export interface AuditEntry {
  organizationId: string;
  userId: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  ipAddress?: string | null;
  metadata?: Record<string, unknown> | null;
}

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditRepo: Repository<AuditLog>,
  ) {}

  async record(entry: AuditEntry, manager?: EntityManager): Promise<AuditLog> {
    const repo = manager ? manager.getRepository(AuditLog) : this.auditRepo;
    const log = repo.create({
      organizationId: entry.organizationId,
      userId: entry.userId,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      ipAddress: entry.ipAddress ?? null,
      metadata: entry.metadata ?? null,
    });
    return repo.save(log);
  }

  async findAll(user: AuthUser, query: AuditQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.auditRepo
      .createQueryBuilder('a')
      .where('a.organizationId = :orgId', { orgId: user.organizationId });

    if (query.action) qb.andWhere('a.action = :action', { action: query.action });
    if (query.resourceType) {
      qb.andWhere('a.resourceType = :resourceType', {
        resourceType: query.resourceType,
      });
    }
    if (query.resourceId) {
      qb.andWhere('a.resourceId = :resourceId', { resourceId: query.resourceId });
    }
    if (query.userId) qb.andWhere('a.userId = :userId', { userId: query.userId });
    if (query.from) {
      qb.andWhere('a.createdAt >= :from', { from: new Date(query.from) });
    }
    if (query.to) {
      qb.andWhere('a.createdAt <= :to', { to: new Date(query.to) });
    }

    qb.orderBy('a.createdAt', 'DESC');
    qb.skip((page - 1) * limit).take(limit);

    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, limit };
  }
}