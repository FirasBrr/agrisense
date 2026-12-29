import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Like, Repository } from 'typeorm';
import { Crop } from '../entities/crop.entity';
import { AuthUser } from '../common/interfaces/auth-user.interface';
import { CreateCropDto } from './dto/create-crop.dto';
import { UpdateCropDto } from './dto/update-crop.dto';
import { CropQueryDto } from './dto/crop-query.dto';

@Injectable()
export class CropsService {
  constructor(
    @InjectRepository(Crop)
    private readonly cropRepo: Repository<Crop>,
  ) {}

  async create(dto: CreateCropDto, user: AuthUser): Promise<Crop> {
    const name = dto.name.trim();

    const existing = await this.cropRepo.findOne({
      where: { organizationId: user.organizationId, name },
    });

    if (existing) {
      throw new ConflictException('Crop with this name already exists');
    }

    const crop = this.cropRepo.create({
      organizationId: user.organizationId,
      name,
      variety: dto.variety?.trim() || null,
    });

    return this.cropRepo.save(crop);
  }

  async findAll(user: AuthUser, query: CropQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: FindOptionsWhere<Crop> = {
      organizationId: user.organizationId,
    };

    const options = {
      where: query.search ? { ...where, name: Like(`%${query.search}%`) } : where,
      order: { name: 'ASC' as const },
      skip: (page - 1) * limit,
      take: limit,
    };

    const [data, total] = await this.cropRepo.findAndCount(options);

    return {
      data,
      total,
      page,
      limit,
    };
  }

  async findOne(id: string, user: AuthUser): Promise<Crop> {
    const crop = await this.cropRepo.findOne({
      where: { id, organizationId: user.organizationId },
    });

    if (!crop) {
      throw new NotFoundException('Crop not found');
    }

    return crop;
  }

  async update(id: string, dto: UpdateCropDto, user: AuthUser): Promise<Crop> {
    const crop = await this.findOne(id, user);

    if (dto.name !== undefined) {
      const name = dto.name.trim();
      const duplicate = await this.cropRepo.findOne({
        where: { organizationId: user.organizationId, name },
      });
      if (duplicate && duplicate.id !== crop.id) {
        throw new ConflictException('Crop with this name already exists');
      }
      crop.name = name;
    }

    if (dto.variety !== undefined) {
      crop.variety = dto.variety?.trim() || null;
    }

    return this.cropRepo.save(crop);
  }
}