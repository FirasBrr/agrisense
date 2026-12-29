import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Like, Repository } from 'typeorm';
import {
  Rule,
  RuleCondition,
  RuleScopeType,
} from '../entities/rule.entity';
import { Device } from '../entities/device.entity';
import { Zone } from '../entities/zone.entity';
import { Farm } from '../entities/farm.entity';
import { Alert } from '../entities/alert.entity';
import { AuthUser } from '../common/interfaces/auth-user.interface';
import { AuditService } from '../audit/audit.service';
import { CreateRuleDto } from './dto/create-rule.dto';
import { UpdateRuleDto } from './dto/update-rule.dto';
import { RuleQueryDto } from './dto/rule-query.dto';

@Injectable()
export class RulesService {
  constructor(
    @InjectRepository(Rule)
    private readonly ruleRepo: Repository<Rule>,
    @InjectRepository(Device)
    private readonly deviceRepo: Repository<Device>,
    @InjectRepository(Zone)
    private readonly zoneRepo: Repository<Zone>,
    @InjectRepository(Farm)
    private readonly farmRepo: Repository<Farm>,
    @InjectRepository(Alert)
    private readonly alertRepo: Repository<Alert>,
    private readonly auditService: AuditService,
  ) {}

  private validateConditionFields(dto: {
    condition?: RuleCondition;
    threshold?: number | null;
    windowSeconds?: number | null;
  }) {
    if (dto.condition === RuleCondition.MISSING) {
      if (!dto.windowSeconds || dto.windowSeconds <= 0) {
        throw new BadRequestException(
          'windowSeconds is required and must be > 0 for MISSING condition',
        );
      }
      if (dto.threshold !== undefined && dto.threshold !== null) {
        throw new BadRequestException(
          'threshold must be null for MISSING condition',
        );
      }
    } else if (dto.condition) {
      if (dto.threshold === undefined || dto.threshold === null) {
        throw new BadRequestException(
          'threshold is required for BELOW/ABOVE/EQUAL conditions',
        );
      }
      if (dto.windowSeconds !== undefined && dto.windowSeconds !== null) {
        throw new BadRequestException(
          'windowSeconds must be null for non-MISSING conditions',
        );
      }
    }
  }

  private async assertScopeValid(
    scopeType: RuleScopeType,
    scopeId: string,
    organizationId: string,
  ) {
    if (scopeType === RuleScopeType.ORG) {
      if (scopeId !== organizationId) {
        throw new BadRequestException(
          'ORG scopeId must equal your organization id',
        );
      }
      return;
    }

    if (scopeType === RuleScopeType.DEVICE) {
      const device = await this.deviceRepo.findOne({
        where: { id: scopeId, organizationId },
      });
      if (!device) throw new NotFoundException('Scope device not found');
      return;
    }

    if (scopeType === RuleScopeType.ZONE) {
      const zone = await this.zoneRepo.findOne({
        where: { id: scopeId, organizationId },
      });
      if (!zone) throw new NotFoundException('Scope zone not found');
      return;
    }

    if (scopeType === RuleScopeType.FARM) {
      const farm = await this.farmRepo.findOne({
        where: { id: scopeId, organizationId },
      });
      if (!farm) throw new NotFoundException('Scope farm not found');
    }
  }

  async create(dto: CreateRuleDto, user: AuthUser): Promise<Rule> {
    this.validateConditionFields(dto);
    await this.assertScopeValid(dto.scopeType, dto.scopeId, user.organizationId);

    const rule = this.ruleRepo.create({
      organizationId: user.organizationId,
      name: dto.name.trim(),
      deviceType: dto.deviceType,
      condition: dto.condition,
      threshold:
        dto.condition === RuleCondition.MISSING
          ? null
          : dto.threshold!.toString(),
      windowSeconds:
        dto.condition === RuleCondition.MISSING ? dto.windowSeconds! : null,
      severity: dto.severity,
      cooldownSeconds: dto.cooldownSeconds ?? 300,
      escalationMinutes: dto.escalationMinutes ?? null,
      enabled: dto.enabled ?? true,
      scopeType: dto.scopeType,
      scopeId: dto.scopeId,
      createdBy: user.id,
    });

    const saved = await this.ruleRepo.save(rule);

    await this.auditService.record({
      organizationId: user.organizationId,
      userId: user.id,
      action: 'rule.created',
      resourceType: 'rule',
      resourceId: saved.id,
      metadata: {
        name: saved.name,
        condition: saved.condition,
        severity: saved.severity,
      },
    });

    return saved;
  }

  async findAll(user: AuthUser, query: RuleQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: FindOptionsWhere<Rule> = {
      organizationId: user.organizationId,
    };

    if (query.deviceType) where.deviceType = query.deviceType;
    if (query.enabled !== undefined) where.enabled = query.enabled;
    if (query.scopeType) where.scopeType = query.scopeType;
    if (query.scopeId) where.scopeId = query.scopeId;

    const options = {
      where: query.search ? { ...where, name: Like(`%${query.search}%`) } : where,
      order: { createdAt: 'DESC' as const },
      skip: (page - 1) * limit,
      take: limit,
    };

    const [data, total] = await this.ruleRepo.findAndCount(options);
    return { data, total, page, limit };
  }

  async findOne(id: string, user: AuthUser): Promise<Rule> {
    const rule = await this.ruleRepo.findOne({
      where: { id, organizationId: user.organizationId },
    });
    if (!rule) throw new NotFoundException('Rule not found');
    return rule;
  }

  async update(id: string, dto: UpdateRuleDto, user: AuthUser): Promise<Rule> {
    const rule = await this.findOne(id, user);

    const nextCondition = dto.condition ?? rule.condition;
    const nextThreshold =
      dto.threshold !== undefined
        ? dto.threshold
        : rule.threshold !== null
          ? Number(rule.threshold)
          : null;
    const nextWindow =
      dto.windowSeconds !== undefined ? dto.windowSeconds : rule.windowSeconds;

    this.validateConditionFields({
      condition: nextCondition,
      threshold: nextThreshold,
      windowSeconds: nextWindow,
    });

    if (dto.scopeType !== undefined || dto.scopeId !== undefined) {
      const nextScopeType = dto.scopeType ?? rule.scopeType;
      const nextScopeId = dto.scopeId ?? rule.scopeId;
      await this.assertScopeValid(
        nextScopeType,
        nextScopeId,
        user.organizationId,
      );
      rule.scopeType = nextScopeType;
      rule.scopeId = nextScopeId;
    }

    if (dto.name !== undefined) rule.name = dto.name.trim();
    if (dto.deviceType !== undefined) rule.deviceType = dto.deviceType;
    if (dto.condition !== undefined) rule.condition = dto.condition;
    if (nextCondition === RuleCondition.MISSING) {
      rule.threshold = null;
      rule.windowSeconds = nextWindow ?? null;
    } else {
      rule.threshold = nextThreshold!.toString();
      rule.windowSeconds = null;
    }
    if (dto.severity !== undefined) rule.severity = dto.severity;
    if (dto.cooldownSeconds !== undefined) {
      rule.cooldownSeconds = dto.cooldownSeconds;
    }
    if (dto.escalationMinutes !== undefined) {
      rule.escalationMinutes = dto.escalationMinutes;
    }
    if (dto.enabled !== undefined) rule.enabled = dto.enabled;

    const saved = await this.ruleRepo.save(rule);

    await this.auditService.record({
      organizationId: user.organizationId,
      userId: user.id,
      action: 'rule.updated',
      resourceType: 'rule',
      resourceId: saved.id,
      metadata: { name: saved.name, condition: saved.condition, severity: saved.severity },
    });

    return saved;
  }

  async toggle(id: string, user: AuthUser): Promise<Rule> {
    const rule = await this.findOne(id, user);
    rule.enabled = !rule.enabled;
    const saved = await this.ruleRepo.save(rule);

    await this.auditService.record({
      organizationId: user.organizationId,
      userId: user.id,
      action: 'rule.toggled',
      resourceType: 'rule',
      resourceId: saved.id,
      metadata: { enabled: saved.enabled },
    });

    return saved;
  }

  async remove(id: string, user: AuthUser): Promise<{ deleted: true }> {
    const rule = await this.findOne(id, user);
    const alertCount = await this.alertRepo.count({
      where: { ruleId: rule.id },
    });
    if (alertCount > 0) {
      throw new ConflictException(
        'Cannot delete a rule that already produced alerts; disable it instead',
      );
    }
    const ruleId = rule.id;
    const name = rule.name;
    await this.ruleRepo.remove(rule);

    await this.auditService.record({
      organizationId: user.organizationId,
      userId: user.id,
      action: 'rule.deleted',
      resourceType: 'rule',
      resourceId: ruleId,
      metadata: { name },
    });

    return { deleted: true };
  }
}