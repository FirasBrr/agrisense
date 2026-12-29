import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthUser } from '../common/interfaces/auth-user.interface';
import { ExportService } from './export.service';
import {
  ExportAlertsQueryDto,
  ExportIncidentsQueryDto,
  ExportTelemetryQueryDto,
} from './dto/export-query.dto';

@ApiTags('export')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('export')
export class ExportController {
  constructor(private readonly exportService: ExportService) {}

  @Get('telemetry.csv')
  @ApiOperation({ summary: 'Export filtered telemetry to CSV (max 10k rows)' })
  async telemetryCsv(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportTelemetryQueryDto,
    @Res() res: Response,
  ) {
    const { filename, csv } = await this.exportService.telemetryCsv(user, query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  }

  @Get('alerts.csv')
  @ApiOperation({ summary: 'Export filtered alerts to CSV (max 10k rows)' })
  async alertsCsv(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportAlertsQueryDto,
    @Res() res: Response,
  ) {
    const { filename, csv } = await this.exportService.alertsCsv(user, query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  }

  @Get('incidents.csv')
  @ApiOperation({ summary: 'Export filtered incidents to CSV (max 10k rows)' })
  async incidentsCsv(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportIncidentsQueryDto,
    @Res() res: Response,
  ) {
    const { filename, csv } = await this.exportService.incidentsCsv(user, query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  }
}