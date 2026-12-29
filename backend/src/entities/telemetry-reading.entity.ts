import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Relation,
} from 'typeorm';
import { Organization } from './organization.entity';
import { Device } from './device.entity';
import { Zone } from './zone.entity';

export enum ReadingQuality {
  GOOD = 'GOOD',
  SUSPECT = 'SUSPECT',
  BAD = 'BAD',
}

@Entity('telemetry_readings')
@Index(['deviceId', 'recordedAt'], { unique: true })
@Index(['organizationId', 'zoneId', 'recordedAt'])
@Index(['deviceId', 'recordedAt', 'id'])
export class TelemetryReading {
  // BIGINT UNSIGNED AUTO_INCREMENT; mysql2 returns bigint as string
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Column({ name: 'organization_id', type: 'char', length: 36 })
  organizationId: string;

  @ManyToOne(() => Organization, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'organization_id' })
  organization: Relation<Organization>;

  @Column({ name: 'device_id', type: 'char', length: 36 })
  deviceId: string;

  @ManyToOne(() => Device, (device) => device.telemetryReadings, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'device_id' })
  device: Relation<Device>;

  // Denormalized from device for faster zone analytics queries
  @Column({ name: 'zone_id', type: 'char', length: 36 })
  zoneId: string;

  @ManyToOne(() => Zone, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'zone_id' })
  zone: Relation<Zone>;

  // Device clock timestamp — may arrive late / out of order
  @Column({ name: 'recorded_at', type: 'datetime' })
  recordedAt: Date;

  // Server timestamp when the reading was persisted
  @CreateDateColumn({ name: 'received_at', type: 'datetime' })
  receivedAt: Date;

  // mysql2 returns DECIMAL as string
  @Column({ type: 'decimal', precision: 12, scale: 4 })
  value: string;

  @Column({ type: 'varchar', length: 20 })
  unit: string;

  @Column({
    type: 'enum',
    enum: ReadingQuality,
    default: ReadingQuality.GOOD,
  })
  quality: ReadingQuality;
}