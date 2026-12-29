import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthUser } from '../common/interfaces/auth-user.interface';
import { UserRole } from '../entities/user.entity';
import { DevicesService } from './devices.service';
import { CreateDeviceDto } from './dto/create-device.dto';
import { UpdateDeviceDto } from './dto/update-device.dto';
import { DeviceQueryDto } from './dto/device-query.dto';

@ApiTags('devices')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('devices')
export class DevicesController {
  constructor(private readonly devicesService: DevicesService) {}

  @Get()
  @ApiOperation({ summary: 'List devices (tenant-scoped, filterable)' })
  findAll(@CurrentUser() user: AuthUser, @Query() query: DeviceQueryDto) {
    return this.devicesService.findAll(user, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a device by ID' })
  findOne(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.devicesService.findOne(id, user);
  }

  @Get(':id/latest')
  @ApiOperation({ summary: 'Get latest telemetry reading for a device' })
  getLatest(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.devicesService.getLatestReading(id, user);
  }

  @Post()
  @Roles(UserRole.PLATFORM_ADMIN, UserRole.FARM_MANAGER)
  @ApiOperation({ summary: 'Register a virtual device' })
  create(@Body() dto: CreateDeviceDto, @CurrentUser() user: AuthUser) {
    return this.devicesService.create(dto, user);
  }

  @Patch(':id')
  @Roles(UserRole.PLATFORM_ADMIN, UserRole.FARM_MANAGER)
  @ApiOperation({ summary: 'Update a device' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateDeviceDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.devicesService.update(id, dto, user);
  }

  @Patch(':id/archive')
  @Roles(UserRole.PLATFORM_ADMIN, UserRole.FARM_MANAGER)
  @ApiOperation({ summary: 'Archive a device' })
  archive(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.devicesService.archive(id, user);
  }
}