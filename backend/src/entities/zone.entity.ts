import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Organization } from './organization.entity';
import { Farm } from './farm.entity';
import { Crop } from './crop.entity';
import { Device } from './device.entity';
import { Relation } from 'typeorm';
export enum ZoneStatus {
  ACTIVE = 'ACTIVE',
  ARCHIVED = 'ARCHIVED',
}

@Entity('zones')
@Index(['farmId', 'status'])
@Index(['organizationId', 'farmId'])
export class Zone {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'organization_id', type: 'char', length: 36 })
  organizationId: string;

  @ManyToOne(() => Organization, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'organization_id' })
  organization: Organization;

  @Column({ name: 'farm_id', type: 'char', length: 36 })
  farmId: string;

  @ManyToOne(() => Farm, (farm) => farm.zones, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'farm_id' })
  farm: Farm;

  @Column({ name: 'crop_id', type: 'char', length: 36, nullable: true })
  cropId: string | null;

  @ManyToOne(() => Crop, (crop) => crop.zones, {
    onDelete: 'SET NULL',
    nullable: true,
  })
  @JoinColumn({ name: 'crop_id' })
  crop: Crop | null;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({
    name: 'area_hectares',
    type: 'decimal',
    precision: 10,
    scale: 2,
    nullable: true,
  })
  areaHectares: string | null;

  @Column({ type: 'enum', enum: ZoneStatus, default: ZoneStatus.ACTIVE })
  status: ZoneStatus;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updatedAt: Date;

  @OneToMany(() => Device, (device) => device.zone)
  devices: Relation<Device[]>;
}