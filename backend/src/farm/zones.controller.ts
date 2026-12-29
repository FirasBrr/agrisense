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
import {
  ApiBearerAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthUser } from '../common/interfaces/auth-user.interface';
import { UserRole } from '../entities/user.entity';
import { ZonesService } from './zones.service';
import { CreateZoneDto } from './dto/create-zone.dto';
import { UpdateZoneDto } from './dto/update-zone.dto';
import { ZoneQueryDto } from './dto/zone-query.dto';

@ApiTags('zones')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('zones')
export class ZonesController {
  constructor(private readonly zonesService: ZonesService) {}

  @Get()
  @ApiOperation({ summary: 'List zones (optional farmId filter)' })
  findAll(@CurrentUser() user: AuthUser, @Query() query: ZoneQueryDto) {
    return this.zonesService.findAll(user, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a zone by ID (tenant-scoped)' })
  findOne(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.zonesService.findOne(id, user);
  }

  @Post()
  @Roles(UserRole.PLATFORM_ADMIN, UserRole.FARM_MANAGER)
  @ApiOperation({ summary: 'Create a zone' })
  create(@Body() dto: CreateZoneDto, @CurrentUser() user: AuthUser) {
    return this.zonesService.create(dto, user);
  }

  @Patch(':id')
  @Roles(UserRole.PLATFORM_ADMIN, UserRole.FARM_MANAGER)
  @ApiOperation({ summary: 'Update a zone' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateZoneDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.zonesService.update(id, dto, user);
  }

  @Patch(':id/archive')
  @Roles(UserRole.PLATFORM_ADMIN, UserRole.FARM_MANAGER)
  @ApiOperation({ summary: 'Archive a zone' })
  archive(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.zonesService.archive(id, user);
  }
}