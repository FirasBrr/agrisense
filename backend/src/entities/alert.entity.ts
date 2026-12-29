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
import { Rule, AlertSeverity } from './rule.entity';
import { Device } from './device.entity';
import { Zone } from './zone.entity';
import { TelemetryReading } from './telemetry-reading.entity';

export enum AlertStatus {
  ACTIVE = 'ACTIVE',
  RESOLVED = 'RESOLVED',
}

@Entity('alerts')
@Index(['activeKey'], { unique: true })
@Index(['organizationId', 'status', 'deviceId'])
@Index(['ruleId', 'deviceId', 'triggeredAt'])
export class Alert {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'organization_id', type: 'char', length: 36 })
  organizationId: string;

  @ManyToOne(() => Organization, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'organization_id' })
  organization: Relation<Organization>;

  @Column({ name: 'rule_id', type: 'char', length: 36 })
  ruleId: string;

  @ManyToOne(() => Rule, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'rule_id' })
  rule: Relation<Rule>;

  @Column({ name: 'device_id', type: 'char', length: 36 })
  deviceId: string;

  @ManyToOne(() => Device, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'device_id' })
  device: Relation<Device>;

  @Column({ name: 'zone_id', type: 'char', length: 36 })
  zoneId: string;

  @ManyToOne(() => Zone, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'zone_id' })
  zone: Relation<Zone>;

  @Column({ type: 'enum', enum: AlertSeverity })
  severity: AlertSeverity;

  @Column({ type: 'enum', enum: AlertStatus, default: AlertStatus.ACTIVE })
  status: AlertStatus;

  @Column({ name: 'dedup_key', type: 'varchar', length: 150 })
  dedupKey: string;

  // Generated stored column; unique index enforces one active alert per dedup_key.
  @Column({
    name: 'active_key',
    type: 'varchar',
    length: 150,
    nullable: true,
    generatedType: 'STORED',
    asExpression: "CASE WHEN `status` = 'ACTIVE' THEN `dedup_key` ELSE NULL END",
    insert: false,
    update: false,
  })
  activeKey: string | null;

  @Column({ name: 'triggered_at', type: 'datetime' })
  triggeredAt: Date;

  @Column({ name: 'first_triggered_at', type: 'datetime' })
  firstTriggeredAt: Date;

  @Column({ name: 'resolved_at', type: 'datetime', nullable: true })
  resolvedAt: Date | null;

  @Column({
    name: 'last_value',
    type: 'decimal',
    precision: 12,
    scale: 4,
    nullable: true,
  })
  lastValue: string | null;

  @Column({
    name: 'last_reading_id',
    type: 'bigint',
    unsigned: true,
    nullable: true,
  })
  lastReadingId: string | null;

  @ManyToOne(() => TelemetryReading, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'last_reading_id' })
  lastReading: Relation<TelemetryReading | null>;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updatedAt: Date;
}