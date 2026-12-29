import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Like, Repository } from 'typeorm';
import { Zone, ZoneStatus } from '../entities/zone.entity';
import { Farm } from '../entities/farm.entity';
import { Crop } from '../entities/crop.entity';
import { AuthUser } from '../common/interfaces/auth-user.interface';
import { CreateZoneDto } from './dto/create-zone.dto';
import { UpdateZoneDto } from './dto/update-zone.dto';
import { ZoneQueryDto } from './dto/zone-query.dto';

@Injectable()
export class ZonesService {
  constructor(
    @InjectRepository(Zone)
    private readonly zoneRepo: Repository<Zone>,
    @InjectRepository(Farm)
    private readonly farmRepo: Repository<Farm>,
    @InjectRepository(Crop)
    private readonly cropRepo: Repository<Crop>,
  ) {}

  private async assertFarmInOrg(farmId: string, organizationId: string) {
    const farm = await this.farmRepo.findOne({
      where: { id: farmId, organizationId },
    });
    if (!farm) {
      throw new NotFoundException('Farm not found');
    }
    return farm;
  }

  private async assertCropInOrg(cropId: string, organizationId: string) {
    const crop = await this.cropRepo.findOne({
      where: { id: cropId, organizationId },
    });
    if (!crop) {
      throw new NotFoundException('Crop not found');
    }
    return crop;
  }

  async create(dto: CreateZoneDto, user: AuthUser): Promise<Zone> {
    await this.assertFarmInOrg(dto.farmId, user.organizationId);
    if (dto.cropId) {
      await this.assertCropInOrg(dto.cropId, user.organizationId);
    }

    const zone = this.zoneRepo.create({
      organizationId: user.organizationId,
      farmId: dto.farmId,
      cropId: dto.cropId ?? null,
      name: dto.name.trim(),
      areaHectares:
        dto.areaHectares !== undefined ? dto.areaHectares.toString() : null,
      status: ZoneStatus.ACTIVE,
    });

    return this.zoneRepo.save(zone);
  }

  async findAll(user: AuthUser, query: ZoneQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: FindOptionsWhere<Zone> = {
      organizationId: user.organizationId,
    };

    if (query.farmId) {
      where.farmId = query.farmId;
    }
    if (query.status) {
      where.status = query.status;
    }

    const baseOptions = {
      where: query.search ? { ...where, name: Like(`%${query.search}%`) } : where,
      relations: { farm: true, crop: true },
      order: { createdAt: 'DESC' as const },
      skip: (page - 1) * limit,
      take: limit,
    };

    const [data, total] = await this.zoneRepo.findAndCount(baseOptions);

    return {
      data,
      total,
      page,
      limit,
    };
  }

  async findOne(id: string, user: AuthUser): Promise<Zone> {
    const zone = await this.zoneRepo.findOne({
      where: { id, organizationId: user.organizationId },
      relations: { farm: true, crop: true, devices: true },
    });

    if (!zone) {
      throw new NotFoundException('Zone not found');
    }

    return zone;
  }

  async update(
    id: string,
    dto: UpdateZoneDto,
    user: AuthUser,
  ): Promise<Zone> {
    const zone = await this.findOne(id, user);

    if (dto.farmId !== undefined) {
      await this.assertFarmInOrg(dto.farmId, user.organizationId);
      zone.farmId = dto.farmId;
    }
    if (dto.cropId !== undefined) {
      if (dto.cropId !== null) {
        await this.assertCropInOrg(dto.cropId, user.organizationId);
      }
      zone.cropId = dto.cropId;
    }
    if (dto.name !== undefined) {
      zone.name = dto.name.trim();
    }
    if (dto.areaHectares !== undefined) {
      zone.areaHectares = dto.areaHectares.toString();
    }

    return this.zoneRepo.save(zone);
  }

  async archive(id: string, user: AuthUser): Promise<Zone> {
    const zone = await this.findOne(id, user);
    zone.status = ZoneStatus.ARCHIVED;
    return this.zoneRepo.save(zone);
  }
}