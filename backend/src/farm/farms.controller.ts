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
import { FarmsService } from './farms.service';
import { CreateFarmDto } from './dto/create-farm.dto';
import { UpdateFarmDto } from './dto/update-farm.dto';
import { FarmQueryDto } from './dto/farm-query.dto';

@ApiTags('farms')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('farms')
export class FarmsController {
  constructor(private readonly farmsService: FarmsService) {}

  @Get()
  @ApiOperation({ summary: 'List farms in the current organization' })
  findAll(@CurrentUser() user: AuthUser, @Query() query: FarmQueryDto) {
    return this.farmsService.findAll(user, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a farm by ID (tenant-scoped)' })
  findOne(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.farmsService.findOne(id, user);
  }

  @Post()
  @Roles(UserRole.PLATFORM_ADMIN, UserRole.FARM_MANAGER)
  @ApiOperation({ summary: 'Create a farm' })
  create(@Body() dto: CreateFarmDto, @CurrentUser() user: AuthUser) {
    return this.farmsService.create(dto, user);
  }

  @Patch(':id')
  @Roles(UserRole.PLATFORM_ADMIN, UserRole.FARM_MANAGER)
  @ApiOperation({ summary: 'Update a farm' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateFarmDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.farmsService.update(id, dto, user);
  }

  @Patch(':id/archive')
  @Roles(UserRole.PLATFORM_ADMIN, UserRole.FARM_MANAGER)
  @ApiOperation({ summary: 'Archive a farm' })
  archive(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.farmsService.archive(id, user);
  }
}