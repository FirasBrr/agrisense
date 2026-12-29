import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, FindOptionsWhere, Repository } from 'typeorm';
import { Incident, IncidentStatus } from '../entities/incident.entity';
import {
  IncidentEvent,
  IncidentEventType,
} from '../entities/incident-event.entity';
import { Alert, AlertStatus } from '../entities/alert.entity';
import { User, UserStatus } from '../entities/user.entity';
import { AuthUser } from '../common/interfaces/auth-user.interface';
import { AuditService } from '../audit/audit.service';
import { RealtimeService } from '../realtime/realtime.service';
import { IncidentQueryDto } from './dto/incident-query.dto';
import { AssignIncidentDto } from './dto/assign-incident.dto';
import { ResolveIncidentDto } from './dto/resolve-incident.dto';

@Injectable()
export class IncidentsService {
  constructor(
    @InjectRepository(Incident)
    private readonly incidentRepo: Repository<Incident>,
    @InjectRepository(IncidentEvent)
    private readonly eventRepo: Repository<IncidentEvent>,
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
    private readonly realtimeService: RealtimeService,
  ) {}

  async findAll(user: AuthUser, query: IncidentQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: FindOptionsWhere<Incident> = {
      organizationId: user.organizationId,
    };

    if (query.status) where.status = query.status;
    if (query.severity) where.severity = query.severity;
    if (query.assignedTo) where.assignedTo = query.assignedTo;
    if (query.zoneId) where.zoneId = query.zoneId;
    if (query.deviceId) where.deviceId = query.deviceId;

    const [data, total] = await this.incidentRepo.findAndCount({
      where,
      relations: { alert: true, zone: true, device: true },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return { data, total, page, limit };
  }

  async findOne(id: string, user: AuthUser): Promise<Incident> {
    const incident = await this.incidentRepo.findOne({
      where: { id, organizationId: user.organizationId },
      relations: { alert: true, zone: true, device: true },
    });
    if (!incident) throw new NotFoundException('Incident not found');

    const events = await this.eventRepo.find({
      where: { incidentId: incident.id },
      relations: { user: true },
      order: { createdAt: 'ASC' },
    });
    incident.events = events;
    return incident;
  }

  async findEvents(id: string, user: AuthUser): Promise<IncidentEvent[]> {
    const incident = await this.incidentRepo.findOne({
      where: { id, organizationId: user.organizationId },
    });
    if (!incident) throw new NotFoundException('Incident not found');

    return this.eventRepo.find({
      where: { incidentId: incident.id },
      relations: { user: true },
      order: { createdAt: 'ASC' },
    });
  }

  async acknowledge(id: string, user: AuthUser): Promise<Incident> {
    return this.dataSource.transaction(async (manager) => {
      const incidentRepo = manager.getRepository(Incident);
      const eventRepo = manager.getRepository(IncidentEvent);

      const incident = await incidentRepo.findOne({
        where: { id, organizationId: user.organizationId },
      });
      if (!incident) throw new NotFoundException('Incident not found');

      if (incident.status === IncidentStatus.RESOLVED) {
        throw new ConflictException('Resolved incident cannot be acknowledged');
      }
      if (incident.status === IncidentStatus.ACKNOWLEDGED) {
        return incident;
      }

      const fromStatus = incident.status;
      incident.status = IncidentStatus.ACKNOWLEDGED;
      incident.acknowledgedBy = user.id;
      incident.acknowledgedAt = new Date();
      const saved = await incidentRepo.save(incident);

      await eventRepo.save(
        eventRepo.create({
          incidentId: saved.id,
          userId: user.id,
          eventType: IncidentEventType.ACKNOWLEDGED,
          fromStatus,
          toStatus: IncidentStatus.ACKNOWLEDGED,
          note: null,
        }),
      );

      await this.auditService.record(
        {
          organizationId: saved.organizationId,
          userId: user.id,
          action: 'incident.acknowledged',
          resourceType: 'incident',
          resourceId: saved.id,
          metadata: { fromStatus, toStatus: saved.status },
        },
        manager,
      );

      this.realtimeService.emitToOrg(saved.organizationId, 'incident.updated', {
        incidentId: saved.id,
        status: saved.status,
        severity: saved.severity,
      });

      return saved;
    });
  }

  async assign(
    id: string,
    dto: AssignIncidentDto,
    user: AuthUser,
  ): Promise<Incident> {
    return this.dataSource.transaction(async (manager) => {
      const incidentRepo = manager.getRepository(Incident);
      const eventRepo = manager.getRepository(IncidentEvent);
      const userRepo = manager.getRepository(User);

      const incident = await incidentRepo.findOne({
        where: { id, organizationId: user.organizationId },
      });
      if (!incident) throw new NotFoundException('Incident not found');
      if (incident.status === IncidentStatus.RESOLVED) {
        throw new ConflictException('Resolved incident cannot be assigned');
      }

      const assignee = await userRepo.findOne({
        where: { id: dto.assignedTo, organizationId: user.organizationId },
      });
      if (!assignee) {
        throw new NotFoundException('Assignee not found in organization');
      }
      if (assignee.status !== UserStatus.ACTIVE) {
        throw new BadRequestException('Assignee is not active');
      }

      const fromStatus = incident.status;
      incident.assignedTo = assignee.id;
      const saved = await incidentRepo.save(incident);

      await eventRepo.save(
        eventRepo.create({
          incidentId: saved.id,
          userId: user.id,
          eventType: IncidentEventType.ASSIGNED,
          fromStatus,
          toStatus: saved.status,
          note: `Assigned to ${assignee.fullName}`,
        }),
      );

      await this.auditService.record(
        {
          organizationId: saved.organizationId,
          userId: user.id,
          action: 'incident.assigned',
          resourceType: 'incident',
          resourceId: saved.id,
          metadata: { assignedTo: assignee.id, fromStatus, toStatus: saved.status },
        },
        manager,
      );

      this.realtimeService.emitToOrg(saved.organizationId, 'incident.updated', {
        incidentId: saved.id,
        status: saved.status,
        severity: saved.severity,
      });

      return saved;
    });
  }

  async resolve(
    id: string,
    dto: ResolveIncidentDto,
    user: AuthUser,
  ): Promise<Incident> {
    return this.dataSource.transaction(async (manager) => {
      const incidentRepo = manager.getRepository(Incident);
      const eventRepo = manager.getRepository(IncidentEvent);
      const alertRepo = manager.getRepository(Alert);

      const incident = await incidentRepo.findOne({
        where: { id, organizationId: user.organizationId },
      });
      if (!incident) throw new NotFoundException('Incident not found');

      if (incident.status === IncidentStatus.RESOLVED) {
        return incident;
      }

      const fromStatus = incident.status;
      incident.status = IncidentStatus.RESOLVED;
      incident.resolvedBy = user.id;
      incident.resolvedAt = new Date();
      incident.resolutionNote = dto.resolutionNote ?? null;
      const saved = await incidentRepo.save(incident);

      const alert = await alertRepo.findOne({
        where: { id: saved.alertId, organizationId: user.organizationId },
      });
      if (alert && alert.status === AlertStatus.ACTIVE) {
        alert.status = AlertStatus.RESOLVED;
        alert.resolvedAt = new Date();
        await alertRepo.save(alert);
      }

      await eventRepo.save(
        eventRepo.create({
          incidentId: saved.id,
          userId: user.id,
          eventType: IncidentEventType.RESOLVED,
          fromStatus,
          toStatus: IncidentStatus.RESOLVED,
          note: dto.resolutionNote ?? null,
        }),
      );

      await this.auditService.record(
        {
          organizationId: saved.organizationId,
          userId: user.id,
          action: 'incident.resolved',
          resourceType: 'incident',
          resourceId: saved.id,
          metadata: { fromStatus, toStatus: saved.status },
        },
        manager,
      );

      this.realtimeService.emitToOrg(saved.organizationId, 'incident.updated', {
        incidentId: saved.id,
        status: saved.status,
        severity: saved.severity,
      });

      return saved;
    });
  }
}