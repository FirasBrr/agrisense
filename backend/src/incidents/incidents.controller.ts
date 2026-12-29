import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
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
import { IncidentsService } from './incidents.service';
import { IncidentQueryDto } from './dto/incident-query.dto';
import { AssignIncidentDto } from './dto/assign-incident.dto';
import { ResolveIncidentDto } from './dto/resolve-incident.dto';

@ApiTags('incidents')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('incidents')
export class IncidentsController {
  constructor(private readonly incidentsService: IncidentsService) {}

  @Get()
  @ApiOperation({ summary: 'List incidents (tenant-scoped, filterable)' })
  findAll(@CurrentUser() user: AuthUser, @Query() query: IncidentQueryDto) {
    return this.incidentsService.findAll(user, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get an incident with timeline' })
  findOne(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.incidentsService.findOne(id, user);
  }

  @Get(':id/events')
  @ApiOperation({ summary: 'Get incident history events' })
  findEvents(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.incidentsService.findEvents(id, user);
  }

  @Patch(':id/acknowledge')
  @ApiOperation({ summary: 'Acknowledge an open incident' })
  acknowledge(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.incidentsService.acknowledge(id, user);
  }

  @Patch(':id/assign')
  @Roles(UserRole.PLATFORM_ADMIN, UserRole.FARM_MANAGER)
  @ApiOperation({ summary: 'Assign an incident to a user in the same organization' })
  assign(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AssignIncidentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.incidentsService.assign(id, dto, user);
  }

  @Patch(':id/resolve')
  @ApiOperation({ summary: 'Resolve an incident and its active alert' })
  resolve(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ResolveIncidentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.incidentsService.resolve(id, dto, user);
  }
}