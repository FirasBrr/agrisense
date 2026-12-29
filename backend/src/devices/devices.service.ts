import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Like, Repository } from 'typeorm';
import {
  ConnectivityStatus,
  Device,
  DeviceStatus,
} from '../entities/device.entity';
import { Zone } from '../entities/zone.entity';
import { TelemetryReading } from '../entities/telemetry-reading.entity';
import { AuthUser } from '../common/interfaces/auth-user.interface';
import { CreateDeviceDto } from './dto/create-device.dto';
import { UpdateDeviceDto } from './dto/update-device.dto';
import { DeviceQueryDto } from './dto/device-query.dto';

@Injectable()
export class DevicesService {
  constructor(
    @InjectRepository(Device)
    private readonly deviceRepo: Repository<Device>,
    @InjectRepository(Zone)
    private readonly zoneRepo: Repository<Zone>,
    @InjectRepository(TelemetryReading)
    private readonly readingRepo: Repository<TelemetryReading>,
  ) {}

  private async assertZoneInOrg(zoneId: string, organizationId: string) {
    const zone = await this.zoneRepo.findOne({
      where: { id: zoneId, organizationId },
    });
    if (!zone) {
      throw new NotFoundException('Zone not found');
    }
    return zone;
  }

  private async assertSerialUnique(
    organizationId: string,
    serialNumber: string,
    excludeDeviceId?: string,
  ) {
    const existing = await this.deviceRepo.findOne({
      where: { organizationId, serialNumber },
    });

    if (existing && existing.id !== excludeDeviceId) {
      throw new ConflictException('Device with this serial number already exists');
    }
  }

  async create(dto: CreateDeviceDto, user: AuthUser): Promise<Device> {
    await this.assertZoneInOrg(dto.zoneId, user.organizationId);
    const serialNumber = dto.serialNumber.trim();
    await this.assertSerialUnique(user.organizationId, serialNumber);

    const device = this.deviceRepo.create({
      organizationId: user.organizationId,
      zoneId: dto.zoneId,
      name: dto.name.trim(),
      deviceType: dto.deviceType,
      serialNumber,
      connectivityStatus: dto.connectivityStatus ?? ConnectivityStatus.UNKNOWN,
      lastSeenAt: null,
      status: DeviceStatus.ACTIVE,
    });

    return this.deviceRepo.save(device);
  }

  async findAll(user: AuthUser, query: DeviceQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: FindOptionsWhere<Device> = {
      organizationId: user.organizationId,
    };

    if (query.zoneId) where.zoneId = query.zoneId;
    if (query.deviceType) where.deviceType = query.deviceType;
    if (query.connectivityStatus) {
      where.connectivityStatus = query.connectivityStatus;
    }
    if (query.status) where.status = query.status;

    const options = {
      where: query.search
        ? [
            { ...where, name: Like(`%${query.search}%`) },
            { ...where, serialNumber: Like(`%${query.search}%`) },
          ]
        : where,
      relations: { zone: true },
      order: { createdAt: 'DESC' as const },
      skip: (page - 1) * limit,
      take: limit,
    };

    const [data, total] = await this.deviceRepo.findAndCount(options);

    return {
      data,
      total,
      page,
      limit,
    };
  }

  async findOne(id: string, user: AuthUser): Promise<Device> {
    const device = await this.deviceRepo.findOne({
      where: { id, organizationId: user.organizationId },
      relations: { zone: true },
    });

    if (!device) {
      throw new NotFoundException('Device not found');
    }

    return device;
  }

  async update(
    id: string,
    dto: UpdateDeviceDto,
    user: AuthUser,
  ): Promise<Device> {
    const device = await this.findOne(id, user);

    if (dto.zoneId !== undefined) {
      await this.assertZoneInOrg(dto.zoneId, user.organizationId);
      device.zoneId = dto.zoneId;
    }

    if (dto.serialNumber !== undefined) {
      const serialNumber = dto.serialNumber.trim();
      await this.assertSerialUnique(
        user.organizationId,
        serialNumber,
        device.id,
      );
      device.serialNumber = serialNumber;
    }

    if (dto.name !== undefined) device.name = dto.name.trim();
    if (dto.deviceType !== undefined) device.deviceType = dto.deviceType;
    if (dto.connectivityStatus !== undefined) {
      device.connectivityStatus = dto.connectivityStatus;
    }

    return this.deviceRepo.save(device);
  }

  async archive(id: string, user: AuthUser): Promise<Device> {
    const device = await this.findOne(id, user);
    device.status = DeviceStatus.ARCHIVED;
    return this.deviceRepo.save(device);
  }

  async getLatestReading(deviceId: string, user: AuthUser) {
    const device = await this.findOne(deviceId, user);

    const latestReading = await this.readingRepo.findOne({
      where: {
        deviceId: device.id,
        organizationId: user.organizationId,
      },
      order: {
        recordedAt: 'DESC',
        id: 'DESC',
      },
    });

    return {
      deviceId: device.id,
      serialNumber: device.serialNumber,
      connectivityStatus: device.connectivityStatus,
      lastSeenAt: device.lastSeenAt,
      latestReading: latestReading ?? null,
    };
  }
}