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
import { Zone } from './zone.entity';

export enum FarmStatus {
  ACTIVE = 'ACTIVE',
  ARCHIVED = 'ARCHIVED',
}

@Entity('farms')
@Index(['organizationId', 'status'])
export class Farm {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'organization_id', type: 'char', length: 36 })
  organizationId: string;

  @ManyToOne(() => Organization, (org) => org.farms, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'organization_id' })
  organization: Organization;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ name: 'location_text', type: 'varchar', length: 255, nullable: true })
  locationText: string | null;

  @Column({
    name: 'area_hectares',
    type: 'decimal',
    precision: 10,
    scale: 2,
    nullable: true,
  })
  areaHectares: string | null;

  @Column({ type: 'enum', enum: FarmStatus, default: FarmStatus.ACTIVE })
  status: FarmStatus;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updatedAt: Date;

  @OneToMany(() => Zone, (zone) => zone.farm)
  zones: Zone[];
}