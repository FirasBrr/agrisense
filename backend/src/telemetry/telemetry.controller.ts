import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthUser } from '../common/interfaces/auth-user.interface';
import { TelemetryService } from './telemetry.service';
import { IngestTelemetryDto } from './dto/ingest-telemetry.dto';
import { IngestBatchDto } from './dto/ingest-batch.dto';
import { TelemetryQueryDto } from './dto/telemetry-query.dto';

@ApiTags('telemetry')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('telemetry')
export class TelemetryController {
  constructor(private readonly telemetryService: TelemetryService) {}

  @Get()
  @ApiOperation({ summary: 'Query telemetry readings (tenant-scoped)' })
  query(@CurrentUser() user: AuthUser, @Query() q: TelemetryQueryDto) {
    return this.telemetryService.query(user, q);
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Ingest a single telemetry reading (idempotent)' })
  ingestOne(@Body() dto: IngestTelemetryDto, @CurrentUser() user: AuthUser) {
    return this.telemetryService.ingestOne(dto, user);
  }

  @Post('batch')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Batch ingest telemetry readings (max 500)' })
  ingestBatch(@Body() dto: IngestBatchDto, @CurrentUser() user: AuthUser) {
    return this.telemetryService.ingestBatch(dto, user);
  }
}