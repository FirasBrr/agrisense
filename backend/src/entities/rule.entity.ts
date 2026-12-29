import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Relation,
  UpdateDateColumn,
} from 'typeorm';
import { Organization } from './organization.entity';
import { User } from './user.entity';
import { DeviceType } from './device.entity';

export enum RuleCondition {
  BELOW = 'BELOW',
  ABOVE = 'ABOVE',
  EQUAL = 'EQUAL',
  MISSING = 'MISSING',
}

export enum AlertSeverity {
  INFO = 'INFO',
  WARNING = 'WARNING',
  CRITICAL = 'CRITICAL',
}

export enum RuleScopeType {
  DEVICE = 'DEVICE',
  ZONE = 'ZONE',
  FARM = 'FARM',
  ORG = 'ORG',
}

@Entity('rules')
@Index(['organizationId', 'enabled', 'deviceType'])
@Index(['scopeType', 'scopeId'])
export class Rule {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'organization_id', type: 'char', length: 36 })
  organizationId: string;

  @ManyToOne(() => Organization, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'organization_id' })
  organization: Relation<Organization>;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ name: 'device_type', type: 'enum', enum: DeviceType })
  deviceType: DeviceType;

  @Column({ type: 'enum', enum: RuleCondition })
  condition: RuleCondition;

  // Null when condition is MISSING
  @Column({ type: 'decimal', precision: 12, scale: 4, nullable: true })
  threshold: string | null;

  // Used for MISSING condition (no reading for N seconds)
  @Column({ name: 'window_seconds', type: 'int', nullable: true })
  windowSeconds: number | null;

  @Column({ type: 'enum', enum: AlertSeverity })
  severity: AlertSeverity;

  @Column({ name: 'cooldown_seconds', type: 'int', default: 300 })
  cooldownSeconds: number;

  @Column({ name: 'escalation_minutes', type: 'int', nullable: true })
  escalationMinutes: number | null;

  @Column({ type: 'boolean', default: true })
  enabled: boolean;

  // Polymorphic target scope; resolved most-specific-first:
  // DEVICE -> ZONE -> FARM -> ORG. Scope ID is validated server-side.
  @Column({ name: 'scope_type', type: 'enum', enum: RuleScopeType })
  scopeType: RuleScopeType;

  @Column({ name: 'scope_id', type: 'char', length: 36 })
  scopeId: string;

  @Column({ name: 'created_by', type: 'char', length: 36, nullable: true })
  createdBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by' })
  createdByUser: Relation<User | null>;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updatedAt: Date;
}