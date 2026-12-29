import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Relation,
  UpdateDateColumn,
} from 'typeorm';
import { Organization } from './organization.entity';
import { Zone } from './zone.entity';
import { TelemetryReading } from './telemetry-reading.entity';

export enum DeviceType {
  SOIL_MOISTURE = 'SOIL_MOISTURE',
  AIR_TEMPERATURE = 'AIR_TEMPERATURE',
  AIR_HUMIDITY = 'AIR_HUMIDITY',
  WATER_FLOW = 'WATER_FLOW',
  RESERVOIR_LEVEL = 'RESERVOIR_LEVEL',
}

export enum ConnectivityStatus {
  ONLINE = 'ONLINE',
  OFFLINE = 'OFFLINE',
  UNKNOWN = 'UNKNOWN',
}

export enum DeviceStatus {
  ACTIVE = 'ACTIVE',
  ARCHIVED = 'ARCHIVED',
}

@Entity('devices')
@Index(['organizationId', 'serialNumber'], { unique: true })
@Index(['zoneId', 'deviceType', 'status'])
@Index(['organizationId', 'connectivityStatus'])
export class Device {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'organization_id', type: 'char', length: 36 })
  organizationId: string;

  @ManyToOne(() => Organization, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'organization_id' })
  organization: Relation<Organization>;

  @Column({ name: 'zone_id', type: 'char', length: 36 })
  zoneId: string;

  @ManyToOne(() => Zone, (zone) => zone.devices, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'zone_id' })
  zone: Relation<Zone>;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ name: 'device_type', type: 'enum', enum: DeviceType })
  deviceType: DeviceType;

  @Column({ name: 'serial_number', type: 'varchar', length: 100 })
  serialNumber: string;

  @Column({
    name: 'connectivity_status',
    type: 'enum',
    enum: ConnectivityStatus,
    default: ConnectivityStatus.UNKNOWN,
  })
  connectivityStatus: ConnectivityStatus;

  @Column({ name: 'last_seen_at', type: 'datetime', nullable: true })
  lastSeenAt: Date | null;

  @Column({ type: 'enum', enum: DeviceStatus, default: DeviceStatus.ACTIVE })
  status: DeviceStatus;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updatedAt: Date;

  @OneToMany(() => TelemetryReading, (reading) => reading.device)
  telemetryReadings: Relation<TelemetryReading[]>;
}