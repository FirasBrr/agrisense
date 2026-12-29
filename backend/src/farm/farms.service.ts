import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Like, Repository } from 'typeorm';
import { Farm, FarmStatus } from '../entities/farm.entity';
import { AuthUser } from '../common/interfaces/auth-user.interface';
import { CreateFarmDto } from './dto/create-farm.dto';
import { UpdateFarmDto } from './dto/update-farm.dto';
import { FarmQueryDto } from './dto/farm-query.dto';

@Injectable()
export class FarmsService {
  constructor(
    @InjectRepository(Farm)
    private readonly farmRepo: Repository<Farm>,
  ) {}

  async create(dto: CreateFarmDto, user: AuthUser): Promise<Farm> {
    const farm = this.farmRepo.create({
      organizationId: user.organizationId,
      name: dto.name.trim(),
      locationText: dto.locationText?.trim() || null,
      areaHectares:
        dto.areaHectares !== undefined ? dto.areaHectares.toString() : null,
      status: FarmStatus.ACTIVE,
    });
    return this.farmRepo.save(farm);
  }

  async findAll(user: AuthUser, query: FarmQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: FindOptionsWhere<Farm> = {
      organizationId: user.organizationId,
    };

    if (query.status) {
      where.status = query.status;
    }

    const baseOptions = {
      where: query.search
        ? [
            { ...where, name: Like(`%${query.search}%`) },
            { ...where, locationText: Like(`%${query.search}%`) },
          ]
        : where,
      order: { createdAt: 'DESC' as const },
      skip: (page - 1) * limit,
      take: limit,
    };

    const [data, total] = await this.farmRepo.findAndCount(baseOptions);

    return {
      data,
      total,
      page,
      limit,
    };
  }

  async findOne(id: string, user: AuthUser): Promise<Farm> {
    const farm = await this.farmRepo.findOne({
      where: { id, organizationId: user.organizationId },
      relations: { zones: true },
    });

    if (!farm) {
      throw new NotFoundException('Farm not found');
    }

    return farm;
  }

  async update(
    id: string,
    dto: UpdateFarmDto,
    user: AuthUser,
  ): Promise<Farm> {
    const farm = await this.findOne(id, user);

    if (dto.name !== undefined) {
      farm.name = dto.name.trim();
    }
    if (dto.locationText !== undefined) {
      farm.locationText = dto.locationText?.trim() || null;
    }
    if (dto.areaHectares !== undefined) {
      farm.areaHectares = dto.areaHectares.toString();
    }

    return this.farmRepo.save(farm);
  }

  async archive(id: string, user: AuthUser): Promise<Farm> {
    const farm = await this.findOne(id, user);
    farm.status = FarmStatus.ARCHIVED;
    return this.farmRepo.save(farm);
  }
}